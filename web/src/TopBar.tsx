import { useT } from "./i18n";
import { Preferences } from "./Preferences";

/** Bar at the top of every view: the project's name on the left and its preferences on the right. */
export function TopBar() {
  const m = useT();
  return (
    <header className="topbar">
      <svg className="brand-mark" viewBox="0 0 34 34" aria-hidden="true">
        <rect width="34" height="34" rx="10" fill="#ffc233" />
        <path d="M9.5 12.5A9 9 0 1 1 8 17M9 7.5v5.3h5.3" fill="none" stroke="#221700" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M13.5 15h8M13.5 19.5h5" stroke="#221700" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <div className="brand-text"><strong>dbsnap</strong><small>{m.tagline}</small></div>
      <Preferences />
    </header>
  );
}
