import type { KeyboardEventHandler, Ref } from "react";
import { Icon } from "./Icon";

/** Search box with its icon and a hint of the "/" shortcut. */
export function SearchInput({ label, placeholder = label, value, onChange, inputRef, onKeyDown }: {
  label: string; placeholder?: string; value: string; onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>; onKeyDown?: KeyboardEventHandler;
}) {
  return (
    <span className="search">
      <Icon name="search" />
      <input ref={inputRef} type="search" className="input" placeholder={placeholder} aria-label={label} value={value}
        aria-keyshortcuts={inputRef ? "/" : undefined} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} />
      {inputRef && !value && <kbd aria-hidden="true">/</kbd>}
    </span>
  );
}
