"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { fluid } from "./_design/c-clamp";
import { DataTable, num } from "./_design/c-ui";
import { RATIOS } from "./_design/c-type";

const LEVELS = ["h1", "h2", "h3", "h4", "h5", "h6", "body", "small"];
const STEP: Record<string, number> = { h1: 5, h2: 4, h3: 3, h4: 2, h5: 1, h6: 0.5, body: 0, small: -1 };
const BPS = [320, 375, 414, 768, 1024, 1280, 1440, 1920];

export default function ResponsiveFontCalculator({ t, c }: ToolProps) {
  const [minFs, setMinFs] = useState(16);
  const [maxFs, setMaxFs] = useState(20);
  const [vwMin, setVwMin] = useState(375);
  const [vwMax, setVwMax] = useState(1440);
  const [root, setRoot] = useState(16);
  const [rMin, setRMin] = useState("1.2");
  const [rMax, setRMax] = useState("1.333");
  const [scaleOn, setScaleOn] = useState(true);
  const [lhBody, setLhBody] = useState(1.6);
  const [lhHead, setLhHead] = useState(1.15);
  const [vw, setVw] = useState(800);
  const [text, setText] = useState(t.sample);

  const items = (scaleOn ? LEVELS : ["body"]).map((lv) => {
    const s = STEP[lv];
    const a = minFs * (+rMin) ** s, b = maxFs * (+rMax) ** s;
    const f = fluid(a, b, vwMin, vwMax, root);
    return { lv, a, b, f, lh: lv.startsWith("h") ? lhHead : lhBody };
  });
  const code = `:root {\n${items.map((x) => `  --fs-${x.lv}: ${x.f.css};`).join("\n")}\n}\n\n${items
    .map((x) => `${x.lv === "body" ? "body" : x.lv === "small" ? "small" : x.lv} {\n  font-size: var(--fs-${x.lv});\n  line-height: ${x.lh};\n}`)
    .join("\n\n")}`;
  const previewW = Math.min(vw, 1920);

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.minSize} value={minFs} onChange={(v) => setMinFs(v ?? 16)} min={6} max={200} suffix="px" className="w-36" />
        <NumberField label={t.maxSize} value={maxFs} onChange={(v) => setMaxFs(v ?? 20)} min={6} max={300} suffix="px" className="w-36" />
        <NumberField label={t.vwMin} value={vwMin} onChange={(v) => setVwMin(v ?? 375)} min={100} max={4000} suffix="px" className="w-40" />
        <NumberField label={t.vwMax} value={vwMax} onChange={(v) => setVwMax(v ?? 1440)} min={100} max={6000} suffix="px" className="w-40" />
        <NumberField label={t.root} value={root} onChange={(v) => setRoot(v ?? 16)} min={1} max={64} suffix="px" className="w-36" />
      </Controls>
      <Controls>
        <Check label={t.fullScale} v={scaleOn} set={setScaleOn} />
        {scaleOn && (
          <>
            <Select label={t.ratioMin} value={rMin} onChange={setRMin} containerClassName="w-52" options={RATIOS.map((r) => ({ value: r.id, label: `${r.v} ${t[r.key]}` }))} />
            <Select label={t.ratioMax} value={rMax} onChange={setRMax} containerClassName="w-52" options={RATIOS.map((r) => ({ value: r.id, label: `${r.v} ${t[r.key]}` }))} />
          </>
        )}
        <NumberField label={t.lhBody} value={lhBody} onChange={(v) => setLhBody(v ?? 1.6)} min={0.8} max={3} step={0.05} className="w-36" />
        {scaleOn && <NumberField label={t.lhHead} value={lhHead} onChange={(v) => setLhHead(v ?? 1.15)} min={0.8} max={3} step={0.05} className="w-36" />}
      </Controls>
      {vwMin >= vwMax && <p role="alert" className="text-sm text-semantic-error">{t.vwError}</p>}
      <div className="panel space-y-3">
        <Slider label={t.viewport} value={vw} onChange={setVw} min={320} max={1920} showValue formatValue={(v) => `${v}px`} thumbLabel={t.viewport} />
        <input className="field" dir="auto" aria-label={t.sampleLabel} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="overflow-x-auto rounded-xl border border-border bg-surface-section p-2">
          <div className="space-y-2 rounded-lg bg-surface-card p-4" style={{ width: previewW, maxWidth: "none" }}>
            {items.map((x) => (
              <div key={x.lv} className="flex items-baseline gap-3">
                <span className="w-24 shrink-0 font-mono text-[11px] text-text-tertiary" dir="ltr">{x.lv} {num(x.f.at(vw), 1)}px</span>
                <span className="min-w-0 text-text-primary" dir="auto" style={{ fontSize: x.f.at(vw), lineHeight: x.lh, fontWeight: x.lv.startsWith("h") ? 700 : 400 }}>{text}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="text-xs text-text-tertiary">{t.previewHint}</p>
      </div>
      <DataTable
        head={[t.level, ...BPS.map((b) => `${b}px`)]}
        rows={items.map((x) => [<span key="l" className="font-mono">{x.lv}</span>, ...BPS.map((b) => num(x.f.at(b), 1))])}
      />
      <CodeOut code={code} c={c} filename="fluid-type.css" />
    </div>
  );
}
