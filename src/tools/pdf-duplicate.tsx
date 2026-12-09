"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ErrorText, baseName, fmt, type ToolProps, useResultCard } from "./kit";
import { pdfBlob } from "./_pdf/core";
import { pickPages } from "./_pdf/ops";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

type Place = "after" | "end" | "start";

export function duplicateOrder(total: number, sel: Set<number>, copies: number, place: Place) {
  const all = Array.from({ length: total }, (_, i) => i);
  const picked = all.filter((i) => sel.has(i));
  if (place === "after") return all.flatMap((i) => (sel.has(i) ? Array(copies + 1).fill(i) : [i]));
  const block = Array.from({ length: copies }, () => picked).flat();
  return place === "end" ? [...all, ...block] : [...block, ...all];
}

export default function PdfDuplicate({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [copies, setCopies] = useState<number | null>(1);
  const [place, setPlace] = useState<Place>("after");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setSel(new Set(Array.from({ length: pdf.pages }, (_, i) => i))), [pdf.version, pdf.pages]);
  const n = Math.max(1, Math.min(50, copies ?? 1));
  const order = duplicateOrder(pdf.pages, sel, n, place);
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      res.show(pdfBlob(await pickPages(pdf.bytes, order)), `${baseName(pdf.file.name)}-duplicated.pdf`);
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
          <PagePicker total={pdf.pages} thumbs={thumbs} selected={sel} onChange={setSel} t={t} label={t.pagesToCopy} />
          <div className="panel flex flex-wrap items-end gap-4">
            <NumberField label={t.copies} value={copies} onChange={setCopies} min={1} max={50} step={1} className="w-36" />
            <Select
              label={t.placement}
              value={place}
              onChange={(v) => setPlace(v as Place)}
              containerClassName="w-60"
              options={[
                { value: "after", label: t.afterEach },
                { value: "end", label: t.atEnd },
                { value: "start", label: t.atStart },
              ]}
            />
            <span className="flex-1 text-sm text-text-secondary tabular-nums">{fmt(t.resultPages, { n: order.length })}</span>
            <Button className="gap-1.5" isLoading={busy} disabled={!sel.size} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </div>
          <ErrorText msg={err} />
          {res.card}
        </>
      )}
    </div>
  );
}
