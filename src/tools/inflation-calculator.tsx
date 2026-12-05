"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_utilities/num";
import { DataTable, Headline, ModeSwitch, Num } from "./_utilities/ui";

type Mode = "future" | "power" | "rate";

export default function InflationCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("future");
  const [amount, setAmount] = useState("1000");
  const [rate, setRate] = useState("3");
  const [years, setYears] = useState("10");
  const [later, setLater] = useState("1500");

  const A = parseNum(amount),
    R = parseNum(rate) / 100,
    Y = parseNum(years),
    B = parseNum(later);
  const factor = Math.pow(1 + R, Y);
  const valid = mode === "rate" ? A > 0 && B > 0 && Y > 0 : Number.isFinite(A) && R > -1 && Number.isFinite(R) && Y >= 0 && Y <= 500;

  const rows = useMemo(() => {
    if (!valid || mode === "rate") return [];
    const n = Math.min(Math.floor(Y), 500);
    return Array.from({ length: n + 1 }, (_, y) => {
      const f = Math.pow(1 + R, y);
      return [y, money(A * f), money(A / f)] as (string | number)[];
    });
  }, [valid, mode, A, R, Y]);

  let head: ReactNode = null;
  if (valid) {
    if (mode === "future") {
      const v = A * factor;
      head = (
        <>
          <Headline label={t.futureCost} value={money(v)} sub={fmt(t.futureCostSub, { a: money(A), y: nf(Y, 2), v: money(v) })} copy={plain(v, 15)} c={c} />
          <Stats>
            <Stat label={t.priceIncrease} value={`${nf((factor - 1) * 100, 2)}%`} />
            <Stat label={t.extraCost} value={money(v - A)} />
          </Stats>
        </>
      );
    } else if (mode === "power") {
      const v = A / factor;
      head = (
        <>
          <Headline label={t.purchasingPower} value={money(v)} sub={fmt(t.purchasingPowerSub, { a: money(A), y: nf(Y, 2), v: money(v) })} copy={plain(v, 15)} c={c} />
          <Stats>
            <Stat label={t.valueLost} value={`${nf((1 - 1 / factor) * 100, 2)}%`} />
            <Stat label={t.amountLost} value={money(A - v)} />
          </Stats>
        </>
      );
    } else {
      const rr = Math.pow(B / A, 1 / Y) - 1;
      head = (
        <>
          <Headline label={t.impliedRate} value={`${nf(rr * 100, 3)}%`} sub={t.impliedRateSub} copy={plain(rr * 100, 10)} c={c} />
          <Stats>
            <Stat label={t.totalChange} value={`${nf((B / A - 1) * 100, 2)}%`} />
          </Stats>
        </>
      );
    }
  }

  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "future", label: t.modeFuture },
          { value: "power", label: t.modePower },
          { value: "rate", label: t.modeRate },
        ]}
      />
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Num label={mode === "rate" ? t.priceThen : t.amount} value={amount} onChange={setAmount} />
        {mode === "rate" ? <Num label={t.priceNow} value={later} onChange={setLater} /> : <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />}
        <Num label={t.years} value={years} onChange={setYears} />
      </Controls>
      {head ?? <p className="text-sm text-text-tertiary">{t.enterValues}</p>}
      {rows.length > 1 && (
        <DataTable
          c={c}
          title={t.byYear}
          head={[t.year, t.futureCost, t.purchasingPower]}
          rows={rows}
          csv={toCsv([[t.year, t.futureCost, t.purchasingPower], ...Array.from({ length: rows.length }, (_, y) => [y, (A * Math.pow(1 + R, y)).toFixed(2), (A / Math.pow(1 + R, y)).toFixed(2)])])}
          filename="inflation.csv"
        />
      )}
    </div>
  );
}
