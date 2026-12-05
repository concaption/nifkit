"use client";
import { useState } from "react";
import { Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { CopyButton, DownloadButton, FileDrop, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { loadPdfLib } from "./pdf";
import { DataTable, Progress } from "./_pdf-2/ui";
import { pdfSamples } from "./_pdf/sample";
import { orientationOf, paperName, round, yieldToUi } from "./_pdf-2/util";

type Row = { id: number; name: string; size: number; pages: number; error: boolean; sizes: string; portrait: number; landscape: number };

let seq = 0;

export default function PdfPageCounter({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [progress, setProgress] = useState("");

  const add = async (files: File[]) => {
    const L = await loadPdfLib();
    let k = 0;
    for (const f of files) {
      setProgress(fmt(t.reading, { n: ++k, total: files.length }));
      const row: Row = { id: ++seq, name: f.name, size: f.size, pages: 0, error: false, sizes: "", portrait: 0, landscape: 0 };
      try {
        const doc = await L.PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true, updateMetadata: false });
        const pages = doc.getPages();
        row.pages = pages.length;
        const counts = new Map<string, number>();
        for (const p of pages) {
          const b = p.getCropBox();
          const rot = p.getRotation().angle % 180 !== 0;
          const w = rot ? b.height : b.width,
            h = rot ? b.width : b.height;
          const o = orientationOf(w, h);
          if (o === "landscape") row.landscape++;
          else row.portrait++;
          const label = paperName(w, h) || `${round(w / (72 / 25.4), 0)} × ${round(h / (72 / 25.4), 0)} mm`;
          counts.set(label, (counts.get(label) ?? 0) + 1);
        }
        row.sizes = [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([l, n]) => (counts.size > 1 ? `${l} (${n})` : l))
          .join(", ");
      } catch {
        row.error = true;
      }
      setRows((r) => [...r, row]);
      await yieldToUi();
    }
    setProgress("");
  };

  const ok = rows.filter((r) => !r.error);
  const total = ok.reduce((s, r) => s + r.pages, 0);
  const csv = [[t.file, t.pages, t.paper, t.portrait, t.landscape, t.fileSize].join(","), ...rows.map((r) => [`"${r.name.replace(/"/g, '""')}"`, r.error ? "" : r.pages, `"${r.sizes}"`, r.portrait, r.landscape, r.size].join(","))].join("\n");

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple accept="application/pdf,.pdf" onFiles={add} hint={t.hint} compact={rows.length > 0} sample={rows.length ? undefined : pdfSamples} />
      <Progress text={progress} />
      {rows.length > 0 && (
        <>
          <Stats>
            <Stat label={t.totalPages} value={total} />
            <Stat label={t.files} value={ok.length} />
            <Stat label={t.average} value={ok.length ? round(total / ok.length, 1) : 0} />
            <Stat label={t.totalSize} value={formatBytes(rows.reduce((s, r) => s + r.size, 0))} />
          </Stats>
          <div className="flex flex-wrap justify-end gap-2">
            <CopyButton text={csv} c={c} />
            <DownloadButton data={csv} filename="pdf-page-count.csv" type="text/csv" c={c} />
            <Button size="sm" variant="ghost" onClick={() => setRows([])}>
              {c.clear}
            </Button>
          </div>
          <DataTable
            numeric={[1, 3]}
            head={[t.file, t.pages, t.paper, t.fileSize, ""]}
            rows={rows.map((r) => [
              <span key="n" dir="auto" className="block max-w-[16rem] truncate sm:max-w-md">
                {r.name}
              </span>,
              r.error ? <span className="text-semantic-error">{c.error}</span> : r.pages,
              r.error ? (
                "-"
              ) : (
                <span key="s">
                  {r.sizes}
                  <span className="block text-xs text-text-tertiary">{fmt(t.orient, { p: r.portrait, l: r.landscape })}</span>
                </span>
              ),
              formatBytes(r.size),
              <IconButton key="x" size="sm" variant="danger" label={c.remove} onClick={() => setRows((all) => all.filter((x) => x.id !== r.id))}>
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>,
            ])}
          />
        </>
      )}
    </div>
  );
}
