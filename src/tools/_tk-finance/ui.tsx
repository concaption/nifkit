"use client";
// UI shared by the tk-finance, tk-saas and tk-social packs: URL-backed string fields and a "figures and source" note.
// Number inputs, headline, tables and charts come from the finance pack (src/tools/_finance/ui.tsx).
import { useState, type ReactNode } from "react";
import { useUrlState, type UrlField } from "../kit";
import { parseNum } from "../_finance/num";

export { Num, Headline, DataTable, LineChart, StackedBars, SplitBar, Chips } from "../_finance/ui";
export { parseNum, nf, plain, toCsv, pct } from "../_finance/num";

/**
 * Mirror a set of string states into the query string, so a shared link reopens the same numbers.
 * `map` = { param: [value, setValue] }. Defaults (left out of the URL) are the values on first render.
 */
export function useUrlFields(map: Record<string, readonly [string, (v: string) => void]>) {
  const [defs] = useState(() => Object.fromEntries(Object.entries(map).map(([k, [v]]) => [k, v])));
  const fields: Record<string, UrlField<string>> = {};
  for (const [k, [v, set]] of Object.entries(map)) fields[k] = { value: v, set, default: defs[k], maxLen: 60 };
  return useUrlState(fields);
}

/** Small bordered note naming the figures' year and source. */
export function SourceNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-border bg-surface-section px-3.5 py-2.5 text-xs leading-5 text-text-secondary">{children}</p>;
}

/** Muted paragraph. */
export function Note({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-5 text-text-tertiary">{children}</p>;
}

/** Parse a percent field into a decimal ("7" -> 0.07); NaN when empty. */
export function pctOf(s: string): number {
  return parseNum(String(s).replace(/%/g, "")) / 100;
}
