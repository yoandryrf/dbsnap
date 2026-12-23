import { useEffect, useState, type FormEvent } from "react";
import type { DatabaseApi, Overview, Table } from "./api";
import { ConnectionNote, nameProblem } from "./Dialogs";
import { count } from "./format";
import { useT } from "./i18n";
import { Icon } from "./Icon";

const shortList = 8;

/** View of a database without snapshots: the form to save the first one and what it would contain. */
export function FirstSnapshot({ api, current, busy, onSave }: {
  api: DatabaseApi; current: Overview; busy: boolean; onSave: (name: string) => void;
}) {
  const m = useT();
  const [name, setName] = useState("");
  const problem = name ? nameProblem(name, current.maxName, []) : "";
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name && !problem && !busy) onSave(name);
  };
  return (
    <div className="panes">
      <aside className="sidebar" aria-label={m.history}>
        <div className="now">
          <strong>{m.now}</strong>
          <p>{current.size}{current.connections > 0 && <span className="online">{m.connections(current.connections)}</span>}</p>
        </div>
        <p className="upcoming">{name && !problem ? <span className="code">{name}</span> : m.yourFirst}<small>{m.notSaved}</small></p>
      </aside>
      <main className="detail">
        <header>
          <div>
            <h1>{m.first}</h1>
            <p>{m.firstHelp(current.database)}</p>
          </div>
        </header>
        <form className="first" onSubmit={submit}>
          <label htmlFor="name">{m.snapshotName}</label>
          <div>
            <input id="name" className="input code" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={m.ideas[0]}
              value={name} aria-invalid={!!problem} aria-describedby="name-help" onChange={(e) => setName(e.target.value.replace(/\s/g, "-"))} />
            <button className="button primary" disabled={!name || !!problem || busy}><Icon name="save" />{m.saveSnapshot}</button>
          </div>
          <p id="name-help" className={problem ? "help error" : "help"} aria-live="polite">{problem || m.takes(current.size)}</p>
          <p className="ideas">
            {m.try}
            {m.ideas.map((idea) => <button key={idea} type="button" className="button small code" onClick={() => setName(idea)}>{idea}</button>)}
          </p>
          <ConnectionNote connections={current.connections} />
        </form>
        <Contents api={api} />
      </main>
    </div>
  );
}

/** Lists what the snapshot would contain, largest tables first. */
function Contents({ api }: { api: DatabaseApi }) {
  const m = useT();
  const [tables, setTables] = useState<Table[]>();
  const [error, setError] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    api.tables(abort.signal).then(setTables, (err: Error) => abort.signal.aborted || setError(err.message));
    return () => abort.abort();
  }, [api]);

  const rows = tables?.reduce((sum, t) => sum + t.rows, 0) ?? 0;
  const largest = Math.max(1, tables?.[0]?.bytes ?? 1);
  return (
    <section aria-labelledby="contents" aria-busy={!tables && !error}>
      <div className="section-head"><h2 id="contents">{m.contents}</h2></div>
      {error && <p className="banner" role="alert"><Icon name="alert" />{m.readFailed(error)}</p>}
      {!tables && !error && <div className="skeleton" role="status" aria-label={m.reading}>{[62, 38, 51, 44].map((w) => <i key={w} style={{ width: `${w}%` }} />)}</div>}
      {tables && (
        <p className="summary">
          <span><b>{count(tables.length)}</b> {m.tableWord(tables.length)}</span>
          <span><b>{tables.some((t) => t.approx) && `${m.about} `}{count(rows)}</b> {m.rowWord(rows)}</span>
        </p>
      )}
      {tables && tables.length > 0 && (
        <div className="table-wrap contents">
          <table>
            <thead>
              <tr><th scope="col">{all || tables.length <= shortList ? m.table : m.largestTables}</th><th scope="col" className="number">{m.rows}</th><th scope="col" className="number">{m.size}</th><th scope="col" className="bar-cell"><span className="visually-hidden">{m.relativeSize}</span></th></tr>
            </thead>
            <tbody>
              {tables.slice(0, all ? undefined : shortList).map((t) => (
                <tr key={t.name}>
                  <th scope="row" className="code">{t.name}</th>
                  <td className="number">{t.approx && "~"}{count(t.rows)}</td>
                  <td className="number">{t.size}</td>
                  <td className="bar-cell"><span className="share" aria-hidden="true"><i style={{ width: `${Math.max(1, (t.bytes / largest) * 100)}%` }} /></span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {tables.length > shortList && <button className="button small" onClick={() => setAll(!all)}>{all ? m.showLargest : m.showAll(tables.length)}</button>}
        </div>
      )}
    </section>
  );
}
