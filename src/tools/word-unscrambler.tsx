"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Spinner } from "@/components/ui/Spinner";
import { Check, Controls, CopyButton, ErrorText, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { fits, patternRe, rackOf, scrabbleScore } from "./_text-3/logic";

let cache: string[] | null = null;
async function loadWords(): Promise<string[]> {
  if (cache) return cache;
  // ~275,000 English words (MIT, an-array-of-english-words), a separate chunk fetched on first use.
  const mod = await import("an-array-of-english-words");
  const all = (mod.default ?? mod) as unknown as string[];
  cache = all.filter((w) => /^[a-z]+$/.test(w));
  return cache;
}

export default function WordUnscrambler({ t, c }: ToolProps) {
  const [words, setWords] = useState<string[] | null>(cache);
  const [err, setErr] = useState<string | null>(null);
  const [letters, setLetters] = useState("retains?");
  const [pattern, setPattern] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [contains, setContains] = useState("");
  const [minLen, setMinLen] = useState<number | null>(3);
  const [exact, setExact] = useState(false);
  const [sort, setSort] = useState<"length" | "score" | "alpha">("length");
  useEffect(() => {
    if (words) return;
    loadWords().then(setWords, (e) => setErr(String(e)));
  }, [words]);
  const q = useDeferredValue({ letters, pattern, starts, ends, contains, minLen, exact });
  const r = useMemo(() => {
    if (!words) return null;
    const { rack, blanks, size } = rackOf(q.letters);
    if (!size && !q.pattern.trim()) return { groups: [] as [number, string[]][], total: 0, rack, empty: true };
    const re = patternRe(q.pattern);
    const st = q.starts.toLowerCase().replace(/[^a-z]/g, ""), en = q.ends.toLowerCase().replace(/[^a-z]/g, ""), co = q.contains.toLowerCase().replace(/[^a-z]/g, "");
    const min = Math.max(1, q.minLen ?? 1);
    const hits: string[] = [];
    for (const w of words) {
      if (w.length < min) continue;
      if (size && (w.length > size || (q.exact && w.length !== size))) continue;
      if (st && !w.startsWith(st)) continue;
      if (en && !w.endsWith(en)) continue;
      if (co && !w.includes(co)) continue;
      if (re && !re.test(w)) continue;
      if (size && !fits(w, rack, blanks)) continue;
      hits.push(w);
    }
    const score = (w: string) => scrabbleScore(w, rack);
    const groups = new Map<number, string[]>();
    for (const w of hits) {
      const g = groups.get(w.length);
      if (g) g.push(w);
      else groups.set(w.length, [w]);
    }
    const sorted = [...groups.entries()].sort((a, b) => b[0] - a[0]);
    for (const [, list] of sorted) list.sort(sort === "score" ? (a, b) => score(b) - score(a) || a.localeCompare(b) : (a, b) => a.localeCompare(b));
    if (sort === "alpha") return { groups: [[0, hits.sort()]] as [number, string[]][], total: hits.length, rack, empty: false };
    if (sort === "score") return { groups: [[0, hits.sort((a, b) => score(b) - score(a) || b.length - a.length || a.localeCompare(b))]] as [number, string[]][], total: hits.length, rack, empty: false };
    return { groups: sorted, total: hits.length, rack, empty: false };
  }, [words, q, sort]);
  const all = r ? r.groups.flatMap(([, l]) => l).join("\n") : "";
  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="wu-letters">
            {t.letters}
          </label>
          <input id="wu-letters" className="field font-mono text-lg tracking-widest" dir="ltr" value={letters} onChange={(e) => setLetters(e.target.value.slice(0, 20))} placeholder="aeinrst?" spellCheck={false} autoComplete="off" />
          <p className="mt-1 text-xs text-text-tertiary">{t.lettersHint}</p>
        </div>
        <NumberField label={t.minLen} value={minLen} onChange={setMinLen} min={1} max={20} className="w-28" />
        <Check label={t.exact} v={exact} set={setExact} />
        <Segmented
          label={t.sort}
          showLabel
          value={sort}
          onChange={setSort}
          options={[
            { value: "length", label: t.byLength },
            { value: "score", label: t.byScore },
            { value: "alpha", label: t.byAlpha },
          ]}
        />
      </Controls>
      <Controls>
        {(
          [
            ["wu-pattern", t.pattern, pattern, setPattern, "c?t*"],
            ["wu-starts", t.starts, starts, setStarts, ""],
            ["wu-ends", t.ends, ends, setEnds, ""],
            ["wu-contains", t.contains, contains, setContains, ""],
          ] as const
        ).map(([id, label, v, set, ph]) => (
          <div key={id} className="w-36">
            <label className="label" htmlFor={id}>
              {label}
            </label>
            <input id={id} className="field font-mono" dir="ltr" value={v} onChange={(e) => set(e.target.value.slice(0, 20))} placeholder={ph} spellCheck={false} autoComplete="off" />
          </div>
        ))}
        <p className="basis-full text-xs text-text-tertiary">{t.patternHint}</p>
      </Controls>
      <ErrorText msg={err} />
      {!words && !err && (
        <Panel className="flex items-center gap-3 text-sm text-text-secondary">
          <Spinner size="sm" label={t.loading} /> {t.loading}
        </Panel>
      )}
      {r && (
        <Panel className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-secondary" aria-live="polite">
              {r.empty ? t.enter : fmt(t.found, { n: r.total.toLocaleString() })}
            </p>
            {r.total > 0 && <CopyButton text={all} c={c} />}
          </div>
          {r.groups.map(([len, list]) => (
            <section key={len}>
              {len > 0 && <h2 className="mb-2 text-sm font-medium text-text-primary">{fmt(t.lettersGroup, { n: len, count: list.length })}</h2>}
              <div dir="ltr" className="flex flex-wrap gap-1.5">
                {list.slice(0, 400).map((w) => (
                  <span key={w} className="rounded-lg border border-border bg-surface-section px-2 py-1 font-mono text-sm text-text-primary">
                    {w}
                    {sort === "score" && <sub className="ms-1 text-[11px] text-text-tertiary">{scrabbleScore(w, r.rack)}</sub>}
                  </span>
                ))}
                {list.length > 400 && <span className="px-2 py-1 text-sm text-text-tertiary">{fmt(t.more, { n: (list.length - 400).toLocaleString() })}</span>}
              </div>
            </section>
          ))}
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
