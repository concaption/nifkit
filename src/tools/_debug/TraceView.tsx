"use client";
// Renders a parsed stack trace: one card per exception (cause chain), own frames highlighted,
// library frames folded into "N framework frames" rows, the likely cause marked.
import { useState } from "react";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import type { Block, Frame, Trace } from "./stack";

export type ViewOpts = { collapse: boolean; showCode?: boolean; shortenPath?: (p: string) => string; funcFmt?: (f: Frame) => string };

/** Group frames into runs of own frames and runs of library frames. */
export function runs(frames: Frame[], collapse: boolean): (Frame | Frame[])[] {
  if (!collapse) return frames;
  const out: (Frame | Frame[])[] = [];
  for (const f of frames) {
    const last = out[out.length - 1];
    if (f.lib) Array.isArray(last) ? last.push(f) : out.push([f]);
    else out.push(f);
  }
  return out;
}

function FrameRow({ f, cause, opts, t }: { f: Frame; cause: boolean; opts: ViewOpts; t: Record<string, string> }) {
  const file = f.file ? (opts.shortenPath ? opts.shortenPath(f.file) : f.file) : "";
  return (
    <li className={cn("rounded-lg px-2 py-1", cause ? "bg-semantic-error-muted" : !f.lib ? "bg-brand-primary-light/50" : "")}>
      <div className="flex flex-wrap items-baseline gap-x-2" dir="ltr">
        <span className={cn("font-mono text-[13px]", f.lib ? "text-text-tertiary" : "font-semibold text-text-primary")}>{opts.funcFmt ? opts.funcFmt(f) : f.func}</span>
        {file && (
          <span className="font-mono text-[12px] text-text-secondary">
            {file}
            {f.line !== undefined && <span className="text-brand-primary">:{f.line}</span>}
            {f.col !== undefined && <span className="text-text-tertiary">:{f.col}</span>}
          </span>
        )}
        {f.note && <span className="text-[11px] text-text-tertiary">({f.note})</span>}
        {cause && <Badge variant="error">{t.likelyCause}</Badge>}
      </div>
      {opts.showCode && f.code && f.code.length > 0 && (
        <pre dir="ltr" className="mt-0.5 overflow-x-auto ps-4 font-mono text-[12px] text-text-secondary">
          {f.code.join("\n")}
        </pre>
      )}
    </li>
  );
}

function Folded({ frames, opts, t }: { frames: Frame[]; opts: ViewOpts; t: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] text-text-tertiary hover:text-text-primary">
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        {fmt(t.hiddenFrames, { n: frames.length })}
      </button>
      {open && (
        <ul className="ms-4 space-y-0.5 border-s border-border ps-2">
          {frames.map((f, i) => (
            <FrameRow key={i} f={f} cause={false} opts={opts} t={t} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function BlockCard({ b, causeFrame, opts, t, index }: { b: Block; causeFrame?: Frame; opts: ViewOpts; t: Record<string, string>; index: number }) {
  const label = b.label ? t[`label_${b.label.replace(/\s+/g, "")}`] ?? b.label : index === 0 ? t.label_top : "";
  return (
    <section className="panel space-y-2">
      <div className="space-y-1">
        {label && <Badge variant={b.label ? "warning" : "default"}>{label}</Badge>}
        <p dir="ltr" className="break-words font-mono text-sm font-semibold text-semantic-error">
          {b.type}
        </p>
        {b.message && (
          <p dir="ltr" className="whitespace-pre-wrap break-words text-sm text-text-primary">
            {b.message.trim()}
          </p>
        )}
      </div>
      {b.frames.length > 0 && (
        <ul className="space-y-0.5">
          {runs(b.frames, opts.collapse).map((r, i) => (Array.isArray(r) ? <Folded key={i} frames={r} opts={opts} t={t} /> : <FrameRow key={i} f={r} cause={r === causeFrame} opts={opts} t={t} />))}
        </ul>
      )}
      {b.omitted ? <p className="text-[12px] text-text-tertiary">{fmt(t.omitted, { n: b.omitted })}</p> : null}
    </section>
  );
}

export function TraceCards({ tr, causeFrame, opts, t, order }: { tr: Trace; causeFrame?: Frame; opts: ViewOpts; t: Record<string, string>; order?: "asis" | "root" }) {
  const list = tr.blocks.map((b, i) => ({ b, i }));
  if (order === "root") list.reverse();
  return (
    <div className="space-y-3">
      {list.map(({ b, i }) => (
        <BlockCard key={i} b={b} index={i} causeFrame={causeFrame} opts={opts} t={t} />
      ))}
    </div>
  );
}

/** Plain-text rendering of a cleaned trace. */
export function traceText(tr: Trace, o: { collapse: boolean; order?: "asis" | "root"; shortenPath?: (p: string) => string; funcFmt?: (f: Frame) => string; code?: boolean; hiddenLabel: (n: number) => string; labelOf: (b: Block, i: number) => string }) {
  const list = tr.blocks.map((b, i) => ({ b, i }));
  if (o.order === "root") list.reverse();
  const out: string[] = [];
  for (const { b, i } of list) {
    const lab = o.labelOf(b, i);
    out.push(`${lab ? `${lab}: ` : ""}${b.type}${b.message ? `: ${b.message.trim()}` : ""}`);
    for (const r of runs(b.frames, o.collapse)) {
      if (Array.isArray(r)) out.push(`    ${o.hiddenLabel(r.length)}`);
      else {
        const file = r.file ? (o.shortenPath ? o.shortenPath(r.file) : r.file) : "";
        out.push(`    at ${o.funcFmt ? o.funcFmt(r) : r.func}${file ? ` (${file}${r.line !== undefined ? `:${r.line}` : ""}${r.col !== undefined ? `:${r.col}` : ""})` : ""}`);
        if (o.code && r.code?.length) out.push(...r.code.map((c) => `        ${c.trim()}`));
      }
    }
    out.push("");
  }
  return out.join("\n").trim();
}

/** Longest common directory prefix of file paths, for shortening. */
export function commonRoot(paths: string[]): string {
  const ps = paths.filter((p) => /[\\/]/.test(p) && !/node_modules|site-packages|node:/.test(p));
  if (ps.length < 2) return "";
  let pre = ps[0];
  for (const p of ps.slice(1)) while (!p.startsWith(pre)) pre = pre.slice(0, -1);
  const cut = Math.max(pre.lastIndexOf("/"), pre.lastIndexOf("\\"));
  return cut > 0 ? pre.slice(0, cut + 1) : "";
}
