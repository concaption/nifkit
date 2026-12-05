"use client";
// Wave 2 (2026-12-04) building blocks for the design pack: chips, copy rows, a code box with format chips,
// a big tap-to-pick colour swatch, quick colour swatches and a draggable gradient stop bar.
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { Check as CheckIcon, Copy } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, copyText, type Common } from "../kit";
import { hex, hex6, parseColor, readableOn } from "./color";

/** Single-choice chips (radio group). Short labels only; wraps on small screens. */
export function Chips<T extends string | number>({ label, value, options, onChange, className, size = "md" }: { label?: ReactNode; value: T; options: { value: T; label: ReactNode; title?: string; style?: CSSProperties }[]; onChange: (v: T) => void; className?: string; size?: "sm" | "md" }) {
  const ref = useRef<HTMLDivElement>(null);
  const idx = options.findIndex((o) => o.value === value);
  const onKey = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const rtl = ref.current && getComputedStyle(ref.current).direction === "rtl" && (e.key === "ArrowRight" || e.key === "ArrowLeft");
    const n = (Math.max(idx, 0) + (rtl ? -d : d) + options.length) % options.length;
    onChange(options[n].value);
    (ref.current?.children[n] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className={cn("min-w-0", className)}>
      {label && <span className="label">{label}</span>}
      <div ref={ref} role="radiogroup" aria-label={typeof label === "string" ? label : undefined} className="flex flex-wrap gap-1.5" onKeyDown={onKey}>
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (idx < 0 && i === 0) ? 0 : -1}
              title={o.title}
              style={o.style}
              onClick={() => onChange(o.value)}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 rounded-full border font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                size === "sm" ? "h-8 px-3 text-[13px]" : "h-9 px-3.5 text-sm",
                on ? "border-brand-primary bg-brand-primary-light text-brand-primary-ink" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** One card of label/value rows; tapping a row copies its value. */
export function CopyRows({ rows, c, className }: { rows: [string, string][]; c: Common; className?: string }) {
  const [done, setDone] = useState<string | null>(null);
  const copy = async (k: string, v: string) => {
    await copyText(v);
    setDone(k);
    setTimeout(() => setDone((d) => (d === k ? null : d)), 1200);
  };
  return (
    <div className={cn("divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs", className)}>
      {rows.map(([k, v]) => (
        <button key={k} type="button" onClick={() => copy(k, v)} className="group flex w-full items-center gap-3 px-4 py-3 text-start transition-colors hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none">
          <span className="w-16 shrink-0 text-xs font-medium text-text-tertiary">{k}</span>
          <span className="min-w-0 flex-1 break-all font-mono text-sm text-text-primary" dir="ltr">
            {v}
          </span>
          <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium", done === k ? "text-semantic-success" : "text-text-tertiary group-hover:text-text-primary")} aria-live="polite">
            {done === k ? <CheckIcon size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            <span className="sr-only sm:not-sr-only">{done === k ? c.copied : c.copy}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

/** Code box with format chips (CSS, Tailwind, ...) and one copy button. */
export function CodeTabs({ c, tabs, className, maxH = "max-h-80", label }: { c: Common; tabs: { id: string; label: string; code: string; filename?: string }[]; className?: string; maxH?: string; label?: ReactNode }) {
  const [id, setId] = useState(tabs[0]?.id);
  const cur = tabs.find((x) => x.id === id) ?? tabs[0];
  if (!cur) return null;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {tabs.length > 1 ? <Chips size="sm" label={undefined} value={cur.id} onChange={setId} options={tabs.map((x) => ({ value: x.id, label: x.label }))} /> : <span className="label mb-0">{label ?? cur.label}</span>}
        <div className="flex gap-2">
          {cur.filename && <DownloadButton data={cur.code} filename={cur.filename} c={c} />}
          <CopyButton text={cur.code} c={c} variant="primary" />
        </div>
      </div>
      <pre dir="ltr" className={cn("overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary", maxH)}>
        <code>{cur.code}</code>
      </pre>
    </div>
  );
}

/** A large swatch that opens the colour picker when tapped. */
export function BigSwatch({ value, onChange, label, className, children }: { value: string; onChange: (v: string) => void; label: string; className?: string; children?: ReactNode }) {
  const col = parseColor(value);
  return (
    <label className={cn("relative grid cursor-pointer place-items-center overflow-hidden rounded-2xl border border-border transition-shadow focus-within:shadow-focus hover:shadow-card", className)} style={{ background: col ? hex(col) : "transparent", color: col ? readableOn(col) : undefined }}>
      <input type="color" aria-label={label} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={hex6(col)} onChange={(e) => onChange(e.target.value)} />
      <span className="pointer-events-none">{children}</span>
    </label>
  );
}

/** A row of small round colour swatches to pick from. */
export function SwatchRow({ colors, value, onPick, label, className }: { colors: string[]; value?: string; onPick: (c: string) => void; label?: string; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1", className)} role="group" aria-label={label}>
      {colors.map((x) => (
        <button
          key={x}
          type="button"
          title={x}
          aria-label={x}
          aria-pressed={value?.toLowerCase() === x.toLowerCase()}
          onClick={() => onPick(x)}
          className={cn("h-6 w-6 touch:h-8 touch:w-8 rounded-full border border-black/10 transition-transform hover:scale-110 focus-visible:shadow-focus focus-visible:outline-none", value?.toLowerCase() === x.toLowerCase() && "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card")}
          style={{ background: x }}
        />
      ))}
    </div>
  );
}

export type GStop = { c: string; p: number };

/** Gradient bar with draggable stop handles. Tap the bar to add a stop; arrows move the focused handle.
 *  Always left to right (dir="ltr"), because CSS gradient positions are physical, not logical. */
export function GradientBar({ stops, selected, onSelect, onMove, onAdd, label }: { stops: GStop[]; selected: number; onSelect: (i: number) => void; onMove: (i: number, p: number) => void; onAdd: (p: number) => void; label: string }) {
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const moved = useRef(false);
  const css = `linear-gradient(90deg, ${[...stops].sort((a, b) => a.p - b.p).map((s) => `${s.c} ${s.p}%`).join(", ")})`;
  const pct = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    return Math.round(Math.min(1, Math.max(0, x)) * 100);
  };
  return (
    <div className="select-none pb-3" dir="ltr">
      <div
        ref={bar}
        className="relative h-9 cursor-copy rounded-xl border border-border"
        style={{ background: css }}
        onPointerDown={(e) => {
          if (e.target === bar.current) onAdd(pct(e));
        }}
      >
        {stops.map((s, i) => (
          <button
            key={i}
            type="button"
            role="slider"
            aria-label={`${label} ${i + 1}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={s.p}
            aria-valuetext={`${s.c} ${s.p}%`}
            className={cn("absolute top-1/2 h-11 w-5 -translate-y-1/2 cursor-grab rounded-lg border-2 shadow-card focus-visible:shadow-focus focus-visible:outline-none -translate-x-1/2", i === selected ? "z-10 border-brand-primary" : "border-white")}
            style={{ left: `${s.p}%`, background: s.c }}
            onPointerDown={(e) => {
              e.stopPropagation();
              (e.target as HTMLElement).setPointerCapture(e.pointerId);
              drag.current = i;
              moved.current = false;
              onSelect(i);
            }}
            onPointerMove={(e) => {
              if (drag.current !== i) return;
              moved.current = true;
              onMove(i, pct(e));
            }}
            onPointerUp={() => (drag.current = null)}
            onKeyDown={(e) => {
              const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              onSelect(i);
              onMove(i, Math.min(100, Math.max(0, s.p + d * (e.shiftKey ? 10 : 1))));
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** Big centred number readout with a caption, for calculator results. */
export function Readout({ value, caption, c, copy, className, tone }: { value: ReactNode; caption?: ReactNode; c?: Common; copy?: string; className?: string; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface-card px-5 py-4 shadow-xs", className)} aria-live="polite">
      <div className="min-w-0">
        <div className={cn("text-3xl font-semibold tabular-nums tracking-tight", tone === "ok" ? "text-semantic-success" : tone === "warn" ? "text-semantic-warning" : tone === "bad" ? "text-semantic-error" : "text-text-primary")} dir="ltr">
          {value}
        </div>
        {caption && <div className="mt-0.5 text-[13px] text-text-secondary">{caption}</div>}
      </div>
      {copy && c && <CopyButton text={copy} c={c} />}
    </div>
  );
}

export const QUICK_COLORS = ["#0f172a", "#ffffff", "#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#2563eb", "#8b5cf6", "#ec4899"];
