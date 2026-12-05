"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_utilities/num";
import { Headline, Num } from "./_utilities/ui";

type Disc = { id: number; kind: "pct" | "amt"; v: string };
let seq = 1;

export default function DiscountCalculator({ t, c }: ToolProps) {
  const [price, setPrice] = useState("80");
  const [qty, setQty] = useState("1");
  const [tax, setTax] = useState("0");
  const [list, setList] = useState<Disc[]>([{ id: 0, kind: "pct", v: "25" }]);

  const P = parseNum(price),
    Q = parseNum(qty) || 1,
    T = (parseNum(tax) || 0) / 100;
  const valid = P >= 0 && Q > 0;
  const steps: { label: string; after: number }[] = [];
  let cur = valid ? P * Q : NaN;
  for (const d of list) {
    const v = parseNum(d.v);
    if (!Number.isFinite(v)) continue;
    const off = d.kind === "pct" ? cur * (v / 100) : v;
    cur = Math.max(0, cur - off);
    steps.push({ label: d.kind === "pct" ? `-${nf(v)}%` : `-${money(v)}`, after: cur });
  }
  const original = P * Q;
  const saved = original - cur;
  const total = cur * (1 + T);
  const set = (id: number, patch: Partial<Disc>) => setList((l) => l.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.price} value={price} onChange={setPrice} />
        <Num label={t.quantity} value={qty} onChange={setQty} />
        <Num label={t.tax} value={tax} onChange={setTax} suffix="%" hint={t.taxHint} />
      </Controls>
      <Panel className="space-y-3">
        <div className="text-sm font-medium text-text-primary">{t.discounts}</div>
        {list.map((d, i) => (
          <div key={d.id} className="flex flex-wrap items-center gap-3">
            <span className="w-6 text-sm text-text-tertiary">{i + 1}.</span>
            <Num value={d.v} onChange={(v) => set(d.id, { v })} className="w-36" ariaLabel={fmt(t.discountN, { n: i + 1 })} suffix={d.kind === "pct" ? "%" : undefined} />
            <Segmented
              value={d.kind}
              onChange={(kind) => set(d.id, { kind })}
              label={t.type}
              options={[
                { value: "pct", label: t.percent },
                { value: "amt", label: t.amountOff },
              ]}
            />
            {list.length > 1 && (
              <IconButton label={c.remove} variant="danger" onClick={() => setList((l) => l.filter((x) => x.id !== d.id))}>
                <Trash2 size={15} aria-hidden="true" />
              </IconButton>
            )}
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setList((l) => [...l, { id: seq++, kind: "pct", v: "10" }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addDiscount}
        </Button>
        {list.length > 1 && <p className="text-xs text-text-tertiary">{t.stackHint}</p>}
      </Panel>
      {valid ? (
        <>
          <Headline label={T > 0 ? t.finalWithTax : t.finalPrice} value={money(total)} sub={T > 0 ? fmt(t.beforeTax, { v: money(cur) }) : undefined} copy={plain(total, 15)} c={c} />
          <Stats>
            <Stat label={t.youSave} value={money(saved)} />
            <Stat label={t.effective} value={`${nf(original > 0 ? (saved / original) * 100 : 0, 2)}%`} hint={list.length > 1 ? t.effectiveHint : undefined} />
            <Stat label={t.original} value={money(original)} />
            {Q > 1 && <Stat label={t.perItem} value={money(total / Q)} />}
          </Stats>
          {steps.length > 1 && (
            <Panel>
              <ol className="space-y-1 text-sm tabular-nums text-text-secondary" dir="ltr">
                <li>{money(original)}</li>
                {steps.map((s, i) => (
                  <li key={i}>
                    {s.label} = <span className="text-text-primary">{money(s.after)}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
