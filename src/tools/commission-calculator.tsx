"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Check, Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_business/num";
import { Headline, Num, statFit } from "./_business/ui";

type Tier = { upTo: string; rate: string };

/** Commission for `sales` with tiers sorted by upper bound (last tier unbounded). */
function tiered(sales: number, tiers: { upTo: number; rate: number }[], marginal: boolean) {
  if (!marginal) {
    const tier = tiers.find((x) => sales <= x.upTo) ?? tiers[tiers.length - 1];
    return { total: (sales * tier.rate) / 100, parts: [{ from: 0, to: sales, rate: tier.rate, amt: (sales * tier.rate) / 100 }] };
  }
  let prev = 0,
    total = 0;
  const parts: { from: number; to: number; rate: number; amt: number }[] = [];
  for (const x of tiers) {
    if (sales <= prev) break;
    const slice = Math.min(sales, x.upTo) - prev;
    const amt = (slice * x.rate) / 100;
    parts.push({ from: prev, to: prev + slice, rate: x.rate, amt });
    total += amt;
    prev = x.upTo;
  }
  return { total, parts };
}

export default function CommissionCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"flat" | "tiered">("flat");
  const [sales, setSales] = useState("85000");
  const [rate, setRate] = useState("8");
  const [base, setBase] = useState("3000");
  const [target, setTarget] = useState("");
  const [marginal, setMarginal] = useState(true);
  const [tiers, setTiers] = useState<Tier[]>([
    { upTo: "50000", rate: "5" },
    { upTo: "100000", rate: "8" },
    { upTo: "", rate: "12" },
  ]);

  const S = parseNum(sales),
    B = parseNum(base) || 0,
    G = parseNum(target);
  const tierNums = tiers
    .map((x) => ({ upTo: x.upTo.trim() ? parseNum(x.upTo) : Infinity, rate: parseNum(x.rate) }))
    .filter((x) => Number.isFinite(x.rate) && !Number.isNaN(x.upTo))
    .sort((a, b) => a.upTo - b.upTo);
  if (tierNums.length && Number.isFinite(tierNums[tierNums.length - 1].upTo)) tierNums.push({ upTo: Infinity, rate: tierNums[tierNums.length - 1].rate });
  const calc = (s: number) => (mode === "flat" ? { total: (s * (parseNum(rate) || 0)) / 100, parts: [] } : tierNums.length ? tiered(s, tierNums, marginal) : { total: NaN, parts: [] });
  const res = Number.isFinite(S) && S >= 0 ? calc(S) : null;

  // Sales needed for a target total pay (commission grows with sales, so bisect).
  let needed = NaN;
  if (Number.isFinite(G) && G > B) {
    let lo = 0,
      hi = 1;
    while (calc(hi).total + B < G && hi < 1e15) hi *= 2;
    if (calc(hi).total + B >= G) {
      for (let i = 0; i < 100; i++) {
        const mid = (lo + hi) / 2;
        if (calc(mid).total + B >= G) hi = mid;
        else lo = mid;
      }
      needed = hi;
    }
  }

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={t.structure} className="col-span-full">
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.structure}
            options={[
              { value: "flat", label: t.flat },
              { value: "tiered", label: t.tiered },
            ]}
          />
        </Field>
        <Num label={t.sales} value={sales} onChange={setSales} />
        {mode === "flat" && <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />}
        <Num label={t.base} value={base} onChange={setBase} hint={t.optional} />
        <Num label={t.target} value={target} onChange={setTarget} hint={t.targetHint} />
      </Controls>
      {mode === "tiered" && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.tiers}</h2>
            <Check label={t.marginal} v={marginal} set={setMarginal} />
          </div>
          <p className="text-xs text-text-tertiary">{marginal ? t.marginalHint : t.wholeHint}</p>
          {tiers.map((x, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <div className="min-w-36 flex-1">
                <Num label={i === tiers.length - 1 && !x.upTo ? t.andAbove : t.upTo} value={x.upTo} placeholder={t.noLimit} onChange={(v) => setTiers((p) => p.map((y, j) => (j === i ? { ...y, upTo: v } : y)))} />
              </div>
              <div className="w-32">
                <Num label={t.rate} value={x.rate} suffix="%" onChange={(v) => setTiers((p) => p.map((y, j) => (j === i ? { ...y, rate: v } : y)))} />
              </div>
              <IconButton label={c.remove} variant="danger" disabled={tiers.length < 2} onClick={() => setTiers((p) => p.filter((_, j) => j !== i))}>
                <Trash2 aria-hidden="true" />
              </IconButton>
            </div>
          ))}
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setTiers((p) => [...p, { upTo: "", rate: "" }])}>
            <Plus size={15} aria-hidden="true" />
            {t.addTier}
          </Button>
        </Panel>
      )}
      {res && Number.isFinite(res.total) ? (
        <>
          <Headline label={t.commission} value={money(res.total)} sub={fmt(t.totalPay, { v: money(res.total + B) })} copy={plain(res.total)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.earnings} value={money(res.total + B)} />
            <Stat label={t.effective} value={S > 0 ? `${nf((res.total / S) * 100, 2)}%` : "-"} />
            {B > 0 && <Stat label={t.commissionShare} value={`${nf((res.total / (res.total + B)) * 100, 1)}%`} />}
            {Number.isFinite(needed) && <Stat label={t.salesNeeded} value={money(needed)} />}
          </Stats>
          {mode === "tiered" && marginal && res.parts.length > 1 && (
            <Panel className="space-y-1 text-sm">
              {res.parts.map((p, i) => (
                <div key={i} className="flex justify-between gap-3 text-text-secondary" dir="ltr">
                  <span>
                    {money(p.from)} - {money(p.to)} @ {nf(p.rate, 2)}%
                  </span>
                  <span className="font-medium text-text-primary">{money(p.amt)}</span>
                </div>
              ))}
            </Panel>
          )}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
