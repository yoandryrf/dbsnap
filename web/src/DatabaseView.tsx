import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { databaseApi, type Overview, type Snapshot } from "./api";
import { Detail } from "./Detail";
import { DeleteDialog, RestoreDialog, SaveDialog } from "./Dialogs";
import { FirstSnapshot } from "./FirstSnapshot";
import { useT } from "./i18n";
import { Icon } from "./Icon";
import { Sidebar } from "./Sidebar";
import { Stamp } from "./Stamp";

type Notice = { text: string; error?: boolean };

/** View of a single database: runs one operation at a time and reports how it went. */
export function DatabaseView({ server, db }: { server: string; db: string }) {
  const m = useT();
  const api = useMemo(() => databaseApi(server, db), [server, db]);
  const [data, setData] = useState<{ current: Overview; snapshots: Snapshot[] }>();
  const [selected, setSelected] = useState<string>();
  const [dialog, setDialog] = useState<"save" | "restore" | "delete">();
  const [task, setTask] = useState<string>();
  const [notice, setNotice] = useState<Notice>();
  const [version, setVersion] = useState(0); // Grows when the current database changes.
  const running = useRef(false);

  const load = useCallback(async () => {
    const next = await api.list();
    setData(next);
    document.title = `${next.current.database} – dbsnap`;
  }, [api]);

  const refresh = useCallback(() => {
    if (!running.current) load().catch((err: Error) => setNotice({ text: err.message, error: true }));
  }, [load]);

  // Coming back to the window picks up snapshots made from the terminal.
  useEffect(() => {
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(undefined), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  /** Runs the steps in order; done is announced only if all of them worked. */
  const run = async (steps: [label: string, step: () => Promise<unknown>][], done: string, select?: string) => {
    if (running.current) return;
    running.current = true;
    setDialog(undefined);
    setNotice(undefined);
    try {
      for (const [label, step] of steps) {
        setTask(label);
        await step();
      }
      if (select) setSelected(select);
      setNotice({ text: done });
    } catch (err) {
      setNotice({ text: (err as Error).message, error: true });
    }
    // Also after a failure: an earlier step may have worked.
    await load().catch((err: Error) => setNotice({ text: err.message, error: true }));
    setTask(undefined);
    running.current = false;
  };

  const save = (name: string) => run([[m.saving(name), () => api.save(name)]], m.saved(name), name);

  // Without snapshots the form is already on the page.
  const canSave = !!data?.current.exists && data.snapshots.length > 0 && !task;
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (e.key !== "s" || e.metaKey || e.ctrlKey || e.altKey || !canSave || (e.target as HTMLElement).closest("input, select, dialog")) return;
      e.preventDefault();
      setDialog("save");
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, [canSave]);

  if (!data) {
    return (
      <div className="splash">
        {notice ? <><h1>{m.couldNotOpen(db)}</h1><p role="alert">{notice.text}</p><button className="button strong" onClick={() => { setNotice(undefined); refresh(); }}>{m.tryAgain}</button><a href="#/">{m.allDatabases}</a></> : <p role="status">{m.connecting}</p>}
      </div>
    );
  }

  const { current, snapshots } = data;
  const snapshot = snapshots.find((s) => s.name === selected) ?? snapshots.at(-1);

  return (
    <div className="app">
      <header className="band">
        {task ? <span className="back" aria-disabled="true"><Icon name="back" />{m.databases}</span> : <a className="back" href="#/"><Icon name="back" />{m.databases}</a>}
        <Stamp name={current.database} />
        <div className="database">
          <strong className="code">{current.database}</strong>
          <span>{m.serverInfo(current.version, current.server)}</span>
        </div>
        {snapshot && <button className="button primary" disabled={!canSave} aria-keyshortcuts="s" title={`${m.saveSnapshot} (S)`} onClick={() => setDialog("save")}><Icon name="save" />{m.saveSnapshot}</button>}
      </header>

      {snapshot ? (
        <div className="panes">
          <Sidebar current={current} snapshots={snapshots} selected={snapshot.name} onSelect={setSelected} />
          <Detail key={snapshot.name} api={api} snapshot={snapshot} current={current} version={version} busy={!!task}
            onRestore={() => setDialog("restore")} onDelete={() => setDialog("delete")} />
        </div>
      ) : current.exists ? (
        <FirstSnapshot api={api} current={current} busy={!!task} onSave={save} />
      ) : (
        <main className="splash">
          <Stamp name={current.database} size={56} />
          <h1>{m.doesNotExist(current.database)}</h1>
          <p>{m.doesNotExistHelp}</p>
          <a className="button" href="#/">{m.seeAll}</a>
        </main>
      )}

      {task && <Progress key={task} label={task} />}
      {!task && notice && (
        <div className={notice.error ? "toast error" : "toast"} role={notice.error ? "alert" : "status"}>
          <Icon name={notice.error ? "alert" : "check"} />
          <p>{notice.text}</p>
          <button className="button small" onClick={() => setNotice(undefined)}>{m.dismiss}</button>
        </div>
      )}

      {dialog === "save" && (
        <SaveDialog current={current} snapshots={snapshots} onClose={() => setDialog(undefined)}
          onSave={save} />
      )}
      {dialog === "restore" && snapshot && (
        <RestoreDialog current={current} snapshot={snapshot} onClose={() => setDialog(undefined)}
          onRestore={(backup) => run([
            ...(backup ? [[m.savingCurrent(backup), () => api.save(backup)] as [string, () => Promise<unknown>]] : []),
            [m.restoring(snapshot.name), () => api.restore(snapshot.name).then(() => setVersion((n) => n + 1))],
          ], backup ? m.restoredWithBackup(snapshot.name, backup) : m.restored(snapshot.name), snapshot.name)} />
      )}
      {dialog === "delete" && snapshot && (
        <DeleteDialog database={current.database} snapshot={snapshot} onClose={() => setDialog(undefined)}
          onDelete={() => run([[m.deleting(snapshot.name), () => api.remove(snapshot.name)]], m.deleted(snapshot.name, snapshot.size))} />
      )}
    </div>
  );
}

/** Shows the running operation and how long it has taken. */
function Progress({ label }: { label: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="toast working">
      <i className="spinner" aria-hidden="true" />
      <p role="status">{label}…</p>
      {seconds > 0 && <span className="elapsed">{seconds}s</span>}
    </div>
  );
}
