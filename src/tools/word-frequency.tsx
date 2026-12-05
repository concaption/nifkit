"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Check, Controls, CopyButton, download, DownloadButton, Panel, Segmented, type ToolProps } from "./kit";
import { cloudPng, cloudSvg, layoutCloud, type Placed } from "./_ai-writing/cloud";
import { langName } from "./_ai-writing/detect";
import { FreqTable } from "./_ai-writing/FreqTable";
import { MiniStats } from "./_ai-writing/MiniStats";
import { ARTICLE } from "./_ai-writing/samples";
import { ngrams, STOP_LANGS, stopWords, toCsv, words } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";

type N = "1" | "2" | "3";
const CW = 800;
const CH = 480;

export default function WordFrequency({ t, c }: ToolProps) {
  const [text, setText] = useState(ARTICLE);
  const [n, setN] = useState<N>("1");
  const [useStop, setUseStop] = useState(true);
  const [lang, setLang] = useState("en");
  const [lower, setLower] = useState(true);
  const [nums, setNums] = useState(false);
  const [minLen, setMinLen] = useState<number | null>(2);
  const [minCount, setMinCount] = useState<number | null>(1);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"table" | "cloud">("table");
  const [cloudN, setCloudN] = useState<number | null>(80);
  const [placed, setPlaced] = useState<Placed[]>([]);

  const deferred = useDeferredValue(text);
  const all = useMemo(
    () => ngrams(deferred, +n, { lower, stop: useStop ? stopWords(lang) : null, minLen: minLen ?? 1, numbers: nums }).filter((g) => g.count >= (minCount ?? 1)),
    [deferred, n, lower, useStop, lang, minLen, nums, minCount],
  );
  const totalWords = useMemo(() => words(deferred).length, [deferred]);
  // Share is against all n-grams of this size in the text (before filters), so percentages stay comparable.
  const totalGrams = Math.max(0, totalWords - (+n - 1));
  const rows = useMemo(() => {
    const s = q.trim().toLocaleLowerCase();
    return s ? all.filter((r) => r.term.toLocaleLowerCase().includes(s)) : all;
  }, [all, q]);
  const unique = useMemo(() => new Set(words(deferred).map((w) => w.toLocaleLowerCase())).size, [deferred]);

  useEffect(() => {
    if (view !== "cloud") return;
    const id = setTimeout(() => setPlaced(layoutCloud(all.slice(0, Math.min(200, cloudN ?? 80)), CW, CH, { rotate: n === "1" })), 50);
    return () => clearTimeout(id);
  }, [view, all, cloudN, n]);

  const csv = useMemo(() => toCsv([[t.term, t.count, t.share], ...rows.map((r) => [r.term, r.count, totalGrams ? ((r.count / totalGrams) * 100).toFixed(3) : "0"])]), [rows, totalGrams, t]);
  const plain = useMemo(() => rows.map((r) => `${r.term}\t${r.count}`).join("\n"), [rows]);
  const svg = useMemo(() => (placed.length ? cloudSvg(placed, CW, CH) : ""), [placed]);

  return (
    <div className="space-y-4">
      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={ARTICLE} exampleLabel={t.example} />
      <Controls>
        <Segmented
          label={t.phrase}
          showLabel
          value={n}
          onChange={setN}
          options={[
            { value: "1", label: t.n1 },
            { value: "2", label: t.n2 },
            { value: "3", label: t.n3 },
          ]}
        />
        <Check label={t.stop} v={useStop} set={setUseStop} />
        {useStop && <Select label={t.stopLang} value={lang} onChange={setLang} containerClassName="w-40" options={STOP_LANGS.map((l) => ({ value: l, label: langName(l) }))} />}
        <Check label={t.ignoreCase} v={lower} set={setLower} />
        <Check label={t.numbers} v={nums} set={setNums} />
        {n === "1" && <NumberField label={t.minLen} value={minLen} onChange={setMinLen} min={1} max={30} className="w-28" />}
        <NumberField label={t.minCount} value={minCount} onChange={setMinCount} min={1} className="w-28" />
      </Controls>

      <MiniStats
        items={[
          [t.totalWords, totalWords.toLocaleString()],
          [t.uniqueWords, unique.toLocaleString()],
          [n === "1" ? t.listedWords : t.listedPhrases, all.length.toLocaleString()],
          [t.lexical, totalWords ? `${Math.round((unique / totalWords) * 100)}%` : "0%"],
        ]}
      />

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Segmented
            label={t.view}
            value={view}
            onChange={setView}
            options={[
              { value: "table", label: t.table },
              { value: "cloud", label: t.cloud },
            ]}
          />
          {view === "table" ? (
            <div className="flex flex-wrap items-center gap-2">
              <SearchInput value={q} onChange={setQ} placeholder={t.search} ariaLabel={t.search} size="sm" className="w-48" />
              <CopyButton text={plain} c={c} />
              <DownloadButton data={csv} filename="word-frequency.csv" type="text/csv;charset=utf-8" c={c} label="CSV" />
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-2">
              <NumberField label={t.cloudWords} value={cloudN} onChange={setCloudN} min={5} max={200} className="w-28" />
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!svg} onClick={() => download(svg, "word-cloud.svg", "image/svg+xml")}>
                <Download size={15} aria-hidden="true" />
                SVG
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!placed.length} onClick={async () => { const b = await cloudPng(placed, CW, CH); if (b) download(b, "word-cloud.png"); }}>
                <Download size={15} aria-hidden="true" />
                PNG
              </Button>
            </div>
          )}
        </div>
        {view === "table" ? (
          <FreqTable rows={rows} total={totalGrams} labels={{ rank: "#", term: n === "1" ? t.word : t.phraseCol, count: t.count, share: t.share, more: t.more, empty: t.empty }} />
        ) : placed.length ? (
          <div className="overflow-hidden rounded-xl border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`} alt={t.cloudAlt} className="h-auto w-full" />
          </div>
        ) : (
          <p className="py-6 text-center text-sm text-text-tertiary">{t.empty}</p>
        )}
      </Panel>
    </div>
  );
}
