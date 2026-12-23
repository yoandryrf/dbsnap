import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Overview, Snapshot } from "./api";
import { dateTime, stamp } from "./format";
import { texts, useT } from "./i18n";
import { Stamp } from "./Stamp";

interface DialogProps {
  database: string;
  title: string;
  confirm: string;
  tone?: "primary" | "danger";
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Modal form. The browser traps focus and closes it with Escape. */
function Dialog({ database, title, confirm, tone = "primary", disabled, onConfirm, onClose, children }: DialogProps) {
  const m = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!disabled) onConfirm();
  };
  return (
    <dialog ref={ref} aria-labelledby="dialog-title" onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}>
      <form onSubmit={submit}>
        <header>
          <Stamp name={database} />
          <div>
            <h2 id="dialog-title">{title}</h2>
            <p>{m.database} <span className="code">{database}</span></p>
          </div>
        </header>
        {children}
        <footer>
          <button type="button" className="button" onClick={onClose}>{m.cancel}</button>
          <button className={`button ${tone}`} disabled={disabled}>{confirm}</button>
        </footer>
      </form>
    </dialog>
  );
}

/** Warns about the connections an operation will close, if there are any. */
export function ConnectionNote({ connections }: { connections: number }) {
  const m = useT();
  if (connections === 0) return null;
  return <p className="note">{m.willClose(connections)}</p>;
}

/** Explains what is wrong with a new snapshot name, or returns "" when it is fine. */
export function nameProblem(name: string, max: number, taken: Snapshot[]): string {
  const m = texts();
  if (!/^[A-Za-z0-9]/.test(name)) return m.nameStart;
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return m.nameChars;
  if (name.includes("__snap__")) return m.nameReserved;
  if (name.length > max) return m.nameLong(max);
  if (taken.some((s) => s.name === name)) return m.nameTaken;
  return "";
}

/** Asks for a name and saves the current database under it. */
export function SaveDialog({ current, snapshots, onSave, onClose }: {
  current: Overview; snapshots: Snapshot[]; onSave: (name: string) => void; onClose: () => void;
}) {
  const m = useT();
  const [name, setName] = useState("");
  const problem = name ? nameProblem(name, current.maxName, snapshots) : "";
  return (
    <Dialog database={current.database} title={m.saveTitle} confirm={m.saveSnapshot} disabled={!name || !!problem}
      onConfirm={() => onSave(name)} onClose={onClose}>
      <label htmlFor="name">{m.snapshotName}</label>
      <input id="name" className="input code" autoFocus autoComplete="off" autoCapitalize="off" spellCheck={false}
        placeholder={m.example} value={name} aria-invalid={!!problem} aria-describedby="name-help"
        onChange={(e) => setName(e.target.value.replace(/\s/g, "-"))} />
      <p id="name-help" className={problem ? "help error" : "help"} aria-live="polite">
        {problem || m.takes(current.size)}
      </p>
      <ConnectionNote connections={current.connections} />
    </Dialog>
  );
}

/** Confirms a restore and offers to save the current state first. */
export function RestoreDialog({ current, snapshot, onRestore, onClose }: {
  current: Overview; snapshot: Snapshot; onRestore: (backup: string | null) => void; onClose: () => void;
}) {
  const m = useT();
  // Long database names leave less room for the snapshot's.
  const [backup] = useState(() => [`${m.backupName}-${stamp()}`, stamp()].find((name) => name.length <= current.maxName) ?? "");
  const fits = current.exists && backup !== "";
  const [keep, setKeep] = useState(fits);
  return (
    <Dialog database={current.database} title={m.restoreTitle(snapshot.name)} confirm={keep ? m.saveAndRestore : m.restore} tone={keep ? "primary" : "danger"}
      onConfirm={() => onRestore(keep ? backup : null)} onClose={onClose}>
      <p>{m.restoreHelp(current.database, dateTime(snapshot.created))}</p>
      {fits && (
        <label className="check">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>{m.backupFirst}<small className="code">{backup}</small></span>
        </label>
      )}
      {!keep && current.exists && <p className="note danger">{m.lost}</p>}
      <ConnectionNote connections={current.connections} />
    </Dialog>
  );
}

/** Confirms deleting a snapshot. */
export function DeleteDialog({ database, snapshot, onDelete, onClose }: {
  database: string; snapshot: Snapshot; onDelete: () => void; onClose: () => void;
}) {
  const m = useT();
  return (
    <Dialog database={database} title={m.deleteTitle(snapshot.name)} confirm={m.deleteSnapshot} tone="danger" onConfirm={onDelete} onClose={onClose}>
      <p>{m.deleteHelp(snapshot.size)}</p>
    </Dialog>
  );
}
