"use client";
// Shared bits for the error-code lookup tools: a query textarea, result cards and a browsable table.
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { CopyButton, PaneHeader, Panel, type Common } from "../kit";
import type { Hit } from "./codeutil";

export { tokens, type Hit } from "./codeutil";

export function QueryBox({ id, label, value, onChange, placeholder, examples, onExample, c }: { id: string; label: string; value: string; onChange: (s: string) => void; placeholder: string; examples: string[]; onExample: string; c: Common }) {
  return (
    <div className="min-w-0 space-y-2">
      <PaneHeader label={label} htmlFor={id} />
      <textarea id={id} rows={3} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} spellCheck={false} dir="ltr" className="code-field" />
      <div className="flex flex-wrap items-center gap-2 text-sm text-text-secondary">
        {onExample}
        {examples.map((e) => (
          <button key={e} type="button" dir="ltr" onClick={() => onChange(e)} className="rounded-lg border border-border px-2 py-0.5 font-mono text-[12px] hover:border-border-hover hover:text-text-primary">
            {e}
          </button>
        ))}
        {value && (
          <button type="button" onClick={() => onChange("")} className="ms-auto text-[13px] hover:text-text-primary">
            {c.clear}
          </button>
        )}
      </div>
    </div>
  );
}


export function HitCard({ h, c }: { h: Hit; c: Common }) {
  return (
    <Panel className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={h.variant ?? "info"}>{h.family}</Badge>
        <span dir="ltr" className="font-mono text-sm font-semibold text-text-primary">
          {h.code}
        </span>
        {h.name && (
          <span dir="ltr" className="font-mono text-sm text-brand-primary">
            {h.name}
          </span>
        )}
        <CopyButton text={`${h.code} ${h.name}: ${h.meaning}`.trim()} c={c} className="ms-auto" variant="ghost" />
      </div>
      <p className="text-sm text-text-primary" dir="ltr">
        {h.meaning}
      </p>
      {h.hint && <p className="text-sm text-text-secondary" dir="ltr">{h.hint}</p>}
      {h.extra}
    </Panel>
  );
}

export function BrowseTable({ rows, cols, filterLabel, empty }: { rows: string[][]; cols: string[]; filterLabel: string; empty: string }) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => r.some((x) => x.toLowerCase().includes(s))) : rows;
  }, [rows, q]);
  return (
    <div className="space-y-2">
      <div className="w-72 max-w-full">
        <Input label={filterLabel} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <Panel className="max-h-[28rem] overflow-auto p-0">
        <table className="w-full min-w-[32rem] text-sm">
          <thead className="sticky top-0 bg-surface-section text-text-secondary">
            <tr>
              {cols.map((h) => (
                <th key={h} className="px-3 py-2 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shown.map((r, i) => (
              <tr key={i}>
                {r.map((x, j) => (
                  <td key={j} dir="ltr" className={j < 2 ? "whitespace-nowrap px-3 py-1.5 font-mono text-[12px] text-text-primary" : "px-3 py-1.5 text-text-secondary"}>
                    {x}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="p-3 text-sm text-text-tertiary">{empty}</p>}
      </Panel>
    </div>
  );
}
