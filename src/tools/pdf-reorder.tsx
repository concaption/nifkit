"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, baseName, fmt, type ToolProps, useResultCard } from "./kit";
import { parseRanges, pdfBlob } from "./_pdf/core";
import { pickPages } from "./_pdf/ops";
import { PageGrid, move, usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function PdfReorder({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [order, setOrder] = useState<number[]>([]);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setOrder(Array.from({ length: pdf.pages }, (_, i) => i)), [pdf.pages, pdf.version]);
  const changed = order.some((p, i) => p !== i);

  const applyTyped = () => {
    setErr("");
    try {
      const listed = parseRanges(typed, pdf.pages);
      const seen = new Set(listed);
      const rest = order.filter((p) => !seen.has(p));
      setOrder([...new Set(listed), ...rest]);
    } catch {
      setErr(t.badRange);
    }
  };
  const save = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    try {
      res.show(pdfBlob(await pickPages(pdf.bytes, order)), `${baseName(pdf.file.name)}-reordered.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && order.length === pdf.pages && (
        <>
          <Controls>
            <div className="min-w-56 flex-1">
              <Input label={t.typeOrder} placeholder="3, 1, 2, 4-" dir="ltr" className="font-mono" value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && applyTyped()} />
            </div>
            <Button variant="secondary" disabled={!typed.trim()} onClick={applyTyped}>
              {t.apply}
            </Button>
            <Button variant="secondary" onClick={() => setOrder([...order].reverse())}>
              {t.reverse}
            </Button>
            <Button variant="secondary" onClick={() => setOrder([...order].sort((a, b) => (a % 2) - (b % 2) || a - b))}>
              {t.oddFirst}
            </Button>
            <Button variant="ghost" disabled={!changed} onClick={() => setOrder(order.map((_, i) => i))}>
              {t.resetOrder}
            </Button>
          </Controls>
          <p className="text-xs text-text-tertiary">{t.dragHint}</p>
          <PageGrid
            items={order.map((p, i) => ({ key: String(p), thumb: thumbs[p], label: `${i + 1} · ${fmt(t.page, { n: p + 1 })}` }))}
            onReorder={(a, b) => setOrder(move(order, a, b))}
            actions={(_, i) => (
              <>
                <IconButton label={t.moveBack} size="sm" className="rtl:rotate-180" disabled={i === 0} onClick={() => setOrder(move(order, i, i - 1))}>
                  <ArrowLeft aria-hidden="true" />
                </IconButton>
                <IconButton label={t.moveForward} size="sm" className="rtl:rotate-180" disabled={i === order.length - 1} onClick={() => setOrder(move(order, i, i + 1))}>
                  <ArrowRight aria-hidden="true" />
                </IconButton>
              </>
            )}
          />
          <div className="flex flex-wrap items-center justify-end gap-3">
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-text-tertiary" dir="ltr">
              {order.map((p) => p + 1).join(", ")}
            </span>
            <Button className="gap-1.5" isLoading={busy} onClick={save}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </div>
        </>
      )}
      <ErrorText msg={err} />
      {res.card}
    </div>
  );
}

