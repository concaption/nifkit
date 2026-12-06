"use client";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Panel, fmt, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";
import { DOUBLES_SAMPLE } from "./_text/samples";
import { STOPWORDS, round, wordsAt } from "./_text/text";

type Double = { word: string; start: number; end: number; line: number };

/** Adjacent repeated words separated only by whitespace ("the the"), case-insensitive. */
function findDoubles(s: string): Double[] {
  const ws = wordsAt(s);
  const out: Double[] = [];
  for (let k = 1; k < ws.length; k++) {
    const a = ws[k - 1],
      b = ws[k];
    const gap = s.slice(a.i + a.w.length, b.i);
    if (!/^\s+$/.test(gap) || /\n\s*\n/.test(gap)) continue;
    if (a.w.toLocaleLowerCase() !== b.w.toLocaleLowerCase() || /^\d+$/.test(a.w)) continue;
    out.push({ word: b.w, start: a.i + a.w.length, end: b.i + b.w.length, line: s.slice(0, b.i).split("\n").length });
  }
  return out;
}

export default function DuplicateWordFinder({ t, c }: ToolProps) {
  const [s, setS] = useState(DOUBLES_SAMPLE);
  const [skipStop, setSkipStop] = useState(true);
  const [minLen, setMinLen] = useState<number | null>(4);
  const [minCount, setMinCount] = useState<number | null>(3);
  const text = useDeferredValue(s);
  const doubles = useMemo(() => findDoubles(text), [text]);
  const { freq, total } = useMemo(() => {
    const ws = wordsAt(text).map((x) => x.w.toLocaleLowerCase());
    const f = new Map<string, number>();
    ws.forEach((w) => f.set(w, (f.get(w) ?? 0) + 1));
    return { freq: f, total: ws.length };
  }, [text]);
  const over = [...freq.entries()]
    .filter(([w, n]) => n >= (minCount ?? 2) && [...w].length >= (minLen ?? 1) && !/^\d+$/.test(w) && (!skipStop || !STOPWORDS.has(w)))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  const fixed = useMemo(() => {
    let out = "";
    let pos = 0;
    for (const d of doubles) {
      out += text.slice(pos, d.start);
      pos = d.end;
    }
    return out + text.slice(pos);
  }, [doubles, text]);

  const preview: ReactNode[] = [];
  let pos = 0;
  doubles.forEach((d, i) => {
    preview.push(text.slice(pos, d.start));
    preview.push(
      <mark key={i} className="rounded-sm bg-semantic-error/20 text-text-primary">
        {text.slice(d.start, d.end)}
      </mark>,
    );
    pos = d.end;
  });
  preview.push(text.slice(pos));

  return (
    <div className="space-y-4">
      <MiniStats
        items={[
          [t.doubles, doubles.length],
          [t.overused, over.length],
          [t.words, total.toLocaleString()],
          [t.uniqueWords, freq.size.toLocaleString()],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={DOUBLES_SAMPLE} exampleLabel={t.example} />
      {text && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-text-primary">{t.doublesTitle}</h2>
              <Button type="button" size="sm" disabled={!doubles.length} onClick={() => setS(fixed)}>
                {t.fixAll}
              </Button>
            </div>
            {doubles.length ? (
              <>
                <ul className="mb-3 flex flex-wrap gap-2">
                  {doubles.map((d, i) => (
                    <li key={i}>
                      <Badge variant="error">
                        {d.word} {d.word} · {t.lineN} {d.line}
                      </Badge>
                    </li>
                  ))}
                </ul>
                <div className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-surface-section p-3 text-sm leading-6 text-text-secondary" dir="auto">
                  {preview}
                </div>
              </>
            ) : (
              <p className="text-sm text-text-tertiary">{t.noDoubles}</p>
            )}
          </Panel>
          <Panel>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <h2 className="text-sm font-medium text-text-primary">{t.overusedTitle}</h2>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-24">
                  <NumberField label={t.minLength} value={minLen} onChange={setMinLen} min={1} max={30} />
                </div>
                <div className="w-24">
                  <NumberField label={t.minCount} value={minCount} onChange={setMinCount} min={2} />
                </div>
                <Check label={t.skipCommon} v={skipStop} set={setSkipStop} />
              </div>
            </div>
            {over.length ? (
              <ul className="max-h-96 divide-y divide-border overflow-auto text-sm">
                {over.map(([w, n]) => (
                  <li key={w} className="flex justify-between gap-3 py-1.5">
                    <span className="truncate text-text-primary" dir="auto">{w}</span>
                    <span className="tabular-nums text-text-secondary">
                      {fmt(t.times, { n })} · {round((n / Math.max(1, total)) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-text-tertiary">{t.noOverused}</p>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
