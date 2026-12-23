package main

import (
	"context"
	"errors"
	"net"
	"slices"
	"strconv"
	"testing"

	"github.com/zalando/go-keyring"
)

// testFinder returns a finder that can log in to the test server without
// touching the real keychain.
func testFinder(p *project) *Finder {
	keyring.MockInit()
	return &Finder{logins: map[string]*login{strconv.Itoa(int(p.cfg.Port)): {User: p.cfg.User, Password: p.cfg.Password}}}
}

func TestServersFindsDatabases(t *testing.T) {
	p := newProject(t)
	p.mustRun("", "save", "a")
	p.mustRun("", "save", "b")
	servers := testFinder(p).Servers(context.Background())
	i := slices.IndexFunc(servers, func(s Server) bool { return s.ID == strconv.Itoa(int(p.cfg.Port)) })
	if i < 0 || servers[i].State != "ready" {
		t.Fatalf("test server not found: %+v", servers)
	}
	dbs := servers[i].Databases
	j := slices.IndexFunc(dbs, func(d Database) bool { return d.Name == testDB })
	if j < 0 || dbs[j].Snapshots != 2 || dbs[j].Missing || dbs[j].Size == "" || dbs[j].LastSnapshot.IsZero() {
		t.Fatalf("databases = %+v", dbs)
	}
	if slices.ContainsFunc(dbs, func(d Database) bool { return d.Name == "postgres" }) {
		t.Fatal("system database listed")
	}
}

func TestGroupSnapshots(t *testing.T) {
	got := groupSnapshots([]Database{
		{Name: "app"}, {Name: "app__snap__x"}, {Name: "gone__snap__y"}, {Name: "app" + newSuffix},
		{Name: "a_database_name_that_is_far_too_long_to_hold_any_snapshot"},
	})
	if len(got) != 3 || got[0].Problem == "" || got[1].Snapshots != 1 || got[1].Missing || got[2].Name != "gone" || !got[2].Missing {
		t.Fatalf("%+v", got)
	}
}

func TestTunnelsAreBlocked(t *testing.T) {
	for _, name := range []string{"ssh", "autossh", "kubectl", "cloud-sql-proxy", "cloudflared", "my-postgres-tunnel", ""} {
		_, _, err := (&Finder{}).dial(context.Background(), "127.0.0.1", 1, []string{"postgres", name})
		var blocked blockedError
		if !errors.As(err, &blocked) {
			t.Errorf("%q was not blocked: %v", name, err)
		}
	}
}

func TestListenersNamesThisProcess(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer ln.Close()
	programs := listeners(context.Background())
	if programs == nil || len(programs) == 0 {
		t.Skip("lsof is not available")
	}
	// The test binary is not on the list of local programs, so opening it is refused.
	port := strconv.Itoa(ln.Addr().(*net.TCPAddr).Port)
	var blocked blockedError
	if _, err := (&Finder{}).Open(context.Background(), port, "app"); !errors.As(err, &blocked) {
		t.Fatalf("got %v", err)
	}
}

func TestLoginIsSavedAndForgotten(t *testing.T) {
	p := newProject(t)
	keyring.MockInit()
	id := strconv.Itoa(int(p.cfg.Port))
	ctx := context.Background()
	f := &Finder{}
	if _, err := f.Login(ctx, id, login{User: "nobody_here", Password: "x"}); err == nil {
		t.Fatal("wrong user accepted")
	}
	saved, err := f.Login(ctx, id, login{User: p.cfg.User, Password: p.cfg.Password})
	if err != nil || !saved {
		t.Fatal(saved, err)
	}
	port, _ := strconv.Atoi(id)
	if l := (&Finder{}).login(port); l == nil || l.User != p.cfg.User {
		t.Fatalf("login not read back from the keychain: %+v", l)
	}
	if err := f.Forget(id); err != nil {
		t.Fatal(err)
	}
	if l := (&Finder{}).login(port); l != nil {
		t.Fatal("login is still in the keychain")
	}
}
