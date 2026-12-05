"use client";
import { useEffect, useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { extractText, sentences, words, type PageText } from "./_pdf-2/text";
import { DataTable, Progress } from "./_pdf-2/ui";

function duration(minutes: number, t: Record<string, string>) {
  if (minutes < 1) return fmt(t.seconds, { n: Math.max(1, Math.round(minutes * 60)) });
  if (minutes < 60) return fmt(t.minutes, { n: Math.round(minutes) });
  return fmt(t.hours, { h: Math.floor(minutes / 60), m: Math.round(minutes % 60) });
}

export default function PdfWordCounter({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [pages, setPages] = useState<PageText[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [wpm, setWpm] = useState<number | null>(238);
  const [skipShort, setSkipShort] = useState(true);

  useEffect(() => {
    setPages([]);
    setErr("");
    if (!pdf.bytes) return;
    let live = true;
    extractText(pdf.bytes, (n, total) => live && setProgress(fmt(t.reading, { n, total })))
      .then((p) => live && setPages(p))
      .catch(() => live && setErr(t.failed))
      .finally(() => live && setProgress(""));
    return () => {
      live = false;
    };
  }, [pdf.bytes, t]);

  const stats = useMemo(() => {
    const per = pages.map((p) => {
      const w = words(p.text);
      return { n: p.n, words: w.length, chars: p.text.replace(/\n/g, "").length, noSpace: p.text.replace(/\s/g, "").length, w };
    });
    const all = pages.map((p) => p.text).join("\n");
    const freq = new Map<string, number>();
    for (const p of per) for (const w of p.w) {
      const k = w.toLocaleLowerCase();
      if (skipShort && [...k].length < 4 && !/[぀-鿿]/.test(k)) continue;
      freq.set(k, (freq.get(k) ?? 0) + 1);
    }
    return {
      per,
      words: per.reduce((s, p) => s + p.words, 0),
      chars: per.reduce((s, p) => s + p.chars, 0),
      noSpace: per.reduce((s, p) => s + p.noSpace, 0),
      sentences: sentences(all.replace(/\n+/g, " ")),
      unique: new Set(per.flatMap((p) => p.w.map((w) => w.toLocaleLowerCase()))).size,
      empty: per.filter((p) => p.words === 0).length,
      top: [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20),
    };
  }, [pages, skipShort]);

  const text = pages.map((p) => p.text).join("\n\n");
  const csv = ["page,words,characters,characters_no_spaces", ...stats.per.map((p) => `${p.n},${p.words},${p.chars},${p.noSpace}`)].join("\n");
  const name = baseName(pdf.file?.name ?? "pdf");

  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <Progress text={progress} />
      <ErrorText msg={err} />
      {pages.length > 0 && (
        <>
          <Stats>
            <Stat label={t.words} value={stats.words.toLocaleString()} />
            <Stat label={t.characters} value={stats.chars.toLocaleString()} />
            <Stat label={t.noSpaces} value={stats.noSpace.toLocaleString()} />
            <Stat label={t.sentences} value={stats.sentences.toLocaleString()} />
            <Stat label={t.uniqueWords} value={stats.unique.toLocaleString()} />
            <Stat label={t.perPage} value={Math.round(stats.words / pages.length).toLocaleString()} />
            <Stat label={t.readingTime} value={duration(stats.words / (wpm || 238), t)} />
            <Stat label={t.speakingTime} value={duration(stats.words / 150, t)} />
          </Stats>
          {stats.empty > 0 && <p className="text-sm text-semantic-warning">{fmt(t.emptyPages, { n: stats.empty })}</p>}
          <Controls>
            <NumberField label={t.wpm} value={wpm} onChange={setWpm} min={50} max={1000} step={10} className="w-40" />
            <Check label={t.skipShort} v={skipShort} set={setSkipShort} />
            <div className="ms-auto flex flex-wrap gap-2">
              <CopyButton text={text} c={c} />
              <DownloadButton data={text} filename={`${name}.txt`} c={c} label={t.downloadText} />
              <DownloadButton data={csv} filename={`${name}-word-count.csv`} type="text/csv" c={c} label={t.downloadCsv} />
            </div>
          </Controls>
          <div className="grid gap-4 lg:grid-cols-2">
            <DataTable numeric={[0, 1, 2, 3]} head={[t.page, t.words, t.characters, t.noSpaces]} rows={stats.per.map((p) => [p.n, p.words.toLocaleString(), p.chars.toLocaleString(), p.noSpace.toLocaleString()])} className="max-h-[28rem]" />
            <DataTable numeric={[1]} head={[t.topWords, t.count]} rows={stats.top.map(([w, n]) => [<span key="w" dir="auto">{w}</span>, n])} className="max-h-[28rem]" />
          </div>
        </>
      )}
    </div>
  );
}
