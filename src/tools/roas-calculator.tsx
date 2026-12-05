"use client";
import { useState } from "react";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_business/num";
import { Headline, Num, statFit } from "./_business/ui";

export default function RoasCalculator({ t, c }: ToolProps) {
  const [spend, setSpend] = useState("2000");
  const [revenue, setRevenue] = useState("8500");
  const [fees, setFees] = useState("");
  const [margin, setMargin] = useState("40");
  const [target, setTarget] = useState("");

  const S = parseNum(spend) + (parseNum(fees) || 0),
    R = parseNum(revenue),
    M = parseNum(margin) / 100,
    T = parseNum(target);
  const ok = Number.isFinite(S) && Number.isFinite(R) && S > 0;
  const roas = R / S;
  const hasM = Number.isFinite(M) && M > 0;
  const beRoas = hasM ? 1 / M : NaN;
  const profit = hasM ? R * M - S : NaN;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Num label={t.spend} value={spend} onChange={setSpend} />
        <Num label={t.revenue} value={revenue} onChange={setRevenue} hint={t.revenueHint} />
        <Num label={t.fees} value={fees} onChange={setFees} hint={t.feesHint} />
        <Num label={t.margin} value={margin} onChange={setMargin} suffix="%" hint={t.marginHint} />
        <Num label={t.target} value={target} onChange={setTarget} suffix="x" hint={t.targetHint} />
      </Controls>
      {ok ? (
        <>
          <Headline label={t.roas} value={`${nf(roas, 2)}x`} sub={fmt(t.roasSub, { pct: nf(roas * 100, 0), v: money(roas) })} copy={plain(roas)} c={c} />
          <Stats className={statFit}>
            {hasM && <Stat label={t.beRoas} value={`${nf(beRoas, 2)}x`} hint={roas >= beRoas ? t.above : t.below} />}
            {hasM && <Stat label={t.profit} value={money(profit)} />}
            {hasM && <Stat label={t.poas} value={`${nf((R * M) / S, 2)}x`} />}
            <Stat label={t.acos} value={R > 0 ? `${nf((S / R) * 100, 2)}%` : "-"} />
            {Number.isFinite(T) && T > 0 && <Stat label={t.revenueNeeded} value={money(T * S)} />}
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
