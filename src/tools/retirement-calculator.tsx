"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_finance/num";
import { DataTable, Headline, LineChart, Num, statFit } from "./_finance/ui";

type Year = { age: number; start: number; contrib: number; growth: number; withdraw: number; end: number; real: number };

export default function RetirementCalculator({ t, c }: ToolProps) {
  const [age, setAge] = useState("35");
  const [retire, setRetire] = useState("65");
  const [life, setLife] = useState("90");
  const [savings, setSavings] = useState("50000");
  const [monthly, setMonthly] = useState("500");
  const [employer, setEmployer] = useState("");
  const [raise, setRaise] = useState("2");
  const [ret, setRet] = useState("7");
  const [retPost, setRetPost] = useState("5");
  const [infl, setInfl] = useState("2.5");
  const [income, setIncome] = useState("3000");
  const [other, setOther] = useState("");
  const [money_, setMoney] = useState<"real" | "nominal">("real");

  const r = useMemo(() => {
    const A = Math.round(parseNum(age)),
      Rt = Math.round(parseNum(retire)),
      L = Math.round(parseNum(life)),
      S = parseNum(savings) || 0,
      M = (parseNum(monthly) || 0) + (parseNum(employer) || 0),
      g = (parseNum(raise) || 0) / 100,
      i1 = (parseNum(ret) || 0) / 100,
      i2 = (parseNum(retPost) || 0) / 100,
      inf = (parseNum(infl) || 0) / 100,
      want = parseNum(income) || 0,
      oth = parseNum(other) || 0;
    if (!(A >= 15 && A < Rt && Rt < L && L <= 120)) return null;
    const m1 = Math.pow(1 + i1, 1 / 12) - 1,
      m2 = Math.pow(1 + i2, 1 / 12) - 1;
    const rows: Year[] = [];
    let bal = S,
      contrib = M,
      depletedAge: number | null = null;
    // Accumulation: monthly contributions, raised once a year.
    for (let a = A; a < Rt; a++) {
      const start = bal;
      let c = 0;
      for (let m = 0; m < 12; m++) {
        bal = bal * (1 + m1) + contrib;
        c += contrib;
      }
      rows.push({ age: a, start, contrib: c, growth: bal - start - c, withdraw: 0, end: bal, real: bal / Math.pow(1 + inf, a + 1 - A) });
      contrib *= 1 + g;
    }
    const atRetire = bal;
    const yearsToRetire = Rt - A;
    // Drawdown: desired income (today's money) grows with inflation; other income (pension) offsets it.
    let draw = Math.max(0, want - oth) * Math.pow(1 + inf, yearsToRetire);
    for (let a = Rt; a < L; a++) {
      const start = bal;
      let w = 0;
      for (let m = 0; m < 12; m++) {
        const take = Math.min(bal * (1 + m2), draw);
        bal = bal * (1 + m2) - take;
        w += take;
      }
      if (bal <= 0.5 && depletedAge === null && w + 0.5 < draw * 12) depletedAge = a;
      rows.push({ age: a, start, contrib: 0, growth: bal - start + w, withdraw: w, end: Math.max(0, bal), real: Math.max(0, bal) / Math.pow(1 + inf, a + 1 - A) });
      draw *= 1 + inf;
    }
    // Sustainable income: a growing annuity (rises with inflation) that runs the pot to zero at life expectancy.
    const n = (L - Rt) * 12;
    const q = Math.pow(1 + inf, 1 / 12) - 1;
    const sustainNominal = Math.abs(m2 - q) < 1e-12 ? (atRetire / n) * (1 + m2) : (atRetire * (m2 - q)) / (1 - Math.pow((1 + q) / (1 + m2), n));
    const toReal = Math.pow(1 + inf, yearsToRetire);
    const totalContrib = rows.reduce((a, x) => a + x.contrib, 0);
    return { A, Rt, L, rows, atRetire, realAtRetire: atRetire / toReal, sustain: sustainNominal / toReal + oth, fourPct: (atRetire * 0.04) / 12 / toReal, depletedAge, totalContrib, S, want, toReal, final: rows[rows.length - 1].end };
  }, [age, retire, life, savings, monthly, employer, raise, ret, retPost, infl, income, other]);

  const show = (nominal: number, ageAt: number) => (money_ === "real" && r ? nominal / Math.pow(1 + (parseNum(infl) || 0) / 100, ageAt - r.A) : nominal);

  return (
    <div className="space-y-4">
      <Controls className="grid grid-cols-2 items-start gap-4 lg:grid-cols-4">
        <Num label={t.age} value={age} onChange={setAge} />
        <Num label={t.retireAge} value={retire} onChange={setRetire} />
        <Num label={t.life} value={life} onChange={setLife} hint={t.lifeHint} />
        <Num label={t.savings} value={savings} onChange={setSavings} />
        <Num label={t.monthly} value={monthly} onChange={setMonthly} hint={t.perMonth} />
        <Num label={t.employer} value={employer} onChange={setEmployer} hint={t.perMonth} />
        <Num label={t.raise} value={raise} onChange={setRaise} suffix="%" hint={t.raiseHint} />
        <Num label={t.ret} value={ret} onChange={setRet} suffix="%" hint={t.retHint} />
        <Num label={t.retPost} value={retPost} onChange={setRetPost} suffix="%" hint={t.retPostHint} />
        <Num label={t.infl} value={infl} onChange={setInfl} suffix="%" />
        <Num label={t.income} value={income} onChange={setIncome} hint={t.incomeHint} />
        <Num label={t.other} value={other} onChange={setOther} hint={t.otherHint} />
      </Controls>
      {r ? (
        <>
          <Headline label={fmt(t.atRetire, { a: r.Rt })} value={money(r.atRetire)} sub={fmt(t.atRetireSub, { v: money(r.realAtRetire) })} copy={plain(r.atRetire)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.sustain} value={money(r.sustain)} hint={fmt(t.sustainHint, { a: r.L })} />
            <Stat label={t.fourPct} value={money(r.fourPct)} hint={t.fourPctHint} />
            <Stat
              label={t.lasts}
              value={r.depletedAge === null ? fmt(t.lastsAll, { a: r.L }) : fmt(t.untilAge, { a: r.depletedAge })}
              hint={r.depletedAge === null ? fmt(t.leftover, { v: money(show(r.final, r.L)) }) : t.runsOut}
            />
            <Stat label={t.contributed} value={money(r.totalContrib + r.S)} hint={fmt(t.growthHint, { v: money(r.atRetire - r.totalContrib - r.S) })} />
          </Stats>
          {r.depletedAge !== null && <p className="text-sm text-semantic-warning">{fmt(t.shortfall, { w: money(r.want), s: money(r.sustain) })}</p>}
          <Field label={t.showIn}>
            <Segmented value={money_} onChange={setMoney} label={t.showIn} options={[{ value: "real", label: t.real }, { value: "nominal", label: t.nominal }]} />
          </Field>
          <LineChart
            ariaLabel={t.chart}
            xLabels={[String(r.A), ...r.rows.map((x) => String(x.age + 1))]}
            series={[{ label: money_ === "real" ? t.balanceReal : t.balanceNominal, values: [show(r.S, r.A), ...r.rows.map((x) => show(x.end, x.age + 1))] }]}
            marker={{ x: r.Rt - r.A, label: fmt(t.retireMarker, { a: r.Rt }) }}
          />
          <DataTable
            c={c}
            title={t.table}
            head={[t.ageCol, t.contribCol, t.growthCol, t.withdrawCol, t.endCol]}
            rows={r.rows.map((x) => [x.age + 1, money(show(x.contrib, x.age + 1)), money(show(x.growth, x.age + 1)), money(show(x.withdraw, x.age + 1)), money(show(x.end, x.age + 1))])}
            csv={toCsv([[t.ageCol, t.contribCol, t.growthCol, t.withdrawCol, t.endCol, t.balanceReal], ...r.rows.map((x) => [x.age + 1, x.contrib.toFixed(2), x.growth.toFixed(2), x.withdraw.toFixed(2), x.end.toFixed(2), x.real.toFixed(2)])])}
            filename="retirement-projection.csv"
          />
          <p className="text-sm text-text-tertiary">{fmt(t.note, { i: nf(parseNum(infl) || 0, 2) })}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
