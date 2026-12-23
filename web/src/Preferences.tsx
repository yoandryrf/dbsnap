import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Guide } from "./Guide";
import { setLang, useT, getLang, type Lang } from "./i18n";
import { Icon } from "./Icon";
import { load, save } from "./storage";

const languages: Record<Lang, string> = { es: "Español", en: "English" };
type Theme = "auto" | "light" | "dark";

/** Language, theme and help, shown at the top of every view. */
export function Preferences() {
  const m = useT();
  const [guide, setGuide] = useState(false);
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (e.key !== "?" || (e.target as HTMLElement).closest("input, select, dialog")) return;
      e.preventDefault();
      setGuide(true);
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, []);
  return (
    <div className="preferences">
      <LanguageMenu />
      <ThemeSwitch />
      <button className="chip" title={`${m.help} (?)`} aria-keyshortcuts="?" onClick={() => setGuide(true)}><Icon name="help" />{m.help}</button>
      {guide && <Guide onClose={() => setGuide(false)} />}
    </div>
  );
}

/** Three-way theme choice. Auto follows the system. */
function ThemeSwitch() {
  const m = useT();
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = load("theme");
    return saved === "light" || saved === "dark" ? saved : "auto";
  });
  const choose = (next: Theme) => {
    if (next === "auto") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    save("theme", next);
    setTheme(next);
  };
  return (
    <div className="segments" role="group" aria-label={m.theme}>
      <button aria-pressed={theme === "auto"} onClick={() => choose("auto")}>{m.themeAuto}</button>
      <button aria-pressed={theme === "light"} aria-label={m.themeLight} title={m.themeLight} onClick={() => choose("light")}><Icon name="sun" /></button>
      <button aria-pressed={theme === "dark"} aria-label={m.themeDark} title={m.themeDark} onClick={() => choose("dark")}><Icon name="moon" /></button>
    </div>
  );
}

/** Button that opens the list of languages. Arrows move through it and Escape closes it. */
function LanguageMenu() {
  const m = useT();
  const lang = getLang();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const outside = (e: PointerEvent) => root.current?.contains(e.target as Node) || setOpen(false);
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    opener.current?.focus();
  };
  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === "Escape") close();
    if (e.key === "Tab") setOpen(false);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...root.current!.querySelectorAll<HTMLElement>("[role=menuitemradio]")];
    const step = e.key === "ArrowDown" ? 1 : -1;
    items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length].focus();
  };

  return (
    <div className="language" ref={root}>
      <button ref={opener} className="chip" aria-haspopup="menu" aria-expanded={open} aria-label={`${m.language}: ${languages[lang]}`} onClick={() => setOpen(!open)}>
        <Flag lang={lang} />{lang.toUpperCase()}<Icon name="down" />
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={m.language} onKeyDown={onKeyDown}>
          {(Object.keys(languages) as Lang[]).map((code) => (
            <button key={code} role="menuitemradio" aria-checked={code === lang} lang={code} onClick={() => { setLang(code); close(); }}>
              <Flag lang={code} />{languages[code]}{code === lang && <Icon name="check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Small flag that stands for a language. */
function Flag({ lang }: { lang: Lang }) {
  if (lang === "es") {
    return <svg className="flag" viewBox="0 0 20 14" aria-hidden="true"><rect width="20" height="14" fill="#c60b1e" /><rect y="3.5" width="20" height="7" fill="#ffc400" /></svg>;
  }
  return (
    <svg className="flag" viewBox="0 0 20 14" aria-hidden="true">
      <rect width="20" height="14" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} y={(i * 14) / 13} width="20" height="1.08" fill="#b22234" />)}
      <rect width="8" height="7.54" fill="#3c3b6e" />
    </svg>
  );
}
