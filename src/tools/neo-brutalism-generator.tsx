"use client";
import { useState } from "react";
import { Check, Controls, Segmented, type ToolProps } from "./kit";
import { CodeOut, ColorField } from "./_design/ui";
import { Presets, Sl } from "./_design/a-ui";

type Kind = "card" | "button" | "input" | "badge";
const PALETTES: Record<string, { fill: string; page: string; ink: string; shadow: string }> = {
  lemon: { fill: "#fde047", page: "#fffbeb", ink: "#000000", shadow: "#000000" },
  pink: { fill: "#f9a8d4", page: "#fdf2f8", ink: "#000000", shadow: "#000000" },
  mint: { fill: "#86efac", page: "#f0fdf4", ink: "#000000", shadow: "#000000" },
  sky: { fill: "#7dd3fc", page: "#f0f9ff", ink: "#000000", shadow: "#000000" },
  violet: { fill: "#c4b5fd", page: "#1e1b4b", ink: "#000000", shadow: "#facc15" },
};

export default function NeoBrutalismGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("button");
  const [fill, setFill] = useState("#fde047");
  const [page, setPage] = useState("#fffbeb");
  const [ink, setInk] = useState("#000000");
  const [shadowCol, setShadowCol] = useState("#000000");
  const [border, setBorder] = useState(3);
  const [off, setOff] = useState(6);
  const [radius, setRadius] = useState(8);
  const [hover, setHover] = useState(true);
  const [active, setActive] = useState(true);
  const sel = `.neo-${kind}`;
  const base = [
    `background: ${fill};`,
    `color: ${ink};`,
    `border: ${border}px solid ${ink};`,
    `border-radius: ${radius}px;`,
    `box-shadow: ${off}px ${off}px 0 ${shadowCol};`,
    kind === "button" ? "font-weight: 700;\n  padding: 12px 24px;\n  cursor: pointer;" : kind === "card" ? "padding: 24px;" : kind === "input" ? "padding: 12px 14px;\n  font: inherit;\n  outline: none;" : "display: inline-block;\n  padding: 4px 12px;\n  font-weight: 700;\n  font-size: 14px;",
    `transition: transform 0.1s ease, box-shadow 0.1s ease;`,
  ];
  let css = `${sel} {\n  ${base.join("\n  ")}\n}`;
  const half = Math.round(off / 2);
  if (hover) css += `\n${sel}:${kind === "input" ? "focus" : "hover"} {\n  transform: translate(${-half}px, ${-half}px);\n  box-shadow: ${off + half}px ${off + half}px 0 ${shadowCol};\n}`;
  if (active && kind === "button") css += `\n${sel}:active {\n  transform: translate(${off}px, ${off}px);\n  box-shadow: 0 0 0 ${shadowCol};\n}`;
  const styleTag = css.replace(/\.neo-/g, ".nbx-");
  const cls = `nbx-${kind}`;
  return (
    <div className="space-y-4">
      <Controls>
        <div>
          <span className="label">{t.component}</span>
          <Segmented label={t.component} value={kind} onChange={setKind} options={(["button", "card", "input", "badge"] as Kind[]).map((v) => ({ value: v, label: t[v] }))} />
        </div>
        <Presets
          label={t.palettes}
          items={Object.keys(PALETTES).map((k) => ({ name: t[k] ?? k, v: k }))}
          onPick={(k) => {
            const p = PALETTES[k];
            setFill(p.fill);
            setPage(p.page);
            setInk(p.ink);
            setShadowCol(p.shadow);
          }}
        />
      </Controls>
      <style>{styleTag}</style>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex min-h-80 items-center justify-center overflow-hidden rounded-2xl border border-border p-10" style={{ background: page }}>
          {kind === "button" && (
            <button type="button" className={cls}>
              {t.sampleButton}
            </button>
          )}
          {kind === "card" && (
            <div className={cls} style={{ maxWidth: 320 }} dir="auto">
              <p className="text-xl font-extrabold">{t.sampleTitle}</p>
              <p className="mt-2 text-sm">{t.sampleBody}</p>
            </div>
          )}
          {kind === "input" && <input className={cls} placeholder={t.samplePlaceholder} aria-label={t.samplePlaceholder} dir="auto" />}
          {kind === "badge" && <span className={cls}>{t.sampleBadge}</span>}
        </div>
        <div className="panel space-y-4">
          <ColorField label={t.fill} value={fill} onChange={setFill} />
          <ColorField label={t.ink} value={ink} onChange={setInk} />
          <ColorField label={t.shadowColor} value={shadowCol} onChange={setShadowCol} />
          <ColorField label={t.background} value={page} onChange={setPage} />
          <Sl label={t.border} v={border} set={setBorder} min={0} max={8} unit="px" />
          <Sl label={t.offset} v={off} set={setOff} min={0} max={16} unit="px" />
          <Sl label={t.radius} v={radius} set={setRadius} min={0} max={32} unit="px" />
          <div className="flex flex-col gap-2">
            <Check label={kind === "input" ? t.focusLift : t.hoverLift} v={hover} set={setHover} />
            {kind === "button" && <Check label={t.pressDown} v={active} set={setActive} />}
          </div>
        </div>
      </div>
      <CodeOut code={css} c={c} label="CSS" filename="neo-brutal.css" />
    </div>
  );
}
