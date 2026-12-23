package main

import (
	"context"
	"sort"

	"github.com/jackc/pgx/v5"
)

// maxChecksumBytes is the largest table whose contents are compared. Bigger
// ones are only counted, to keep the comparison quick.
const maxChecksumBytes = 200 << 20

// TableDiff says how one table differs between a snapshot and the database.
type TableDiff struct {
	Name   string `json:"name"`
	Before *int64 `json:"before"` // Rows in the snapshot; nil when the table is not there.
	Now    *int64 `json:"now"`    // Rows in the database; nil when the table is not there.
	// Status is "same", "changed", "added", "removed" or, for tables too big to
	// compare whose row counts match, "counted".
	Status string `json:"status"`
}

// tableStat summarises the contents of one table.
type tableStat struct {
	rows     int64
	checksum string // Empty when the table was only counted.
}

// Compare reports how each table changed from a snapshot to the current database.
func (s *Store) Compare(ctx context.Context, name string) ([]TableDiff, error) {
	snap, err := s.Find(ctx, name)
	if err != nil {
		return nil, err
	}
	exists, err := s.exists(ctx, s.db)
	if err != nil {
		return nil, err
	}
	var before map[string]tableStat
	var beforeErr error
	done := make(chan struct{})
	go func() {
		defer close(done)
		before, beforeErr = s.tableStats(ctx, snap)
	}()
	var now map[string]tableStat
	if exists {
		now, err = s.tableStats(ctx, s.db)
	}
	<-done
	if beforeErr != nil {
		return nil, beforeErr
	}
	if err != nil {
		return nil, err
	}
	return diffTables(before, now), nil
}

// diffTables pairs two sets of tables, sorted by name.
func diffTables(before, now map[string]tableStat) []TableDiff {
	diffs := []TableDiff{}
	for name, b := range before {
		d := TableDiff{Name: name, Before: &b.rows, Status: "removed"}
		if n, ok := now[name]; ok {
			d.Now = &n.rows
			switch {
			case b.rows != n.rows:
				d.Status = "changed"
			case b.checksum == "" || n.checksum == "":
				d.Status = "counted"
			case b.checksum != n.checksum:
				d.Status = "changed"
			default:
				d.Status = "same"
			}
		}
		diffs = append(diffs, d)
	}
	for name, n := range now {
		if _, ok := before[name]; !ok {
			diffs = append(diffs, TableDiff{Name: name, Now: &n.rows, Status: "added"})
		}
	}
	sort.Slice(diffs, func(i, j int) bool { return diffs[i].Name < diffs[j].Name })
	return diffs
}

// tableStats reads every user table of db. Tables outside "public" are named
// with their schema.
func (s *Store) tableStats(ctx context.Context, db string) (map[string]tableStat, error) {
	cfg := s.conn.Config().Copy()
	cfg.Database = db
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	defer conn.Close(context.WithoutCancel(ctx))

	type table struct {
		Schema, Name string
		Size         int64
	}
	rows, err := conn.Query(ctx, `
		SELECT n.nspname::text, c.relname::text, pg_total_relation_size(c.oid)
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE c.relkind = 'r' AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\_%'`)
	if err != nil {
		return nil, err
	}
	tables, err := pgx.CollectRows(rows, pgx.RowToStructByPos[table])
	if err != nil {
		return nil, err
	}

	stats := make(map[string]tableStat, len(tables))
	for _, t := range tables {
		// Adding up row hashes makes the checksum independent of row order.
		checksum := "''"
		if t.Size <= maxChecksumBytes {
			checksum = "coalesce(sum(hashtextextended(dbsnap_row::text, 0)), 0)::text"
		}
		sql := "SELECT count(*), " + checksum + " FROM ONLY " + pgx.Identifier{t.Schema, t.Name}.Sanitize() + " AS dbsnap_row"
		var stat tableStat
		if err := conn.QueryRow(ctx, sql, pgx.QueryExecModeExec).Scan(&stat.rows, &stat.checksum); err != nil {
			return nil, err
		}
		stats[displayName(t.Schema, t.Name)] = stat
	}
	return stats, nil
}
