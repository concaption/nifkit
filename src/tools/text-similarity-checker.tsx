"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, Panel, fmt, type ToolProps } from "./kit";
import { cosine, dice, graphemeList, jaccard, levenshtein, tokenize } from "./_text-3/logic";
import { TextInput } from "./_text/TextInput";

const A = "The quick brown fox jumps over the lazy dog near the river bank.";
const B = "A quick brown fox jumped over a lazy dog by the river.";
// Character-level edit distance is O(n x m); above this many cells we compare words instead.
const MAX_CELLS = 25_000_000;

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export default function TextSimilarityChecker({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [ignoreCase, setIC] = useState(true);
  const [ignorePunct, setIP] = useState(true);
  const [collapse, setCollapse] = useState(true);
  const da = useDeferredValue(a);
  const db = useDeferredValue(b);
  const r = useMemo(() => {
    const prep = (s: string) => {
      let x = s;
      if (ignoreCase) x = x.toLocaleLowerCase();
      if (ignorePunct) x = x.replace(/[\p{P}\p{S}]/gu, " ");
      if (collapse) x = x.replace(/\s+/g, " ").trim();
      return x;
    };
    const pa = prep(da), pb = prep(db);
    const ga = graphemeList(pa), gb = graphemeList(pb);
    const wa = tokenize(pa), wb = tokenize(pb);
    const byChars = ga.length * gb.length <= MAX_CELLS;
    const unitsA = byChars ? ga : wa, unitsB = byChars ? gb : wb;
    const dist = levenshtein(unitsA, unitsB);
    const longest = Math.max(unitsA.length, unitsB.length);
    const lev = longest ? 1 - dist / longest : 1;
    const wordDist = wa.length * wb.length <= MAX_CELLS ? levenshtein(wa, wb) : null;
    return {
      byChars,
      dist,
      lev,
      lenA: unitsA.length,
      lenB: unitsB.length,
      wordDist,
      jac: jaccard(new Set(wa), new Set(wb)),
      cos: cosine(wa, wb),
      dice: dice(pa, pb),
      shared: [...new Set(wa)].filter((w) => wb.includes(w)).length,
      uniqA: new Set(wa).size,
      uniqB: new Set(wb).size,
    };
  }, [da, db, ignoreCase, ignorePunct, collapse]);
  const overall = (r.lev + r.jac + r.cos + r.dice) / 4;
  const metrics: [string, number, string][] = [
    [t.levenshtein, r.lev, fmt(r.byChars ? t.levHint : t.levHintWords, { d: r.dist.toLocaleString(), n: Math.max(r.lenA, r.lenB).toLocaleString() })],
    [t.jaccard, r.jac, fmt(t.jacHint, { s: r.shared, a: r.uniqA, b: r.uniqB })],
    [t.cosine, r.cos, t.cosHint],
    [t.dice, r.dice, t.diceHint],
  ];
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.ignoreCase} v={ignoreCase} set={setIC} />
        <Check label={t.ignorePunct} v={ignorePunct} set={setIP} />
        <Check label={t.collapse} v={collapse} set={setCollapse} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput id="sim-a" value={a} set={setA} c={c} label={t.textA} openLabel={t.openFile} example={A} exampleLabel={t.example} className="min-h-40" />
        <TextInput id="sim-b" value={b} set={setB} c={c} label={t.textB} openLabel={t.openFile} example={B} exampleLabel={t.example} className="min-h-40" />
      </div>
      <Panel className="min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <div className="text-sm text-text-secondary">{t.overall}</div>
            <div className="text-3xl font-semibold tabular-nums text-text-primary" aria-live="polite">
              {pct(overall)}
            </div>
          </div>
          <p className="max-w-md text-xs text-text-tertiary">{t.overallHint}</p>
        </div>
        <ul className="mt-4 space-y-3">
          {metrics.map(([label, v, hint]) => (
            <li key={label}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium text-text-primary">{label}</span>
                <span dir="ltr" className="tabular-nums text-text-primary">
                  {pct(v)}
                </span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-section">
                <div className="h-full rounded-full bg-brand-primary" style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} />
              </div>
              <p className="mt-1 text-xs text-text-tertiary">{hint}</p>
            </li>
          ))}
        </ul>
        {r.wordDist !== null && <p className="mt-3 text-xs text-text-secondary">{fmt(t.wordEdits, { n: r.wordDist.toLocaleString() })}</p>}
      </Panel>
    </div>
  );
}
