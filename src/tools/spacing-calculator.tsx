"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Segmented, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { DataTable, num } from "./_design/c-ui";

type Method = "linear" | "tailwind" | "fibonacci" | "modular" | "double";
const TAILWIND = [0, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48, 64];

export default function SpacingCalculator({ t, c }: ToolProps) {
  const [root, setRoot] = useState(16);
  const [unitPx, setUnitPx] = useState(4);
  const [method, setMethod] = useState<Method>("linear");
  const [count, setCount] = useState(12);
  const [ratio, setRatio] = useState(1.5);
  const [prefix, setPrefix] = useState("space");
  const [names, setNames] = useState<"index" | "tshirt">("index");
  const [fmt, setFmt] = useState<"css" | "scss" | "tailwind" | "json">("css");
  const [px, setPx] = useState<number | null>(24);
  const [rem, setRem] = useState<number | null>(1.5);

  const values: number[] = (() => {
    if (method === "tailwind") return TAILWIND.map((m) => m * unitPx);
    if (method === "linear") return Array.from({ length: count }, (_, i) => (i + 1) * unitPx);
    if (method === "double") return Array.from({ length: count }, (_, i) => unitPx * 2 ** i);
    if (method === "fibonacci") {
      const f = [1, 2];
      while (f.length < count) f.push(f[f.length - 1] + f[f.length - 2]);
      return f.slice(0, count).map((x) => x * unitPx);
    }
    return Array.from({ length: count }, (_, i) => +(unitPx * ratio ** i).toFixed(2));
  })();
  const TS = ["3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl", "10xl", "11xl", "12xl", "13xl", "14xl"];
  const rows = values.map((v, i) => ({
    name: method === "tailwind" ? String(TAILWIND[i]).replace(".", "_") : names === "tshirt" ? TS[i] ?? String(i + 1) : String(i + 1),
    px: v,
    rem: v / root,
  }));
  const p = prefix.trim().replace(/[^a-zA-Z0-9-_]/g, "-") || "space";
  const code =
    fmt === "css"
      ? `:root {\n${rows.map((r) => `  --${p}-${r.name}: ${num(r.rem)}rem; /* ${num(r.px, 2)}px */`).join("\n")}\n}`
      : fmt === "scss"
        ? rows.map((r) => `$${p}-${r.name}: ${num(r.rem)}rem;`).join("\n")
        : fmt === "tailwind"
          ? `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      spacing: {\n${rows.map((r) => `        "${r.name}": "${num(r.rem)}rem",`).join("\n")}\n      },\n    },\n  },\n};`
          : JSON.stringify({ [p]: Object.fromEntries(rows.map((r) => [r.name, { px: r.px, rem: +num(r.rem) }])) }, null, 2);
  const max = Math.max(...values, 1);

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.converter}</h2>
        <div className="flex flex-wrap items-end gap-4">
          <NumberField label={t.root} value={root} onChange={(v) => (setRoot(v ?? 16), px !== null && setRem(+num(px / (v || 16))))} min={1} max={100} suffix="px" className="w-36" />
          <NumberField label="px" value={px} allowEmpty onChange={(v) => (setPx(v), setRem(v === null ? null : +num(v / root)))} step={1} className="w-36" />
          <NumberField label="rem" value={rem} allowEmpty onChange={(v) => (setRem(v), setPx(v === null ? null : +num(v * root, 2)))} step={0.125} className="w-36" />
        </div>
      </div>
      <Controls>
        <Select
          label={t.method}
          value={method}
          onChange={(v) => setMethod(v as Method)}
          containerClassName="w-56"
          options={(["linear", "tailwind", "double", "fibonacci", "modular"] as Method[]).map((m) => ({ value: m, label: t[m] }))}
        />
        <NumberField label={t.baseUnit} value={unitPx} onChange={(v) => setUnitPx(v ?? 4)} min={1} max={64} suffix="px" className="w-36" />
        {method !== "tailwind" && <NumberField label={t.steps} value={count} onChange={(v) => setCount(v ?? 8)} min={2} max={20} className="w-32" />}
        {method === "modular" && <NumberField label={t.ratio} value={ratio} onChange={(v) => setRatio(v ?? 1.5)} min={1.05} max={3} step={0.05} className="w-32" />}
        {method !== "tailwind" && (
          <div>
            <span className="label">{t.naming}</span>
            <Segmented label={t.naming} value={names} onChange={setNames} options={[{ value: "index", label: t.numbers }, { value: "tshirt", label: t.tshirt }]} />
          </div>
        )}
        <div className="w-40">
          <label className="label" htmlFor="sp-prefix">{t.prefix}</label>
          <input id="sp-prefix" className="field font-mono" dir="ltr" value={prefix} onChange={(e) => setPrefix(e.target.value)} />
        </div>
      </Controls>
      <DataTable
        head={[t.token, "px", "rem", t.preview]}
        rows={rows.map((r) => [
          <span key="n" className="font-mono" dir="ltr">--{p}-{r.name}</span>,
          num(r.px, 2),
          num(r.rem),
          <div key="b" className="h-3 rounded-sm bg-brand-primary" style={{ width: `${Math.max(2, (r.px / max) * 100)}%`, maxWidth: 240 }} />,
        ])}
      />
      <div className="panel space-y-3">
        <Segmented label={t.export} value={fmt} onChange={setFmt} options={[{ value: "css", label: "CSS" }, { value: "scss", label: "SCSS" }, { value: "tailwind", label: "Tailwind" }, { value: "json", label: "JSON" }]} />
        <CodeOut code={code} c={c} filename={`spacing.${fmt === "tailwind" ? "js" : fmt}`} />
      </div>
    </div>
  );
}
