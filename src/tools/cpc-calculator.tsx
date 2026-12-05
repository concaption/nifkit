"use client";
import { useState } from "react";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { money, nf, parseNum } from "./_business/num";
import { Num, statFit } from "./_business/ui";
import { Solver, fmtInt } from "./_business/Solver";

export default function CpcCalculator({ t, c }: ToolProps) {
  const [impr, setImpr] = useState("30000");
  const [conv, setConv] = useState("24");
  const I = parseNum(impr),
    K = parseNum(conv);
  return (
    <div className="space-y-4">
      <Solver
        c={c}
        solveLabel={t.solveFor}
        enterValues={t.enterValues}
        initial={{ cpc: "1.25", cost: "750", clicks: "600" }}
        vars={[
          { key: "cpc", label: t.cpc, format: money },
          { key: "cost", label: t.cost, format: money },
          { key: "clicks", label: t.clicks, format: fmtInt },
        ]}
        solve={(k, v) => {
          if (k === "cpc") return v.clicks > 0 ? v.cost / v.clicks : NaN;
          if (k === "cost") return v.cpc * v.clicks;
          return v.cpc > 0 ? v.cost / v.cpc : NaN;
        }}
        extra={(v) =>
          I > 0 || K > 0 ? (
            <Stats className={statFit}>
              {I > 0 && <Stat label={t.ctr} value={`${nf((v.clicks / I) * 100, 2)}%`} />}
              {I > 0 && <Stat label={t.cpm} value={money((v.cost / I) * 1000)} />}
              {K > 0 && <Stat label={t.cpa} value={money(v.cost / K)} />}
              {K > 0 && <Stat label={t.convRate} value={v.clicks > 0 ? `${nf((K / v.clicks) * 100, 2)}%` : "-"} />}
            </Stats>
          ) : null
        }
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        <Num label={t.impressions} value={impr} onChange={setImpr} hint={t.optionalExtra} />
        <Num label={t.conversions} value={conv} onChange={setConv} hint={t.optionalExtra} />
      </Controls>
    </div>
  );
}
