"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Panel, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";
import { LINES_SAMPLE } from "./_text/samples";
import { round, splitLines } from "./_text/text";

export default function LineCounter({ t, c }: ToolProps) {
  const [s, setS] = useState(LINES_SAMPLE);
  const [trailing, setTrailing] = useState(false);
  const [trim, setTrim] = useState(true);
  const text = useDeferredValue(s);
  const r = useMemo(() => {
    let lines = text ? splitLines(text) : [];
    if (!trailing && lines.length > 1 && lines[lines.length - 1] === "") lines = lines.slice(0, -1);
    const norm = (l: string) => (trim ? l.trim() : l);
    const nonBlank = lines.map((l, i) => ({ l, i: i + 1, n: [...l].length })).filter((x) => x.l.trim());
    const counts = new Map<string, number>();
    nonBlank.forEach((x) => counts.set(norm(x.l), (counts.get(norm(x.l)) ?? 0) + 1));
    const dupLines = [...counts.values()].filter((n) => n > 1).reduce((a, n) => a + n - 1, 0);
    const byLen = nonBlank.slice().sort((a, b) => b.n - a.n);
    return {
      total: lines.length,
      blank: lines.length - nonBlank.length,
      nonBlank: nonBlank.length,
      unique: counts.size,
      dupLines,
      avg: nonBlank.length ? nonBlank.reduce((a, x) => a + x.n, 0) / nonBlank.length : 0,
      longest: byLen.slice(0, 5),
      shortest: byLen[byLen.length - 1],
      dups: [...counts.entries()].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, 20),
    };
  }, [text, trailing, trim]);
  return (
    <div className="space-y-4">
      <MiniStats
        items={[
          [t.lines, r.total.toLocaleString()],
          [t.nonBlank, r.nonBlank.toLocaleString()],
          [t.blank, r.blank.toLocaleString()],
          [t.unique, r.unique.toLocaleString()],
          [t.duplicates, r.dupLines.toLocaleString()],
          [t.longest, r.longest[0]?.n ?? 0, r.longest[0] ? `${t.lineN} ${r.longest[0].i}` : undefined],
          [t.shortest, r.shortest?.n ?? 0, r.shortest ? `${t.lineN} ${r.shortest.i}` : undefined],
          [t.avgLength, round(r.avg), t.charsUnit],
        ]}
      />
      <div className="panel flex flex-wrap items-end gap-4">
        <Check label={t.countTrailing} v={trailing} set={setTrailing} />
        <Check label={t.trimCompare} v={trim} set={setTrim} />
      </div>
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={LINES_SAMPLE} exampleLabel={t.example} mono />
      {r.nonBlank > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel>
            <h2 className="mb-2 text-sm font-medium text-text-primary">{t.longestLines}</h2>
            <ul className="space-y-1.5 text-sm">
              {r.longest.map((x) => (
                <li key={x.i} className="flex gap-3">
                  <span className="w-14 shrink-0 tabular-nums text-text-muted">
                    {t.lineN} {x.i}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-text-primary" dir="auto" title={x.l}>
                    {x.l}
                  </span>
                  <span className="tabular-nums text-text-secondary">{x.n}</span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel>
            <h2 className="mb-2 text-sm font-medium text-text-primary">{t.repeatedLines}</h2>
            {r.dups.length ? (
              <ul className="space-y-1.5 text-sm">
                {r.dups.map(([l, n]) => (
                  <li key={l} className="flex gap-3">
                    <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-text-primary" dir="auto" title={l}>
                      {l}
                    </span>
                    <span className="tabular-nums text-text-secondary">×{n}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-tertiary">{t.noRepeats}</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
