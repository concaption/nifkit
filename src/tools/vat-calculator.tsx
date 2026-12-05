"use client";
import { useState } from "react";
import { Check, Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { money, nf, parseNum, plain } from "./_business/num";
import { Chips, Headline, Num, statFit } from "./_business/ui";

const RATES = [5, 7, 8, 10, 12, 13, 15, 16, 18, 19, 20, 21, 23, 25];

export default function VatCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [amount, setAmount] = useState("100");
  const [rate, setRate] = useState("20");
  const [second, setSecond] = useState(false);
  const [rate2, setRate2] = useState("7");
  const [compound, setCompound] = useState(false);
  const [qty, setQty] = useState("1");

  const A = parseNum(amount) * (parseNum(qty) || 1),
    r1 = parseNum(rate) / 100,
    r2 = second ? (parseNum(rate2) || 0) / 100 : 0;
  // gross = net * factor, where the second tax may apply on top of the first.
  const factor = compound ? (1 + r1) * (1 + r2) : 1 + r1 + r2;
  const ok = Number.isFinite(A) && Number.isFinite(r1) && factor > 0;
  const net = mode === "add" ? A : A / factor;
  const tax1 = net * r1;
  const tax2 = compound ? net * (1 + r1) * r2 : net * r2;
  const gross = net + tax1 + tax2;

  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-3">
        <Field label={t.mode} className="col-span-full">
          <Segmented
            value={mode}
            onChange={setMode}
            label={t.mode}
            options={[
              { value: "add", label: t.add },
              { value: "remove", label: t.remove },
            ]}
          />
        </Field>
        <Num label={mode === "add" ? t.netAmount : t.grossAmount} value={amount} onChange={setAmount} />
        <div className="space-y-2">
          <Num label={t.rate} value={rate} onChange={setRate} suffix="%" />
        </div>
        <Num label={t.qty} value={qty} onChange={setQty} hint={t.optional} />
        <div className="sm:col-span-3">
          <Chips label={t.common} items={RATES.map((r) => ({ label: `${r}%`, value: String(r) }))} onPick={setRate} />
        </div>
        <div className="flex flex-wrap items-end gap-4 sm:col-span-3">
          <Check label={t.second} v={second} set={setSecond} />
          {second && (
            <>
              <div className="w-36">
                <Num label={t.rate2} value={rate2} onChange={setRate2} suffix="%" />
              </div>
              <Check label={t.compound} v={compound} set={setCompound} />
            </>
          )}
        </div>
      </Controls>
      {ok ? (
        <>
          <Headline label={mode === "add" ? t.gross : t.net} value={money(mode === "add" ? gross : net)} sub={fmt(t.taxSub, { v: money(tax1 + tax2) })} copy={plain(mode === "add" ? gross : net)} c={c} />
          <Stats className={statFit}>
            <Stat label={t.net} value={money(net)} />
            <Stat label={second ? fmt(t.taxN, { n: 1, r: nf(r1 * 100, 3) }) : fmt(t.taxR, { r: nf(r1 * 100, 3) })} value={money(tax1)} />
            {second && <Stat label={fmt(t.taxN, { n: 2, r: nf(r2 * 100, 3) })} value={money(tax2)} />}
            <Stat label={t.gross} value={money(gross)} />
            <Stat label={t.effective} value={`${nf(((tax1 + tax2) / net) * 100, 3)}%`} hint={fmt(t.ofGross, { r: nf(((tax1 + tax2) / gross) * 100, 3) })} />
          </Stats>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
