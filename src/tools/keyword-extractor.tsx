"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, CopyButton, DownloadButton, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { langName } from "./_ai-writing/detect";
import { blend, dedupe, rake, tfidf } from "./_ai-writing/keywords";
import { ARTICLE } from "./_ai-writing/samples";
import { STOP_LANGS, stopWords, toCsv } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";

type Method = "blend" | "rake" | "tfidf";

export default function KeywordExtractor({ t, c }: ToolProps) {
  const [text, setText] = useState(ARTICLE);
  const [method, setMethod] = useState<Method>("blend");
  const [maxWords, setMaxWords] = useState(3);
  const [limit, setLimit] = useState<number | null>(20);
  const [lang, setLang] = useState("en");
  const [repeated, setRepeated] = useState(false);
  const [noOverlap, setNoOverlap] = useState(true);

  const deferred = useDeferredValue(text);
  const list = useMemo(() => {
    if (!deferred.trim()) return [];
    const stop = stopWords(lang);
    const r = method === "tfidf" ? [] : rake(deferred, stop, maxWords);
    const f = method === "rake" ? [] : tfidf(deferred, stop, maxWords);
    let out = method === "rake" ? r : method === "tfidf" ? f : blend(r, f);
    if (repeated) out = out.filter((k) => k.count > 1);
    if (noOverlap) out = dedupe(out);
    return out.slice(0, Math.max(1, limit ?? 20));
  }, [deferred, method, maxWords, lang, repeated, noOverlap, limit]);

  const max = list[0]?.score || 1;
  const commaList = list.map((k) => k.term).join(", ");
  const lines = list.map((k) => k.term).join("\n");
  const csv = toCsv([[t.rank, t.keyword, t.score, t.count], ...list.map((k, i) => [i + 1, k.term, (k.score / max).toFixed(3), k.count])]);

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={ARTICLE} exampleLabel={t.example} />
      <Controls>
        <Segmented
          label={t.method}
          showLabel
          value={method}
          onChange={setMethod}
          options={[
            { value: "blend", label: t.blend },
            { value: "rake", label: "RAKE" },
            { value: "tfidf", label: "TF-IDF" },
          ]}
        />
        <div className="w-44">
          <Slider label={t.maxWords} value={maxWords} onChange={setMaxWords} min={1} max={5} step={1} showValue thumbLabel={t.maxWords} />
        </div>
        <NumberField label={t.limit} value={limit} onChange={setLimit} min={1} max={500} className="w-28" />
        <Select label={t.lang} value={lang} onChange={setLang} containerClassName="w-40" options={STOP_LANGS.map((l) => ({ value: l, label: langName(l) }))} />
        <Check label={t.repeated} v={repeated} set={setRepeated} />
        <Check label={t.noOverlap} v={noOverlap} set={setNoOverlap} />
      </Controls>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-text-primary">{fmt(t.found, { n: list.length })}</p>
          <div className="flex flex-wrap gap-1.5">
            <CopyButton text={commaList} c={c} />
            <DownloadButton data={lines} filename="keywords.txt" c={c} label="TXT" />
            <DownloadButton data={csv} filename="keywords.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
          </div>
        </div>
        {list.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-tertiary">{t.empty}</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5" dir="auto">
              {list.slice(0, 30).map((k) => (
                <span key={k.term} className="rounded-lg border border-border bg-surface-section px-2 py-1 text-text-primary" style={{ fontSize: `${12 + Math.round((k.score / max) * 6)}px` }}>
                  {k.term}
                </span>
              ))}
            </div>
            <ol className="divide-y divide-border">
              {list.map((k, i) => (
                <li key={k.term} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-6 shrink-0 tabular-nums text-text-tertiary">{i + 1}</span>
                  <span className="min-w-0 flex-1 break-words font-medium text-text-primary" dir="auto">
                    {k.term}
                  </span>
                  <span className="hidden w-32 shrink-0 sm:block" aria-hidden="true">
                    <span className="block h-2 overflow-hidden rounded-full bg-surface-section">
                      <span className="block h-full rounded-full bg-brand-primary/70" style={{ width: `${Math.max(3, (k.score / max) * 100)}%` }} />
                    </span>
                  </span>
                  <span className="w-12 shrink-0 text-end tabular-nums text-text-secondary" title={t.score}>
                    {(k.score / max).toFixed(2)}
                  </span>
                  <span className="w-12 shrink-0 text-end tabular-nums text-text-tertiary" title={t.count}>
                    {fmt(t.times, { n: k.count })}
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
