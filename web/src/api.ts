import { texts, translateError } from "./i18n";

export interface Server {
  id: string;
  engine: string;
  address: string;
  state: "ready" | "locked" | "blocked";
  message?: string;
  version?: string;
  user?: string;
  saved: boolean;
  databases: Database[];
}

export interface Database {
  name: string;
  size: string;
  bytes: number;
  connections: number;
  snapshots: number;
  lastSnapshot?: string;
  missing: boolean;
  problem?: string;
}

export interface Snapshot {
  name: string;
  created?: string;
  size: string;
  bytes: number;
}

export interface Overview {
  database: string;
  server: string;
  version: string;
  exists: boolean;
  size: string;
  connections: number;
  maxName: number;
}

export interface Table {
  name: string;
  rows: number;
  approx: boolean;
  size: string;
  bytes: number;
}

export interface TableDiff {
  name: string;
  before: number | null;
  now: number | null;
  status: "same" | "changed" | "added" | "removed" | "counted";
}

/** Calls the dbsnap API and throws the server's message when it fails. */
async function call<T>(method: string, path: string, signal?: AbortSignal, data?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch("/api/servers" + path, { method, signal, body: data === undefined ? undefined : JSON.stringify(data) });
  } catch (err) {
    if (signal?.aborted) throw err;
    throw new Error(texts().notRunning);
  }
  const body = await res.json().catch(() => ({ error: texts().badAnswer(res.status) }));
  if (!res.ok || body?.error) throw new Error(translateError(body.error));
  return body;
}

const part = (text: string) => "/" + encodeURIComponent(text);

export const api = {
  servers: () => call<Server[]>("GET", ""),
  login: (server: string, user: string, password: string) =>
    call<{ saved: boolean }>("POST", part(server) + "/login", undefined, { user, password }),
  forget: (server: string) => call("DELETE", part(server) + "/login"),
};

export type DatabaseApi = ReturnType<typeof databaseApi>;

/** Returns the operations on one database and its snapshots. */
export function databaseApi(server: string, db: string) {
  const database = `${part(server)}/databases${part(db)}`;
  const base = database + "/snapshots";
  return {
    tables: (signal: AbortSignal) => call<Table[]>("GET", database + "/tables", signal),
    list: () => call<{ current: Overview; snapshots: Snapshot[] }>("GET", base),
    compare: (name: string, signal: AbortSignal) => call<TableDiff[]>("GET", base + part(name) + "/compare", signal),
    save: (name: string) => call("POST", base + part(name)),
    restore: (name: string) => call("POST", base + part(name) + "/restore"),
    remove: (name: string) => call("DELETE", base + part(name)),
  };
}
