"use client";
// Copy-tool widgets: spam-word highlighting, a score meter and a check list.
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { CAT_TONE, type SpamCat } from "./data";
import { segments, type SpamHit } from "./text";

const MARK: Record<string, string> = {
  error: "bg-semantic-error-muted text-semantic-error-muted-foreground",
  warning: "bg-semantic-warning-muted text-semantic-warning-muted-foreground",
  info: "bg-semantic-info-muted text-semantic-info-muted-foreground",
  brand: "bg-brand-primary/15 text-text-primary",
  default: "bg-surface-elevated text-text-primary underline decoration-dotted",
  success: "bg-semantic-success-muted",
};

export function Highlighted({ text, hits, catLabel }: { text: string; hits: SpamHit[]; catLabel: (c: SpamCat) => string }) {
  return (
    <div className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section p-3 text-sm leading-6 text-text-primary" dir="auto">
      {segments(text, hits).map((s, i) =>
        s.hit ? (
          <mark key={i} className={cn("rounded px-0.5", MARK[CAT_TONE[s.hit.cat]])} title={`${catLabel(s.hit.cat)}${s.hit.alt ? ` -> ${s.hit.alt}` : ""}`}>
            {s.s}
          </mark>
        ) : (
          <span key={i}>{s.s}</span>
        ),
      )}
    </div>
  );
}

export function CatBadge({ cat, children }: { cat: SpamCat; children: ReactNode }) {
  return <Badge variant={CAT_TONE[cat]}>{children}</Badge>;
}

/** Horizontal 0-100 meter. `good` = high is good. */
export function Meter({ value, label, sub, good = true }: { value: number; label: ReactNode; sub?: ReactNode; good?: boolean }) {
  const v = Math.max(0, Math.min(100, value));
  const q = good ? v : 100 - v;
  const tone = q >= 75 ? "bg-semantic-success" : q >= 50 ? "bg-semantic-warning" : "bg-semantic-error";
  return (
    <div className="panel space-y-2" aria-live="polite">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-text-secondary">{label}</span>
        <span className="text-3xl font-semibold tabular-nums text-text-primary">{Math.round(v)}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-section" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}>
        <div className={cn("h-full rounded-full transition-[width] duration-300", tone)} style={{ width: `${v}%` }} />
      </div>
      {sub && <p className="text-sm text-text-secondary">{sub}</p>}
    </div>
  );
}

export type CheckItem = { id: string; status: "pass" | "warn" | "fail" | "info"; label: string; value: ReactNode; tip?: string };

export function CheckList({ items }: { items: CheckItem[] }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {items.map((x) => (
        <li key={x.id} className="flex gap-3 px-3 py-2.5">
          <span
            className={cn(
              "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
              x.status === "pass" ? "bg-semantic-success" : x.status === "warn" ? "bg-semantic-warning" : x.status === "fail" ? "bg-semantic-error" : "bg-text-muted",
            )}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <span className="text-sm font-medium text-text-primary">{x.label}</span>
              <span className="text-sm tabular-nums text-text-secondary">{x.value}</span>
            </div>
            {x.tip && <p className="mt-0.5 text-[13px] text-text-tertiary">{x.tip}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}
