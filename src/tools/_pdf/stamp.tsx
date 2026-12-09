"use client";
// Text stamping shared by watermark, page numbers, header/footer, date and Bates tools:
// a style form, a position picker, a live first-page preview and the stamping routine.
import { useEffect, useState, type ReactNode } from "react";
import type { PDFDocument } from "pdf-lib";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Field } from "../kit";
import { canvasBlob, loadPdfLib, openPdfLib, openPdfjs, pageFrame, renderPageWidth } from "./core";
import { textPainter, type FontFamily } from "./draw";

export type Pos = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";
export type Style = { family: FontFamily; bold: boolean; size: number; color: string; opacity: number; margin: number };
export const defaultStyle: Style = { family: "Helvetica", bold: false, size: 11, color: "#000000", opacity: 1, margin: 28 };

export type Mark = { pos: Pos; text: string; angle?: number; size?: number };

/**
 * Stamp marks on pages. `targets` = 0-based page indexes in `doc`; `marks(k, pageIndex)` returns what to
 * draw on the k-th targeted page.
 */
export async function stampPages(doc: PDFDocument, targets: number[], marks: (k: number, pageIndex: number) => Mark[], style: Style) {
  const painter = await textPainter(doc, style.family, style.bold);
  const pages = doc.getPages();
  for (const [k, i] of targets.entries()) {
    const page = pages[i];
    if (!page) continue;
    const { width: W, height: H } = pageFrame(page);
    for (const m of marks(k, i)) {
      if (!m.text) continue;
      const size = m.size ?? style.size;
      const lines = m.text.split("\n");
      const lh = size * 1.25;
      const blockH = lh * (lines.length - 1) + size;
      const col = m.pos[1],
        row = m.pos[0];
      const top = row === "t" ? style.margin : row === "b" ? H - style.margin - blockH : (H - blockH) / 2;
      for (const [li, line] of lines.entries()) {
        const w = painter.width(line, size);
        const x = col === "l" ? style.margin : col === "r" ? W - style.margin - w : (W - w) / 2;
        await painter.draw(page, line, { x, y: top + li * lh, size, color: style.color, opacity: style.opacity, angle: m.angle });
      }
    }
  }
}

export function PositionPicker({ value, onChange, label, allowed, labels }: { value: Pos; onChange: (p: Pos) => void; label: string; allowed?: Pos[]; labels: Record<string, string> }) {
  const all: Pos[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
  return (
    <Field label={label}>
      <div role="radiogroup" aria-label={label} className="grid w-28 grid-cols-3 gap-1 rounded-xl touch:w-40 border border-border bg-surface-section p-1">
        {all.map((p) => {
          const ok = !allowed || allowed.includes(p);
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={value === p}
              aria-label={labels[p]}
              title={labels[p]}
              disabled={!ok}
              onClick={() => onChange(p)}
              className={cn("grid h-7 place-items-center rounded-md transition-colors touch:h-11", value === p ? "bg-brand-primary" : ok ? "bg-surface-card hover:bg-surface-elevated" : "opacity-30")}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full", value === p ? "bg-brand-on-primary" : "bg-text-tertiary")} />
            </button>
          );
        })}
      </div>
    </Field>
  );
}

/** Font, size, colour, opacity and margin controls. */
export function StyleControls({ style, set, t, hide = [] }: { style: Style; set: (s: Style) => void; t: Record<string, string>; hide?: (keyof Style)[] }) {
  const up = (p: Partial<Style>) => set({ ...style, ...p });
  return (
    <>
      {!hide.includes("family") && (
        <Select
          label={t.font}
          value={`${style.family}${style.bold ? "-b" : ""}`}
          onChange={(v) => up({ family: v.replace("-b", "") as FontFamily, bold: v.endsWith("-b") })}
          containerClassName="w-44"
          options={[
            { value: "Helvetica", label: "Helvetica" },
            { value: "Helvetica-b", label: "Helvetica Bold" },
            { value: "Times", label: "Times" },
            { value: "Times-b", label: "Times Bold" },
            { value: "Courier", label: "Courier" },
            { value: "Courier-b", label: "Courier Bold" },
          ]}
        />
      )}
      {!hide.includes("size") && <NumberField label={t.fontSize} value={style.size} onChange={(v) => up({ size: Math.max(4, Math.min(300, v ?? 11)) })} min={4} max={300} step={1} suffix="pt" className="w-36" />}
      {!hide.includes("color") && <Swatches label={t.color} value={style.color} onChange={(color) => up({ color })} />}
      {!hide.includes("opacity") && (
        <div className="w-44">
          <Slider label={t.opacity} value={Math.round(style.opacity * 100)} onChange={(v) => up({ opacity: v / 100 })} min={5} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.opacity} />
        </div>
      )}
      {!hide.includes("margin") && <NumberField label={t.margin} value={style.margin} onChange={(v) => up({ margin: Math.max(0, Math.min(300, v ?? 0)) })} min={0} max={300} step={2} suffix="pt" className="w-36" />}
    </>
  );
}

const SWATCHES = ["#000000", "#6b7280", "#dc2626", "#2563eb", "#16a34a"];

/** Colour as a row of swatches plus a custom picker. */
export function Swatches({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  const custom = !SWATCHES.includes(value.toLowerCase());
  return (
    <div role="radiogroup" aria-label={label} className="min-w-0">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div className="flex h-10 flex-wrap items-center gap-1.5 touch:h-auto touch:gap-2">
        {SWATCHES.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={value.toLowerCase() === s}
            aria-label={s}
            onClick={() => onChange(s)}
            className={cn("h-7 w-7 rounded-full border border-black/10 transition-shadow touch:h-10 touch:w-10 focus-visible:shadow-focus focus-visible:outline-none", value.toLowerCase() === s && "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card")}
            style={{ background: s }}
          />
        ))}
        <input type="color" className={cn("color-input !h-7 !w-9", custom && "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card")} value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />
      </div>
    </div>
  );
}

export function RangeField({ value, onChange, t, ok }: { value: string; onChange: (v: string) => void; t: Record<string, string>; ok: boolean }) {
  return (
    <div className="w-44">
      <Input label={t.pagesLabel} placeholder={t.allPages} dir="ltr" className="font-mono" value={value} onChange={(e) => onChange(e.target.value)} error={ok ? undefined : t.badRange} />
    </div>
  );
}

/**
 * Live preview of the first targeted page. `apply` stamps a doc that contains only that page
 * (call it with the page's original index so numbering matches).
 */
export function StampPreview({ bytes, pageIndex, apply, deps, label }: { bytes: Uint8Array | null; pageIndex: number; apply: (doc: PDFDocument, original: number) => Promise<void>; deps: unknown[]; label: ReactNode }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!bytes || pageIndex < 0) return;
    let live = true;
    let made = "";
    const id = setTimeout(async () => {
      try {
        const { PDFDocument } = await loadPdfLib();
        const src = await openPdfLib(bytes);
        const one = await PDFDocument.create();
        const [p] = await one.copyPages(src, [pageIndex]);
        one.addPage(p);
        await apply(one, pageIndex);
        const doc = await openPdfjs(await one.save());
        const cv = await renderPageWidth(doc, 1, 520);
        doc.destroy();
        made = URL.createObjectURL(await canvasBlob(cv, "image/png"));
        if (live) setUrl((old) => (old && URL.revokeObjectURL(old), made));
        else URL.revokeObjectURL(made);
      } catch {
        /* preview is best-effort */
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bytes, pageIndex, ...deps]);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  return (
    <figure className="panel space-y-2">
      <figcaption className="text-sm font-medium text-text-primary">{label}</figcaption>
      <div className="grid min-h-64 place-items-center rounded-xl bg-surface-section p-3">
        {url ? <img src={url} alt="" className="max-h-[560px] max-w-full border border-border bg-white shadow-card" /> : <span className="block aspect-[3/4] w-2/3 animate-pulse rounded-sm bg-surface-elevated" />}
      </div>
    </figure>
  );
}

/** Controls on the start side, live preview and the save action in a sticky column on desktop. */
export function StampLayout({ children, preview, action }: { children: ReactNode; preview: ReactNode; action: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-4">{children}</div>
      <div className="min-w-0 space-y-3 self-start lg:sticky lg:top-20">
        {preview}
        {action}
      </div>
    </div>
  );
}
