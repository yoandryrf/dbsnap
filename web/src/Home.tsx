import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, type Database, type Server } from "./api";
import { ago } from "./format";
import { translateError, texts, useT } from "./i18n";
import { Icon } from "./Icon";
import { SearchInput } from "./SearchInput";
import { Stamp } from "./Stamp";
import { load as loadPreference, save as savePreference } from "./storage";

const pinsKey = "pinned";
const showTestsKey = "showTests";

/** Reports whether a name has "test", "e2e" or "template" as a whole word, so "testcases" does not count. */
const isTest = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).some((word) => /^(tests?|testing|e2e|template)$/.test(word));

/** Reads the pinned databases, stored as "server/name". */
function loadPins(): string[] {
  try {
    const pins = JSON.parse(loadPreference(pinsKey) ?? "[]");
    return Array.isArray(pins) ? pins : [];
  } catch {
    return [];
  }
}

/** First view: every database found on this machine, grouped by server. */
export function Home() {
  const m = useT();
  const [servers, setServers] = useState<Server[]>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [pins, setPins] = useState(loadPins);
  const [showTests, setShowTests] = useState(() => loadPreference(showTestsKey) === "true");
  const search = useRef<HTMLInputElement>(null);

  const load = useCallback(() => api.servers().then(
    (found) => { setServers(found); setError(""); },
    (err: Error) => setError(err.message),
  ), []);

  useEffect(() => {
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  useEffect(() => {
    document.title = `${m.databases} – dbsnap`;
  }, [m]);

  useEffect(() => {
    const focusSearch = (e: KeyboardEvent) => {
      if (e.key !== "/" || (e.target as HTMLElement).closest("input")) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const toggle = (pin: string) => {
    const next = pins.includes(pin) ? pins.filter((p) => p !== pin) : [...pins, pin];
    setPins(next);
    savePreference(pinsKey, JSON.stringify(next));
  };

  const needle = query.trim().toLowerCase();
  const isPinned = (server: Server, db: Database) => pins.includes(`${server.id}/${db.name}`);
  // Pinned databases and those with snapshots are in use, so they always show.
  const canHide = (server: Server, db: Database) => isTest(db.name) && db.snapshots === 0 && !isPinned(server, db);
  const tests = servers?.reduce((sum, s) => sum + s.databases.filter((db) => canHide(s, db)).length, 0) ?? 0;
  const rows = (server: Server, pinned: boolean) => server.databases
    .filter((db) => db.name.toLowerCase().includes(needle) && isPinned(server, db) === pinned && (showTests || !canHide(server, db)))
    .map((db) => ({ server, db }));
  const pinned = servers?.flatMap((s) => rows(s, true)) ?? [];
  const table = (list: { server: Server; db: Database }[], label: string, showServer = false) => (
    <Databases label={label} list={list} pins={pins} onToggle={toggle} showServer={showServer} />
  );

  return (
    <main className="home">
      <header className="home-head">
        <div>
          <h1>{m.yourDatabases}</h1>
          <p>{m.homeIntro}</p>
        </div>
      </header>
      <div className="home-tools">
        <SearchInput inputRef={search} label={m.searchDatabases} value={query} onChange={setQuery} />
        {tests > 0 && (
          <label className="switch">
            <input type="checkbox" role="switch" checked={!showTests} onChange={(e) => {
              setShowTests(!e.target.checked);
              savePreference(showTestsKey, String(!e.target.checked));
            }} />
            {m.hideTests(tests)}
          </label>
        )}
      </div>
      {error && <p className="banner" role="alert"><Icon name="alert" />{error}</p>}
      {!servers && !error && <p role="status" className="none">{m.looking}</p>}
      {pinned.length > 0 && (
        <section aria-labelledby="pinned">
          <div className="server-head"><h2 id="pinned">{m.pinned}</h2></div>
          {table(pinned, m.pinnedDatabases, true)}
        </section>
      )}
      {servers?.map((server) => {
        const list = rows(server, false);
        return (
          <section key={server.id} aria-labelledby={`server-${server.id}`}>
            <div className="server-head">
              <h2 id={`server-${server.id}`}>{server.engine} {server.version}</h2>
              <p>{server.address}{server.user && `, ${m.connectedAs(server.user)}`}</p>
              {server.saved && <button className="button small" onClick={() => api.forget(server.id).then(load, (err: Error) => setError(err.message))}>{m.forget}</button>}
            </div>
            {server.state === "blocked" && <p className="banner"><Icon name="alert" />{translateError(server.message ?? "")}.</p>}
            {server.state === "locked" && <Login server={server} onDone={load} />}
            {server.state === "ready" && (list.length > 0
              ? table(list, m.databasesOn(server.address))
              : <p className="none">{needle ? m.noMatchHere(query, !showTests && tests > 0) : server.databases.length ? m.othersHidden : m.noDatabases}</p>)}
          </section>
        );
      })}
      {servers?.length === 0 && (
        <div className="splash">
          <h1>{m.noServer}</h1>
          <p>{m.noServerHelp}</p>
          <button className="button" onClick={load}><Icon name="refresh" />{m.lookAgain}</button>
        </div>
      )}
    </main>
  );
}

/** List of databases. The whole row opens the view of that database. */
function Databases({ label, list, pins, onToggle, showServer }: {
  label: string; list: { server: Server; db: Database }[]; pins: string[]; onToggle: (pin: string) => void; showServer: boolean;
}) {
  const m = useT();
  return (
    <ul className="databases" aria-label={label}>
      {list.map(({ server, db }) => {
        const pin = `${server.id}/${db.name}`;
        const isPinned = pins.includes(pin);
        return (
          <li key={pin} className={db.problem ? "unusable" : undefined}>
            <Stamp name={db.name} />
            <div className="who">
              {db.problem ? <span className="code">{db.name}</span> : <a className="code" href={`#/${server.id}/${encodeURIComponent(db.name)}`}>{db.name}</a>}
              <p>{describe(db)}{showServer && m.onServer(server.address)}</p>
            </div>
            {db.connections > 0 && <span className="online">{m.connected(db.connections)}</span>}
            <span className="weight">{db.size}</span>
            <button className="icon-button pin" aria-pressed={isPinned} aria-label={m.pinName(db.name)} title={isPinned ? m.unpin : m.pin} onClick={() => onToggle(pin)}><Icon name="star" /></button>
          </li>
        );
      })}
    </ul>
  );
}

/** Says in a few words what there is to go back to. */
function describe(db: Database): string {
  const m = texts();
  if (db.problem) return m.unusable(translateError(db.problem));
  if (db.missing) return m.missing(db.snapshots);
  if (db.snapshots === 0) return m.noSnapshots;
  return m.snapshots(db.snapshots) + (db.lastSnapshot ? m.lastOne(ago(db.lastSnapshot).toLowerCase()) : "");
}

/** Asks for the user and password of a server that needs them. */
function Login({ server, onDone }: { server: Server; onDone: () => Promise<void> }) {
  const m = useT();
  const [user, setUser] = useState("postgres");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.login(server.id, user, password);
      await onDone();
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  return (
    <form className="login" onSubmit={submit}>
      <p><Icon name="lock" />{m.needsPassword}</p>
      <label>{m.user}<input className="input" required autoComplete="off" autoCapitalize="off" spellCheck={false} value={user} onChange={(e) => setUser(e.target.value)} /></label>
      <label>{m.password}<input className="input" type="password" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <button className="button strong" disabled={busy}>{busy ? m.connecting : m.connect}</button>
      {error && <p className="help error" role="alert">{error}</p>}
    </form>
  );
}
