"use client";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, MoreOptions, Output, Panel, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, nextFrame, openPdfjs, tryRanges } from "./_pdf/core";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PROSE } from "./_text/md";
import { useMarkdown } from "./_text/useMarkdown";
import { toMarkdown, type PageIn } from "./_pdf-6/markdown";
import { pageInput } from "./_pdf-6/extract";
import { buildMdSample } from "./_pdf-6/samples";

const sample = async () => [new File([(await buildMdSample(await loadPdfLib())) as BlobPart], "getting-started.pdf", { type: "application/pdf" })];

export default function PdfToMarkdown({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [pages, setPages] = useState<PageIn[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [range, setRange] = useState("");
  const [view, setView] = useState<"md" | "preview">("md");
  const [strip, setStrip] = useState(true);
  const [breaks, setBreaks] = useState(false);
  const [tables, setTables] = useState(true);
  const [boldH, setBoldH] = useState(true);

  useEffect(() => {
    if (!pdf.bytes) return setPages([]);
    let live = true;
    (async () => {
      setErr("");
      setPages([]);
      try {
        const doc = await openPdfjs(pdf.bytes!);
        const out: PageIn[] = [];
        for (let i = 1; i <= doc.numPages && live; i++) {
          setProgress(`${i} / ${doc.numPages}`);
          const page = await doc.getPage(i);
          out.push(await pageInput(page as never));
          page.cleanup();
          if (i % 3 === 0) await nextFrame();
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
  const md = useMemo(() => (idx && pages.length ? toMarkdown(idx.map((i) => pages[i]), { stripRepeats: strip, pageBreaks: breaks, tables, boldHeadings: boldH }) : ""), [pages, idx?.join(","), strip, breaks, tables, boldH]); // eslint-disable-line react-hooks/exhaustive-deps
  const { html } = useMarkdown(view === "preview" ? md : "", { newTab: true });
  const empty = pages.length > 0 && pages.every((p) => !p.runs.some((r) => r.str.trim()));
  const stats = {
    h: (md.match(/^#{1,6} /gm) ?? []).length,
    li: (md.match(/^\s*(-|\d+\.) /gm) ?? []).length,
    tables: (md.match(/^\| --- /gm) ?? []).length,
    words: md.match(/[\p{L}\p{N}]+/gu)?.length ?? 0,
  };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={sample} />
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
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "md", label: t.v_md },
                { value: "preview", label: t.v_preview },
              ]}
            />
            <MoreOptions c={c} className="w-full">
              <div className="w-44">
                <Input label={t.pagesLabel} placeholder={t.allPages} dir="ltr" className="font-mono" value={range} onChange={(e) => setRange(e.target.value)} error={idx ? undefined : t.badRange} />
              </div>
              <Check label={t.strip} v={strip} set={setStrip} />
              <Check label={t.tables} v={tables} set={setTables} />
              <Check label={t.boldHeadings} v={boldH} set={setBoldH} />
              <Check label={t.pageBreaks} v={breaks} set={setBreaks} />
            </MoreOptions>
          </Controls>
          <p className="text-sm text-text-secondary tabular-nums" aria-live="polite">
            {fmt(t.statsLine, { pages: idx?.length ?? 0, h: stats.h, li: stats.li, tables: stats.tables, words: stats.words.toLocaleString() })}
          </p>
          {empty && <p className="rounded-xl border border-semantic-warning/40 bg-semantic-warning/10 p-3 text-sm text-text-primary">{t.noText}</p>}
          {view === "md" ? (
            <Output value={md} c={c} label={t.markdown} rows={18} filename={`${baseName(pdf.file?.name ?? "document")}.md`} />
          ) : (
            <Panel className="max-h-[36rem] overflow-auto">
              <div className={cn(PROSE, "mx-auto max-w-3xl")} dir="auto" dangerouslySetInnerHTML={{ __html: html }} />
            </Panel>
          )}
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
