"use client";
import { useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, baseName, fmt, type ToolProps, useResultCard } from "./kit";
import { pdfBlob, tryRanges } from "./_pdf/core";
import { pickPages } from "./_pdf/ops";
import { PageGrid, usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

/** Reverse the whole document, or only the pages in `part` (kept in place as a block-wise swap). */
export function reverseOrder(total: number, part: number[] | null) {
  const all = Array.from({ length: total }, (_, i) => i);
  if (!part || part.length === total) return all.reverse();
  const slots = [...new Set(part)].sort((a, b) => a - b);
  const rev = [...slots].reverse();
  const out = [...all];
  slots.forEach((s, k) => (out[s] = rev[k]));
  return out;
}

export default function PdfReverse({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc, 140);
  const [range, setRange] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const part = tryRanges(range, pdf.pages);
  const order = reverseOrder(pdf.pages, part);
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      res.show(pdfBlob(await pickPages(pdf.bytes, order)), `${baseName(pdf.file.name)}-reversed.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <Controls>
            <div className="min-w-56 flex-1">
              <Input label={t.onlyPages} placeholder={t.allPages} dir="ltr" className="font-mono" value={range} onChange={(e) => setRange(e.target.value)} error={part ? undefined : t.badRange} />
            </div>
            <Button className="gap-1.5" isLoading={busy} disabled={!part} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </Controls>
          <p className="text-sm font-medium text-text-primary">{t.preview}</p>
          <PageGrid size="sm" items={order.map((p, i) => ({ key: `${i}-${p}`, thumb: thumbs[p], label: `${i + 1} · ${fmt(t.page, { n: p + 1 })}` }))} />
          <ErrorText msg={err} />
          {res.card}
        </>
      )}
    </div>
  );
}
