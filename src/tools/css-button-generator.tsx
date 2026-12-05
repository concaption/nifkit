"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Segmented, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { CodeTabs } from "./_design/w2";
import { fromHex, hex, mixRgb, parseColor, readableOn, rgba } from "./_design/color";
import { Sl } from "./_design/a-ui";

type Style = "solid" | "outline" | "soft" | "gradient" | "ghost" | "brutal";
type Size = "sm" | "md" | "lg";
const SIZES: Record<Size, { py: number; px: number; fs: number }> = { sm: { py: 8, px: 14, fs: 14 }, md: { py: 12, px: 22, fs: 16 }, lg: { py: 16, px: 30, fs: 18 } };

export default function CssButtonGenerator({ t, c }: ToolProps) {
  const [style, setStyle] = useState<Style>("solid");
  const [color, setColor] = useState("#4f46e5");
  const [color2, setColor2] = useState("#db2777");
  const [size, setSize] = useState<Size>("md");
  const [radius, setRadius] = useState(10);
  const [weight, setWeight] = useState("600");
  const [label, setLabel] = useState("");
  const [shadow, setShadow] = useState(true);
  const [lift, setLift] = useState(true);
  const [press, setPress] = useState(true);
  const [page, setPage] = useState("#ffffff");
  const col = parseColor(color) ?? fromHex("#4f46e5");
  const col2 = parseColor(color2) ?? fromHex("#db2777");
  const darker = hex(mixRgb(col, fromHex("#000"), 0.15));
  const text = readableOn(col);
  const sz = SIZES[size];
  const base: string[] = [
    `display: inline-flex;`,
    `align-items: center;`,
    `justify-content: center;`,
    `gap: 8px;`,
    `padding: ${sz.py}px ${sz.px}px;`,
    `font-size: ${sz.fs}px;`,
    `font-weight: ${weight};`,
    `line-height: 1.2;`,
    `border-radius: ${radius}px;`,
    `cursor: pointer;`,
    `transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;`,
  ];
  const hov: string[] = [];
  const act: string[] = [];
  if (style === "solid") {
    base.push(`background: ${hex(col)};`, `color: ${text};`, `border: 1px solid ${hex(col)};`);
    if (shadow) base.push(`box-shadow: 0 1px 2px rgb(0 0 0 / 0.1), 0 4px 12px ${rgba(col, 0.3)};`);
    hov.push(`background: ${darker};`, `border-color: ${darker};`);
  } else if (style === "outline") {
    base.push(`background: transparent;`, `color: ${hex(col)};`, `border: 2px solid ${hex(col)};`);
    hov.push(`background: ${hex(col)};`, `color: ${text};`);
  } else if (style === "soft") {
    base.push(`background: ${rgba(col, 0.12)};`, `color: ${darker};`, `border: 1px solid transparent;`);
    hov.push(`background: ${rgba(col, 0.2)};`);
  } else if (style === "gradient") {
    base.push(`background: linear-gradient(135deg, ${hex(col)}, ${hex(col2)});`, `color: ${text};`, `border: 0;`);
    if (shadow) base.push(`box-shadow: 0 6px 20px ${rgba(col2, 0.35)};`);
    hov.push(`filter: brightness(1.08);`);
  } else if (style === "ghost") {
    base.push(`background: transparent;`, `color: ${hex(col)};`, `border: 1px solid transparent;`);
    hov.push(`background: ${rgba(col, 0.08)};`);
  } else {
    base.push(`background: ${hex(col)};`, `color: ${text};`, `border: 3px solid #000;`, `box-shadow: 4px 4px 0 #000;`);
    hov.push(`box-shadow: 6px 6px 0 #000;`);
    act.push(`box-shadow: 0 0 0 #000;`, `transform: translate(4px, 4px);`);
  }
  if (lift && style !== "brutal") hov.push(`transform: translateY(-1px);`);
  if (lift && style === "brutal") hov.push(`transform: translate(-2px, -2px);`);
  if (press && style !== "brutal") act.push(`transform: translateY(1px) scale(0.98);`);
  const focus = [`outline: 2px solid ${hex(col)};`, `outline-offset: 2px;`];
  const css = `.my-button {\n  ${base.join("\n  ")}\n}\n.my-button:hover {\n  ${hov.join("\n  ")}\n}${act.length ? `\n.my-button:active {\n  ${act.join("\n  ")}\n}` : ""}\n.my-button:focus-visible {\n  ${focus.join("\n  ")}\n}\n.my-button:disabled {\n  opacity: 0.5;\n  cursor: not-allowed;\n}`;
  const shown = label || t.sample;
  const html = `<button type="button" class="my-button">${shown.replace(/</g, "&lt;")}</button>`;
  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.style} value={style} onChange={(v) => setStyle(v as Style)} containerClassName="w-44" options={(["solid", "outline", "soft", "gradient", "ghost", "brutal"] as Style[]).map((v) => ({ value: v, label: t[v] }))} />
        <div>
          <span className="label">{t.size}</span>
          <Segmented label={t.size} value={size} onChange={setSize} options={(["sm", "md", "lg"] as Size[]).map((v) => ({ value: v, label: t[v] }))} />
        </div>
        <Select label={t.weight} value={weight} onChange={setWeight} containerClassName="w-32" options={["400", "500", "600", "700", "800"].map((v) => ({ value: v, label: v }))} />
      </Controls>
      <style>{css.replace(/\.my-button\b/g, ".cbg-button")}</style>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex min-h-72 flex-wrap items-center justify-center gap-4 overflow-hidden rounded-2xl border border-border p-8" style={{ background: page }}>
          <button type="button" className="cbg-button" dir="auto">
            {shown}
          </button>
          <button type="button" className="cbg-button" disabled dir="auto">
            {t.disabled}
          </button>
        </div>
        <div className="panel space-y-4">
          <div className="min-w-0">
            <label className="label" htmlFor="cbg-label">
              {t.label}
            </label>
            <input id="cbg-label" className="field" dir="auto" value={label} placeholder={t.sample} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <ColorField label={t.color} value={color} onChange={setColor} />
          {style === "gradient" && <ColorField label={t.color2} value={color2} onChange={setColor2} />}
          <ColorField label={t.background} value={page} onChange={setPage} />
          <Sl label={t.radius} v={radius} set={setRadius} min={0} max={40} unit="px" />
          <div className="flex flex-col">
            <Check label={t.shadow} v={shadow} set={setShadow} />
            <Check label={t.lift} v={lift} set={setLift} />
            <Check label={t.press} v={press} set={setPress} />
          </div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeTabs c={c} tabs={[{ id: "css", label: "CSS", code: css, filename: "button.css" }, { id: "html", label: "HTML", code: html }]} />
      </div>
    </div>
  );
}
