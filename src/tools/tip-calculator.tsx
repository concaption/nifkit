"use client";
import { useState } from "react";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, parseNum, plain } from "./_utilities/num";
import { DataTable, Headline, Num } from "./_utilities/ui";

const PRESETS = ["10", "15", "18", "20", "25"];

export default function TipCalculator({ t, c }: ToolProps) {
  const [bill, setBill] = useState("85");
  const [tax, setTax] = useState("0");
  const [pct, setPct] = useState("18");
  const [custom, setCustom] = useState("");
  const [people, setPeople] = useState("2");
  const [preTax, setPreTax] = useState(false);
  const [roundUp, setRoundUp] = useState(false);

  const B = parseNum(bill),
    TX = parseNum(tax) || 0,
    N = Math.max(1, Math.floor(parseNum(people) || 1));
  const rate = (pct === "custom" ? parseNum(custom) : parseNum(pct)) / 100;
  const valid = B >= 0 && Number.isFinite(rate) && rate >= 0;
  const calc = (r: number) => {
    const base = preTax ? Math.max(0, B - TX) : B;
    let tip = base * r;
    let total = B + tip;
    let each = total / N;
    if (roundUp) {
      each = Math.ceil(each);
      total = each * N;
      tip = total - B;
    }
    return { tip, total, each };
  };
  const r = valid ? calc(rate) : null;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-6">
        <Num label={t.bill} value={bill} onChange={setBill} className="sm:col-span-3" />
        <Num label={t.people} value={people} onChange={setPeople} className="sm:col-span-3" />
        <div className="sm:col-span-6">
          <span className="label">{t.tip}</span>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented value={pct} onChange={setPct} label={t.tip} options={[...PRESETS.map((p) => ({ value: p, label: `${p}%` })), { value: "custom", label: t.custom }]} />
            {pct === "custom" && <Num value={custom} onChange={setCustom} suffix="%" className="w-32" ariaLabel={t.custom} />}
          </div>
        </div>
        <Num label={t.tax} value={tax} onChange={setTax} hint={t.taxHint} className="sm:col-span-2" />
        <div className="flex flex-wrap gap-x-6 sm:col-span-4 sm:pt-7">
          <Check label={t.preTax} v={preTax} set={setPreTax} />
          <Check label={t.roundUp} v={roundUp} set={setRoundUp} />
        </div>
      </Controls>
      {r ? (
        <>
          <Headline label={N > 1 ? t.perPerson : t.total} value={money(N > 1 ? r.each : r.total)} sub={N > 1 ? fmt(t.splitSub, { n: N }) : undefined} copy={plain(N > 1 ? r.each : r.total, 15)} c={c} />
          <Stats>
            <Stat label={t.tipAmount} value={money(r.tip)} />
            <Stat label={t.total} value={money(r.total)} />
            {N > 1 && <Stat label={t.tipPerPerson} value={money(r.tip / N)} />}
            {roundUp && B > 0 && <Stat label={t.actualTip} value={`${((r.tip / (preTax ? Math.max(B - TX, 1e-9) : B)) * 100).toFixed(1)}%`} />}
          </Stats>
          <DataTable
            c={c}
            title={t.compare}
            head={[t.tip, t.tipAmount, t.total, t.perPerson]}
            rows={["10", "12", "15", "18", "20", "22", "25", "30"].map((p) => {
              const x = calc(+p / 100);
              return [`${p}%`, money(x.tip), money(x.total), money(x.each)];
            })}
          />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
