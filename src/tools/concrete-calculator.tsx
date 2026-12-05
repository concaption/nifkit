"use client";
import { useState } from "react";
import { Controls, Field, Stat, Stats, type ToolProps } from "./kit";
import { Headline, ModeSwitch, Num, DataTable } from "./_utilities/ui";
import { nf } from "./_utilities/num";
import { BAGS, concreteVolume, M3_PER_FT3, M3_PER_YD3, type Shape, type Sys } from "./_home-life/calc";
import { SysField, pos } from "./_home-life/ui";

const SHAPES: Shape[] = ["slab", "footing", "column", "tube", "steps"];
// Inputs per shape: [key, metric unit, imperial unit]. Big sizes in m / ft, thicknesses in cm / in.
const FIELDS: Record<Shape, [string, "big" | "small"][]> = {
  slab: [["l", "big"], ["w", "big"], ["h", "small"]],
  footing: [["l", "big"], ["w", "small"], ["h", "small"]],
  column: [["d", "small"], ["h", "big"]],
  tube: [["d", "small"], ["inner", "small"], ["h", "big"]],
  steps: [["w", "big"], ["rise", "small"], ["run", "small"], ["steps", "big"]],
};
const START: Record<Sys, Record<string, string>> = {
  metric: { l: "4", w: "3", h: "10", d: "30", inner: "25", rise: "18", run: "28", steps: "4" },
  imperial: { l: "12", w: "10", h: "4", d: "12", inner: "10", rise: "7", run: "11", steps: "4" },
};
const FOOTING_W: Record<Sys, string> = { metric: "40", imperial: "16" };
const FOOTING_H: Record<Sys, string> = { metric: "30", imperial: "12" };

export default function ConcreteCalculator({ t, c }: ToolProps) {
  const [sys, setSys] = useState<Sys>("metric");
  const [shape, setShape] = useState<Shape>("slab");
  const [v, setV] = useState<Record<string, string>>(START.metric);
  const [qty, setQty] = useState("1");
  const [waste, setWaste] = useState("10");
  const [price, setPrice] = useState("");

  const met = sys === "metric";
  const big = met ? 1 : 0.3048, small = met ? 0.01 : 0.0254;
  const unitOf = (k: string, kind: "big" | "small") => (k === "steps" ? "" : kind === "big" ? (met ? "m" : "ft") : met ? "cm" : "in");
  const m = (k: string, kind: "big" | "small") => (k === "steps" ? Math.round(pos(v[k])) : pos(v[k]) * (kind === "big" ? big : small));
  const dims = Object.fromEntries(FIELDS[shape].map(([k, kind]) => [k, m(k, kind)]));
  const one = concreteVolume(shape, { l: dims.l ?? 0, w: dims.w ?? 0, h: dims.h ?? 0, d: dims.d ?? 0, inner: dims.inner ?? 0, steps: dims.steps ?? 0, rise: dims.rise ?? 0, run: dims.run ?? 0 });
  const vol = one * (pos(qty) || 1);
  const total = vol * (1 + (pos(waste) || 0) / 100);
  const ok = Number.isFinite(total) && total > 0;
  const cost = pos(price) * (met ? total : total / M3_PER_YD3);

  const pickShape = (s: string) => {
    const sh = s as Shape;
    setShape(sh);
    setV(sh === "footing" ? { ...START[sys], w: FOOTING_W[sys], h: FOOTING_H[sys] } : START[sys]);
  };

  return (
    <div className="space-y-4">
      <Controls>
        <SysField
          t={t}
          sys={sys}
          setSys={(s) => {
            setSys(s);
            setV(shape === "footing" ? { ...START[s], w: FOOTING_W[s], h: FOOTING_H[s] } : START[s]);
          }}
        />
        <Field label={t.shape}>
          <ModeSwitch value={shape} onChange={pickShape} label={t.shape} options={SHAPES.map((s) => ({ value: s, label: t[s] }))} />
        </Field>
      </Controls>
      <Controls>
        {FIELDS[shape].map(([k, kind]) => (
          <Num key={shape + k} label={t[`f_${shape === "footing" && k === "h" ? "depth" : k}`]} value={v[k] ?? ""} onChange={(x) => setV({ ...v, [k]: x })} suffix={unitOf(k, kind)} className="w-[calc(50%-0.5rem)] sm:w-32" />
        ))}
        <Num label={t.quantity} value={qty} onChange={setQty} className="w-[calc(50%-0.5rem)] sm:w-24" />
        <Num label={t.waste} value={waste} onChange={setWaste} suffix="%" hint={t.wasteHint} className="w-[calc(50%-0.5rem)] sm:w-28" />
        <Num label={met ? t.priceM3 : t.priceYd3} value={price} onChange={setPrice} className="w-[calc(50%-0.5rem)] sm:w-32" />
      </Controls>
      {!ok ? (
        <p className="text-sm text-semantic-error">{t.invalid}</p>
      ) : (
        <>
          <Headline label={t.volume} value={met ? `${nf(total, 3)} m³` : `${nf(total / M3_PER_YD3, 2)} yd³`} sub={met ? `${nf(total / M3_PER_YD3, 2)} yd³ · ${nf(total / M3_PER_FT3, 1)} ft³` : `${nf(total / M3_PER_FT3, 1)} ft³ · ${nf(total, 3)} m³`} copy={met ? `${nf(total, 3)} m³` : `${nf(total / M3_PER_YD3, 2)} yd³`} c={c} />
          <Stats>
            <Stat label={t.withoutWaste} value={met ? `${nf(vol, 3)} m³` : `${nf(vol / M3_PER_YD3, 2)} yd³`} />
            <Stat label={t.litres} value={nf(total * 1000, 0)} hint="L" />
            <Stat label={t.weight} value={met ? `${nf(total * 2400, 0)} kg` : `${nf((total * 2400) / 0.45359237, 0)} lb`} hint={t.weightHint} />
            {Number.isFinite(cost) && cost > 0 && <Stat label={t.cost} value={nf(cost, 2)} />}
          </Stats>
          <DataTable c={c} title={t.bags} head={[t.bagSize, t.yield, t.bagsNeeded]} rows={BAGS.map((b) => [b.label, met ? `${nf(b.m3 * 1000, 1)} L` : `${nf(b.m3 / M3_PER_FT3, 2)} ft³`, nf(Math.ceil(total / b.m3 - 1e-9), 0)])} />
        </>
      )}
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
