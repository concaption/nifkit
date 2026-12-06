"use client";
import { useMemo, useState } from "react";
import { Controls, Panel, Stat, Stats, MoreOptions, fmt, type ToolProps } from "./kit";
import { CurrencySelect, currencySymbol, useCurrency } from "./_finance-2/money";
import { Headline, Note, Num, nf, parseNum, plain, useUrlFields } from "./_tk-finance/ui";

/** Illustrative starting multiple of ARR by yearly growth. Our own assumption, not market data. */
function baseMultiple(g: number) {
  if (g < 10) return 2;
  if (g < 25) return 4;
  if (g < 50) return 6;
  if (g < 100) return 9;
  return 12;
}

export default function SaasValuationCalculator({ t, c }: ToolProps) {
  const cur = useCurrency();
  const [arr, setArr] = useState("2400000");
  const [growth, setGrowth] = useState("45");
  const [nrr, setNrr] = useState("110");
  const [gm, setGm] = useState("78");
  const [margin, setMargin] = useState("-5");
  const [lo, setLo] = useState("");
  const [hi, setHi] = useState("");
  useUrlFields({ arr: [arr, setArr], g: [growth, setGrowth], nrr: [nrr, setNrr], gm: [gm, setGm], m: [margin, setMargin], lo: [lo, setLo], hi: [hi, setHi] });

  const r = useMemo(() => {
    const A = parseNum(arr),
      G = parseNum(growth),
      N = parseNum(nrr),
      M = parseNum(gm),
      P = parseNum(margin);
    if (!(A > 0) || ![G, N, M, P].every(Number.isFinite)) return null;
    const steps: { label: string; delta: number }[] = [];
    const base = baseMultiple(G);
    steps.push({ label: fmt(t.stepGrowth, { g: nf(G, 0) }), delta: base });
    if (N >= 120) steps.push({ label: t.stepNrrHigh, delta: 1.5 });
    else if (N >= 105) steps.push({ label: t.stepNrrGood, delta: 0.5 });
    else if (N < 95) steps.push({ label: t.stepNrrLow, delta: -1.5 });
    if (M < 60) steps.push({ label: t.stepGmLow, delta: -1.5 });
    else if (M >= 80) steps.push({ label: t.stepGmHigh, delta: 0.5 });
    if (G + P >= 40) steps.push({ label: t.stepR40, delta: 1 });
    else if (G + P < 20) steps.push({ label: t.stepR40Low, delta: -1 });
    const mid = Math.max(0.5, steps.reduce((a, s) => a + s.delta, 0));
    const L = parseNum(lo) > 0 ? parseNum(lo) : mid * 0.75;
    const H = parseNum(hi) > 0 ? parseNum(hi) : mid * 1.25;
    return { A, steps, mid, L, H, r40: G + P };
  }, [arr, growth, nrr, gm, margin, lo, hi, t]);

  const sym = currencySymbol(cur.code);

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Num label="ARR" value={arr} onChange={setArr} prefix={sym} />
        <Num label={t.growth} value={growth} onChange={setGrowth} suffix="%" />
        <Num label="NRR" value={nrr} onChange={setNrr} suffix="%" hint={t.nrrHint} />
        <Num label={t.gm} value={gm} onChange={setGm} suffix="%" />
        <Num label={t.margin} value={margin} onChange={setMargin} suffix="%" hint={t.marginHint} />
      </Controls>
      <MoreOptions c={c} more={t.ownMultiples}>
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <Num label={t.lo} value={lo} onChange={setLo} suffix="x" hint={t.ownHint} />
          <Num label={t.hi} value={hi} onChange={setHi} suffix="x" />
          <CurrencySelect label={t.currency} value={cur.code} onChange={cur.setCode} />
        </div>
      </MoreOptions>
      {r ? (
        <>
          <Headline label={t.range} value={`${cur.m0(r.A * r.L)} - ${cur.m0(r.A * r.H)}`} sub={fmt(t.rangeSub, { lo: nf(r.L, 1), hi: nf(r.H, 1) })} copy={`${plain(Math.round(r.A * r.L))}-${plain(Math.round(r.A * r.H))}`} c={c} />
          <Stats>
            <Stat label={t.mid} value={cur.m0(r.A * ((r.L + r.H) / 2))} hint={fmt(t.midHint, { x: nf((r.L + r.H) / 2, 1) })} />
            <Stat label={t.r40} value={`${nf(r.r40, 0)}%`} />
          </Stats>
          <Panel className="space-y-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.how}</h2>
            <ul className="space-y-1 text-sm">
              {r.steps.map((s, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="text-text-secondary">{s.label}</span>
                  <span className="shrink-0 tabular-nums text-text-primary" dir="ltr">
                    {i === 0 ? `${nf(s.delta, 1)}x` : `${s.delta > 0 ? "+" : ""}${nf(s.delta, 1)}x`}
                  </span>
                </li>
              ))}
              <li className="flex justify-between gap-3 border-t border-border pt-1.5 font-semibold">
                <span>{t.center}</span>
                <span className="tabular-nums" dir="ltr">
                  {nf(r.mid, 1)}x
                </span>
              </li>
            </ul>
          </Panel>
        </>
      ) : (
        <Note>{t.enterValues}</Note>
      )}
      <Note>{t.note}</Note>
    </div>
  );
}
