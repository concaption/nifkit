"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Controls, ErrorText, MoreOptions, Output, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { nextFrame, openPdfjs, tryRanges } from "./_pdf/core";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { itemsToLines, linesToParagraphs, textItems } from "./_pdf/text";

export default function PdfToText({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [pages, setPages] = useState<string[][]>([]);
  const [range, setRange] = useState("");
  const [layout, setLayout] = useState<"lines" | "paragraphs">("lines");
  const [markers, setMarkers] = useState(true);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!pdf.bytes) return setPages([]);
    let live = true;
    (async () => {
      setErr("");
      try {
        const doc = await openPdfjs(pdf.bytes!);
        const out: string[][] = [];
        for (let i = 1; i <= doc.numPages && live; i++) {
          setProgress(`${i} / ${doc.numPages}`);
          const page = await doc.getPage(i);
          out.push(itemsToLines(await textItems(page)));
          page.cleanup();
          if (i % 5 === 0) await nextFrame();
        }
        doc.destroy();
        if (live) setPages(out);
      } catch {
        if (live) setErr(t.failed);
      }
      if (live) setProgress("");
    })();
    return () => {
      live = false;
    };
  }, [pdf.bytes, t.failed]);

  const idx = tryRanges(range, pages.length);
  const text = (idx ?? [])
    .map((i) => {
      const body = layout === "paragraphs" ? linesToParagraphs(pages[i]).join("\n\n") : pages[i].join("\n");
      return markers ? `--- ${fmt(t.page, { n: i + 1 })} ---\n${body}` : body;
    })
    .join(markers ? "\n\n" : "\n\f\n")
    .trim();
  const words = text.match(/\S+/g)?.length ?? 0;
  const empty = pages.length > 0 && pages.every((p) => !p.join("").trim());
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {progress && (
        <p className="text-sm text-text-secondary tabular-nums">
          {c.processing} {progress}
        </p>
      )}
      <ErrorText msg={err} />
      {pages.length > 0 && (
        <>
          <Controls>
            <Segmented
              showLabel
              label={t.layout}
              value={layout}
              onChange={setLayout}
              options={[
                { value: "lines", label: t.keepLines },
                { value: "paragraphs", label: t.paragraphs },
              ]}
            />
            <MoreOptions c={c} className="w-full">
              <div className="w-44">
                <Input label={t.pagesLabel} placeholder={t.allPages} dir="ltr" className="font-mono" value={range} onChange={(e) => setRange(e.target.value)} error={idx ? undefined : t.badRange} />
              </div>
              <Check label={t.pageMarkers} v={markers} set={setMarkers} />
            </MoreOptions>
          </Controls>
          <p className="text-sm text-text-secondary tabular-nums" aria-live="polite">
            {fmt(t.statsLine, { pages: idx?.length ?? 0, words: words.toLocaleString(), chars: text.length.toLocaleString() })}
          </p>
          {empty && <p className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 p-3 text-sm text-text-primary">{t.noText}</p>}
          <Output value={text} c={c} label={t.extracted} rows={14} mono={false} filename={`${baseName(pdf.file?.name ?? "document")}.txt`} />
        </>
      )}
    </div>
  );
}
