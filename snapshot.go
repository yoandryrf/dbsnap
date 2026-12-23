package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	snapSep   = "__snap__"
	newSuffix = "__dbsnap_new"
	oldSuffix = "__dbsnap_old"
	maxIdent  = 63 // Postgres truncates longer identifiers.
)

var validName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._-]*$`)

// Snapshot describes one saved copy of the project database.
type Snapshot struct {
	Name    string    `json:"name"`
	Created time.Time `json:"created,omitzero"` // Zero when unknown.
	Size    string    `json:"size"`
	Bytes   int64     `json:"bytes"`
}

// Overview describes the project database as it is now.
type Overview struct {
	Database    string `json:"database"`
	Server      string `json:"server"` // host:port
	Version     string `json:"version"`
	Exists      bool   `json:"exists"`
	Size        string `json:"size"`
	Connections int    `json:"connections"` // Open connections that save and restore will close.
	MaxName     int    `json:"maxName"`     // Longest snapshot name allowed.
}

// Store manages the snapshots of one database, each kept as a sibling database.
type Store struct {
	conn *pgx.Conn
	db   string
}

// openStore connects to the server through its "postgres" database, because the
// project database must have no connections while it is copied or renamed. It
// refuses ports that may lead to another machine, such as an SSH tunnel.
func openStore(ctx context.Context, cfg *pgx.ConnConfig) (*Store, error) {
	programs := listeners(ctx)
	for _, h := range append([]*pgconn.FallbackConfig{{Host: cfg.Host, Port: cfg.Port}}, cfg.Fallbacks...) {
		if strings.HasPrefix(h.Host, "/") {
			continue // A Unix socket does not use the port.
		}
		if err := checkPrograms(programs[int(h.Port)]); err != nil {
			return nil, err
		}
	}
	admin := cfg.Copy()
	admin.Database = "postgres"
	conn, err := pgx.ConnectConfig(ctx, admin)
	if err != nil {
		return nil, err
	}
	return &Store{conn: conn, db: cfg.Database}, nil
}

// Close ends the server connection.
func (s *Store) Close(ctx context.Context) error { return s.conn.Close(ctx) }

// Save copies the project database into a new snapshot, closing its connections.
func (s *Store) Save(ctx context.Context, name string) error {
	snap, err := s.snapDB(name)
	if err != nil {
		return err
	}
	if found, err := s.exists(ctx, snap); err != nil {
		return err
	} else if found {
		return fmt.Errorf("snapshot %q already exists; delete it first or use another name", name)
	}
	if err := s.copyDB(ctx, s.db, snap, s.db); err != nil {
		return err
	}
	// Postgres does not record when a database was created.
	_, err = s.conn.Exec(ctx, fmt.Sprintf("COMMENT ON DATABASE %s IS '%s'", quote(snap), time.Now().UTC().Format(time.RFC3339)))
	return err
}

// Restore replaces the project database with a copy of a snapshot, closing its
// connections. The current database is untouched until the copy is complete.
func (s *Store) Restore(ctx context.Context, name string) error {
	snap, err := s.Find(ctx, name)
	if err != nil {
		return err
	}
	fresh, old := s.db+newSuffix, s.db+oldSuffix
	// Leftovers of an interrupted restore.
	for _, db := range []string{fresh, old} {
		if err := s.drop(ctx, db); err != nil {
			return err
		}
	}
	current, err := s.exists(ctx, s.db)
	if err != nil {
		return err
	}
	settings := snap
	if current {
		settings = s.db
	}
	if err := s.copyDB(ctx, snap, fresh, settings); err != nil {
		return err
	}
	err = s.withoutConnections(ctx, s.db, func() error {
		return pgx.BeginFunc(ctx, s.conn, func(tx pgx.Tx) error {
			if current {
				if _, err := tx.Exec(ctx, "ALTER DATABASE "+quote(s.db)+" RENAME TO "+quote(old)); err != nil {
					return err
				}
			}
			_, err := tx.Exec(ctx, "ALTER DATABASE "+quote(fresh)+" RENAME TO "+quote(s.db))
			return err
		})
	})
	if err != nil {
		return errors.Join(err, s.drop(ctx, fresh))
	}
	if err := s.drop(ctx, old); err != nil {
		return fmt.Errorf("restored, but the previous database is still there as %q: %w", old, err)
	}
	return nil
}

// Delete removes a snapshot.
func (s *Store) Delete(ctx context.Context, name string) error {
	snap, err := s.Find(ctx, name)
	if err != nil {
		return err
	}
	return s.drop(ctx, snap)
}

// List returns the snapshots of the project database, oldest first.
func (s *Store) List(ctx context.Context) ([]Snapshot, error) {
	rows, err := s.conn.Query(ctx, `
		SELECT datname, coalesce(shobj_description(oid, 'pg_database'), ''), pg_size_pretty(pg_database_size(oid)), pg_database_size(oid)
		FROM pg_database WHERE starts_with(datname::text, $1)`, s.db+snapSep)
	if err != nil {
		return nil, err
	}
	snaps, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Snapshot, error) {
		var db, comment string
		var snap Snapshot
		err := row.Scan(&db, &comment, &snap.Size, &snap.Bytes)
		snap.Name = strings.TrimPrefix(db, s.db+snapSep)
		snap.Created, _ = time.Parse(time.RFC3339, comment)
		return snap, err
	})
	if err != nil {
		return nil, err
	}
	slices.SortFunc(snaps, func(a, b Snapshot) int { return a.Created.Compare(b.Created) })
	return snaps, nil
}

// Overview reports the state of the project database.
func (s *Store) Overview(ctx context.Context) (Overview, error) {
	cfg := s.conn.Config()
	o := Overview{
		Database: s.db,
		Server:   net.JoinHostPort(cfg.Host, strconv.Itoa(int(cfg.Port))),
		MaxName:  maxIdent - len(s.db+snapSep),
	}
	err := s.conn.QueryRow(ctx, `
		SELECT split_part(current_setting('server_version'), ' ', 1), d.oid IS NOT NULL,
			coalesce(pg_size_pretty(pg_database_size(d.oid)), ''),
			(SELECT count(*) FROM pg_stat_activity WHERE datname = $1)
		FROM (SELECT) AS one LEFT JOIN pg_database d ON d.datname = $1`, s.db).
		Scan(&o.Version, &o.Exists, &o.Size, &o.Connections)
	return o, err
}

// Find returns the database that holds a snapshot, or an error if there is none.
func (s *Store) Find(ctx context.Context, name string) (string, error) {
	snap, err := s.snapDB(name)
	if err != nil {
		return "", err
	}
	found, err := s.exists(ctx, snap)
	if err != nil {
		return "", err
	}
	if !found {
		return "", fmt.Errorf("there is no snapshot %q of %s", name, s.db)
	}
	return snap, nil
}

// snapDB validates a snapshot name and returns its database name.
func (s *Store) snapDB(name string) (string, error) {
	if !validName.MatchString(name) || strings.Contains(name, snapSep) {
		return "", fmt.Errorf("invalid snapshot name %q: use letters, numbers, '.', '_' and '-'", name)
	}
	db := s.db + snapSep + name
	if len(db) > maxIdent {
		return "", fmt.Errorf("snapshot name %q is too long: the limit for %s is %d characters", name, s.db, maxIdent-len(s.db+snapSep))
	}
	return db, nil
}

// exists reports whether the server has a database called db.
func (s *Store) exists(ctx context.Context, db string) (bool, error) {
	var found bool
	err := s.conn.QueryRow(ctx, "SELECT EXISTS (SELECT FROM pg_database WHERE datname = $1)", db).Scan(&found)
	return found, err
}

// copyDB creates dst as a copy of src, with the owner, permissions and settings
// of the database like.
func (s *Store) copyDB(ctx context.Context, src, dst, like string) error {
	var owner string
	err := s.conn.QueryRow(ctx, "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = $1", like).Scan(&owner)
	if errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("database %q does not exist", like)
	}
	if err != nil {
		return err
	}
	err = s.withoutConnections(ctx, src, func() error {
		_, err := s.conn.Exec(ctx, fmt.Sprintf("CREATE DATABASE %s TEMPLATE %s OWNER %s", quote(dst), quote(src), quote(owner)))
		return err
	})
	if err != nil {
		return err
	}
	if err := s.copySettings(ctx, like, dst); err != nil {
		return errors.Join(fmt.Errorf("copying the permissions and settings of %s: %w", like, err), s.drop(ctx, dst))
	}
	return nil
}

// settingsSQL returns the statements that give database $2 what CREATE DATABASE
// does not copy from $1: permissions, settings, connection limit and comment.
// Values may come from a less privileged user, so every one is quoted. Lists are
// quoted element by element, because Postgres stores them as a single text.
// The comment of a snapshot is its date, so it is not copied.
const settingsSQL = `
	WITH d AS (
		SELECT *, pg_get_userbyid(datdba) AS owner, shobj_description(oid, 'pg_database') AS comment
		FROM pg_database WHERE datname = $1
	), setting AS (
		SELECT setrole, split_part(item, '=', 1) AS name, substr(item, strpos(item, '=') + 1) AS value
		FROM d JOIN pg_db_role_setting ON setdatabase = d.oid, unnest(setconfig) AS item
	)
	SELECT sql FROM (
		SELECT 1 AS step, format('REVOKE ALL ON DATABASE %I FROM PUBLIC, %I', $2::text, owner) AS sql
		FROM d WHERE datacl IS NOT NULL
		UNION ALL
		SELECT 2, format('GRANT %s ON DATABASE %I TO %s', privilege_type, $2::text,
			CASE grantee WHEN 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(grantee)) END)
			|| CASE WHEN is_grantable THEN ' WITH GRANT OPTION' ELSE '' END
		FROM d, aclexplode(datacl)
		UNION ALL
		SELECT 2, format('ALTER DATABASE %I CONNECTION LIMIT %s', $2::text, datconnlimit) FROM d WHERE datconnlimit >= 0
		UNION ALL
		SELECT 2, format('COMMENT ON DATABASE %I IS %L', $2::text, comment) FROM d
		WHERE comment IS NOT NULL AND strpos(datname, '__snap__') = 0
		UNION ALL
		SELECT 2, CASE setrole WHEN 0 THEN format('ALTER DATABASE %I', $2::text)
				ELSE format('ALTER ROLE %I IN DATABASE %I', pg_get_userbyid(setrole), $2::text) END
			|| format(' SET %I TO ', name)
			|| CASE WHEN name IN ('search_path', 'temp_tablespaces', 'local_preload_libraries', 'session_preload_libraries')
				THEN coalesce((SELECT string_agg(quote_literal(CASE
						WHEN e[1] LIKE '"%' THEN replace(substr(e[1], 2, length(e[1]) - 2), '""', '"')
						WHEN name LIKE '%libraries' THEN trim(e[1])
						ELSE lower(trim(e[1])) END), ', ' ORDER BY i)
					FROM regexp_matches(value, '"(?:[^"]|"")*"|[^",\s][^,]*', 'g') WITH ORDINALITY AS list(e, i)), '''''')
				ELSE quote_literal(value) END
		FROM setting
	) AS statements ORDER BY step`

// copySettings gives dst the permissions and settings of src.
func (s *Store) copySettings(ctx context.Context, src, dst string) error {
	rows, err := s.conn.Query(ctx, settingsSQL, src, dst)
	if err != nil {
		return err
	}
	statements, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, sql := range statements {
		// Unlike Exec, this protocol rejects more than one statement at a time.
		if _, err := s.conn.PgConn().ExecParams(ctx, sql, nil, nil, nil, nil).Close(); err != nil {
			return err
		}
	}
	return nil
}

// drop deletes a database if it exists, closing its connections.
func (s *Store) drop(ctx context.Context, db string) error {
	return s.withoutConnections(ctx, db, func() error {
		_, err := s.conn.Exec(ctx, "DROP DATABASE IF EXISTS "+quote(db))
		return err
	})
}

// withoutConnections closes every connection to db and runs fn. It retries when
// an app reconnects before fn gets hold of the database.
func (s *Store) withoutConnections(ctx context.Context, db string, fn func() error) error {
	var err error
	for range 3 {
		if _, err := s.conn.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1", db); err != nil {
			return fmt.Errorf("closing connections to %s: %w", db, err)
		}
		err = fn()
		var pgErr *pgconn.PgError
		if !errors.As(err, &pgErr) || pgErr.Code != "55006" { // object_in_use
			return err
		}
	}
	return fmt.Errorf("%w (an app keeps reconnecting; stop it and try again)", err)
}

// quote escapes a Postgres identifier.
func quote(name string) string { return pgx.Identifier{name}.Sanitize() }
