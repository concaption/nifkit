"use client";
// Shared UI bits for the pdf-5 tools: result card with a page preview, page-range field,
// colour field. Thumbnails come from the pdf pack's pdf.js helpers.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { FileResult, fmt, type Common } from "../kit";
import { tryRanges } from "../_pdf/core";
import { PageGrid } from "../_pdf/pages";
import { usePdfjs, useThumbs } from "../_pdf/pages";

export const pdfOut = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: "application/pdf" });

/** Thumbnails of a result PDF (first `max` pages). */
export function PagesPreview({ bytes, t, max = 24, labels }: { bytes: Uint8Array | null; t: Record<string, string>; max?: number; labels?: (i: number) => ReactNode }) {
  const { doc } = usePdfjs(bytes);
  const [limited, setLimited] = useState<typeof doc>(null);
  // Render only the first `max` pages: wrap numPages.
  useEffect(() => {
    if (!doc) return setLimited(null);
    setLimited(doc.numPages <= max ? doc : (new Proxy(doc, { get: (o, k) => {
            if (k === "numPages") return max;
            const v = Reflect.get(o, k, o);
            return typeof v === "function" ? v.bind(o) : v;
          },
        }) as typeof doc));
  }, [doc, max]);
  const thumbs = useThumbs(limited, 160);
  if (!bytes || !doc) return null;
  const n = Math.min(doc.numPages, max);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.preview}</h2>
        {doc.numPages > max && <span className="text-xs text-text-tertiary">{fmt(t.previewMore, { n: max, total: doc.numPages })}</span>}
      </div>
      <PageGrid size={n > 12 ? "sm" : "md"} items={Array.from({ length: n }, (_, i) => ({ key: String(i), thumb: thumbs[i], label: labels ? labels(i) : fmt(t.page, { n: i + 1 }) }))} />
    </div>
  );
}

/** Done card + preview for a produced PDF. */
export function PdfResult({ c, t, bytes, filename, extra, before, preview = true }: { c: Common; t: Record<string, string>; bytes: Uint8Array | null; filename: string; extra?: ReactNode; before?: number; preview?: boolean }) {
  const blob = useMemo(() => (bytes ? pdfOut(bytes) : null), [bytes]);
  if (!bytes) return null;
  return (
    <div className="space-y-4">
      <FileResult c={c} blob={blob} filename={filename} before={before} extra={extra ? <span className="text-[13px] text-text-secondary">{extra}</span> : undefined} />
      {preview && <PagesPreview bytes={bytes} t={t} />}
    </div>
  );
}

/** "1-3, 5" page range input; empty = all pages. Returns zero-based indexes or null when invalid. */
export function useRange(total: number) {
  const [text, setText] = useState("");
  const pages = useMemo(() => (total ? tryRanges(text, total) : []), [text, total]);
  return { text, setText, pages, bad: pages === null || (pages?.length === 0 && !!text.trim()), all: !text.trim() };
}

export function RangeField({ r, t, total, label, className }: { r: ReturnType<typeof useRange>; t: Record<string, string>; total: number; label?: string; className?: string }) {
  return (
    <div className={cn("w-48", className)}>
      <Input label={label ?? t.pagesLabel} value={r.text} onChange={(e) => r.setText(e.target.value)} placeholder={fmt(t.allPages, { n: total })} dir="ltr" error={r.bad ? t.badRange : undefined} />
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col">
      <span className="label">{label}</span>
      <span className="flex items-center gap-2">
        <input type="color" className="color-input" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        <span className="font-mono text-sm text-text-secondary" dir="ltr">
          {value}
        </span>
      </span>
    </label>
  );
}

export function Note({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warning" }) {
  return <p className={cn("text-sm", tone === "warning" ? "text-semantic-warning" : "text-text-secondary")}>{children}</p>;
}

/** Track a running job: busy flag, error text and result bytes, reset when inputs change. */
export function useJob<R>(deps: unknown[]) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<R | null>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => (setRes(null), setErr("")), deps);
  const run = async (fn: () => Promise<R>, failMsg: string) => {
    setBusy(true);
    setErr("");
    setRes(null);
    try {
      setRes(await fn());
    } catch (e) {
      console.error(e);
      setErr(failMsg);
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, res, setErr, setRes, run };
}
