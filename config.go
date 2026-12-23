package main

import (
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5"
	"gopkg.in/yaml.v3"
)

const configName = ".dbsnap.yaml"

// loadConfig finds .dbsnap.yaml in dir or its nearest parent and returns the
// validated connection settings for the project database.
func loadConfig(dir string) (*pgx.ConnConfig, error) {
	for {
		path := filepath.Join(dir, configName)
		data, err := os.ReadFile(path)
		if err == nil {
			var file struct {
				URL string `yaml:"url"`
			}
			if err := yaml.Unmarshal(data, &file); err != nil {
				return nil, fmt.Errorf("%s: %w", path, err)
			}
			if file.URL == "" {
				return nil, fmt.Errorf("%s: url is missing", path)
			}
			cfg, err := parseURL(file.URL)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", path, err)
			}
			return cfg, nil
		}
		if !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return nil, fmt.Errorf("no %s here or in any parent folder; create one with:\n  url: postgres://localhost:5432/my_app", configName)
		}
		dir = parent
	}
}

// parseURL parses a Postgres URL and rejects any that could reach another
// machine or that names a database dbsnap cannot use.
func parseURL(url string) (*pgx.ConnConfig, error) {
	if !strings.HasPrefix(url, "postgres://") && !strings.HasPrefix(url, "postgresql://") {
		return nil, errors.New("url must start with postgres://")
	}
	cfg, err := pgx.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	hosts := []string{cfg.Host}
	for _, f := range cfg.Fallbacks {
		hosts = append(hosts, f.Host)
	}
	for _, h := range hosts {
		if !isLocal(h) {
			return nil, fmt.Errorf("host %q is not local; dbsnap only works with databases on this machine", h)
		}
	}
	if err := checkDatabase(cfg.Database); err != nil {
		return nil, err
	}
	return cfg, nil
}

// checkDatabase rejects databases that dbsnap cannot snapshot.
func checkDatabase(db string) error {
	switch {
	case db == "":
		return errors.New("the database name is missing")
	case db == "postgres" || db == "template0" || db == "template1":
		return fmt.Errorf("%q is a Postgres system database and cannot be used", db)
	case strings.Contains(db, snapSep):
		return fmt.Errorf("%q is itself a snapshot", db)
	case len(db)+len(newSuffix) > maxIdent:
		return errors.New("the database name is too long to add snapshots to it")
	}
	return nil
}

// isLocal reports whether host is this machine: localhost, a loopback address
// or a Unix socket folder.
func isLocal(host string) bool {
	if host == "localhost" || strings.HasPrefix(host, "/") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
