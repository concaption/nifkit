// YAML loading with positions, shared by the YAML-based validators. `yaml` (eemeli/yaml) is imported on demand.
import { useEffect, useState } from "react";
import type { Issue } from "./ui";

export type Seg = string | number;
export type YDoc = {
  value: unknown;
  /** Line/col of the deepest existing node on `path` (the key for map entries). */
  at: (path: Seg[]) => { line: number; col: number };
  /** True when the full path exists. */
  has: (path: Seg[]) => boolean;
  startLine: number;
};
export type YamlResult = { docs: YDoc[]; issues: Issue[] };

export async function loadYaml(text: string, opts: { version?: "1.1" | "1.2"; uniqueKeys?: boolean } = {}): Promise<YamlResult> {
  const Y = await import("yaml");
  const lc = new Y.LineCounter();
  const parsed = Y.parseAllDocuments(text, { lineCounter: lc, uniqueKeys: opts.uniqueKeys ?? true, prettyErrors: false, version: opts.version ?? "1.2" });
  const list = Array.isArray(parsed) ? parsed : [];
  const issues: Issue[] = [];
  const pos = (off: number) => {
    const p = lc.linePos(off);
    return { line: p.line, col: p.col };
  };
  const docs: YDoc[] = [];
  for (const d of list) {
    for (const e of d.errors) issues.push({ severity: "error", message: e.message, rule: e.code, ...pos(e.pos[0]) });
    for (const w of d.warnings) issues.push({ severity: "warning", message: w.message, rule: w.code, ...pos(w.pos[0]) });
    let value: unknown = null;
    if (!d.errors.length) {
      try {
        value = d.toJS({ maxAliasCount: 1000 });
      } catch (e) {
        issues.push({ severity: "error", message: (e as Error).message, ...pos(d.range[0]) });
      }
    }
    const walk = (path: Seg[]) => {
      let node: unknown = d.contents;
      let off = (node as { range?: number[] } | null)?.range?.[0] ?? d.range[0];
      let depth = 0;
      for (const seg of path) {
        if (Y.isMap(node)) {
          const pair = node.items.find((p) => (Y.isScalar(p.key) ? String(p.key.value) : String(p.key)) === String(seg));
          if (!pair) break;
          off = (pair.key as { range?: number[] })?.range?.[0] ?? off;
          node = pair.value;
        } else if (Y.isSeq(node)) {
          const item = node.items[Number(seg)];
          if (!item) break;
          off = (item as { range?: number[] }).range?.[0] ?? off;
          node = item;
        } else break;
        depth++;
      }
      return { off, depth };
    };
    docs.push({
      value,
      at: (path) => pos(walk(path).off),
      has: (path) => walk(path).depth === path.length,
      startLine: pos(d.range[0]).line,
    });
  }
  issues.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
  return { docs, issues };
}

/** Run an async computation whenever its inputs change; keeps the latest result, drops stale ones. */
export function useAsync<V>(fn: () => Promise<V>, deps: unknown[]): { value: V | null; busy: boolean; error: string | null } {
  const [state, setState] = useState<{ value: V | null; busy: boolean; error: string | null }>({ value: null, busy: true, error: null });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, busy: true }));
    fn().then(
      (value) => live && setState({ value, busy: false, error: null }),
      (e) => live && setState({ value: null, busy: false, error: String((e as Error)?.message ?? e) }),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Path as a readable string: a.b[0].c */
export function pathStr(path: Seg[]) {
  return path.map((s, i) => (typeof s === "number" ? `[${s}]` : i === 0 ? s : `.${s}`)).join("");
}

/** Closest match from a list (Levenshtein distance <= 2), for "did you mean" hints. */
export function suggest(word: string, list: readonly string[]) {
  let best = "";
  let bestD = 3;
  for (const w of list) {
    const d = lev(word.toLowerCase(), w.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}
function lev(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
}
