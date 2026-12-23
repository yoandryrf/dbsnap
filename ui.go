package main

import (
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os/exec"
	"runtime"
	"sync"
	"time"
)

//go:embed static
var static embed.FS

// uiAddr is fixed so the browser keeps the page's preferences between runs.
const uiAddr = "127.0.0.1:7433"

// serveUI runs the web page, opens it in the browser and blocks until the
// process is stopped. If the page is already running it only opens it.
func serveUI(out io.Writer) error {
	ln, err := net.Listen("tcp", uiAddr)
	if err != nil {
		if !isRunning() {
			return fmt.Errorf("another program is using %s: %w", uiAddr, err)
		}
		fmt.Fprintf(out, "Already running: http://%s\n", uiAddr)
		openBrowser("http://" + uiAddr)
		return nil
	}
	fmt.Fprintf(out, "dbsnap: http://%s\nPress Ctrl+C to stop.\n", uiAddr)
	openBrowser("http://" + uiAddr)
	return http.Serve(ln, newUI(&Finder{}, uiAddr))
}

// isRunning reports whether the program on uiAddr is dbsnap.
func isRunning() bool {
	client := http.Client{Timeout: 2 * time.Second}
	res, err := client.Get("http://" + uiAddr)
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.Header.Get("Server") == "dbsnap"
}

// openBrowser is best effort: the URL is already on the terminal.
func openBrowser(url string) {
	name, args := "xdg-open", []string{url}
	switch runtime.GOOS {
	case "darwin":
		name = "open"
	case "windows":
		name, args = "rundll32", []string{"url.dll,FileProtocolHandler", url}
	}
	cmd := exec.Command(name, args...)
	if cmd.Start() == nil {
		go cmd.Wait()
	}
}

// reply writes a result as JSON, or the error if there is one.
func reply(w http.ResponseWriter, result any, err error) {
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		result = map[string]string{"error": err.Error()}
	}
	_ = json.NewEncoder(w).Encode(result)
}

// newUI builds the page and its JSON API. Only requests addressed to host are
// answered, so other websites cannot reach the API through DNS rebinding, and
// cross-origin writes are rejected.
func newUI(finder *Finder, host string) http.Handler {
	var mu sync.Mutex // One operation at a time: they close each other's connections.
	files, _ := fs.Sub(static, "static")
	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServerFS(files))

	mux.HandleFunc("GET /api/servers", func(w http.ResponseWriter, r *http.Request) {
		reply(w, finder.Servers(r.Context()), nil)
	})
	mux.HandleFunc("POST /api/servers/{server}/login", func(w http.ResponseWriter, r *http.Request) {
		var l login
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(&l); err != nil {
			reply(w, nil, err)
			return
		}
		saved, err := finder.Login(r.Context(), r.PathValue("server"), l)
		reply(w, map[string]bool{"saved": saved}, err)
	})
	mux.HandleFunc("DELETE /api/servers/{server}/login", func(w http.ResponseWriter, r *http.Request) {
		reply(w, struct{}{}, finder.Forget(r.PathValue("server")))
	})

	// handle registers an operation on one database.
	handle := func(method, path string, op func(ctx context.Context, s *Store, r *http.Request) (any, error)) {
		mux.HandleFunc(method+" /api/servers/{server}/databases/{db}"+path, func(w http.ResponseWriter, r *http.Request) {
			mu.Lock()
			defer mu.Unlock()
			// Closing the page must not interrupt a restore.
			ctx := context.WithoutCancel(r.Context())
			store, err := finder.Open(ctx, r.PathValue("server"), r.PathValue("db"))
			if err != nil {
				reply(w, nil, err)
				return
			}
			defer store.Close(ctx)
			result, err := op(ctx, store, r)
			reply(w, result, err)
		})
	}
	handle("GET", "/tables", func(_ context.Context, s *Store, r *http.Request) (any, error) {
		return s.Tables(r.Context()) // Stops when the page no longer needs it.
	})
	handle("GET", "/snapshots", func(ctx context.Context, s *Store, _ *http.Request) (any, error) {
		snaps, err := s.List(ctx)
		if err != nil {
			return nil, err
		}
		current, err := s.Overview(ctx)
		return map[string]any{"current": current, "snapshots": snaps}, err
	})
	handle("GET", "/snapshots/{name}/compare", func(_ context.Context, s *Store, r *http.Request) (any, error) {
		return s.Compare(r.Context(), r.PathValue("name")) // Stops when the page no longer needs it.
	})
	handle("POST", "/snapshots/{name}", func(ctx context.Context, s *Store, r *http.Request) (any, error) {
		return struct{}{}, s.Save(ctx, r.PathValue("name"))
	})
	handle("POST", "/snapshots/{name}/restore", func(ctx context.Context, s *Store, r *http.Request) (any, error) {
		return struct{}{}, s.Restore(ctx, r.PathValue("name"))
	})
	handle("DELETE", "/snapshots/{name}", func(ctx context.Context, s *Store, r *http.Request) (any, error) {
		return struct{}{}, s.Delete(ctx, r.PathValue("name"))
	})

	safe := http.NewCrossOriginProtection().Handler(mux)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host {
			http.Error(w, "host not allowed", http.StatusForbidden)
			return
		}
		w.Header().Set("Server", "dbsnap")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
		w.Header().Set("Cache-Control", "no-store")
		safe.ServeHTTP(w, r)
	})
}
