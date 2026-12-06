"use client";
// Shared UI for the tk-seo pack.
import { useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle, XCircle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, DownloadButton, type Common } from "../kit";

export type Code = { id: string; label: string; code: string; filename?: string };

/** Code output with a chip per format, a primary Copy and a Download. */
export function CodeOut({ c, tabs, value, onChange, label, maxH = "max-h-96" }: { c: Common; tabs: Code[]; value?: string; onChange?: (id: string) => void; label: string; maxH?: string }) {
  const [own, setOwn] = useState(tabs[0]?.id);
  const id = value ?? own;
  const set = onChange ?? setOwn;
  const cur = tabs.find((x) => x.id === id) ?? tabs[0];
  if (!cur) return null;
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {tabs.length > 1 ? <ChipGroup size="sm" label={label} value={cur.id} onChange={set} options={tabs.map((x) => ({ value: x.id, label: x.label, dir: "ltr" as const }))} /> : <span className="label mb-0">{label}</span>}
        <div className="flex gap-2">
          {cur.filename && <DownloadButton data={cur.code} filename={cur.filename} c={c} />}
          <CopyButton text={cur.code} c={c} variant="primary" />
        </div>
      </div>
      <pre dir="ltr" className={cn("overflow-auto whitespace-pre-wrap break-all rounded-xl border border-border bg-surface-section p-3 font-mono text-[13px] leading-5 text-text-primary", maxH)} aria-label={label}>
        <code>{cur.code}</code>
      </pre>
    </div>
  );
}

export type Level = "pass" | "warn" | "fail";

export function LevelIcon({ level, label }: { level: Level; label: string }) {
  const p = { size: 18, "aria-label": label, role: "img" } as const;
  return level === "pass" ? <CheckCircle {...p} className="shrink-0 text-semantic-success" /> : level === "warn" ? <AlertCircle {...p} className="shrink-0 text-semantic-warning" /> : <XCircle {...p} className="shrink-0 text-semantic-error" />;
}

/** One line of a checklist: status icon, title, detail and optional extra content. */
export function CheckRow({ level, levelLabel, title, detail, children }: { level: Level; levelLabel: string; title: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <li className="flex gap-3 py-2.5">
      <LevelIcon level={level} label={levelLabel} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-text-primary">{title}</div>
        {detail != null && detail !== "" && <div className="mt-0.5 text-[13px] leading-5 text-text-secondary [overflow-wrap:anywhere]">{detail}</div>}
        {children}
      </div>
    </li>
  );
}
