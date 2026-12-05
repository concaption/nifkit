"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain, toCsv } from "./_business/num";
import { DataTable, Headline, Num, statFit } from "./_business/ui";

type Mode = "interest" | "principal" | "rate" | "time";

export default function SimpleInterest({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("interest");
  const [p, setP] = useState("5000");
  const [rate, setRate] = useState("6");
  const [time, setTime] = useState("3");
  const [unit, setUnit] = useState("years");
  const [basis, setBasis] = useState("365");
  const [amount, setAmount] = useState("5900");

  const toYears = (x: number) => (unit === "years" ? x : unit === "months" ? x / 12 : x / +basis);
  const fromYears = (y: number) => (unit === "years" ? y : unit === "months" ? y * 12 : y * +basis);
  let P = parseNum(p),
    R = parseNum(rate) / 100,
    Y = toYears(parseNum(time));
  const A = parseNum(amount);
  if (mode === "principal") P = A / (1 + R * Y);
  if (mode === "rate") R = Y > 0 ? (A / P - 1) / Y : NaN;
  if (mode === "time") Y = R > 0 ? (A / P - 1) / R : NaN;
  const ok = [P, R, Y].every(Number.isFinite) && P !== 0;
  const I = P * R * Y;
  const total = P + I;
  const main = mode === "interest" ? [t.interest, money(I), I] : mode === "principal" ? [t.principal, money(P), P] : mode === "rate" ? [t.rate, `${nf(R * 100, 4)}%`, R * 100] : [t.time, `${nf(fromYears(Y), 2)} ${t["u_" + unit]}`, fromYears(Y)];
  const wholeYears = Math.min(100, Math.ceil(Y));
  const rows = ok && mode === "interest" && Y >= 1 ? Array.from({ length: wholeYears }, (_, i) => Math.min(i + 1, Y)).map((y) => [y, P * R * y, P + P * R * y]) : [];

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t.solveFor} className="col-span-full">
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.solveFor}
            options={[
              { value: "interest", label: t.interest },
              { value: "principal", label: t.principal },
              { value: "rate", label: t.rate },
              { value: "time", label: t.time },
            ]}
          />
        </Field>
        {mode !== "principal" && <Num label={t.principal} value={p} onChange={setP} />}
        {mode !== "rate" && <Num label={t.rate} value={rate} onChange={setRate} suffix={t.perYear} />}
        {mode !== "time" && (
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Num label={t.time} value={time} onChange={setTime} />
            </div>
            <div className="w-32">
              <Select aria-label={t.unit} value={unit} onChange={setUnit} options={["years", "months", "days"].map((u) => ({ value: u, label: t["u_" + u] }))} />
            </div>
          </div>
        )}
        {mode !== "interest" && <Num label={t.amount} value={amount} onChange={setAmount} hint={t.amountHint} />}
        {(unit === "days" || mode === "time") && (
          <Select
            label={t.basis}
            value={basis}
            onChange={setBasis}
            options={[
              { value: "365", label: t.b365 },
              { value: "360", label: t.b360 },
            ]}
          />
        )}
      </Controls>
      {ok ? (
        <>
          <Headline label={main[0] as string} value={main[1] as string} sub={fmt(t.formula, { p: money(P), r: nf(R * 100, 4), y: nf(Y, 4) })} copy={plain(main[2] as number)} c={c} />
          <Stats className={statFit}>
            {mode !== "interest" && <Stat label={t.interest} value={money(I)} />}
            <Stat label={t.amount} value={money(total)} />
            <Stat label={t.perYearInterest} value={money(P * R)} />
            <Stat label={t.perMonthInterest} value={money((P * R) / 12)} />
          </Stats>
          {rows.length > 1 && (
            <DataTable
              c={c}
              title={t.byYear}
              head={[t.year, t.interest, t.amount]}
              rows={rows.map(([y, i, a]) => [nf(y, 2), money(i), money(a)])}
              csv={toCsv([[t.year, t.interest, t.amount], ...rows.map(([y, i, a]) => [y, i.toFixed(2), a.toFixed(2)])])}
              filename="simple-interest.csv"
            />
          )}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
