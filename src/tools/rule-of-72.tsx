"use client";
import { useState } from "react";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { DataTable, Headline, ModeSwitch, Num } from "./_utilities/ui";

export default function RuleOf72({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"years" | "rate">("years");
  const [v, setV] = useState("8");
  const x = parseNum(v);
  const ok = x > 0 && x < 1000;
  // years mode: x = rate %, rate mode: x = years
  const est = ok ? 72 / x : NaN;
  const exact = ok ? (mode === "years" ? Math.log(2) / Math.log(1 + x / 100) : (Math.pow(2, 1 / x) - 1) * 100) : NaN;
  const unit = mode === "years" ? t.yearsUnit : "%";
  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "years", label: t.modeYears },
          { value: "rate", label: t.modeRate },
        ]}
      />
      <Controls>
        <Num label={mode === "years" ? t.rate : t.years} value={v} onChange={setV} suffix={mode === "years" ? "%" : undefined} className="w-48" />
      </Controls>
      {ok ? (
        <>
          <Headline label={mode === "years" ? t.yearsToDouble : t.rateToDouble} value={`${nf(est, 2)} ${unit}`} sub={mode === "years" ? `72 / ${nf(x, 4)}` : `72 / ${nf(x, 4)}`} copy={plain(est, 8)} c={c} />
          <Stats>
            <Stat label={t.exact} value={`${nf(exact, 2)} ${unit}`} hint={t.exactHint} />
            <Stat label={t.rule70} value={`${nf(70 / x, 2)} ${unit}`} />
            <Stat label={t.rule69} value={`${nf(69.3 / x, 2)} ${unit}`} hint={t.rule69Hint} />
            <Stat label={t.error} value={`${nf(((est - exact) / exact) * 100, 2)}%`} />
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValue}</p>
      )}
      <DataTable
        c={c}
        title={t.table}
        head={[t.rateCol, t.rule72Col, t.exactCol]}
        rows={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25].map((r) => [`${r}%`, nf(72 / r, 2), nf(Math.log(2) / Math.log(1 + r / 100), 2)])}
      />
    </div>
  );
}
