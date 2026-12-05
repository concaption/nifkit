"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, type ToolProps } from "./kit";
import { DataTable, Headline, Num } from "./_utilities/ui";
import { sig } from "./_utilities/num";
import { AREA, LEN, shapeArea, type AreaShape } from "./_home-life/calc";
import { pos } from "./_home-life/ui";

const SHAPES: { s: AreaShape; f: string[]; formula: string }[] = [
  { s: "rectangle", f: ["l", "w"], formula: "A = l x w" },
  { s: "square", f: ["a"], formula: "A = a²" },
  { s: "triangle", f: ["b", "h"], formula: "A = b x h / 2" },
  { s: "heron", f: ["a", "b", "c"], formula: "s = (a + b + c) / 2, A = √(s(s - a)(s - b)(s - c))" },
  { s: "circle", f: ["r"], formula: "A = π r²" },
  { s: "ellipse", f: ["a", "b"], formula: "A = π a b" },
  { s: "trapezoid", f: ["a", "b", "h"], formula: "A = (a + b) / 2 x h" },
  { s: "parallelogram", f: ["b", "h"], formula: "A = b x h" },
  { s: "rhombus", f: ["p", "q"], formula: "A = p x q / 2" },
  { s: "sector", f: ["r", "angle"], formula: "A = θ / 360 x π r²" },
  { s: "polygon", f: ["n", "s"], formula: "A = n s² / (4 tan(π / n))" },
  { s: "annulus", f: ["R", "r"], formula: "A = π (R² - r²)" },
];
const START: Record<string, string> = { l: "8", w: "5", a: "6", b: "4", c: "5", h: "3", r: "2.5", R: "5", p: "6", q: "4", angle: "60", n: "6", s: "2" };
const UNITS = Object.keys(LEN);
const OUT = ["mm²", "cm²", "m²", "ha", "km²", "in²", "ft²", "yd²", "ac", "mi²"];

export default function AreaCalculator({ t, c }: ToolProps) {
  const [shape, setShape] = useState<AreaShape>("rectangle");
  const [v, setV] = useState<Record<string, string>>(START);
  const [unit, setUnit] = useState("m");
  const def = SHAPES.find((x) => x.s === shape)!;
  const vals = Object.fromEntries(def.f.map((k) => [k, pos(v[k])]));
  const a = shapeArea(shape, vals);
  const ok = Number.isFinite(a) && a > 0;
  const m2 = a * LEN[unit] ** 2;
  const scalar = (k: string) => k === "angle" || k === "n";

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.shape} value={shape} onChange={(x) => setShape(x as AreaShape)} options={SHAPES.map((x) => ({ value: x.s, label: t[x.s] }))} containerClassName="w-full sm:w-64" />
        <Select label={t.unit} value={unit} onChange={setUnit} options={UNITS.map((u) => ({ value: u, label: u }))} containerClassName="w-[calc(50%-0.5rem)] sm:w-28" />
      </Controls>
      <Controls>
        {def.f.map((k) => (
          <Num key={shape + k} label={t[`f_${shape}_${k}`] ?? t[`f_${k}`]} value={v[k] ?? ""} onChange={(x) => setV({ ...v, [k]: x })} suffix={k === "angle" ? "°" : k === "n" ? "" : unit} className="w-[calc(50%-0.5rem)] sm:w-36" />
        ))}
      </Controls>
      {!ok ? (
        <p className="text-sm text-semantic-error">{shape === "heron" ? t.badTriangle : shape === "annulus" ? t.badAnnulus : t.invalid}</p>
      ) : (
        <>
          <Headline label={t.area} value={`${sig(a, 8)} ${unit}²`} copy={`${sig(a, 8)} ${unit}²`} c={c} />
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">{t.formula}</p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              {def.formula}
            </p>
            <p dir="ltr" className="font-mono text-[12.5px]">
              {def.f.map((k) => `${k === "angle" ? "θ" : k} = ${v[k]}${scalar(k) ? (k === "angle" ? "°" : "") : " " + unit}`).join(", ")}
            </p>
          </div>
          <DataTable c={c} title={t.inOtherUnits} head={[t.unit, t.area]} rows={OUT.map((u) => [u, sig(m2 / AREA[u], 8)])} />
        </>
      )}
    </div>
  );
}
