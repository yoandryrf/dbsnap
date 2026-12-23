package main

import (
	"context"

	"github.com/jackc/pgx/v5"
)

// Table describes one table of the project database.
type Table struct {
	Name   string `json:"name"`
	Rows   int64  `json:"rows"`
	Approx bool   `json:"approx"` // Rows is the estimate Postgres keeps, for tables too big to count.
	Size   string `json:"size"`
	Bytes  int64  `json:"bytes"`
}

// Tables lists the tables of the project database, largest first.
func (s *Store) Tables(ctx context.Context) ([]Table, error) {
	cfg := s.conn.Config().Copy()
	cfg.Database = s.db
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	defer conn.Close(context.WithoutCancel(ctx))
	rows, err := conn.Query(ctx, `
		SELECT n.nspname::text, c.relname::text, greatest(c.reltuples, 0)::bigint, t.bytes, pg_size_pretty(t.bytes)
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace,
			LATERAL (SELECT pg_total_relation_size(c.oid) AS bytes) t
		WHERE c.relkind = 'r' AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\_%'
		ORDER BY t.bytes DESC, 1, 2`)
	if err != nil {
		return nil, err
	}
	var ids []pgx.Identifier
	tables, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (t Table, err error) {
		var schema, name string
		err = row.Scan(&schema, &name, &t.Rows, &t.Bytes, &t.Size)
		ids = append(ids, pgx.Identifier{schema, name})
		t.Name, t.Approx = displayName(schema, name), t.Bytes > maxChecksumBytes
		return t, err
	})
	if err != nil {
		return nil, err
	}
	for i := range tables {
		if tables[i].Approx {
			continue
		}
		if err := conn.QueryRow(ctx, "SELECT count(*) FROM ONLY "+ids[i].Sanitize(), pgx.QueryExecModeExec).Scan(&tables[i].Rows); err != nil {
			return nil, err
		}
	}
	return tables, nil
}

// displayName returns a table's name, with its schema unless it is "public".
func displayName(schema, name string) string {
	if schema == "public" {
		return name
	}
	return schema + "." + name
}
