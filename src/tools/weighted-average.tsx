"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { Headline, Num } from "./_utilities/ui";

type Row = { id: number; label: string; v: string; w: string };
let seq = 4;

export default function WeightedAverage({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>([
    { id: 1, label: "", v: "85", w: "30" },
    { id: 2, label: "", v: "92", w: "50" },
    { id: 3, label: "", v: "78", w: "20" },
  ]);
  const set = (id: number, p: Partial<Row>) => setRows((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const ok = rows.map((r) => ({ v: parseNum(r.v), w: parseNum(r.w) })).filter((r) => Number.isFinite(r.v) && Number.isFinite(r.w));
  const W = ok.reduce((s, r) => s + r.w, 0);
  const VW = ok.reduce((s, r) => s + r.v * r.w, 0);
  const avg = W !== 0 ? VW / W : NaN;
  const plainAvg = ok.length ? ok.reduce((s, r) => s + r.v, 0) / ok.length : NaN;

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="hidden grid-cols-[minmax(0,1fr)_8rem_8rem_2.25rem] gap-3 text-sm font-medium text-text-primary sm:grid">
          <span>{t.label}</span>
          <span>{t.value}</span>
          <span>{t.weight}</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_2.25rem]">
            <input className="field col-span-3 sm:col-span-1" dir="auto" value={r.label} placeholder={fmt(t.itemN, { n: i + 1 })} aria-label={t.label} onChange={(e) => set(r.id, { label: e.target.value })} />
            <Num value={r.v} onChange={(v) => set(r.id, { v })} ariaLabel={`${t.value} ${i + 1}`} placeholder={t.value} />
            <Num value={r.w} onChange={(w) => set(r.id, { w })} ariaLabel={`${t.weight} ${i + 1}`} placeholder={t.weight} />
            <IconButton label={c.remove} variant="danger" disabled={rows.length < 2} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))}>
              <Trash2 size={15} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((l) => [...l, { id: seq++, label: "", v: "", w: "1" }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addRow}
        </Button>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </Panel>
      {Number.isFinite(avg) ? (
        <>
          <Headline label={t.weightedAverage} value={nf(avg, 8)} sub={fmt(t.formula, { vw: nf(VW, 6), w: nf(W, 6) })} copy={plain(avg)} c={c} />
          <Stats>
            <Stat label={t.totalWeight} value={nf(W, 6)} />
            <Stat label={t.plainAverage} value={nf(plainAvg, 6)} hint={t.plainAverageHint} />
            <Stat label={t.items} value={ok.length} />
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
