"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { RangeSlider } from "@/components/ui/Slider";
import { Check, Controls, DownloadButton, Panel, type ToolProps } from "./kit";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";
import { PHRASES_SAMPLE } from "./_text/samples";
import { STOPWORDS, csv, wordsAt } from "./_text/text";

type Phrase = { p: string; n: number; len: number };

function find(text: string, min: number, max: number, minCount: number, ci: boolean, skipStop: boolean, collapse: boolean): Phrase[] {
  // Phrases never cross sentence punctuation or blank lines.
  const chunks = text.split(/[.!?;:。！？\n]+\s*|\n\s*\n/);
  const counts = new Map<string, number>();
  for (const chunk of chunks) {
    const ws = wordsAt(chunk).map((x) => (ci ? x.w.toLocaleLowerCase() : x.w));
    for (let n = min; n <= max; n++) {
      for (let i = 0; i + n <= ws.length; i++) {
        const slice = ws.slice(i, i + n);
        if (skipStop && slice.every((w) => STOPWORDS.has(w.toLowerCase()))) continue;
        if (skipStop && (STOPWORDS.has(slice[0].toLowerCase()) && STOPWORDS.has(slice[n - 1].toLowerCase())) && n === 2) continue;
        const key = slice.join(" ");
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  let list = [...counts.entries()].filter(([, n]) => n >= minCount).map(([p, n]) => ({ p, n, len: p.split(" ").length }));
  if (collapse && list.length < 5000) {
    // drop a phrase when a longer repeated phrase contains it with the same count
    const longer = list.slice().sort((a, b) => b.len - a.len);
    list = list.filter((x) => !longer.some((y) => y.len > x.len && y.n === x.n && ` ${y.p} `.includes(` ${x.p} `)));
  }
  return list.sort((a, b) => b.n - a.n || b.len - a.len || a.p.localeCompare(b.p));
}

export default function RepeatedPhraseFinder({ t, c }: ToolProps) {
  const [s, setS] = useState(PHRASES_SAMPLE);
  const [range, setRange] = useState<[number, number]>([2, 5]);
  const [minCount, setMinCount] = useState<number | null>(2);
  const [ci, setCi] = useState(true);
  const [skipStop, setSkipStop] = useState(true);
  const [collapse, setCollapse] = useState(true);
  const text = useDeferredValue(s);
  const list = useMemo(() => (text.trim() ? find(text, range[0], range[1], minCount ?? 2, ci, skipStop, collapse) : []), [text, range, minCount, ci, skipStop, collapse]);
  const shown = list.slice(0, 300);
  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-56 flex-1">
          <RangeSlider label={t.phraseLength} value={range} onChange={setRange} min={2} max={10} step={1} showValue formatValue={(v) => `${v}`} />
        </div>
        <div className="w-28">
          <NumberField label={t.minCount} value={minCount} onChange={setMinCount} min={2} />
        </div>
        <Check label={t.ignoreCase} v={ci} set={setCi} />
        <Check label={t.skipCommon} v={skipStop} set={setSkipStop} />
        <Check label={t.collapse} v={collapse} set={setCollapse} />
      </Controls>
      <MiniStats
        items={[
          [t.phrases, list.length.toLocaleString()],
          [t.mostRepeated, list[0]?.n ?? 0, list[0]?.p],
        ]}
      />
      <TextInput value={s} set={setS} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={PHRASES_SAMPLE} exampleLabel={t.example} />
      {list.length > 0 && (
        <Panel className="overflow-auto p-0">
          <div className="flex items-center justify-between gap-2 p-3">
            <h2 className="text-sm font-medium text-text-primary">{t.results}</h2>
            <DownloadButton data={csv([[t.phrase, t.words, t.count], ...list.map((x) => [x.p, x.len, x.n])])} filename="repeated-phrases.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
          </div>
          <table className="w-full text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t.phrase}</th>
                <th className="px-3 py-2 text-end font-medium">{t.words}</th>
                <th className="px-3 py-2 text-end font-medium">{t.count}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((x) => (
                <tr key={x.p} className="border-t border-border">
                  <td className="break-words px-3 py-1.5 text-text-primary" dir="auto">{x.p}</td>
                  <td className="px-3 py-1.5 text-end tabular-nums text-text-secondary">{x.len}</td>
                  <td className="px-3 py-1.5 text-end font-medium tabular-nums text-text-primary">{x.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
