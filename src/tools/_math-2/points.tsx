"use client";
// Labelled point inputs (x, y and optional z) used by the coordinate tools.
import { Num } from "../_converters-2/ui";

export function PointInput({ label, value, onChange, dims = 2, bad }: { label: string; value: string[]; onChange: (v: string[]) => void; dims?: 2 | 3; bad?: boolean[] }) {
  const axes = ["x", "y", "z"].slice(0, dims);
  return (
    <fieldset className="min-w-0">
      <legend className="label">{label}</legend>
      <div className={dims === 3 ? "grid grid-cols-3 gap-2" : "grid grid-cols-2 gap-2"}>
        {axes.map((a, i) => (
          <Num key={a} ariaLabel={`${label} ${a}`} prefix={a} value={value[i] ?? ""} onChange={(s) => onChange(value.map((v, j) => (j === i ? s : v)))} invalid={bad?.[i]} />
        ))}
      </div>
    </fieldset>
  );
}

/** Parse a list of numeric strings; `bad` flags the entries that are filled but not numbers. */
export function nums(parse: (s: string) => number, vals: string[]) {
  const n = vals.map(parse);
  return { n, bad: vals.map((s, i) => !!s.trim() && !Number.isFinite(n[i])), ok: n.every(Number.isFinite) };
}
