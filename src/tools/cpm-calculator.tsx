"use client";
import { Stat, Stats, type ToolProps } from "./kit";
import { money, nf } from "./_business/num";
import { Solver, fmtInt } from "./_business/Solver";
import { statFit } from "./_business/ui";

export default function CpmCalculator({ t, c }: ToolProps) {
  return (
    <Solver
      c={c}
      solveLabel={t.solveFor}
      enterValues={t.enterValues}
      initial={{ cpm: "8.5", cost: "1200", impressions: "150000" }}
      vars={[
        { key: "cpm", label: t.cpm, format: money },
        { key: "cost", label: t.cost, format: money },
        { key: "impressions", label: t.impressions, format: fmtInt },
      ]}
      solve={(k, v) => {
        if (k === "cpm") return v.impressions > 0 ? (v.cost / v.impressions) * 1000 : NaN;
        if (k === "cost") return (v.cpm * v.impressions) / 1000;
        return v.cpm > 0 ? (v.cost / v.cpm) * 1000 : NaN;
      }}
      extra={(v) => (
        <Stats className={statFit}>
          <Stat label={t.perImpression} value={v.impressions > 0 ? nf(v.cost / v.impressions, 5) : "-"} />
          <Stat label={t.perMillion} value={money(v.cpm * 1000)} />
        </Stats>
      )}
    />
  );
}
