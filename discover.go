package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os/exec"
	"os/user"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/zalando/go-keyring"
)

const keyringService = "dbsnap"

// usualPorts are checked even when the program behind them is not Postgres
// itself, as happens with containers. 54322 is the Supabase CLI.
var usualPorts = []int{5432, 5433, 5434, 5435, 5436, 5437, 5438, 5439, 54322}

// localPrograms may listen on a database port without leading to another
// machine: Postgres itself and the tools that run containers on this one.
var localPrograms = regexp.MustCompile(`(?i)^(postgres|postmaster|com\.docker|docker|orbstack|colima|lima|podman|gvproxy|vpnkit|rancher)`)

// Server is one database server found on this machine.
type Server struct {
	ID        string     `json:"id"` // Its port.
	Engine    string     `json:"engine"`
	Address   string     `json:"address"`
	State     string     `json:"state"` // "ready", "locked" (needs a password) or "blocked".
	Message   string     `json:"message,omitempty"`
	Version   string     `json:"version,omitempty"`
	User      string     `json:"user,omitempty"`
	Saved     bool       `json:"saved"` // Connected with a password given in the page.
	Databases []Database `json:"databases"`
}

// Database is one database of a server, with its snapshots already counted.
type Database struct {
	Name        string `json:"name"`
	Size        string `json:"size"`
	Bytes       int64  `json:"bytes"`
	Connections int    `json:"connections"`
	Snapshots   int    `json:"snapshots"`
	// LastSnapshot is when the newest snapshot was saved; zero when unknown.
	LastSnapshot time.Time `json:"lastSnapshot,omitzero"`
	Missing      bool      `json:"missing"`           // Only its snapshots are left.
	Problem      string    `json:"problem,omitempty"` // Why it cannot be used.
}

// login is a user and password typed in the page.
type login struct {
	User     string `json:"user"`
	Password string `json:"password"`
}

// Finder locates the local servers and remembers how to connect to them.
type Finder struct {
	mu     sync.Mutex
	logins map[string]*login // Nil entries mean there is nothing in the keychain.
}

// blockedError explains why a port must not be used.
type blockedError struct{ program string }

func (e blockedError) Error() string {
	return fmt.Sprintf("%s is listening on this port and may lead to another machine, so dbsnap will not touch it", e.program)
}

// checkPrograms rejects a port if any program listening on it may lead to
// another machine.
func checkPrograms(programs []string) error {
	for _, p := range programs {
		if !localPrograms.MatchString(p) {
			return blockedError{p}
		}
	}
	return nil
}

// Servers finds every Postgres server on this machine and lists its databases.
func (f *Finder) Servers(ctx context.Context) []Server {
	programs := listeners(ctx)
	ports := slices.Clone(usualPorts)
	for port, names := range programs {
		if slices.ContainsFunc(names, func(n string) bool { return strings.HasPrefix(n, "postgres") }) {
			ports = append(ports, port)
		}
	}
	for _, dir := range socketDirs {
		sockets, _ := filepath.Glob(filepath.Join(dir, ".s.PGSQL.*"))
		for _, s := range sockets {
			if port, err := strconv.Atoi(strings.TrimPrefix(filepath.Ext(s), ".")); err == nil {
				ports = append(ports, port)
			}
		}
	}
	slices.Sort(ports)
	ports = slices.Compact(ports)

	found := make([]*Server, len(ports))
	var wg sync.WaitGroup
	for i, port := range ports {
		wg.Go(func() { found[i] = f.inspect(ctx, port, programs[port]) })
	}
	wg.Wait()
	servers := []Server{}
	for _, s := range found {
		if s != nil {
			servers = append(servers, *s)
		}
	}
	return servers
}

// inspect describes the server on a port, or returns nil if there is none.
func (f *Finder) inspect(ctx context.Context, port int, programs []string) *Server {
	host := hostFor(port)
	if host == "" {
		return nil
	}
	s := &Server{ID: strconv.Itoa(port), Engine: "PostgreSQL", Address: "localhost:" + strconv.Itoa(port), Databases: []Database{}}
	conn, saved, err := f.dial(ctx, host, port, programs)
	var blocked blockedError
	var pgErr *pgconn.PgError
	switch {
	case errors.As(err, &blocked):
		s.State, s.Message = "blocked", err.Error()
		return s
	case errors.As(err, &pgErr):
		s.State, s.Message = "locked", pgErr.Message
		return s
	case err != nil:
		return nil // Something else is using the port.
	}
	defer conn.Close(ctx)
	s.State, s.User, s.Saved = "ready", conn.Config().User, saved
	s.Version, _, _ = strings.Cut(conn.PgConn().ParameterStatus("server_version"), " ")
	if s.Databases, err = listDatabases(ctx, conn); err != nil {
		s.State, s.Message, s.Databases = "blocked", err.Error(), []Database{}
	}
	return s
}

// Open connects to one database of the server on a port. It checks again who
// is listening, because that may have changed since the servers were listed.
func (f *Finder) Open(ctx context.Context, id, db string) (*Store, error) {
	if err := checkDatabase(db); err != nil {
		return nil, err
	}
	port, err := strconv.Atoi(id)
	if err != nil {
		return nil, fmt.Errorf("invalid server %q", id)
	}
	host := hostFor(port)
	if host == "" {
		return nil, fmt.Errorf("no database server is answering on port %d", port)
	}
	conn, _, err := f.dial(ctx, host, port, listeners(ctx)[port])
	if err != nil {
		return nil, err
	}
	return &Store{conn: conn, db: db}, nil
}

// dial connects to a server's "postgres" database with the saved login or, if
// there is none, as the current user and then as "postgres".
func (f *Finder) dial(ctx context.Context, host string, port int, programs []string) (conn *pgx.Conn, saved bool, err error) {
	if err := checkPrograms(programs); err != nil {
		return nil, false, err
	}
	if l := f.login(port); l != nil {
		conn, err = connect(ctx, host, port, l.User, l.Password)
		return conn, true, err
	}
	users := []string{"postgres"}
	if u, err := user.Current(); err == nil && u.Username != "postgres" {
		users = []string{u.Username, "postgres"}
	}
	for _, u := range users {
		if conn, err = connect(ctx, host, port, u, ""); err == nil {
			return conn, false, nil
		}
	}
	return nil, false, err
}

// connect opens a connection. Without a password, pgx still tries PGPASSWORD
// and ~/.pgpass.
func connect(ctx context.Context, host string, port int, username, password string) (*pgx.Conn, error) {
	escape := strings.NewReplacer(`\`, `\\`, `'`, `\'`)
	cfg, err := pgx.ParseConfig(fmt.Sprintf("host='%s' port=%d user='%s' dbname=postgres sslmode=prefer connect_timeout=3",
		escape.Replace(host), port, escape.Replace(username)))
	if err != nil {
		return nil, err
	}
	if password != "" {
		cfg.Password = password
	}
	return pgx.ConnectConfig(ctx, cfg)
}

// Login checks a user and password against the server on a port and remembers
// them. It reports whether they were also saved in the system keychain.
func (f *Finder) Login(ctx context.Context, id string, l login) (saved bool, err error) {
	port, err := strconv.Atoi(id)
	if err != nil {
		return false, fmt.Errorf("invalid server %q", id)
	}
	if err := checkPrograms(listeners(ctx)[port]); err != nil {
		return false, err
	}
	host := hostFor(port)
	if host == "" {
		return false, fmt.Errorf("no database server is answering on port %d", port)
	}
	conn, err := connect(ctx, host, port, l.User, l.Password)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			return false, errors.New(pgErr.Message)
		}
		return false, err
	}
	conn.Close(ctx)
	secret, err := json.Marshal(l)
	if err != nil {
		return false, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.remember(id, &l)
	return keyring.Set(keyringService, id, string(secret)) == nil, nil
}

// Forget removes the saved login of a server.
func (f *Finder) Forget(id string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.remember(id, nil)
	if err := keyring.Delete(keyringService, id); err != nil && !errors.Is(err, keyring.ErrNotFound) {
		return err
	}
	return nil
}

// login returns the saved login of a server, or nil.
func (f *Finder) login(port int) *login {
	id := strconv.Itoa(port)
	f.mu.Lock()
	defer f.mu.Unlock()
	if l, ok := f.logins[id]; ok {
		return l
	}
	var l *login
	if secret, err := keyring.Get(keyringService, id); err == nil {
		l = &login{}
		if json.Unmarshal([]byte(secret), l) != nil {
			l = nil
		}
	}
	f.remember(id, l)
	return l
}

// remember keeps a login in memory. The caller holds f.mu.
func (f *Finder) remember(id string, l *login) {
	if f.logins == nil {
		f.logins = map[string]*login{}
	}
	f.logins[id] = l
}

// listDatabases returns the user databases of a server, sorted by name.
// Snapshots are counted under the database they belong to.
func listDatabases(ctx context.Context, conn *pgx.Conn) ([]Database, error) {
	rows, err := conn.Query(ctx, `
		SELECT d.datname::text, coalesce(s.bytes, 0), coalesce(pg_size_pretty(s.bytes), ''),
			(SELECT count(*) FROM pg_stat_activity a WHERE a.datid = d.oid),
			coalesce(shobj_description(d.oid, 'pg_database'), '')
		FROM pg_database d,
			LATERAL (SELECT CASE WHEN has_database_privilege(d.oid, 'CONNECT') THEN pg_database_size(d.oid) END AS bytes) s
		WHERE NOT d.datistemplate AND d.datallowconn AND d.datname <> 'postgres'`)
	if err != nil {
		return nil, err
	}
	all, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (d Database, err error) {
		var comment string
		err = row.Scan(&d.Name, &d.Bytes, &d.Size, &d.Connections, &comment)
		if strings.Contains(d.Name, snapSep) {
			d.LastSnapshot, _ = time.Parse(time.RFC3339, comment)
		}
		return d, err
	})
	if err != nil {
		return nil, err
	}
	return groupSnapshots(all), nil
}

// groupSnapshots folds snapshot databases, which carry their own date in
// LastSnapshot, into the ones they were taken from.
func groupSnapshots(all []Database) []Database {
	dbs := []Database{}
	snapshots := map[string]int{}
	last := map[string]time.Time{}
	for _, d := range all {
		if origin, _, isSnap := strings.Cut(d.Name, snapSep); isSnap {
			snapshots[origin]++
			if d.LastSnapshot.After(last[origin]) {
				last[origin] = d.LastSnapshot
			}
		} else if !strings.HasSuffix(d.Name, newSuffix) && !strings.HasSuffix(d.Name, oldSuffix) {
			if err := checkDatabase(d.Name); err != nil {
				d.Problem = err.Error()
			}
			dbs = append(dbs, d)
		}
	}
	for i := range dbs {
		dbs[i].Snapshots, dbs[i].LastSnapshot = snapshots[dbs[i].Name], last[dbs[i].Name]
		delete(snapshots, dbs[i].Name)
	}
	for origin, n := range snapshots {
		dbs = append(dbs, Database{Name: origin, Snapshots: n, LastSnapshot: last[origin], Missing: true})
	}
	slices.SortFunc(dbs, func(a, b Database) int { return strings.Compare(a.Name, b.Name) })
	return dbs
}

// socketDirs are where Postgres usually puts its Unix sockets.
var socketDirs = []string{"/tmp", "/var/run/postgresql"}

// hostFor returns how to reach a local port: over TCP or, failing that,
// through a Unix socket. It returns "" when nothing answers.
func hostFor(port int) string {
	p := strconv.Itoa(port)
	for _, host := range []string{"127.0.0.1", "::1"} {
		if conn, err := net.DialTimeout("tcp", net.JoinHostPort(host, p), time.Second); err == nil {
			conn.Close()
			return host
		}
	}
	for _, dir := range socketDirs {
		if conn, err := net.DialTimeout("unix", filepath.Join(dir, ".s.PGSQL."+p), time.Second); err == nil {
			conn.Close()
			return dir
		}
	}
	return ""
}

// listeners returns the names of the programs listening on each TCP port. Only
// programs of the current user are visible, which includes any tunnel they
// opened. It returns nothing where lsof is not available.
func listeners(ctx context.Context) map[int][]string {
	// lsof exits with an error when it cannot see everything; use what it prints.
	out, _ := exec.CommandContext(ctx, "lsof", "-nP", "-iTCP", "-sTCP:LISTEN", "-Fpn").Output()
	pids := map[int][]string{}
	pid := ""
	for line := range strings.Lines(string(out)) {
		line = strings.TrimSpace(line)
		switch {
		case strings.HasPrefix(line, "p"):
			pid = line[1:]
		case strings.HasPrefix(line, "n"):
			if port, err := strconv.Atoi(line[strings.LastIndex(line, ":")+1:]); err == nil && !slices.Contains(pids[port], pid) {
				pids[port] = append(pids[port], pid)
			}
		}
	}
	names := map[string]string{}
	programs := map[int][]string{}
	for port, list := range pids {
		for _, pid := range list {
			if _, ok := names[pid]; !ok {
				names[pid] = programName(ctx, pid)
			}
			programs[port] = append(programs[port], names[pid])
		}
	}
	return programs
}

// programName returns the executable name of a process.
func programName(ctx context.Context, pid string) string {
	title, _ := exec.CommandContext(ctx, "ps", "-o", "comm=", "-p", pid).Output()
	command, _ := exec.CommandContext(ctx, "ps", "-o", "command=", "-p", pid).Output()
	return nameFromTitle(string(title), string(command))
}

// nameFromTitle extracts a program's name from what ps says about it. The ssh
// that Colima and Lima use to publish container ports is reported as "lima",
// since it stays on this machine.
func nameFromTitle(title, command string) string {
	// Postgres and ssh rewrite their title, as in "postgres: checkpointer" or
	// "ssh: /path/to/socket [mux]".
	title, _, _ = strings.Cut(strings.TrimSpace(title), ": ")
	name := filepath.Base(title)
	if name == "ssh" && (strings.Contains(command, "/.colima/") || strings.Contains(command, "/.lima/")) {
		return "lima"
	}
	return name
}
