"use client";
import { useMemo, useState } from "react";
import { Controls, Stat, Stats, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_utilities/num";
import { DataTable, Headline, ModeSwitch, Num } from "./_utilities/ui";

type Mode = "cagr" | "end" | "start";

export default function CagrCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("cagr");
  const [start, setStart] = useState("10000");
  const [end, setEnd] = useState("19000");
  const [years, setYears] = useState("5");
  const [rate, setRate] = useState("10");
  const S = parseNum(start),
    E = parseNum(end),
    Y = parseNum(years),
    R = parseNum(rate) / 100;

  const r = useMemo(() => {
    if (!(Y > 0) || Y > 1000) return null;
    if (mode === "cagr") {
      if (!(S > 0) || !(E >= 0)) return null;
      return { s: S, e: E, rate: Math.pow(E / S, 1 / Y) - 1 };
    }
    if (!(R > -1)) return null;
    if (mode === "end") return S > 0 ? { s: S, e: S * Math.pow(1 + R, Y), rate: R } : null;
    return E > 0 ? { s: E / Math.pow(1 + R, Y), e: E, rate: R } : null;
  }, [mode, S, E, Y, R]);

  const rows = r ? Array.from({ length: Math.min(Math.floor(Y), 200) + 1 }, (_, y) => [y, r.s * Math.pow(1 + r.rate, y)]) : [];
  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "cagr", label: t.modeCagr },
          { value: "end", label: t.modeEnd },
          { value: "start", label: t.modeStart },
        ]}
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        {mode !== "start" && <Num label={t.start} value={start} onChange={setStart} />}
        {mode !== "end" && <Num label={t.end} value={end} onChange={setEnd} />}
        {mode !== "cagr" && <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />}
        <Num label={t.years} value={years} onChange={setYears} />
      </Controls>
      {r ? (
        <>
          {mode === "cagr" ? (
            <Headline label={t.cagr} value={`${nf(r.rate * 100, 3)}%`} copy={plain(r.rate * 100, 10)} c={c} />
          ) : (
            <Headline label={mode === "end" ? t.end : t.start} value={money(mode === "end" ? r.e : r.s)} copy={plain(mode === "end" ? r.e : r.s, 15)} c={c} />
          )}
          <Stats>
            <Stat label={t.totalGrowth} value={`${nf((r.e / r.s - 1) * 100, 2)}%`} />
            <Stat label={t.multiple} value={`${nf(r.e / r.s, 3)}x`} />
            <Stat label={t.absolute} value={money(r.e - r.s)} />
          </Stats>
          {rows.length > 1 && (
            <DataTable
              c={c}
              title={t.path}
              head={[t.year, t.value]}
              rows={rows.map(([y, v]) => [y, money(v)])}
              csv={toCsv([[t.year, t.value], ...rows.map(([y, v]) => [y, v.toFixed(2)])])}
              filename="cagr.csv"
            />
          )}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
