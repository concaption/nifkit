"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Segmented, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { RATIOS, SYSTEM_FONTS } from "./_design/c-type";
import { num } from "./_design/c-ui";

const NAMES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl"];

export default function TypeScale({ t, c }: ToolProps) {
  const [base, setBase] = useState(16);
  const [ratio, setRatio] = useState("1.25");
  const [custom, setCustom] = useState(1.25);
  const [up, setUp] = useState(6);
  const [down, setDown] = useState(2);
  const [root, setRoot] = useState(16);
  const [unit, setUnit] = useState<"rem" | "px">("rem");
  const [font, setFont] = useState("system-ui");
  const [sample, setSample] = useState(t.sampleText);
  const [fmt, setFmt] = useState<"css" | "scss" | "tailwind" | "json">("css");
  const r = ratio === "custom" ? custom || 1.2 : +ratio;
  const steps = Array.from({ length: up + down + 1 }, (_, i) => i - down).reverse();
  const nameOf = (s: number) => (s >= -2 && s <= 10 ? NAMES[s + 2] : `step-${s}`);
  const rows = steps.map((s) => {
    const px = base * r ** s;
    return { s, name: nameOf(s), px, rem: px / root, lh: px <= 20 ? 1.6 : px <= 32 ? 1.35 : 1.15 };
  });
  const val = (x: { px: number; rem: number }) => (unit === "rem" ? `${num(x.rem, 4)}rem` : `${num(x.px, 2)}px`);
  const stack = SYSTEM_FONTS.find((f) => f.id === font)!.stack;
  const code =
    fmt === "css"
      ? `:root {\n${rows.map((x) => `  --text-${x.name}: ${val(x)};`).join("\n")}\n}\n\n${rows.map((x) => `.text-${x.name} { font-size: var(--text-${x.name}); line-height: ${x.lh}; }`).join("\n")}`
      : fmt === "scss"
        ? rows.map((x) => `$text-${x.name}: ${val(x)};`).join("\n")
        : fmt === "tailwind"
          ? `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    fontSize: {\n${rows.map((x) => `      "${x.name}": ["${val(x)}", { lineHeight: "${x.lh}" }],`).join("\n")}\n    },\n  },\n};`
          : JSON.stringify(Object.fromEntries(rows.map((x) => [x.name, { fontSize: val(x), px: +x.px.toFixed(2), lineHeight: x.lh }])), null, 2);

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.base} value={base} onChange={(v) => setBase(v ?? 16)} min={6} max={64} step={1} suffix="px" className="w-36" />
        <Select
          label={t.ratio}
          value={ratio}
          onChange={setRatio}
          containerClassName="w-60"
          options={[...RATIOS.map((x) => ({ value: x.id, label: `${x.v} ${t[x.key]}` })), { value: "custom", label: t.custom }]}
        />
        {ratio === "custom" && <NumberField label={t.customRatio} value={custom} onChange={(v) => setCustom(v ?? 1.2)} min={1.01} max={4} step={0.001} className="w-36" />}
        <NumberField label={t.stepsUp} value={up} onChange={(v) => setUp(v ?? 0)} min={0} max={10} className="w-32" />
        <NumberField label={t.stepsDown} value={down} onChange={(v) => setDown(v ?? 0)} min={0} max={5} className="w-32" />
        <NumberField label={t.root} value={root} onChange={(v) => setRoot(v ?? 16)} min={1} max={64} suffix="px" className="w-36" />
        <div>
          <span className="label">{t.unit}</span>
          <Segmented label={t.unit} value={unit} onChange={setUnit} options={[{ value: "rem", label: "rem" }, { value: "px", label: "px" }]} />
        </div>
        <div className="flex basis-full flex-wrap items-end gap-4 border-t border-border pt-4">
          <Select label={t.font} value={font} onChange={setFont} containerClassName="w-44" options={SYSTEM_FONTS.map((f) => ({ value: f.id, label: t["font_" + f.id.replace("-", "")] }))} />
          <div className="min-w-48 flex-1">
            <label className="label" htmlFor="ts-sample">{t.sample}</label>
            <input id="ts-sample" className="field" dir="auto" value={sample} onChange={(e) => setSample(e.target.value)} />
          </div>
        </div>
      </Controls>
      <div className="panel divide-y divide-border p-0">
        {rows.map((x) => (
          <div key={x.s} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
            <div className="w-40 shrink-0 font-mono text-[12px] text-text-tertiary" dir="ltr">
              <span className="font-medium text-text-secondary">{x.name}</span> {num(x.px, 2)}px / {num(x.rem, 3)}rem
            </div>
            <div className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-text-primary" dir="auto" style={{ fontSize: x.px, lineHeight: x.lh, fontFamily: stack }}>
              {sample}
            </div>
          </div>
        ))}
      </div>
      <div className="panel space-y-3">
        <Segmented label={t.export} value={fmt} onChange={setFmt} options={[{ value: "css", label: "CSS" }, { value: "scss", label: "SCSS" }, { value: "tailwind", label: "Tailwind" }, { value: "json", label: "JSON" }]} />
        <CodeOut code={code} c={c} filename={`type-scale.${fmt === "tailwind" ? "js" : fmt}`} />
      </div>
    </div>
  );
}
