"use client";
import { useMemo, useState } from "react";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Headline, Note, Num, nf, parseNum, plain, useUrlFields } from "./_tk-finance/ui";

export default function RuleOf40Calculator({ t, c }: ToolProps) {
  const [growth, setGrowth] = useState("32");
  const [margin, setMargin] = useState("12");
  const [metric, setMetric] = useState<"ebitda" | "fcf">("ebitda");
  const [nw, setNw] = useState("18000");
  const [exp, setExp] = useState("6000");
  const [con, setCon] = useState("1500");
  const [churn, setChurn] = useState("4500");
  useUrlFields({ g: [growth, setGrowth], m: [margin, setMargin], k: [metric, (v) => (v === "ebitda" || v === "fcf") && setMetric(v)], n: [nw, setNw], e: [exp, setExp], cn: [con, setCon], ch: [churn, setChurn] });

  const score = parseNum(growth) + parseNum(margin);
  const q = useMemo(() => {
    const N = parseNum(nw) || 0,
      E = parseNum(exp) || 0,
      Cn = parseNum(con) || 0,
      Ch = parseNum(churn) || 0;
    if (N + E <= 0 && Cn + Ch <= 0) return null;
    return { ratio: Cn + Ch > 0 ? (N + E) / (Cn + Ch) : Infinity, gained: N + E, lost: Cn + Ch };
  }, [nw, exp, con, churn]);

  const tone = (good: boolean, ok: boolean) => (good ? "text-semantic-success" : ok ? "text-semantic-warning" : "text-semantic-error");

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={t.growth} value={growth} onChange={setGrowth} suffix="%" hint={t.growthHint} />
        <Num label={metric === "ebitda" ? t.ebitda : t.fcf} value={margin} onChange={setMargin} suffix="%" hint={t.marginHint} />
        <Field label={t.metric}>
          <Segmented size="field" value={metric} onChange={setMetric} label={t.metric} options={[{ value: "ebitda", label: "EBITDA" }, { value: "fcf", label: t.fcfShort }]} />
        </Field>
      </Controls>
      {Number.isFinite(score) ? (
        <Headline label={t.score} value={<span className={tone(score >= 40, score >= 25)}>{`${nf(score, 1)}%`}</span>} sub={score >= 40 ? t.pass : fmt(t.short, { v: nf(40 - score, 1) })} copy={plain(score, 6)} c={c} />
      ) : (
        <Note>{t.enterScore}</Note>
      )}
      <Panel className="space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.quickTitle}</h2>
        <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Num label={t.newMrr} value={nw} onChange={setNw} />
          <Num label={t.expMrr} value={exp} onChange={setExp} />
          <Num label={t.conMrr} value={con} onChange={setCon} />
          <Num label={t.churnMrr} value={churn} onChange={setChurn} />
        </div>
        {q ? (
          <Stats>
            <Stat live label={t.quick} value={<span className={tone(q.ratio >= 4, q.ratio >= 1)}>{Number.isFinite(q.ratio) ? nf(q.ratio, 2) : "∞"}</span>} hint={q.ratio >= 4 ? t.quickGood : q.ratio >= 1 ? t.quickOk : t.quickBad} />
            <Stat label={t.gained} value={nf(q.gained, 2)} />
            <Stat label={t.lost} value={nf(q.lost, 2)} />
          </Stats>
        ) : (
          <Note>{t.enterQuick}</Note>
        )}
      </Panel>
      <Note>{t.note}</Note>
    </div>
  );
}
