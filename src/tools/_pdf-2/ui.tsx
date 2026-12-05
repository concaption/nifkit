"use client";
// Small presentational pieces shared by the pdf-2 tools.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { FileResult, Segmented } from "../kit";
import type { PdfState } from "./file";
import { analyze, type Report } from "./inspect";

export function DataTable({ head, rows, className, numeric = [] }: { head: ReactNode[]; rows: ReactNode[][]; className?: string; numeric?: number[] }) {
  return (
    <div className={cn("overflow-auto rounded-xl border border-border bg-surface-card", className)}>
      <table className="w-full min-w-max border-collapse text-sm">
        <thead>
          <tr className="border-b border-border bg-surface-section">
            {head.map((h, i) => (
              <th key={i} scope="col" className={cn("px-3 py-2 text-start text-xs font-medium text-text-secondary", numeric.includes(i) && "text-end")}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {r.map((cell, j) => (
                <td key={j} className={cn("px-3 py-2 align-top text-text-primary", numeric.includes(j) && "text-end tabular-nums")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Label/value list in a card. */
export function KeyValues({ title, items }: { title?: ReactNode; items: [ReactNode, ReactNode][] }) {
  return (
    <div className="panel">
      {title && <h2 className="mb-3 text-sm font-semibold text-text-primary">{title}</h2>}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(9rem,auto)_1fr]">
        {items.map(([k, v], i) => (
          <div key={i} className="contents">
            <dt className="text-text-secondary">{k}</dt>
            <dd className="min-w-0 break-words text-text-primary" dir="auto">
              {v === "" || v == null ? <span className="text-text-muted">-</span> : v}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function YesNo({ v, yes, no, good = true }: { v: boolean; yes: string; no: string; good?: boolean }) {
  return <Badge variant={v ? (good ? "success" : "warning") : "default"}>{v ? yes : no}</Badge>;
}

/** Run the full analysis whenever the picked PDF is ready. */
export function useAnalysis(pdf: PdfState) {
  const [report, setReport] = useState<Report | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReport(null);
    setFailed(false);
    if (!pdf.bytes || !pdf.orig) return;
    let live = true;
    setBusy(true);
    analyze(pdf.bytes, pdf.orig)
      .then((r) => live && setReport(r))
      .catch(() => live && setFailed(true))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [pdf.bytes, pdf.orig]);
  return { report, failed, busy };
}

/** Sandboxed preview of a generated HTML document. */
export function HtmlPreview({ html, title, className }: { html: string; title: string; className?: string }) {
  return <iframe title={title} srcDoc={html} sandbox="allow-same-origin" className={cn("h-[26rem] w-full sm:h-[34rem] rounded-xl border border-border bg-white", className)} />;
}

/**
 * Print an HTML document through a hidden iframe. The browser's print dialog has
 * "Save as PDF", which keeps text selectable and handles every script and font.
 */
export async function printHtml(html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(frame);
  const w = frame.contentWindow!;
  const d = w.document;
  d.open();
  d.write(html);
  d.close();
  await new Promise((r) => (d.readyState === "complete" ? r(null) : w.addEventListener("load", () => r(null), { once: true })));
  await Promise.all(Array.from(d.images).map((img) => (img.complete ? null : new Promise((r) => ((img.onload = r), (img.onerror = r))))));
  try {
    await d.fonts?.ready;
  } catch {
    /* ignore */
  }
  w.focus();
  w.print();
  setTimeout(() => frame.remove(), 60_000);
  w.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 500), { once: true });
}

/** Progress line. */
export function Progress({ text }: { text: string }) {
  if (!text) return null;
  return (
    <p className="text-sm text-text-secondary" aria-live="polite">
      {text}
    </p>
  );
}

/** Keep the latest object URL for a blob and revoke it when replaced/unmounted. */
export function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string | null>(null);
  const prev = useRef<string | null>(null);
  useEffect(() => {
    const u = blob ? URL.createObjectURL(blob) : null;
    setUrl(u);
    if (prev.current) URL.revokeObjectURL(prev.current);
    prev.current = u;
    return () => {
      if (u) URL.revokeObjectURL(u);
    };
  }, [blob]);
  return url;
}

/** "Done" card with the output file: name, size (before -> after when `before` is given) and a primary download. */
export function ResultCard({ c, blob, filename, text, before }: { c: Record<string, string>; blob: Blob | null; filename: string; text?: ReactNode; before?: number }) {
  return <FileResult c={c} blob={blob} filename={filename} before={before} extra={text ? <span className="text-[13px] text-text-secondary">{text}</span> : undefined} />;
}

/** Segmented control with a visible label above it, matching Select/NumberField labels in a Controls row. */
export function LabeledSegmented<T extends string>(props: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="min-w-0 max-w-full">
      <div className="mb-2 text-sm font-medium text-text-primary" aria-hidden="true">
        {props.label}
      </div>
      <Segmented {...props} />
    </div>
  );
}
