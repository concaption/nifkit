"use client";
import { useState } from "react";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_business/num";
import { Headline, Num, statFit } from "./_business/ui";

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 erf approximation, error < 1.5e-7). */
function phi(z: number) {
  const x = Math.abs(z) / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * k - 1.453152027) * k + 1.421413741) * k - 0.284496736) * k + 0.254829592) * k * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}

export default function ConversionRate({ t, c }: ToolProps) {
  const [visitors, setVisitors] = useState("12500");
  const [conv, setConv] = useState("340");
  const [value, setValue] = useState("45");
  const [target, setTarget] = useState("");
  const [av, setAv] = useState("5000");
  const [ac, setAc] = useState("120");
  const [bv, setBv] = useState("5000");
  const [bc, setBc] = useState("152");

  const V = parseNum(visitors),
    C = parseNum(conv),
    val = parseNum(value),
    T = parseNum(target);
  const ok = V > 0 && C >= 0;
  const rate = C / V;

  const A = { v: parseNum(av), c: parseNum(ac) },
    B = { v: parseNum(bv), c: parseNum(bc) };
  const abOk = A.v > 0 && B.v > 0 && A.c >= 0 && B.c >= 0 && A.c <= A.v && B.c <= B.v;
  let ab: { ra: number; rb: number; lift: number; p: number } | null = null;
  if (abOk) {
    const ra = A.c / A.v,
      rb = B.c / B.v;
    const pool = (A.c + B.c) / (A.v + B.v);
    const se = Math.sqrt(pool * (1 - pool) * (1 / A.v + 1 / B.v));
    const z = se > 0 ? (rb - ra) / se : 0;
    ab = { ra, rb, lift: ra > 0 ? (rb - ra) / ra : NaN, p: 2 * (1 - phi(Math.abs(z))) };
  }

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.visitors} value={visitors} onChange={setVisitors} />
        <Num label={t.conversions} value={conv} onChange={setConv} />
        <Num label={t.value} value={value} onChange={setValue} hint={t.optional} />
        <Num label={t.target} value={target} onChange={setTarget} suffix="%" hint={t.optional} />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.rate} value={`${nf(rate * 100, 2)}%`} sub={C > 0 ? fmt(t.oneIn, { n: nf(V / C, 1) }) : undefined} copy={plain(rate * 100)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.nonConverting} value={nf(Math.max(0, V - C), 0)} />
            {val > 0 && <Stat label={t.revenue} value={money(C * val)} />}
            {val > 0 && <Stat label={t.perVisitor} value={money((C * val) / V)} />}
            {T > 0 && <Stat label={t.neededForTarget} value={nf(Math.ceil((T / 100) * V - 1e-9), 0)} hint={fmt(t.moreNeeded, { n: nf(Math.max(0, Math.ceil((T / 100) * V - 1e-9) - C), 0) })} />}
          </Stats>
          {C > V && <p className="text-sm text-semantic-warning">{t.moreThan}</p>}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}

      <Panel className="space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">{t.abTitle}</h2>
          <p className="mt-1 text-xs text-text-tertiary">{t.abHint}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label={t.aVisitors} value={av} onChange={setAv} />
          <Num label={t.aConversions} value={ac} onChange={setAc} />
          <Num label={t.bVisitors} value={bv} onChange={setBv} />
          <Num label={t.bConversions} value={bc} onChange={setBc} />
        </div>
        {ab ? (
          <>
            <Stats className={statFit}>
              <Stat label={t.rateA} value={`${nf(ab.ra * 100, 2)}%`} />
              <Stat label={t.rateB} value={`${nf(ab.rb * 100, 2)}%`} />
              <Stat label={t.lift} value={Number.isFinite(ab.lift) ? `${ab.lift >= 0 ? "+" : ""}${nf(ab.lift * 100, 2)}%` : "-"} />
              <Stat label={t.pValue} value={nf(ab.p, 4)} />
            </Stats>
            <p className={ab.p < 0.05 ? "text-sm font-medium text-semantic-success" : "text-sm text-text-secondary"}>{ab.p < 0.05 ? fmt(t.significant, { w: ab.rb > ab.ra ? "B" : "A" }) : t.notSignificant}</p>
          </>
        ) : (
          <p className="text-sm text-text-tertiary">{t.abInvalid}</p>
        )}
      </Panel>
    </div>
  );
}
