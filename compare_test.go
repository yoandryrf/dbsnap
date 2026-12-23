package main

import (
	"context"
	"testing"
)

func TestCompare(t *testing.T) {
	p := newProject(t)
	ctx := context.Background()
	c := p.connect()
	p.exec(c, "CREATE TABLE same (id int, dbsnap_row_x text); INSERT INTO same VALUES (1, 'a'), (2, 'b')")
	p.exec(c, "CREATE TABLE gone (id int)")
	p.exec(c, "CREATE SCHEMA other; CREATE TABLE other.grows (id int)")
	c.Close(ctx)
	p.mustRun("", "save", "a")

	c = p.connect()
	p.exec(c, "UPDATE t SET v = 'edited'") // Same row count, different contents.
	p.exec(c, "UPDATE same SET id = id")   // Rewrites rows without changing them.
	p.exec(c, "DROP TABLE gone")
	p.exec(c, "INSERT INTO other.grows VALUES (1), (2)")
	p.exec(c, `CREATE TABLE "New one" (id int)`)
	c.Close(ctx)

	s, err := openStore(ctx, p.cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close(ctx)
	diffs, err := s.Compare(ctx, "a")
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{"t": "changed", "same": "same", "gone": "removed", "other.grows": "changed", "New one": "added"}
	if len(diffs) != len(want) {
		t.Fatalf("got %d tables: %+v", len(diffs), diffs)
	}
	for _, d := range diffs {
		if d.Status != want[d.Name] {
			t.Errorf("%s = %s, want %s", d.Name, d.Status, want[d.Name])
		}
		if d.Name == "other.grows" && (*d.Before != 0 || *d.Now != 2) {
			t.Errorf("rows = %d, %d", *d.Before, *d.Now)
		}
	}
}

func TestDiffTablesDoesNotCallUncheckedTablesSame(t *testing.T) {
	big := map[string]tableStat{"big": {rows: 5}}
	if got := diffTables(big, big)[0].Status; got != "counted" {
		t.Fatalf("status = %s", got)
	}
}

func TestOverview(t *testing.T) {
	p := newProject(t)
	ctx := context.Background()
	c := p.connect()
	defer c.Close(ctx)
	s, err := openStore(ctx, p.cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close(ctx)
	o, err := s.Overview(ctx)
	if err != nil || !o.Exists || o.Connections != 1 || o.Size == "" || o.Version == "" {
		t.Fatalf("%+v %v", o, err)
	}
	c.Close(ctx)
	p.dropAll()
	if o, err = s.Overview(ctx); err != nil || o.Exists {
		t.Fatalf("after drop: %+v %v", o, err)
	}
}
