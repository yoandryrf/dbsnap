package main

import (
	"context"
	"testing"
)

func TestTables(t *testing.T) {
	p := newProject(t)
	ctx := context.Background()
	c := p.connect()
	p.exec(c, `CREATE SCHEMA other; CREATE TABLE other."Big one" AS SELECT repeat('x', 100) FROM generate_series(1, 5000)`)
	c.Close(ctx)
	s, err := openStore(ctx, p.cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close(ctx)
	tables, err := s.Tables(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(tables) != 2 || tables[0].Name != "other.Big one" || tables[0].Rows != 5000 || tables[0].Approx || tables[1].Name != "t" || tables[1].Rows != 1 {
		t.Fatalf("%+v", tables)
	}
}
