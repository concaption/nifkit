"use client";
import { useState } from "react";
import { Controls, Panel, Segmented, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { ColorField } from "./_design/ui";
import { Sl } from "./_design/a-ui";

type Dir = "up" | "down" | "left" | "right" | "upLeft" | "upRight" | "downLeft" | "downRight";
const DIRS: Dir[] = ["upLeft", "up", "upRight", "left", "right", "downLeft", "down", "downRight"];
const ARROW: Record<Dir, string> = { up: "↑", down: "↓", left: "←", right: "→", upLeft: "↖", upRight: "↗", downLeft: "↙", downRight: "↘" };

/** Border-trick declarations for a w x h triangle pointing in `d`. */
function borders(d: Dir, w: number, h: number, col: string): string[] {
  const t = "transparent";
  switch (d) {
    case "up":
      return [`border-width: 0 ${w / 2}px ${h}px ${w / 2}px`, `border-color: ${t} ${t} ${col} ${t}`];
    case "down":
      return [`border-width: ${h}px ${w / 2}px 0 ${w / 2}px`, `border-color: ${col} ${t} ${t} ${t}`];
    case "left":
      return [`border-width: ${h / 2}px ${w}px ${h / 2}px 0`, `border-color: ${t} ${col} ${t} ${t}`];
    case "right":
      return [`border-width: ${h / 2}px 0 ${h / 2}px ${w}px`, `border-color: ${t} ${t} ${t} ${col}`];
    case "upLeft":
      return [`border-width: ${h}px ${w}px 0 0`, `border-color: ${col} ${t} ${t} ${t}`];
    case "upRight":
      return [`border-width: 0 ${w}px ${h}px 0`, `border-color: ${t} ${col} ${t} ${t}`];
    case "downLeft":
      return [`border-width: ${h}px 0 0 ${w}px`, `border-color: ${t} ${t} ${t} ${col}`];
    case "downRight":
      return [`border-width: 0 0 ${h}px ${w}px`, `border-color: ${t} ${t} ${col} ${t}`];
  }
}

const POLY: Record<Dir, string> = {
  up: "50% 0, 100% 100%, 0 100%",
  down: "0 0, 100% 0, 50% 100%",
  left: "100% 0, 100% 100%, 0 50%",
  right: "0 0, 100% 50%, 0 100%",
  upLeft: "0 0, 100% 0, 0 100%",
  upRight: "0 0, 100% 0, 100% 100%",
  downLeft: "0 0, 100% 100%, 0 100%",
  downRight: "100% 0, 100% 100%, 0 100%",
};

export default function CssTriangleGenerator({ t, c }: ToolProps) {
  const [dir, setDir] = useState<Dir>("up");
  const [w, setW] = useState(120);
  const [h, setH] = useState(100);
  const [color, setColor] = useState("#f97316");
  const [method, setMethod] = useState<"border" | "clip">("border");
  const decl = method === "border" ? ["width: 0", "height: 0", "border-style: solid", ...borders(dir, w, h, color)] : [`width: ${w}px`, `height: ${h}px`, `background: ${color}`, `clip-path: polygon(${POLY[dir]})`];
  const css = `.triangle {\n  ${decl.join(";\n  ")};\n}`;
  const style = Object.fromEntries(decl.map((d) => d.split(/:\s*/)).map(([k, v]) => [k.replace(/-([a-z])/g, (_, x: string) => x.toUpperCase()), v]));
  const html = `<div class="triangle"></div>`;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.method} showLabel value={method} onChange={setMethod} options={[{ value: "border", label: t.border }, { value: "clip", label: t.clip }]} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Panel className="flex min-h-72 min-w-0 items-center justify-center overflow-auto">
          <div dir="ltr" style={style} role="img" aria-label={t[dir]} />
        </Panel>
        <Panel className="min-w-0 space-y-4">
          <div>
            <span className="label">{t.direction}</span>
            <div dir="ltr" className="grid w-40 grid-cols-3 gap-1.5" role="radiogroup" aria-label={t.direction}>
              {DIRS.map((d, i) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={dir === d}
                  aria-label={t[d]}
                  title={t[d]}
                  onClick={() => setDir(d)}
                  className={"grid h-11 place-items-center rounded-xl border text-lg transition-colors " + (dir === d ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover") + (i === 4 ? " col-start-3" : "")}
                >
                  {ARROW[d]}
                </button>
              ))}
            </div>
          </div>
          <Sl label={t.width} v={w} set={setW} min={4} max={400} unit="px" />
          <Sl label={t.height} v={h} set={setH} min={4} max={400} unit="px" />
          <ColorField label={t.color} value={color} onChange={setColor} />
          <p className="text-xs text-text-tertiary">{method === "border" ? t.borderHint : t.clipHint}</p>
        </Panel>
      </div>
      <CodeTabs
        c={c}
        tabs={[
          { id: "css", label: "CSS", code: css, filename: "triangle.css" },
          { id: "html", label: "HTML", code: `${html}\n\n<style>\n${css}\n</style>` },
        ]}
      />
    </div>
  );
}
