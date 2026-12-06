"use client";
// Collapsible JSON tree with type colours and timestamp hints. Used by webhook-payload-viewer and the API viewers.
import { useState } from "react";
import { ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";

function tsHint(k: string, v: unknown) {
  if (typeof v === "number" && /(^|_)(created|updated|time|timestamp|ts|date|at|exp|iat|expires)|At$|_at$/i.test(k)) {
    const ms = v > 1e12 ? v : v > 1e9 ? v * 1000 : 0;
    if (ms) return new Date(ms).toISOString();
  }
  return null;
}

export function JsonNode({ k, v, depth, open: initial }: { k: string | null; v: unknown; depth: number; open?: boolean }) {
  const [open, setOpen] = useState(initial ?? depth < 2);
  const isArr = Array.isArray(v);
  const isObj = v !== null && typeof v === "object";
  const key = k !== null && <span className="text-text-secondary">{k}: </span>;
  if (!isObj) {
    const hint = k ? tsHint(k, v) : null;
    return (
      <div className="flex flex-wrap items-baseline gap-x-2 py-px" style={{ paddingInlineStart: depth * 16 + 18 }}>
        <span>
          {key}
          <span className={cn(typeof v === "string" ? "text-semantic-success" : typeof v === "number" ? "text-brand-primary" : typeof v === "boolean" ? "text-semantic-warning" : "text-text-muted", "break-all")}>
            {typeof v === "string" ? JSON.stringify(v) : String(v)}
          </span>
        </span>
        {hint && <span className="font-sans text-xs text-text-tertiary">{hint}</span>}
      </div>
    );
  }
  const entries = isArr ? (v as unknown[]).map((x, i) => [String(i), x] as const) : Object.entries(v as Record<string, unknown>);
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-0.5 rounded-sm py-px text-start hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
        style={{ paddingInlineStart: depth * 16 }}
      >
        <ChevronRight size={14} aria-hidden="true" className={cn("shrink-0 text-text-tertiary transition-transform", open && "rotate-90")} />
        <span>
          {key}
          <span className="text-text-tertiary">{isArr ? `[${entries.length}]` : `{${entries.length}}`}</span>
        </span>
      </button>
      {open && entries.slice(0, 500).map(([ck, cv]) => <JsonNode key={ck} k={isArr ? `[${ck}]` : ck} v={cv} depth={depth + 1} />)}
      {open && entries.length > 500 && <div className="text-xs text-text-tertiary" style={{ paddingInlineStart: (depth + 1) * 16 + 18 }}>… +{entries.length - 500}</div>}
    </div>
  );
}

export function JsonTree({ value, className }: { value: unknown; className?: string }) {
  return (
    <div className={cn("overflow-auto rounded-2xl border border-border bg-surface-card p-3 font-mono text-[13px] leading-5 shadow-card", className)} dir="ltr">
      <JsonNode k={null} v={value} depth={0} open />
    </div>
  );
}
