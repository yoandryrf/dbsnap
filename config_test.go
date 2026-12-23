package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestParseURL(t *testing.T) {
	t.Setenv("PGHOST", "")
	cases := []struct{ url, wantErr string }{
		{"postgres://localhost:5432/app", ""},
		{"postgresql://u:p@127.0.0.1/app", ""},
		{"postgres://[::1]/app", ""},
		{"postgres:///app?host=/tmp", ""},
		{"postgres://db.example.com/app", "not local"},
		{"postgres://192.168.1.5/app", "not local"},
		{"postgres://localhost.example.com/app", "not local"},
		{"postgres://localhost,db.example.com/app", "not local"},
		{"postgres://localhost/app?host=db.example.com", "not local"},
		{"postgres://localhost/postgres", "system database"},
		{"postgres://localhost/app__snap__x", "snapshot"},
		{"postgres://localhost/" + strings.Repeat("a", 60), "too long"},
		{"mysql://localhost/app", "postgres://"},
	}
	for _, c := range cases {
		_, err := parseURL(c.url)
		if c.wantErr == "" && err != nil {
			t.Errorf("%s: %v", c.url, err)
		}
		if c.wantErr != "" && (err == nil || !strings.Contains(err.Error(), c.wantErr)) {
			t.Errorf("%s: got %v, want error with %q", c.url, err, c.wantErr)
		}
	}
}

func TestParseURLRejectsRemotePGHOST(t *testing.T) {
	t.Setenv("PGHOST", "db.example.com")
	if _, err := parseURL("postgres:///app"); err == nil {
		t.Fatal("a remote PGHOST was accepted")
	}
}

func TestLoadConfigSearchesParents(t *testing.T) {
	root := t.TempDir()
	sub := filepath.Join(root, "a", "b")
	if err := os.MkdirAll(sub, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, configName), []byte("url: postgres://localhost/app\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg, err := loadConfig(sub)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Database != "app" {
		t.Fatalf("database = %q", cfg.Database)
	}
}
