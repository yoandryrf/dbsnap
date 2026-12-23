import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Overview, Snapshot } from "./api";
import { ago, bytes, clock, dateTime, day } from "./format";
import { useT } from "./i18n";
import { SearchInput } from "./SearchInput";

const sorts = {
  newest: (a: Snapshot, b: Snapshot) => (b.created ?? "").localeCompare(a.created ?? ""),
  oldest: (a: Snapshot, b: Snapshot) => (a.created ?? "").localeCompare(b.created ?? ""),
  byName: (a: Snapshot, b: Snapshot) => a.name.localeCompare(b.name),
  largest: (a: Snapshot, b: Snapshot) => b.bytes - a.bytes,
};

/** History of the database: how it is now and its snapshots, by day. Arrow keys move the selection. */
export function Sidebar({ current, snapshots, selected, onSelect }: {
  current: Overview; snapshots: Snapshot[]; selected?: string; onSelect: (name: string) => void;
}) {
  const m = useT();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<keyof typeof sorts>("newest");
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const byDate = sort === "newest" || sort === "oldest";

  const visible = useMemo(
    () => snapshots.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase())).sort(sorts[sort]),
    [snapshots, query, sort],
  );
  const groups = useMemo(() => {
    const found: { title: string; items: Snapshot[] }[] = [];
    for (const s of visible) {
      const title = byDate ? day(s.created) : m[sort];
      if (found.at(-1)?.title !== title) found.push({ title, items: [] });
      found.at(-1)!.items.push(s);
    }
    return found;
  }, [visible, byDate, sort, m]);

  useEffect(() => {
    const focusSearch = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "/" || (e.target as HTMLElement).closest("input, select, dialog")) return;
      e.preventDefault();
      search.current?.focus();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const move = (e: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step || visible.length === 0) return;
    e.preventDefault();
    const from = visible.findIndex((s) => s.name === selected);
    const to = Math.min(Math.max(from + step, 0), visible.length - 1);
    onSelect(visible[to].name);
    list.current?.querySelectorAll<HTMLButtonElement>("button")[to]?.focus();
  };

  return (
    <aside className="sidebar" aria-label={m.history}>
      <div className="now">
        <strong>{m.now}</strong>
        <p>{current.exists ? current.size : m.databaseDeleted}{current.connections > 0 && <span className="online">{m.connections(current.connections)}</span>}</p>
      </div>
      <div className="filters">
        <SearchInput inputRef={search} label={m.searchSnapshots} placeholder={m.search} value={query} onChange={setQuery} onKeyDown={(e) => e.key === "ArrowDown" && move(e)} />
        <select className="input" aria-label={m.sort} value={sort} onChange={(e) => setSort(e.target.value as keyof typeof sorts)}>
          {(Object.keys(sorts) as (keyof typeof sorts)[]).map((key) => <option key={key} value={key}>{m[key]}</option>)}
        </select>
      </div>
      <div ref={list} className="snapshots" onKeyDown={move}>
        {groups.map(({ title, items }) => (
          <section key={title} aria-label={title}>
            <h2>{title}</h2>
            <ul>
              {items.map((s) => (
                <li key={s.name}>
                  <button aria-current={s.name === selected || undefined} onClick={() => onSelect(s.name)}>
                    <span className="name code" title={s.name}>{s.name}</span>
                    <time dateTime={s.created} title={dateTime(s.created)}>{byDate ? clock(s.created) : ago(s.created)}</time>
                    <span className="size">{s.size}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {visible.length === 0 && <p className="none">{m.noMatch(query)}</p>}
      </div>
      <p className="total">{m.total(snapshots.length, bytes(snapshots.reduce((sum, s) => sum + s.bytes, 0)))}</p>
    </aside>
  );
}
