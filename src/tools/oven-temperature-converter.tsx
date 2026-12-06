"use client";
// Oven temperature converter: °F, °C, fan (convection) °C and gas mark, both ways, with the full gas-mark chart.
// Fan ovens run about 20 °C hotter than the dial, so recipes knock 20 °C off (25 °F for US convection bake).
import { useState } from "react";
import { ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { FAN_OFFSET, GAS, cToF, fToC, nearestGas } from "./_tk-kitchen/data";

type From = "f" | "c" | "fan" | "gas";
const FROMS: From[] = ["f", "c", "fan", "gas"];

export default function OvenTemperatureConverter({ t, c }: ToolProps) {
  const [v, setV] = useState("350");
  const [from, setFrom] = useState<From>("f");
  useUrlState({
    v: { value: v.trim(), set: setV, default: "350", maxLen: 8 },
    from: { value: from, set: (x: string) => FROMS.includes(x as From) && setFrom(x as From), default: "f" as From },
  });

  const raw = v.trim().replace(",", ".");
  const n = raw === "1/4" ? 0.25 : raw === "1/2" ? 0.5 : Number(raw);
  let conv: number | null = null; // conventional °C
  let err: string | null = null;
  if (raw === "" || !Number.isFinite(n)) err = raw ? t.bad : null;
  else if (from === "gas") {
    const g = GAS.find((x) => x.mark === n);
    if (g) conv = g.c;
    else err = t.badGas;
  } else {
    conv = from === "f" ? fToC(n) : from === "c" ? n : n + FAN_OFFSET;
    if (conv < 30 || conv > 350) err = t.range;
  }

  const gas = conv !== null ? nearestGas(conv) : null;
  const f = conv !== null ? cToF(conv) : 0;
  const r5 = (x: number) => Math.round(x / 5) * 5;
  const out = conv === null ? [] : [
    { id: "f", label: t.f, value: `${Math.round(f)} °F`, hint: fmt(t.dial, { n: r5(f) }) },
    { id: "c", label: t.c, value: `${Math.round(conv)} °C`, hint: fmt(t.dialC, { n: r5(conv) }) },
    { id: "fan", label: t.fan, value: `${Math.round(conv - FAN_OFFSET)} °C`, hint: fmt(t.convF, { n: r5(f - 25) }) },
    { id: "gas", label: t.gas, value: gas ? gas.label : "-", hint: gas ? t[`w_${gas.word}`] : t.noGas },
  ].filter((x) => x.id !== from);
  const hero = out[0];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Num className="w-36" label={t.temperature} value={v} onChange={setV} />
        <Field label={t.from}>
          <ChipGroup label={t.from} value={from} onChange={(x: From) => setFrom(x)} options={FROMS.map((x) => ({ value: x, label: t[x] }))} />
        </Field>
      </div>
      {err ? (
        <ErrorText msg={err} />
      ) : (
        hero && (
          <>
            <ResultHero live label={hero.label} value={hero.value} sub={hero.hint} action={<CopyButton text={out.map((o) => `${o.label}: ${o.value}`).join("\n")} c={c} />} />
            <Stats>
              {out.slice(1).map((o) => (
                <Stat key={o.id} label={o.label} value={o.value} hint={o.hint} />
              ))}
            </Stats>
          </>
        )
      )}
      <DataTable
        title={t.chart}
        dense
        rows={GAS}
        rowKey={(r) => r.label}
        rowClassName={(r) => (gas && r.mark === gas.mark ? "bg-brand-primary-light/40" : undefined)}
        columns={[
          { header: t.gas, mono: true, render: (r) => r.label },
          { header: "°F", mono: true, render: (r) => r.f },
          { header: "°C", mono: true, render: (r) => r.c },
          { header: t.fanShort, mono: true, render: (r) => r.c - FAN_OFFSET },
          { header: t.word, render: (r) => t[`w_${r.word}`] },
        ]}
      />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
