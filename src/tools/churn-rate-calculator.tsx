"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Note, Num, nf, parseNum, pctOf, plain, useUrlFields } from "./_tk-finance/ui";

type Period = "1" | "3" | "12";

/** Compound a per-period rate to a yearly one: 1 - (1 - r)^(periods per year). */
const toYear = (r: number, months: number) => 1 - Math.pow(1 - r, 12 / months);

export default function ChurnRateCalculator({ t, c }: ToolProps) {
  const [period, setPeriod] = useState<Period>("1");
  const [start, setStart] = useState("1200");
  const [lost, setLost] = useState("42");
  const [added, setAdded] = useState("90");
  const [mrr0, setMrr0] = useState("60000");
  const [exp, setExp] = useState("3200");
  const [con, setCon] = useState("900");
  const [chMrr, setChMrr] = useState("2100");
  const [conv, setConv] = useState("3");
  const [convDir, setConvDir] = useState<"m2y" | "y2m">("m2y");
  useUrlFields({ per: [period, (v) => ["1", "3", "12"].includes(v) && setPeriod(v as Period)], s: [start, setStart], l: [lost, setLost], a: [added, setAdded], m0: [mrr0, setMrr0], e: [exp, setExp], cn: [con, setCon], ch: [chMrr, setChMrr] });

  const months = Number(period);
  const r = useMemo(() => {
    const S = parseNum(start),
      L = parseNum(lost) || 0,
      A = parseNum(added) || 0;
    const cust = S > 0 && L >= 0 && L <= S ? { rate: L / S, end: S - L + A } : null;
    const M = parseNum(mrr0),
      E = parseNum(exp) || 0,
      Cn = parseNum(con) || 0,
      Ch = parseNum(chMrr) || 0;
    const rev = M > 0 ? { gross: (Cn + Ch) / M, grr: (M - Cn - Ch) / M, nrr: (M + E - Cn - Ch) / M } : null;
    return { cust, rev };
  }, [start, lost, added, mrr0, exp, con, chMrr]);

  const cv = pctOf(conv);
  const converted = Number.isFinite(cv) && cv >= 0 && cv < 1 ? (convDir === "m2y" ? 1 - Math.pow(1 - cv, 12) : 1 - Math.pow(1 - cv, 1 / 12)) : NaN;
  const p = (x: number) => `${nf(x * 100, 2)}%`;
  const perLabel = period === "1" ? t.month : period === "3" ? t.quarter : t.year;

  return (
    <div className="space-y-4">
      <Field label={t.period}>
        <Segmented value={period} onChange={setPeriod} label={t.period} options={[{ value: "1", label: t.month }, { value: "3", label: t.quarter }, { value: "12", label: t.year }]} />
      </Field>
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.start} value={start} onChange={setStart} hint={t.startHint} />
        <Num label={t.lost} value={lost} onChange={setLost} />
        <Num label={t.added} value={added} onChange={setAdded} hint={t.addedHint} />
      </Controls>
      {r.cust ? (
        <>
          <Headline label={fmt(t.custChurn, { p: perLabel })} value={p(r.cust.rate)} sub={period !== "12" ? fmt(t.yearly, { v: p(toYear(r.cust.rate, months)) }) : undefined} copy={plain(r.cust.rate * 100, 6)} c={c} />
          <Stats>
            <Stat label={t.retention} value={p(1 - r.cust.rate)} />
            <Stat label={t.endCust} value={nf(r.cust.end, 0)} hint={fmt(t.netCust, { n: nf(r.cust.end - parseNum(start), 0) })} />
            <Stat label={t.lifetime} value={r.cust.rate > 0 ? fmt(t.periods, { n: nf(1 / r.cust.rate, 1), p: perLabel }) : "-"} />
          </Stats>
        </>
      ) : (
        <Note>{t.enterCust}</Note>
      )}
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label={t.mrr0} value={mrr0} onChange={setMrr0} hint={t.mrr0Hint} />
        <Num label={t.exp} value={exp} onChange={setExp} />
        <Num label={t.con} value={con} onChange={setCon} />
        <Num label={t.chMrr} value={chMrr} onChange={setChMrr} />
      </Controls>
      {r.rev ? (
        <Stats>
          <Stat label="NRR" value={p(r.rev.nrr)} hint={t.nrrHint} live />
          <Stat label="GRR" value={p(r.rev.grr)} hint={t.grrHint} />
          <Stat label={t.revChurn} value={p(r.rev.gross)} hint={period !== "12" ? fmt(t.yearly, { v: p(toYear(r.rev.gross, months)) }) : t.revChurnHint} />
          <Stat label={t.netChurn} value={p(1 - r.rev.nrr)} hint={r.rev.nrr > 1 ? t.negative : t.netChurnHint} />
        </Stats>
      ) : (
        <Note>{t.enterRev}</Note>
      )}
      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.convTitle}</h2>
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Field label={t.convDir}>
            <Segmented size="field" value={convDir} onChange={setConvDir} label={t.convDir} options={[{ value: "m2y", label: t.m2y }, { value: "y2m", label: t.y2m }]} />
          </Field>
          <Num label={convDir === "m2y" ? t.monthlyRate : t.yearlyRate} value={conv} onChange={setConv} suffix="%" />
        </div>
        <p className="text-sm text-text-primary" aria-live="polite">
          {Number.isFinite(converted) ? fmt(convDir === "m2y" ? t.convM2y : t.convY2m, { v: p(converted), naive: p(convDir === "m2y" ? cv * 12 : cv / 12) }) : t.convErr}
        </p>
      </Panel>
      <Note>{t.note}</Note>
    </div>
  );
}
