"use client";
// Shared bits for the error-code lookup tools: a query textarea, result cards and a browsable table.
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Chip, CopyButton, DataTable, PaneHeader, Panel, type Common } from "../kit";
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
          <Chip key={e} size="sm" dir="ltr" className="font-mono" onClick={() => onChange(e)}>
            {e}
          </Chip>
        ))}
        {value && (
          <Button type="button" size="sm" variant="ghost" className="ms-auto" onClick={() => onChange("")}>
            {c.clear}
          </Button>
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
      <DataTable
        maxHeight="28rem"
        caption={filterLabel}
        rows={shown}
        empty={empty}
        columns={cols.map((h, j) => (j < 2 ? { header: h, mono: true, className: "text-xs" } : { header: h, wrap: true, className: "text-text-secondary", render: (r: string[]) => <span dir="ltr">{r[j]}</span> }))}
      />
    </div>
  );
}
