/** Reads a saved preference, ignoring browsers that block storage. */
export function load(key: string): string | null {
  try {
    return localStorage.getItem(`dbsnap.${key}`);
  } catch {
    return null;
  }
}

/** Saves a preference, ignoring browsers that block storage. */
export function save(key: string, value: string) {
  try {
    localStorage.setItem(`dbsnap.${key}`, value);
  } catch { /* storage blocked */ }
}
