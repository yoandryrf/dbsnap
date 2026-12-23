package main

import (
	"bytes"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
)

const testDB = "dbsnap-Test" // Needs quoting on purpose.

// project is a throwaway database plus a folder whose config points at it.
type project struct {
	t     *testing.T
	dir   string
	cfg   *pgx.ConnConfig
	admin *pgx.Conn
}

// newProject creates the test database on the server at DBSNAP_TEST_URL, with
// table t holding the value "original".
func newProject(t *testing.T) *project {
	t.Helper()
	url := os.Getenv("DBSNAP_TEST_URL")
	if url == "" {
		t.Skip("set DBSNAP_TEST_URL to a disposable local Postgres server to run this test")
	}
	ctx := context.Background()
	admin, err := pgx.Connect(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	cfg := admin.Config().Copy()
	cfg.Database = testDB
	p := &project{t: t, dir: t.TempDir(), cfg: cfg, admin: admin}
	p.dropAll()
	t.Cleanup(func() { p.dropAll(); admin.Close(ctx) })
	p.exec(admin, "CREATE DATABASE "+quote(testDB))
	c := p.connect()
	p.exec(c, "CREATE TABLE t (v text)")
	p.exec(c, "INSERT INTO t VALUES ('original')")
	c.Close(ctx)

	u := fmt.Sprintf("url: postgres://%s:%s@%s:%d/%s\n", cfg.User, cfg.Password, cfg.Host, cfg.Port, testDB)
	if err := os.WriteFile(filepath.Join(p.dir, configName), []byte(u), 0o600); err != nil {
		t.Fatal(err)
	}
	return p
}

// databases lists every database that belongs to the test.
func (p *project) databases() []string {
	rows, _ := p.admin.Query(context.Background(), "SELECT datname::text FROM pg_database WHERE starts_with(datname::text, $1) ORDER BY 1", testDB)
	names, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		p.t.Fatal(err)
	}
	return names
}

// dropAll removes every database that belongs to the test.
func (p *project) dropAll() {
	for _, db := range p.databases() {
		p.exec(p.admin, "DROP DATABASE "+quote(db)+" WITH (FORCE)")
	}
}

// connect opens a connection to the test database.
func (p *project) connect() *pgx.Conn {
	p.t.Helper()
	c, err := pgx.ConnectConfig(context.Background(), p.cfg)
	if err != nil {
		p.t.Fatal(err)
	}
	return c
}

// exec runs one statement and fails the test on error.
func (p *project) exec(c *pgx.Conn, sql string) {
	p.t.Helper()
	if _, err := c.Exec(context.Background(), sql); err != nil {
		p.t.Fatalf("%s: %v", sql, err)
	}
}

// value reads the single value of table t.
func (p *project) value() string {
	p.t.Helper()
	c := p.connect()
	defer c.Close(context.Background())
	var v string
	if err := c.QueryRow(context.Background(), "SELECT v FROM t").Scan(&v); err != nil {
		p.t.Fatal(err)
	}
	return v
}

// change sets the value of table t.
func (p *project) change(v string) {
	p.t.Helper()
	c := p.connect()
	defer c.Close(context.Background())
	p.exec(c, "UPDATE t SET v = '"+v+"'")
}

// run executes dbsnap in the project folder with stdin as the user's answers.
func (p *project) run(stdin string, args ...string) (string, error) {
	var out bytes.Buffer
	err := run(context.Background(), p.dir, args, strings.NewReader(stdin), &out)
	return out.String(), err
}

// mustRun is run for commands that have to succeed.
func (p *project) mustRun(stdin string, args ...string) string {
	p.t.Helper()
	out, err := p.run(stdin, args...)
	if err != nil {
		p.t.Fatalf("dbsnap %v: %v", args, err)
	}
	return out
}

func TestSaveRestoreRepeatedly(t *testing.T) {
	p := newProject(t)
	p.mustRun("", "save", "before")
	for range 2 {
		p.change("changed")
		p.mustRun("y\n", "restore", "before")
		if v := p.value(); v != "original" {
			t.Fatalf("value = %q", v)
		}
	}
	if got := p.databases(); len(got) != 2 {
		t.Fatalf("leftover databases: %v", got)
	}
}

func TestOpenConnectionsAreClosed(t *testing.T) {
	p := newProject(t)
	defer p.connect().Close(context.Background())
	p.mustRun("", "save", "a")
	defer p.connect().Close(context.Background())
	p.mustRun("", "restore", "a", "-y")
}

func TestConfirmationIsRequired(t *testing.T) {
	p := newProject(t)
	p.mustRun("", "save", "a")
	p.change("changed")
	for _, answer := range []string{"", "\n", "n\n"} {
		for _, cmd := range []string{"restore", "delete"} {
			if _, err := p.run(answer, cmd, "a"); err == nil {
				t.Fatalf("%s went ahead with answer %q", cmd, answer)
			}
		}
	}
	if v := p.value(); v != "changed" {
		t.Fatalf("value = %q", v)
	}
	if out := p.mustRun("", "list"); !strings.Contains(out, "a ") {
		t.Fatalf("snapshot is gone: %s", out)
	}
}

func TestListAndDelete(t *testing.T) {
	p := newProject(t)
	if out := p.mustRun("", "list"); !strings.Contains(out, "No snapshots") {
		t.Fatal(out)
	}
	p.mustRun("", "save", "one")
	p.mustRun("", "save", "two")
	p.mustRun("y\n", "delete", "one")
	out := p.mustRun("", "list")
	if strings.Contains(out, "one") || !strings.Contains(out, "two") || strings.Contains(out, " - ") {
		t.Fatal(out)
	}
}

func TestErrorsLeaveDataAlone(t *testing.T) {
	p := newProject(t)
	p.mustRun("", "save", "a")
	for _, args := range [][]string{
		{"save", "a"}, {"save", "bad name"}, {"save", `x"y`}, {"save", strings.Repeat("n", 60)},
		{"save"}, {"restore", "missing", "-y"}, {"delete", "missing", "-y"}, {"list", "x"}, {"nope"}, {"save", "b", "--wat"},
	} {
		if _, err := p.run("", args...); err == nil {
			t.Errorf("dbsnap %v succeeded", args)
		}
	}
	if got := p.databases(); len(got) != 2 || p.value() != "original" {
		t.Fatalf("databases = %v", got)
	}
}

func TestRestoreAfterDatabaseWasDropped(t *testing.T) {
	p := newProject(t)
	p.mustRun("", "save", "a")
	p.exec(p.admin, "DROP DATABASE "+quote(testDB))
	p.mustRun("", "restore", "a", "-y")
	if v := p.value(); v != "original" {
		t.Fatalf("value = %q", v)
	}
}

func TestRestoreCleansInterruptedRestore(t *testing.T) {
	p := newProject(t)
	p.mustRun("", "save", "a")
	p.exec(p.admin, "CREATE DATABASE "+quote(testDB+newSuffix))
	p.exec(p.admin, "CREATE DATABASE "+quote(testDB+oldSuffix))
	p.mustRun("", "restore", "a", "-y")
	if got := p.databases(); len(got) != 2 {
		t.Fatalf("leftover databases: %v", got)
	}
}

func TestOwnerIsKept(t *testing.T) {
	p := newProject(t)
	p.exec(p.admin, "DROP ROLE IF EXISTS dbsnap_owner")
	p.exec(p.admin, "CREATE ROLE dbsnap_owner")
	t.Cleanup(func() { p.dropAll(); p.exec(p.admin, "DROP ROLE dbsnap_owner") })
	p.exec(p.admin, "ALTER DATABASE "+quote(testDB)+" OWNER TO dbsnap_owner")
	p.mustRun("", "save", "a")
	p.mustRun("", "restore", "a", "-y")
	var owner string
	if err := p.admin.QueryRow(context.Background(), "SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = $1", testDB).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if owner != "dbsnap_owner" {
		t.Fatalf("owner = %q", owner)
	}
}

// databaseState describes the permissions, settings, limit and comment of the test database.
func (p *project) databaseState() string {
	p.t.Helper()
	var state string
	if err := p.admin.QueryRow(context.Background(), `
		SELECT concat_ws(E'\n', 'limit ' || datconnlimit, 'comment ' || shobj_description(oid, 'pg_database'),
			'acl ' || (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(datacl) a)::text,
			(SELECT string_agg(setrole::regrole || ' ' || setconfig::text, E'\n' ORDER BY setrole) FROM pg_db_role_setting WHERE setdatabase = oid))
		FROM pg_database WHERE datname = $1`, testDB).Scan(&state); err != nil {
		p.t.Fatal(err)
	}
	return state
}

func TestDatabaseSettingsAreKept(t *testing.T) {
	p := newProject(t)
	p.exec(p.admin, "DROP ROLE IF EXISTS \"dbsnap-App\"")
	p.exec(p.admin, "CREATE ROLE \"dbsnap-App\"")
	t.Cleanup(func() { p.dropAll(); p.exec(p.admin, "DROP ROLE \"dbsnap-App\"") })
	db := quote(testDB)
	p.mustRun("", "save", "a")
	for _, sql := range []string{
		"REVOKE ALL ON DATABASE " + db + " FROM PUBLIC",
		"GRANT CONNECT ON DATABASE " + db + " TO \"dbsnap-App\"",
		"GRANT CREATE ON DATABASE " + db + " TO \"dbsnap-App\" WITH GRANT OPTION",
		"ALTER DATABASE " + db + " CONNECTION LIMIT 7",
		"ALTER DATABASE " + db + " SET timezone TO 'America/Havana'",
		"ALTER DATABASE " + db + " SET search_path TO \"$user\", \"My schema\", '', public",
		"ALTER DATABASE " + db + ` SET my.setting TO 'it''s a=b \ c'`,
		"ALTER ROLE \"dbsnap-App\" IN DATABASE " + db + " SET search_path TO ''",
		"COMMENT ON DATABASE " + db + " IS 'it''s mine'",
	} {
		p.exec(p.admin, sql)
	}
	want := p.databaseState()
	p.mustRun("", "restore", "a", "-y")
	if got := p.databaseState(); got != want {
		t.Fatalf("got:\n%s\nwant:\n%s", got, want)
	}
	if v := p.value(); v != "original" {
		t.Fatalf("value = %q", v)
	}
}

// role creates an unprivileged role that is dropped when the test ends.
func (p *project) role(name string) {
	p.t.Helper()
	p.exec(p.admin, "DROP ROLE IF EXISTS "+name)
	p.exec(p.admin, "CREATE ROLE "+name)
	p.t.Cleanup(func() { p.dropAll(); p.exec(p.admin, "DROP ROLE "+name) })
}

// ask runs a query that returns one boolean.
func (p *project) ask(sql string) bool {
	p.t.Helper()
	var yes bool
	if err := p.admin.QueryRow(context.Background(), sql).Scan(&yes); err != nil {
		p.t.Fatal(err)
	}
	return yes
}

func TestSettingsCannotRunSQL(t *testing.T) {
	p := newProject(t)
	p.role("dbsnap_owner")
	c := p.connect()
	p.exec(c, "SELECT set_config('search_path', 'Public;alter/**/role/**/dbsnap_owner/**/superuser, \"a\"\"b\"', false)")
	p.exec(c, "ALTER DATABASE "+quote(testDB)+" SET search_path FROM CURRENT")
	c.Close(context.Background())
	p.mustRun("", "save", "a")
	p.mustRun("", "restore", "a", "-y")
	if p.ask("SELECT rolsuper FROM pg_roles WHERE rolname = 'dbsnap_owner'") {
		t.Fatal("a database setting ran as SQL")
	}
}

func TestSnapshotsKeepPermissions(t *testing.T) {
	p := newProject(t)
	p.role("dbsnap_other")
	p.exec(p.admin, "REVOKE ALL ON DATABASE "+quote(testDB)+" FROM PUBLIC")
	p.mustRun("", "save", "a")
	if p.ask("SELECT has_database_privilege('dbsnap_other', '" + testDB + snapSep + "a', 'CONNECT')") {
		t.Fatal("the snapshot is open to everyone")
	}
	p.exec(p.admin, "DROP DATABASE "+quote(testDB))
	p.mustRun("", "restore", "a", "-y")
	if p.ask("SELECT has_database_privilege('dbsnap_other', '" + testDB + "', 'CONNECT')") {
		t.Fatal("the restored database is open to everyone")
	}
	if p.ask("SELECT shobj_description(oid, 'pg_database') IS NOT NULL FROM pg_database WHERE datname = '" + testDB + "'") {
		t.Fatal("the restored database has the snapshot's date as its comment")
	}
}
