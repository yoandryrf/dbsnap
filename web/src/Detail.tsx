import { useEffect, useMemo, useState } from "react";
import type { DatabaseApi, Overview, Snapshot, TableDiff } from "./api";
import { ago, count, dateTime } from "./format";
import { useT } from "./i18n";
import { Icon } from "./Icon";
import { SearchInput } from "./SearchInput";

type Comparison = { state: "loading" } | { state: "failed"; error: string } | { state: "ready"; tables: TableDiff[] };

/** One snapshot: its facts, its actions and how the database differs from it. */
export function Detail({ api, snapshot, current, version, busy, onRestore, onDelete }: {
  api: DatabaseApi; snapshot: Snapshot; current: Overview; version: number; busy: boolean; onRestore: () => void; onDelete: () => void;
}) {
  const m = useT();
  const [comparison, setComparison] = useState<Comparison>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    setComparison({ state: "loading" });
    api.compare(snapshot.name, abort.signal).then(
      (tables) => setComparison({ state: "ready", tables }),
      (err: Error) => abort.signal.aborted || setComparison({ state: "failed", error: err.message }),
    );
    return () => abort.abort();
  }, [api, snapshot.name, snapshot.created, version, attempt]);

  return (
    <main className="detail">
      <header>
        <div>
          <h1 className="code">{snapshot.name}</h1>
          <p>{m.savedOn(dateTime(snapshot.created), ago(snapshot.created).toLowerCase(), snapshot.size)}</p>
        </div>
        <div className="actions">
          <button className="icon-button" disabled={busy} aria-label={m.deleteSnapshot} title={m.deleteSnapshot} onClick={onDelete}><Icon name="trash" /></button>
          <button className="button strong" disabled={busy} onClick={onRestore}><Icon name="restore" />{m.restoreMore}</button>
        </div>
      </header>
      <section aria-labelledby="changes" aria-busy={comparison.state === "loading"}>
        <div className="section-head">
          <h2 id="changes">{m.changes}</h2>
          <button className="button small" disabled={comparison.state === "loading" || busy} onClick={() => setAttempt((n) => n + 1)}><Icon name="refresh" />{m.compareAgain}</button>
        </div>
        {comparison.state === "loading" && <Skeleton />}
        {comparison.state === "failed" && <p className="banner" role="alert"><Icon name="alert" />{m.compareFailed(comparison.error)}</p>}
        {comparison.state === "ready" && <Changes tables={comparison.tables} database={current.database} />}
      </section>
    </main>
  );
}

/** Placeholder rows shown while the tables are compared. */
function Skeleton() {
  const m = useT();
  return (
    <div className="skeleton" role="status" aria-label={m.comparing}>
      {[62, 38, 51, 44, 57].map((width) => <i key={width} style={{ width: `${width}%` }} />)}
    </div>
  );
}

/** Rows a table gained (positive) or lost (negative) since the snapshot. */
const delta = (t: TableDiff) => (t.now ?? 0) - (t.before ?? 0);

/** Differences table by table, showing only the tables that changed unless asked for all. */
function Changes({ tables, database }: { tables: TableDiff[]; database: string }) {
  const m = useT();
  const changed = useMemo(() => tables.filter((t) => t.status !== "same" && t.status !== "counted"), [tables]);
  const counted = tables.filter((t) => t.status === "counted").length;
  const [all, setAll] = useState(false);
  const [query, setQuery] = useState("");
  const rows = (all ? tables : changed).filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()));
  const largest = Math.max(1, ...changed.map((t) => Math.abs(delta(t))));
  const gained = changed.reduce((sum, t) => sum + Math.max(delta(t), 0), 0);
  const lost = changed.reduce((sum, t) => sum - Math.min(delta(t), 0), 0);
  const note = counted > 0 && <p className="footnote">{m.countedOnly(counted)}</p>;

  if (changed.length === 0 && !all) {
    return (
      <div className="same">
        <Icon name="check" />
        <div>
          <h3>{m.nothingChanged}</h3>
          <p>{counted > 0 ? m.sameAsFarAsCompared(database) : m.sameData(database)}</p>
          {note}
          {tables.length > 0 && <button className="button small" onClick={() => setAll(true)}>{m.showTables(tables.length)}</button>}
        </div>
      </div>
    );
  }

  return (
    <>
      <p className="summary">
        <span>{m.changedOf(changed.length, tables.length)}</span>
        {gained > 0 && <span className="plus"><b>+{count(gained)}</b> {m.rowWord(gained)}</span>}
        {lost > 0 && <span className="minus"><b>−{count(lost)}</b> {m.rowWord(lost)}</span>}
      </p>
      <div className="toolbar">
        <div className="segments" role="group" aria-label={m.tablesToShow}>
          <button aria-pressed={!all} onClick={() => setAll(false)}>{m.changed} <span>{count(changed.length)}</span></button>
          <button aria-pressed={all} onClick={() => setAll(true)}>{m.all} <span>{count(tables.length)}</span></button>
        </div>
        <SearchInput label={m.filterTables} value={query} onChange={setQuery} />
      </div>
      {rows.length === 0 ? (
        <p className="none">{query ? m.noTableMatch(query) : m.noTables}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th scope="col">{m.table}</th><th scope="col" className="number">{m.inSnapshot}</th><th scope="col" className="number">{m.now}</th><th scope="col" className="bar-cell"><span className="visually-hidden">{m.changeSize}</span></th><th scope="col">{m.change}</th></tr>
            </thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.name}>
                  <th scope="row" className="code">{t.name}</th>
                  <td className="number">{t.before === null ? "–" : count(t.before)}</td>
                  <td className="number">{t.now === null ? "–" : count(t.now)}</td>
                  <td className="bar-cell"><Bar table={t} largest={largest} /></td>
                  <td><Change table={t} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {note}
    </>
  );
}

/** Bar that grows right for rows gained and left for rows lost, on a logarithmic scale. */
function Bar({ table, largest }: { table: TableDiff; largest: number }) {
  const change = delta(table);
  const width = `${Math.max(3, (Math.log1p(Math.abs(change)) / Math.log1p(largest)) * 50)}%`;
  return (
    <span className="bar" aria-hidden="true">
      {change > 0 && <i className="plus" style={{ left: "50%", width }} />}
      {change < 0 && <i className="minus" style={{ right: "50%", width }} />}
      {change === 0 && table.status === "changed" && <i className="edit" />}
    </span>
  );
}

/** Describes in words how one table changed. */
function Change({ table }: { table: TableDiff }) {
  const m = useT();
  if (table.status === "same") return <span className="muted">{m.noChanges}</span>;
  if (table.status === "counted") return <span className="muted">{m.sameCount}</span>;
  if (table.status === "added") return <span className="plus">{m.newTable}</span>;
  if (table.status === "removed") return <span className="minus">{m.dropped}</span>;
  const change = delta(table);
  if (change === 0) return <span className="edit">{m.edited}</span>;
  return <span className={change > 0 ? "plus" : "minus"}>{change > 0 ? "+" : "−"}{count(Math.abs(change))} {m.rowWord(Math.abs(change))}</span>;
}
