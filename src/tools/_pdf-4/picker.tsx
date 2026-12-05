"use client";
// One-PDF picker for the pdf-4 pack: drop zone, then a file card with page count and "Change".
import { useState } from "react";
import { FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { FileDrop, formatBytes, type Common } from "../kit";

export function usePdf() {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const pick = async (f: File | null) => {
    setFile(f);
    setBytes(f ? new Uint8Array(await f.arrayBuffer()) : null);
  };
  return { file, bytes, pick };
}
export type PdfPick = ReturnType<typeof usePdf>;

export function PdfPicker({ pdf, c, hint, detail, sample }: { pdf: PdfPick; c: Common; hint?: string; detail?: string; sample?: () => Promise<File[]> }) {
  if (!pdf.file) return <FileDrop c={c} accept="application/pdf,.pdf" hint={hint} sample={sample} onFiles={(f) => pdf.pick(f[0] ?? null)} />;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-primary-light text-brand-primary">
        <FileText size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-text-primary" dir="auto">
          {pdf.file.name}
        </div>
        <div className="text-xs text-text-secondary">
          {formatBytes(pdf.file.size)}
          {detail && ` · ${detail}`}
        </div>
      </div>
      <Button type="button" size="sm" variant="secondary" onClick={() => pdf.pick(null)}>
        {c.change}
      </Button>
    </div>
  );
}
