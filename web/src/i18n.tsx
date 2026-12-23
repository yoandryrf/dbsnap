import { useSyncExternalStore, type ReactNode } from "react";
import { count } from "./format";
import { load, save } from "./storage";

/** Picks the singular or plural noun for a count, as in "3 snapshots". */
const some = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`;
const code = (text: string) => <span className="code">{text}</span>;

const en = {
  // Shared
  tagline: "Save points for your databases",
  cancel: "Cancel", close: "Close", dismiss: "Dismiss", delete: "Delete", restore: "Restore",
  language: "Language", theme: "Theme", themeAuto: "Auto", themeLight: "Light theme", themeDark: "Dark theme",
  help: "Help", helpTitle: "How dbsnap works",
  now: "Now", history: "History", size: "Size", rows: "Rows", table: "Table",
  justNow: "Just now", today: "Today", yesterday: "Yesterday", unknownDate: "Unknown date", unknownTime: "Unknown time",
  snapshots: (n: number) => some(n, "snapshot", "snapshots"),
  tables: (n: number) => some(n, "table", "tables"),
  connections: (n: number) => some(n, "connection", "connections"),
  rowWord: (n: number): string => (n === 1 ? "row" : "rows"),
  tableWord: (n: number): string => (n === 1 ? "table" : "tables"),
  notRunning: "dbsnap stopped running. Start it again with “dbsnap ui”.",
  badAnswer: (status: number) => `Unexpected answer from dbsnap (${status}).`,

  // List of databases
  databases: "Databases", yourDatabases: "Your databases", homeIntro: "Open one to save its state or go back to an earlier one.",
  searchDatabases: "Search databases", looking: "Looking for databases…",
  hideTests: (n: number) => `Hide ${some(n, "test database", "test databases")}`,
  pinned: "Pinned", pinnedDatabases: "Pinned databases", pin: "Pin to the top", unpin: "Unpin", pinName: (db: string) => `Pin ${db}`,
  connectedAs: (user: string) => `connected as ${user}`, databasesOn: (address: string) => `Databases on ${address}`,
  onServer: (address: string) => ` on ${address}`, connected: (n: number) => `${count(n)} connected`,
  forget: "Forget password",
  noMatchHere: (q: string, hidden: boolean) => `Nothing here matches “${q}”.${hidden ? " Test databases are hidden." : ""}`,
  othersHidden: "Its other databases are pinned or hidden.", noDatabases: "This server has no databases yet.",
  noServer: "No Postgres server is running",
  noServerHelp: "Start Postgres, or the container it runs in, and come back to this window. dbsnap looks again on its own.",
  lookAgain: "Look again",
  unusable: (why: string) => `Cannot be used: ${why}`,
  missing: (n: number) => `Deleted, but ${some(n, "snapshot", "snapshots")} can bring it back`,
  noSnapshots: "No snapshots", lastOne: (when: string) => `, last one ${when}`,
  needsPassword: "This server needs a password. It is kept in your system keychain.",
  user: "User", password: "Password", connect: "Connect", connecting: "Connecting…",

  // One database
  couldNotOpen: (db: string) => `Could not open ${db}`, tryAgain: "Try again", allDatabases: "All databases", seeAll: "See all databases",
  serverInfo: (version: string, address: string) => `PostgreSQL ${version} on ${address}`,
  doesNotExist: (db: string) => `${db} does not exist`, doesNotExistHelp: "It was deleted or renamed, and it has no snapshots to restore.",
  saveSnapshot: "Save snapshot",
  saving: (name: string) => `Saving ${name}`, saved: (name: string) => `Saved ${name}.`,
  savingCurrent: (name: string) => `Saving the current state as ${name}`,
  restoring: (name: string) => `Restoring ${name}`, restored: (name: string) => `Restored ${name}.`,
  restoredWithBackup: (name: string, backup: string) => `Restored ${name}. The previous state is in ${backup}.`,
  deleting: (name: string) => `Deleting ${name}`, deleted: (name: string, size: string) => `Deleted ${name} and freed ${size}.`,

  // History
  search: "Search", searchSnapshots: "Search snapshots", sort: "Sort snapshots",
  newest: "Newest first", oldest: "Oldest first", byName: "Name", largest: "Largest first",
  databaseDeleted: "The database was deleted", noMatch: (q: string) => `Nothing matches “${q}”.`,
  total: (n: number, size: string) => `${some(n, "snapshot", "snapshots")} using ${size}`,

  // Snapshot and its comparison
  savedOn: (date: string, when: string, size: string) => `Saved ${date} (${when}), ${size}`,
  deleteSnapshot: "Delete snapshot", restoreMore: "Restore…",
  changes: "Changes since this snapshot", compareAgain: "Compare again", comparing: "Comparing tables",
  compareFailed: (why: string) => `Could not compare the tables: ${why}`,
  nothingChanged: "Nothing has changed",
  sameData: (db: string): ReactNode => <>{code(db)} has the same data as this snapshot.</>,
  sameAsFarAsCompared: (db: string): ReactNode => <>{code(db)} matches this snapshot as far as dbsnap compared.</>,
  showTables: (n: number) => `Show ${some(n, "table", "tables")}`,
  countedOnly: (n: number) => `${some(n, "large table", "large tables")} compared by row count only.`,
  changedOf: (n: number, total: number): ReactNode => <><b>{count(n)}</b> of {some(total, "table", "tables")} changed</>,
  tablesToShow: "Tables to show", changed: "Changed", all: "All", filterTables: "Filter tables",
  noTableMatch: (q: string) => `No table matches “${q}”.`, noTables: "This database has no tables.",
  inSnapshot: "In snapshot", change: "Change", changeSize: "Size of the change",
  noChanges: "No changes", sameCount: "Same row count", newTable: "New table", dropped: "Table dropped", edited: "Contents edited",

  // First snapshot
  first: "Save the first snapshot", yourFirst: "Your first snapshot", notSaved: "Not saved yet",
  firstHelp: (db: string): ReactNode => <>It keeps a full copy of {code(db)}, so you can change anything and come back to this moment.</>,
  try: "Try", ideas: ["before-migration", "clean-data", "before-testing"],
  contents: "What it will contain", readFailed: (why: string) => `Could not read the tables: ${why}`, reading: "Reading tables",
  about: "About", largestTables: "Largest tables", relativeSize: "Relative size",
  showAll: (n: number) => `Show all ${count(n)} tables`, showLargest: "Show only the largest",

  // Dialogs
  database: "Database", saveTitle: "Save a snapshot", snapshotName: "Snapshot name", example: "before-checkout",
  takes: (size: string) => `Takes about ${size} of disk space.`,
  willClose: (n: number) => `${some(n, "open connection", "open connections")} to the database will be closed. Your app has to reconnect.`,
  nameStart: "Start with a letter or a number.", nameChars: "Use only letters without accents, numbers, dots, dashes and underscores.",
  nameReserved: "“__snap__” is reserved.", nameLong: (max: number) => `Use ${max} characters or fewer.`, nameTaken: "There is already a snapshot with this name.",
  restoreTitle: (name: string) => `Restore ${name}?`, saveAndRestore: "Save and restore",
  restoreHelp: (db: string, date: string): ReactNode => <>Everything in <b>{db}</b> goes back to how it was on {date}. The snapshot is kept.</>,
  backupFirst: "Save the current state first", backupName: "before-restore", lost: "Changes made since then are lost and cannot be recovered.",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteHelp: (size: string) => `This frees ${size} and cannot be undone. Your current database is not affected.`,
};

export type Messages = typeof en;

const es: Messages = {
  tagline: "Puntos de guardado para tus bases de datos",
  cancel: "Cancelar", close: "Cerrar", dismiss: "Cerrar", delete: "Borrar", restore: "Restaurar",
  language: "Idioma", theme: "Tema", themeAuto: "Auto", themeLight: "Tema claro", themeDark: "Tema oscuro",
  help: "Ayuda", helpTitle: "Cómo funciona dbsnap",
  now: "Ahora", history: "Historial", size: "Tamaño", rows: "Filas", table: "Tabla",
  justNow: "Ahora mismo", today: "Hoy", yesterday: "Ayer", unknownDate: "Fecha desconocida", unknownTime: "Hora desconocida",
  snapshots: (n) => some(n, "snapshot", "snapshots"),
  tables: (n) => some(n, "tabla", "tablas"),
  connections: (n) => some(n, "conexión", "conexiones"),
  rowWord: (n) => (n === 1 ? "fila" : "filas"),
  tableWord: (n) => (n === 1 ? "tabla" : "tablas"),
  notRunning: "dbsnap se detuvo. Inícialo otra vez con «dbsnap ui».",
  badAnswer: (status) => `Respuesta inesperada de dbsnap (${status}).`,

  databases: "Bases de datos", yourDatabases: "Tus bases de datos", homeIntro: "Abre una para guardar su estado o volver a uno anterior.",
  searchDatabases: "Buscar bases de datos", looking: "Buscando bases de datos…",
  hideTests: (n) => `Ocultar ${some(n, "base de test", "bases de test")}`,
  pinned: "Fijadas", pinnedDatabases: "Bases de datos fijadas", pin: "Fijar arriba", unpin: "Dejar de fijar", pinName: (db) => `Fijar ${db}`,
  connectedAs: (user) => `conectado como ${user}`, databasesOn: (address) => `Bases de datos en ${address}`,
  onServer: (address) => ` en ${address}`, connected: (n) => some(n, "conexión", "conexiones"),
  forget: "Olvidar contraseña",
  noMatchHere: (q, hidden) => `Aquí nada coincide con «${q}».${hidden ? " Las bases de test están ocultas." : ""}`,
  othersHidden: "Sus otras bases están fijadas u ocultas.", noDatabases: "Este servidor todavía no tiene bases de datos.",
  noServer: "No hay ningún servidor Postgres encendido",
  noServerHelp: "Enciende Postgres, o el contenedor donde corre, y vuelve a esta ventana. dbsnap busca de nuevo por su cuenta.",
  lookAgain: "Buscar otra vez",
  unusable: (why) => `No se puede usar: ${why}`,
  missing: (n) => `Borrada, pero puedes recuperarla con ${some(n, "snapshot", "snapshots")}`,
  noSnapshots: "Sin snapshots", lastOne: (when) => `, el último ${when}`,
  needsPassword: "Este servidor pide contraseña. Se guarda en el llavero de tu sistema.",
  user: "Usuario", password: "Contraseña", connect: "Conectar", connecting: "Conectando…",

  couldNotOpen: (db) => `No se pudo abrir ${db}`, tryAgain: "Reintentar", allDatabases: "Todas las bases de datos", seeAll: "Ver todas las bases de datos",
  serverInfo: (version, address) => `PostgreSQL ${version} en ${address}`,
  doesNotExist: (db) => `${db} no existe`, doesNotExistHelp: "Se borró o cambió de nombre, y no tiene snapshots para restaurar.",
  saveSnapshot: "Guardar snapshot",
  saving: (name) => `Guardando ${name}`, saved: (name) => `${name} guardado.`,
  savingCurrent: (name) => `Guardando el estado actual como ${name}`,
  restoring: (name) => `Restaurando ${name}`, restored: (name) => `${name} restaurado.`,
  restoredWithBackup: (name, backup) => `${name} restaurado. El estado anterior está en ${backup}.`,
  deleting: (name) => `Borrando ${name}`, deleted: (name, size) => `${name} borrado; se liberaron ${size}.`,

  search: "Buscar", searchSnapshots: "Buscar snapshots", sort: "Ordenar snapshots",
  newest: "Más nuevos", oldest: "Más viejos", byName: "Nombre", largest: "Más grandes",
  databaseDeleted: "La base de datos se borró", noMatch: (q) => `Nada coincide con «${q}».`,
  total: (n, size) => `${some(n, "snapshot ocupa", "snapshots ocupan")} ${size}`,

  savedOn: (date, when, size) => `Guardado el ${date} (${when}), ${size}`,
  deleteSnapshot: "Borrar snapshot", restoreMore: "Restaurar…",
  changes: "Cambios desde este snapshot", compareAgain: "Comparar otra vez", comparing: "Comparando tablas",
  compareFailed: (why) => `No se pudieron comparar las tablas: ${why}`,
  nothingChanged: "No ha cambiado nada",
  sameData: (db) => <>{code(db)} tiene los mismos datos que este snapshot.</>,
  sameAsFarAsCompared: (db) => <>{code(db)} coincide con este snapshot en todo lo que dbsnap comparó.</>,
  showTables: (n) => `Ver ${some(n, "tabla", "tablas")}`,
  countedOnly: (n) => `${some(n, "tabla grande comparada", "tablas grandes comparadas")} solo por número de filas.`,
  changedOf: (n, total) => <><b>{count(n)}</b> de {some(total, "tabla", "tablas")} con cambios</>,
  tablesToShow: "Tablas que se muestran", changed: "Con cambios", all: "Todas", filterTables: "Filtrar tablas",
  noTableMatch: (q) => `Ninguna tabla coincide con «${q}».`, noTables: "Esta base de datos no tiene tablas.",
  inSnapshot: "En el snapshot", change: "Cambio", changeSize: "Tamaño del cambio",
  noChanges: "Sin cambios", sameCount: "Mismo número de filas", newTable: "Tabla nueva", dropped: "Tabla eliminada", edited: "Contenido editado",

  first: "Guarda el primer snapshot", yourFirst: "Tu primer snapshot", notSaved: "Sin guardar",
  firstHelp: (db) => <>Guarda una copia completa de {code(db)}, para que cambies lo que quieras y puedas volver a este momento.</>,
  try: "Prueba con", ideas: ["antes-de-migrar", "datos-limpios", "antes-de-probar"],
  contents: "Qué va a contener", readFailed: (why) => `No se pudieron leer las tablas: ${why}`, reading: "Leyendo tablas",
  about: "Unas", largestTables: "Tablas más grandes", relativeSize: "Tamaño relativo",
  showAll: (n) => `Ver las ${count(n)} tablas`, showLargest: "Ver solo las más grandes",

  database: "Base de datos", saveTitle: "Guardar un snapshot", snapshotName: "Nombre del snapshot", example: "antes-de-cobrar",
  takes: (size) => `Ocupa unos ${size} de disco.`,
  willClose: (n) => `Se ${n === 1 ? "cerrará" : "cerrarán"} ${some(n, "conexión abierta", "conexiones abiertas")} a la base de datos. Tu app tendrá que reconectarse.`,
  nameStart: "Empieza con una letra o un número.", nameChars: "Usa solo letras sin tildes ni ñ, números, puntos, guiones y guiones bajos.",
  nameReserved: "«__snap__» está reservado.", nameLong: (max) => `Usa ${max} caracteres como máximo.`, nameTaken: "Ya hay un snapshot con este nombre.",
  restoreTitle: (name) => `¿Restaurar ${name}?`, saveAndRestore: "Guardar y restaurar",
  restoreHelp: (db, date) => <>Todo en <b>{db}</b> vuelve a como estaba el {date}. El snapshot se conserva.</>,
  backupFirst: "Guardar antes el estado actual", backupName: "antes-de-restaurar", lost: "Los cambios hechos desde entonces se pierden y no se pueden recuperar.",
  deleteTitle: (name) => `¿Borrar ${name}?`,
  deleteHelp: (size) => `Libera ${size} y no se puede deshacer. Tu base de datos actual no se toca.`,
};

const messages = { en, es };
export type Lang = keyof typeof messages;

/** Returns the saved language, else Spanish or English after the browser's. */
function initialLang(): Lang {
  const saved = load("lang");
  if (saved === "en" || saved === "es") return saved;
  return navigator.language.startsWith("es") ? "es" : "en";
}

let current = initialLang();
document.documentElement.lang = current;
const listeners = new Set<() => void>();

/** Returns the current language, for code outside components. */
export const getLang = () => current;

/** Returns the current texts, for code outside components. */
export const texts = () => messages[current];

/** Switches the language, remembers it and redraws what depends on it. */
export function setLang(lang: Lang) {
  current = lang;
  save("lang", lang);
  document.documentElement.lang = lang;
  listeners.forEach((listener) => listener());
}

/** Returns the texts in the current language and redraws the component when it changes. */
export function useT(): Messages {
  const lang = useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getLang);
  return messages[lang];
}

/** Errors that dbsnap itself reports, always in English because the terminal shows them too. */
const errors: [RegExp, string][] = [
  [/^snapshot "(.*)" already exists.*$/, "El snapshot «$1» ya existe; bórralo primero o usa otro nombre"],
  [/^there is no snapshot "(.*)" of (.*)$/, "No hay ningún snapshot «$1» de $2"],
  [/^database "(.*)" does not exist$/, "La base de datos «$1» no existe"],
  [/^no database server is answering on port (\d+)$/, "Ningún servidor de bases de datos responde en el puerto $1"],
  [/^the database name is too long to add snapshots to it$/, "su nombre es demasiado largo para añadirle snapshots"],
  [/^(.*) is listening on this port and may lead to another machine.*$/, "$1 escucha en este puerto y puede llevar a otra máquina, así que dbsnap no lo va a tocar"],
  [/^password authentication failed for user "(.*)"$/, "Usuario o contraseña incorrectos para «$1»"],
  [/^(.*) \(an app keeps reconnecting; stop it and try again\)$/, "Una app se reconecta sin parar; deténla y prueba otra vez ($1)"],
  [/^restored, but the previous database is still there as "(.*?)": (.*)$/, "Restaurado, pero la base anterior sigue ahí como «$1»: $2"],
  [/^closing connections to (.*?): (.*)$/, "No se pudieron cerrar las conexiones a $1: $2"],
];

/** Translates an error from the server; unknown ones, such as those from Postgres, stay as they are. */
export function translateError(message: string): string {
  if (current === "en") return message;
  const known = errors.find(([pattern]) => pattern.test(message));
  return known ? message.replace(known[0], known[1]) : message;
}
