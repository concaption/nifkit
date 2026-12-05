"use client";
import { Stat, Stats, type ToolProps } from "./kit";
import { nf } from "./_business/num";
import { Solver, fmtInt } from "./_business/Solver";
import { statFit } from "./_business/ui";

export default function CtrCalculator({ t, c }: ToolProps) {
  return (
    <Solver
      c={c}
      solveLabel={t.solveFor}
      enterValues={t.enterValues}
      initial={{ ctr: "2.5", clicks: "450", impressions: "18000" }}
      vars={[
        { key: "ctr", label: t.ctr, suffix: "%", format: (x) => `${nf(x, 3)}%` },
        { key: "clicks", label: t.clicks, format: fmtInt },
        { key: "impressions", label: t.impressions, format: fmtInt },
      ]}
      solve={(k, v) => {
        if (k === "ctr") return v.impressions > 0 ? (v.clicks / v.impressions) * 100 : NaN;
        if (k === "clicks") return (v.impressions * v.ctr) / 100;
        return v.ctr > 0 ? v.clicks / (v.ctr / 100) : NaN;
      }}
      extra={(v) => (
        <Stats className={statFit}>
          <Stat label={t.oneIn} value={v.clicks > 0 ? nf(v.impressions / v.clicks, 1) : "-"} hint={t.oneInHint} />
          <Stat label={t.noClick} value={fmtInt(Math.max(0, v.impressions - v.clicks))} />
          {v.clicks > v.impressions && <p className="col-span-full text-sm text-semantic-warning">{t.tooMany}</p>}
        </Stats>
      )}
    />
  );
}
