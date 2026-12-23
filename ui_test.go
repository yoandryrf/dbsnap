package main

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// request sends one request to the UI and returns its status and body.
func request(h http.Handler, method, path string, header ...string) (int, string) {
	r := httptest.NewRequest(method, "http://127.0.0.1:1"+path, nil)
	for i := 0; i < len(header); i += 2 {
		r.Header.Set(header[i], header[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	body, _ := io.ReadAll(w.Result().Body)
	return w.Code, string(body)
}

func TestUISaveRestoreDelete(t *testing.T) {
	p := newProject(t)
	h := newUI(testFinder(p), "127.0.0.1:1")
	base := fmt.Sprintf("/api/servers/%d/databases/%s/snapshots", p.cfg.Port, testDB)
	if _, body := request(h, "GET", base); !strings.Contains(body, `"snapshots":[]`) {
		t.Fatalf("empty list = %s", body)
	}
	if code, body := request(h, "POST", base+"/a"); code != 200 {
		t.Fatal(code, body)
	}
	if code, body := request(h, "POST", base+"/a"); code != 400 || !strings.Contains(body, "already exists") {
		t.Fatal(code, body)
	}
	p.change("changed")
	if code, body := request(h, "POST", base+"/a/restore"); code != 200 || p.value() != "original" {
		t.Fatal(code, body)
	}
	if _, body := request(h, "GET", base); !strings.Contains(body, `"name":"a"`) || !strings.Contains(body, `"created":"2`) {
		t.Fatalf("list = %s", body)
	}
	if code, body := request(h, "DELETE", base+"/a"); code != 200 || len(p.databases()) != 1 {
		t.Fatal(code, body)
	}
}

func TestUIRejectsOtherSites(t *testing.T) {
	if code, _ := request(newUI(&Finder{}, "127.0.0.1:2"), "GET", "/api/servers"); code != 403 {
		t.Errorf("wrong host: %d", code)
	}
	h := newUI(&Finder{}, "127.0.0.1:1")
	if code, _ := request(h, "POST", "/api/servers/1/databases/app/snapshots/a/restore", "Origin", "https://evil.example"); code != 403 {
		t.Errorf("cross-origin write: %d", code)
	}
	if code, body := request(h, "GET", "/"); code != 200 || !strings.Contains(body, "app.js") {
		t.Errorf("page: %d", code)
	}
}
