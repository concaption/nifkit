"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, FileDrop, type ToolProps } from "./kit";
import { CodeOut, ColorField, useObjectUrl } from "./_design/ui";
import { fromHex, parseColor, rgba } from "./_design/color";
import { Presets, Sl } from "./_design/a-ui";

const BGS: Record<string, string> = {
  aurora: "radial-gradient(circle at 20% 30%, #22d3ee 0, transparent 40%), radial-gradient(circle at 80% 20%, #a855f7 0, transparent 45%), radial-gradient(circle at 60% 80%, #f43f5e 0, transparent 45%), #0f172a",
  sunset: "linear-gradient(135deg, #f97316, #db2777 50%, #7c3aed)",
  ocean: "radial-gradient(circle at 30% 70%, #2dd4bf 0, transparent 40%), radial-gradient(circle at 75% 35%, #3b82f6 0, transparent 45%), #082f49",
  mint: "linear-gradient(160deg, #bbf7d0, #a5f3fc 50%, #c4b5fd)",
};

type S = { tint: string; alpha: number; blur: number; sat: number; border: number; radius: number; shadow: number };
const PRESETS: Record<string, S> = {
  frosted: { tint: "#ffffff", alpha: 0.18, blur: 16, sat: 180, border: 0.3, radius: 20, shadow: 0.25 },
  clear: { tint: "#ffffff", alpha: 0.06, blur: 6, sat: 120, border: 0.2, radius: 16, shadow: 0.1 },
  heavy: { tint: "#ffffff", alpha: 0.35, blur: 30, sat: 200, border: 0.45, radius: 28, shadow: 0.3 },
  dark: { tint: "#0f172a", alpha: 0.35, blur: 18, sat: 160, border: 0.12, radius: 20, shadow: 0.4 },
};

export default function GlassmorphismGenerator({ t, c }: ToolProps) {
  const [s, setS] = useState<S>(PRESETS.frosted);
  const [bgKey, setBgKey] = useState("aurora");
  const [file, setFile] = useState<File | null>(null);
  const [textCol, setTextCol] = useState("#ffffff");
  const [fallback, setFallback] = useState(true);
  const url = useObjectUrl(file);
  const set = (p: Partial<S>) => setS({ ...s, ...p });
  const tint = parseColor(s.tint) ?? fromHex("#fff");
  const filter = `blur(${s.blur}px) saturate(${s.sat}%)`;
  const shadow = `0 8px 32px rgb(0 0 0 / ${s.shadow})`;
  const lines = [
    `background: ${rgba(tint, s.alpha)};`,
    `-webkit-backdrop-filter: ${filter};`,
    `backdrop-filter: ${filter};`,
    `border: 1px solid rgb(255 255 255 / ${s.border});`,
    `border-radius: ${s.radius}px;`,
    `box-shadow: ${shadow};`,
  ];
  let css = `.glass {\n  ${lines.join("\n  ")}\n}`;
  if (fallback) css += `\n\n/* ${t.fallbackComment} */\n@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n  .glass { background: ${rgba(tint, Math.min(0.92, s.alpha + 0.6))}; }\n}`;
  const stageBg = bgKey === "image" && url ? `center / cover no-repeat url("${url}")` : BGS[bgKey] ?? BGS.aurora;
  return (
    <div className="space-y-4">
      <Controls>
        <Presets label={t.presets} items={Object.keys(PRESETS).map((k) => ({ name: t[k] ?? k, v: k }))} onPick={(k) => setS(PRESETS[k])} />
        <Select
          label={t.backdrop}
          value={bgKey}
          onChange={setBgKey}
          containerClassName="w-48"
          options={[...Object.keys(BGS).map((k) => ({ value: k, label: t[k] ?? k })), { value: "image", label: t.yourImage }]}
        />
      </Controls>
      {bgKey === "image" && <FileDrop compact accept="image/*" c={c} onFiles={(f) => setFile(f[0])} hint={file ? file.name : undefined} />}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="relative flex min-h-96 items-center justify-center overflow-hidden rounded-2xl border border-border p-6" style={{ background: stageBg }}>
          <div className="w-full max-w-sm p-6" style={{ background: rgba(tint, s.alpha), backdropFilter: filter, WebkitBackdropFilter: filter, border: `1px solid rgb(255 255 255 / ${s.border})`, borderRadius: s.radius, boxShadow: shadow, color: textCol }}>
            <p className="text-lg font-semibold">{t.cardTitle}</p>
            <p className="mt-2 text-sm opacity-80">{t.cardBody}</p>
            <div className="mt-5 h-2 w-2/3 rounded-full" style={{ background: "currentColor", opacity: 0.3 }} />
            <div className="mt-2 h-2 w-1/2 rounded-full" style={{ background: "currentColor", opacity: 0.2 }} />
          </div>
        </div>
        <div className="panel space-y-4">
          <ColorField label={t.tint} value={s.tint} onChange={(tint) => set({ tint })} />
          <Sl label={t.transparency} v={s.alpha} set={(alpha) => set({ alpha })} min={0} max={1} step={0.01} />
          <Sl label={t.blur} v={s.blur} set={(blur) => set({ blur })} min={0} max={40} unit="px" />
          <Sl label={t.saturation} v={s.sat} set={(sat) => set({ sat })} min={50} max={250} unit="%" />
          <Sl label={t.border} v={s.border} set={(border) => set({ border })} min={0} max={1} step={0.01} />
          <Sl label={t.radius} v={s.radius} set={(radius) => set({ radius })} min={0} max={48} unit="px" />
          <Sl label={t.shadow} v={s.shadow} set={(shadow) => set({ shadow })} min={0} max={0.8} step={0.01} />
          <ColorField label={t.textColor} value={textCol} onChange={setTextCol} />
          <Check label={t.fallback} v={fallback} set={setFallback} />
        </div>
      </div>
      <CodeOut code={css} c={c} label="CSS" filename="glass.css" />
    </div>
  );
}
