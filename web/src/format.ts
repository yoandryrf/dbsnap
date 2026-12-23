import { getLang, texts } from "./i18n";

/** Builds a formatter once per language. */
function perLang<T>(build: (lang: string) => T): () => T {
  const built: Record<string, T> = {};
  return () => (built[getLang()] ??= build(getLang()));
}

const relative = perLang((lang) => new Intl.RelativeTimeFormat(lang, { numeric: "auto" }));
const absolute = perLang((lang) => new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }));
const time = perLang((lang) => new Intl.DateTimeFormat(lang, { timeStyle: "short" }));
const date = perLang((lang) => new Intl.DateTimeFormat(lang, { weekday: "long", month: "long", day: "numeric" }));
const number = perLang((lang) => new Intl.NumberFormat(lang, { useGrouping: "always" }));

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Formats a date as "5 minutes ago" or "Yesterday". */
export function ago(iso?: string): string {
  if (!iso) return texts().unknownDate;
  const seconds = (Date.parse(iso) - Date.now()) / 1000;
  for (const [unit, size] of [["day", 86400], ["hour", 3600], ["minute", 60]] as const) {
    if (Math.abs(seconds) >= size) return capitalize(relative().format(Math.trunc(seconds / size), unit));
  }
  return texts().justNow;
}

/** Formats a date with its time. */
export const dateTime = (iso?: string) => (iso ? absolute().format(new Date(iso)) : texts().unknownDate);

/** Formats only the time of a date. */
export const clock = (iso?: string) => (iso ? time().format(new Date(iso)) : texts().unknownTime);

/** Names the day of a date: "Today", "Yesterday" or "Saturday, December 19". */
export function day(iso?: string): string {
  if (!iso) return texts().unknownDate;
  const then = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (then.toDateString() === new Date().toDateString()) return texts().today;
  if (then.toDateString() === yesterday.toDateString()) return texts().yesterday;
  return capitalize(date().format(then));
}

/** Formats a count with thousands separators. */
export const count = (n: number) => number().format(n);

/** Formats bytes the way Postgres does. */
export function bytes(n: number): string {
  const units = ["bytes", "kB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 10240 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${Math.round(n)} ${units[i]}`;
}

/** Returns the local time as 20261222-213000, for automatic names. */
export function stamp(date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${two(date.getMonth() + 1)}${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}${two(date.getSeconds())}`;
}
