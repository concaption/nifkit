"use client";
import { useMemo, useState } from "react";
import { Check, Controls, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, RowsEditor, type Col, type Row, Working, fx, mkRows, num } from "./_eng-civil-industrial/ui";
import { type EoqInput, type Tier, costAt, discounts, eoqQ, hFactor, holding, reorderPoint } from "./_eng-civil-industrial/eoq";

const money = (v: number) => (Math.abs(v) >= 1e6 ? fmtEng(v, 5) : v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 }));
const qty = (v: number) => (Math.abs(v) >= 1e6 ? fmtEng(v, 5) : v.toLocaleString("en-US", { maximumFractionDigits: 1 }));

export default function EoqCalculator({ t }: ToolProps) {
  const [model, setModel] = useState<"eoq" | "epq">("eoq");
  const [D, setD] = useState(5000);
  const [S, setS] = useState(49);
  const [holdMode, setHoldMode] = useState<"fixed" | "rate">("rate");
  const [H, setH] = useState(1);
  const [ip, setIp] = useState(20);
  const [C, setC] = useState(5);
  const [p, setP] = useState(20000);
  const [useDisc, setUseDisc] = useState(true);
  const cols: Col[] = [
    { key: "min", label: t.minQty },
    { key: "price", label: t.unitPrice },
  ];
  const [tiers, setTiers] = useState<Row[]>(() =>
    mkRows(cols, [
      [0, 5],
      [1000, 4.8],
      [2000, 4.75],
    ]),
  );
  const [days, setDays] = useState(250);
  const [L, setL] = useState(5);
  const [sdD, setSdD] = useState(4);
  const [sdL, setSdL] = useState(0);
  const [svc, setSvc] = useState(95);

  const inp: EoqInput = { D, S, holdMode, H, i: ip / 100, C, model, p };
  const tierList: Tier[] = tiers.map((r) => ({ min: num(r, "min"), price: num(r, "price") })).filter((x) => Number.isFinite(x.min) && Number.isFinite(x.price));

  const out = useMemo(() => {
    if (!(D > 0) || !(S >= 0) || (holdMode === "fixed" ? !(H > 0) : !(ip > 0))) return { error: t.errInputs };
    if (model === "epq" && !(p > D)) return { error: t.errEpq };
    if (useDisc && !tierList.length) return { error: t.errTiers };
    const rop = reorderPoint(D, { days, L, sd: sdD, sL: sdL, service: svc / 100 });
    if (useDisc) {
      const r = discounts(inp, tierList, rop.SS);
      if (!r.best) return { error: t.errTiers };
      return { rop, disc: r, Q: r.best.Q, price: r.best.tier.price, cost: r.best.cost! };
    }
    if (!(C >= 0)) return { error: t.errInputs };
    const Q = eoqQ(inp, C);
    return { rop, disc: null, Q, price: C, cost: costAt(inp, Q, C, rop.SS) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [D, S, holdMode, H, ip, C, model, p, useDisc, tiers, days, L, sdD, sdL, svc, t]);

  const ok = "error" in out ? null : out;
  const err = "error" in out ? out.error : null;

  const plots = useMemo(() => {
    if (!ok) return null;
    const Qs = ok.Q;
    const hi = Math.max(Qs * 2.5, ...(useDisc ? tierList.map((x) => x.min * 1.3) : [0]));
    const lo = Math.max(1, Qs * 0.15);
    const N = 240;
    const xs = Array.from({ length: N + 1 }, (_, i) => lo + ((hi - lo) * i) / N);
    const priceAt = (q: number) => {
      if (!useDisc) return ok.price;
      const ts = [...tierList].sort((a, b) => a.min - b.min).filter((x) => x.min <= q);
      return ts.length ? ts[ts.length - 1].price : NaN;
    };
    const ordering = xs.map((q) => [q, (D / q) * S] as [number, number]);
    const hold = xs.map((q) => [q, (q / 2) * hFactor(inp) * holding(inp, priceAt(q))] as [number, number]);
    const total = xs.map((q) => {
      const pr = priceAt(q);
      return [q, useDisc ? costAt(inp, q, pr, ok.rop.SS).total : (D / q) * S + (q / 2) * hFactor(inp) * holding(inp, pr)] as [number, number];
    });
    // Inventory over time (3 cycles), in days.
    const d = D / days;
    const cycle = Qs / d;
    const saw: [number, number][] = [];
    const SS = ok.rop.SS;
    for (let c = 0; c < 3; c++) {
      const t0 = c * cycle;
      if (model === "epq") {
        const prod = Qs / (p / days);
        const peak = SS + Qs * (1 - D / p);
        saw.push([t0, SS], [t0 + prod, peak], [t0 + cycle, SS]);
      } else saw.push([t0, SS + Qs], [t0 + cycle, SS]);
    }
    return { ordering, hold, total, saw, cycle };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, useDisc, tiers, D, S, model, p, days]);

  const working = useMemo(() => {
    if (!ok) return [] as string[];
    const n = (v: number) => fmtEng(v, 6);
    const Hs = holding(inp, ok.price);
    const L2: string[] = ["# " + t.wQ];
    L2.push(`H = ${holdMode === "fixed" ? n(H) : `i·C = ${n(ip / 100)} × ${n(ok.price)} = ${n(Hs)}`}`);
    if (model === "epq") L2.push(`Q* = √(2DS / (H(1 - D/p))) = √(2 × ${n(D)} × ${n(S)} / (${n(Hs)} × (1 - ${n(D)}/${n(p)}))) = ${n(eoqQ(inp, ok.price))}`);
    else L2.push(`Q* = √(2DS/H) = √(2 × ${n(D)} × ${n(S)} / ${n(Hs)}) = ${n(eoqQ(inp, ok.price))}`);
    if (ok.disc) {
      L2.push("# " + t.wDisc);
      for (const e of ok.disc.evals)
        L2.push(`${t.price} ${n(e.tier.price)}: EOQ = ${n(e.eoq)} → Q = ${n(e.Q)}${e.adjusted ? ` (${t.raised})` : ""}${e.feasible ? `, TC = ${money(e.cost!.total)}` : ` (${t.notFeasible})`}`);
    }
    L2.push("# " + t.wCost);
    L2.push(`TC = D·C + (D/Q)·S + (Q/2)·${model === "epq" ? "(1 - D/p)·" : ""}H + SS·H`);
    L2.push(`   = ${money(ok.cost.purchase)} + ${money(ok.cost.ordering)} + ${money(ok.cost.holdingCost - ok.rop.SS * Hs)} + ${money(ok.rop.SS * Hs)} = ${money(ok.cost.total)}`);
    L2.push("# " + t.wRop);
    L2.push(`d = D / ${t.workingDays} = ${n(D)} / ${n(days)} = ${n(ok.rop.d)}`);
    L2.push(`σ_LT = √(L·σd² + d²·σL²) = √(${n(L)} × ${n(sdD)}² + ${n(ok.rop.d)}² × ${n(sdL)}²) = ${n(ok.rop.sigmaLT)}`);
    L2.push(`z(${svc} %) = ${fx(ok.rop.z, 4)}   SS = z·σ_LT = ${n(ok.rop.SS)}`);
    L2.push(`ROP = d·L + SS = ${n(ok.rop.demandLT)} + ${n(ok.rop.SS)} = ${n(ok.rop.ROP)}`);
    return L2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, t, model, holdMode, H, ip, D, S, p, L, sdD, sdL, svc, days]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={model}
          onChange={setModel}
          options={[
            { value: "eoq", label: t.mEoq },
            { value: "epq", label: t.mEpq },
          ]}
          label={t.model}
          showLabel
        />
        <Segmented
          value={holdMode}
          onChange={setHoldMode}
          options={[
            { value: "rate", label: t.hRate },
            { value: "fixed", label: t.hFixed },
          ]}
          label={t.holdingCost}
          showLabel
        />
        <Check label={t.useDiscounts} v={useDisc} set={setUseDisc} />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.demandCosts}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={t.demand} value={D} onChange={setD} unit={t.perYear} min={0} />
            <NumIn label={t.orderCost} value={S} onChange={setS} unit={t.perOrder} min={0} />
            {holdMode === "fixed" ? <NumIn label={t.holdFixed} value={H} onChange={setH} unit={t.perUnitYear} min={0} /> : <NumIn label={t.holdRate} value={ip} onChange={setIp} unit="% / yr" min={0} />}
            {!useDisc && <NumIn label={t.unitPrice} value={C} onChange={setC} min={0} />}
            {model === "epq" && <NumIn label={t.prodRate} value={p} onChange={setP} unit={t.perYear} min={0} />}
          </div>
        </Panel>
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.ropTitle}</h3>
          <div className="grid grid-cols-2 gap-3">
            <NumIn label={t.workingDays} value={days} onChange={setDays} unit={t.days} min={1} />
            <NumIn label={t.leadTime} value={L} onChange={setL} unit={t.days} min={0} />
            <NumIn label={t.sdDemand} value={sdD} onChange={setSdD} unit={t.perDay} min={0} />
            <NumIn label={t.sdLead} value={sdL} onChange={setSdL} unit={t.days} min={0} />
            <NumIn label={t.service} value={svc} onChange={setSvc} unit="%" min={50} max={99.9999} />
          </div>
        </Panel>
      </div>

      {useDisc && (
        <Panel className="space-y-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.tiers}</h3>
          <RowsEditor cols={cols} rows={tiers} onChange={setTiers} addLabel={t.addTier} removeLabel={t.removeTier} rowLabel={t.tier} />
          <p className="text-xs text-text-tertiary">{t.tiersHint}</p>
        </Panel>
      )}

      <ErrorText msg={err} />

      {ok && plots && (
        <>
          <Stats>
            <Stat label={t.optQ} value={qty(ok.Q)} hint={useDisc ? fmt(t.atPrice, { p: money(ok.price) }) : `${t.rounded} ${Math.round(ok.Q)}`} />
            <Stat label={t.ordersYear} value={fx(D / ok.Q, 2)} hint={fmt(t.everyDays, { n: fx(plots.cycle, 1) })} />
            <Stat label={t.totalCost} value={money(ok.cost.total)} hint={t.perYear} />
            <Stat label={t.orderingCost} value={money(ok.cost.ordering)} />
            <Stat label={t.holdingCostYr} value={money(ok.cost.holdingCost)} />
            <Stat label={t.purchaseCost} value={money(ok.cost.purchase)} />
            <Stat label={t.safetyStock} value={qty(ok.rop.SS)} hint={`z = ${fx(ok.rop.z, 3)}`} />
            <Stat label={t.reorderPoint} value={qty(ok.rop.ROP)} hint={fmt(t.ltDemand, { n: qty(ok.rop.demandLT) })} />
            {model === "epq" && <Stat label={t.maxInv} value={qty(ok.Q * (1 - D / p))} hint={fmt(t.runDays, { n: fx((ok.Q / p) * days, 1) })} />}
          </Stats>

          {ok.disc && (
            <ResultTable
              head={[t.tier, t.unitPrice, "EOQ", t.orderQty, t.totalCost]}
              highlight={ok.disc.evals.map((e) => e === ok.disc!.best)}
              rows={ok.disc.evals.map((e, i) => [String(i + 1), money(e.tier.price), qty(e.eoq), e.feasible ? qty(e.Q) + (e.adjusted ? " *" : "") : t.notFeasible, e.cost ? money(e.cost.total) : "-"])}
            />
          )}

          <Panel className="space-y-1">
            <h3 className="text-sm font-semibold text-text-primary">{t.costCurve}</h3>
            <Plot
              height={280}
              series={[
                { points: plots.total, label: useDisc ? t.totalInclPurchase : t.totalExclPurchase, width: 2.2 },
                ...(useDisc
                  ? []
                  : [
                      { points: plots.ordering, label: t.orderingCost, color: "#0ea5e9", dashed: true },
                      { points: plots.hold, label: t.holdingCostYr, color: "#22c55e", dashed: true },
                    ]),
              ]}
              vLines={[{ value: ok.Q, label: `Q* = ${qty(ok.Q)}` }]}
              xLabel={t.orderQty}
              yLabel={t.costPerYear}
              exportName="eoq-cost-curve"
            />
            <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.inventory}</h3>
            <Plot
              height={240}
              series={[{ points: plots.saw, area: true }]}
              hLines={[
                { value: ok.rop.ROP, label: `ROP ${qty(ok.rop.ROP)}`, color: "#f59e0b" },
                ...(ok.rop.SS > 0 ? [{ value: ok.rop.SS, label: `SS ${qty(ok.rop.SS)}`, color: "#ef4444" }] : []),
              ]}
              xLabel={t.timeDays}
              yLabel={t.onHand}
              exportName="inventory-cycle"
            />
          </Panel>
          <Working title={t.working} lines={working} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
