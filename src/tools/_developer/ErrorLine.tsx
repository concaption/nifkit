"use client";
/** Shows the source line an error points at, with a caret under the column. */
export function ErrorLine({ src, line, col }: { src: string; line: number | null; col: number | null }) {
  if (!line) return null;
  const lines = src.split(/\r?\n/);
  const text = lines[line - 1];
  if (text === undefined) return null;
  const from = Math.max(0, (col ?? 1) - 60);
  const shown = text.slice(from, from + 120);
  return (
    <pre className="mt-2 overflow-auto rounded-xl border border-semantic-error/40 bg-semantic-error/5 p-3 font-mono text-[13px] leading-5 text-text-primary" dir="ltr">
      <span className="select-none text-text-muted">{String(line).padStart(4, " ")} | </span>
      {shown}
      {col ? "\n" + " ".repeat(7 + Math.max(0, col - 1 - from)) + "^" : ""}
    </pre>
  );
}
