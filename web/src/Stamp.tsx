/** Hashes text into an unsigned 32-bit number (FNV-1a with a final mix). */
function hash(text: string): number {
  let h = 2166136261;
  for (const char of text) h = Math.imul(h ^ char.codePointAt(0)!, 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * Mark of a database, always the same for the same name: four rows of data of
 * different lengths. It helps to tell at a glance which database a view or a dialog is about.
 */
export function Stamp({ name, size = 36 }: { name: string; size?: number }) {
  const h = hash(name);
  return (
    <svg className="stamp" width={size} height={size} viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="var(--stamp)" />
      {[0, 1, 2, 3].map((row) => {
        const bits = (h >>> (4 + row * 5)) & 31;
        const width = 6 + (bits % 4) * 4;
        const x = bits & 16 ? 27 - width : 9;
        return <rect key={row} x={x} y={8 + row * 5.5} width={width} height="3.5" rx="1.75" fill="#fff" opacity={bits & 8 ? 1 : 0.6} />;
      })}
    </svg>
  );
}
