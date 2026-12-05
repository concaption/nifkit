"use client";
import { useState } from "react";
import { Check, Controls, Panel, type ToolProps } from "./kit";
import { CodeTabs } from "./_design/w2";
import { ColorField } from "./_design/ui";
import { Sl } from "./_design/a-ui";

type Kind = "ring" | "dualRing" | "dots" | "bars" | "pulse" | "ripple" | "progress" | "orbit";
const KINDS: Kind[] = ["ring", "dualRing", "dots", "bars", "pulse", "ripple", "progress", "orbit"];
type O = { size: number; color: string; track: string; speed: number; thick: number };

/** HTML + CSS for one loader. `cls` is the class name (also used to keep keyframe names unique). */
function gen(k: Kind, o: O, cls: string): { html: string; css: string } {
  const s = o.size, d = `${o.speed}s`;
  switch (k) {
    case "ring":
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"></span>`,
        css: `.${cls} {\n  display: inline-block;\n  width: ${s}px;\n  height: ${s}px;\n  border: ${o.thick}px solid ${o.track};\n  border-top-color: ${o.color};\n  border-radius: 50%;\n  animation: ${cls}-spin ${d} linear infinite;\n}\n@keyframes ${cls}-spin {\n  to { transform: rotate(360deg); }\n}`,
      };
    case "dualRing":
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"></span>`,
        css: `.${cls} {\n  display: inline-block;\n  width: ${s}px;\n  height: ${s}px;\n  border: ${o.thick}px solid transparent;\n  border-top-color: ${o.color};\n  border-bottom-color: ${o.color};\n  border-radius: 50%;\n  animation: ${cls}-spin ${d} cubic-bezier(0.5, 0, 0.5, 1) infinite;\n}\n@keyframes ${cls}-spin {\n  to { transform: rotate(360deg); }\n}`,
      };
    case "dots": {
      const dot = Math.max(4, Math.round(s / 4));
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"><span></span><span></span><span></span></span>`,
        css: `.${cls} {\n  display: inline-flex;\n  gap: ${Math.round(dot / 2)}px;\n  align-items: center;\n  height: ${s}px;\n}\n.${cls} span {\n  width: ${dot}px;\n  height: ${dot}px;\n  border-radius: 50%;\n  background: ${o.color};\n  animation: ${cls}-bounce ${d} ease-in-out infinite both;\n}\n.${cls} span:nth-child(1) { animation-delay: -${(o.speed * 0.32).toFixed(2)}s; }\n.${cls} span:nth-child(2) { animation-delay: -${(o.speed * 0.16).toFixed(2)}s; }\n@keyframes ${cls}-bounce {\n  0%, 80%, 100% { transform: scale(0.3); opacity: 0.5; }\n  40% { transform: scale(1); opacity: 1; }\n}`,
      };
    }
    case "bars": {
      const w = Math.max(3, Math.round(s / 8));
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"><span></span><span></span><span></span><span></span></span>`,
        css: `.${cls} {\n  display: inline-flex;\n  gap: ${Math.round(w * 0.7)}px;\n  align-items: center;\n  height: ${s}px;\n}\n.${cls} span {\n  width: ${w}px;\n  height: 100%;\n  border-radius: ${Math.round(w / 2)}px;\n  background: ${o.color};\n  animation: ${cls}-bar ${d} ease-in-out infinite;\n}\n.${cls} span:nth-child(2) { animation-delay: ${(o.speed * 0.12).toFixed(2)}s; }\n.${cls} span:nth-child(3) { animation-delay: ${(o.speed * 0.24).toFixed(2)}s; }\n.${cls} span:nth-child(4) { animation-delay: ${(o.speed * 0.36).toFixed(2)}s; }\n@keyframes ${cls}-bar {\n  0%, 100% { transform: scaleY(0.35); }\n  50% { transform: scaleY(1); }\n}`,
      };
    }
    case "pulse":
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"></span>`,
        css: `.${cls} {\n  display: inline-block;\n  width: ${s}px;\n  height: ${s}px;\n  border-radius: 50%;\n  background: ${o.color};\n  animation: ${cls}-pulse ${d} ease-in-out infinite;\n}\n@keyframes ${cls}-pulse {\n  0% { transform: scale(0.2); opacity: 1; }\n  100% { transform: scale(1); opacity: 0; }\n}`,
      };
    case "ripple":
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"><span></span><span></span></span>`,
        css: `.${cls} {\n  position: relative;\n  display: inline-block;\n  width: ${s}px;\n  height: ${s}px;\n}\n.${cls} span {\n  position: absolute;\n  inset: 0;\n  border: ${o.thick}px solid ${o.color};\n  border-radius: 50%;\n  animation: ${cls}-ripple ${d} cubic-bezier(0, 0.2, 0.8, 1) infinite;\n}\n.${cls} span:nth-child(2) { animation-delay: -${(o.speed / 2).toFixed(2)}s; }\n@keyframes ${cls}-ripple {\n  0% { transform: scale(0); opacity: 1; }\n  100% { transform: scale(1); opacity: 0; }\n}`,
      };
    case "progress":
      return {
        html: `<span class="${cls}" role="progressbar" aria-label="Loading"></span>`,
        css: `.${cls} {\n  position: relative;\n  display: block;\n  width: ${s * 4}px;\n  max-width: 100%;\n  height: ${o.thick}px;\n  overflow: hidden;\n  border-radius: ${o.thick}px;\n  background: ${o.track};\n}\n.${cls}::after {\n  content: "";\n  position: absolute;\n  inset: 0;\n  width: 40%;\n  border-radius: inherit;\n  background: ${o.color};\n  animation: ${cls}-slide ${d} ease-in-out infinite;\n}\n@keyframes ${cls}-slide {\n  0% { transform: translateX(-100%); }\n  100% { transform: translateX(250%); }\n}`,
      };
    case "orbit": {
      const dot = Math.max(4, Math.round(s / 5));
      return {
        html: `<span class="${cls}" role="status" aria-label="Loading"></span>`,
        css: `.${cls} {\n  position: relative;\n  display: inline-block;\n  width: ${s}px;\n  height: ${s}px;\n  border-radius: 50%;\n  border: ${Math.max(1, Math.round(o.thick / 2))}px solid ${o.track};\n  animation: ${cls}-spin ${d} linear infinite;\n}\n.${cls}::before {\n  content: "";\n  position: absolute;\n  top: -${Math.round(dot / 2)}px;\n  left: 50%;\n  width: ${dot}px;\n  height: ${dot}px;\n  margin-left: -${Math.round(dot / 2)}px;\n  border-radius: 50%;\n  background: ${o.color};\n}\n@keyframes ${cls}-spin {\n  to { transform: rotate(360deg); }\n}`,
      };
    }
  }
}

const RM = (cls: string) => `\n@media (prefers-reduced-motion: reduce) {\n  .${cls}, .${cls} *, .${cls}::after {\n    animation-duration: 3s;\n  }\n}`;

export default function CssLoaderGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("ring");
  const [size, setSize] = useState(48);
  const [color, setColor] = useState("#f97316");
  const [track, setTrack] = useState("#e5e7eb");
  const [speed, setSpeed] = useState(0.9);
  const [thick, setThick] = useState(5);
  const [reduced, setReduced] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const o = { size, color, track, speed, thick };
  const out = gen(kind, o, "loader");
  const css = out.css + (reduced ? RM("loader") : "");
  return (
    <div className="space-y-4">
      {/* Gallery: each preview uses its own class so their keyframes don't clash. */}
      <style>{KINDS.map((k) => gen(k, { ...o, size: Math.min(size, 56) }, `nk-ld-${k}`).css).join("\n")}</style>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t.type}>
        {KINDS.map((k) => {
          const g = gen(k, { ...o, size: Math.min(size, 56) }, `nk-ld-${k}`);
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={"flex h-32 flex-col items-center justify-between rounded-2xl border p-3 transition-colors " + (kind === k ? "border-brand-primary" : "border-border hover:border-border-hover")}
              style={{ background: bg }}
            >
              <span className="flex flex-1 items-center justify-center" aria-hidden dangerouslySetInnerHTML={{ __html: g.html.replace(/ role="[^"]*" aria-label="Loading"/, "") }} />
              <span className="rounded-md bg-surface-card/90 px-1.5 text-xs text-text-secondary">{t[k]}</span>
            </button>
          );
        })}
      </div>
      <Controls>
        <Sl label={t.size} v={size} set={setSize} min={12} max={160} unit="px" className="w-48" />
        <Sl label={t.speed} v={speed} set={setSpeed} min={0.2} max={4} step={0.1} unit="s" className="w-48" />
        <Sl label={t.thickness} v={thick} set={setThick} min={1} max={20} unit="px" className="w-48" />
        <ColorField label={t.color} value={color} onChange={setColor} className="w-48" />
        <ColorField label={t.track} value={track} onChange={setTrack} className="w-48" />
        <ColorField label={t.background} value={bg} onChange={setBg} className="w-48" />
        <Check label={t.reduced} v={reduced} set={setReduced} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <Panel className="flex min-h-64 min-w-0 items-center justify-center overflow-hidden" style={{ background: bg }}>
          <style>{css.replace(/\.loader\b/g, ".nk-ld-main").replace(/loader-/g, "nk-ld-main-")}</style>
          <span dangerouslySetInnerHTML={{ __html: out.html.replace('class="loader"', 'class="nk-ld-main"') }} />
        </Panel>
        <CodeTabs
          c={c}
          tabs={[
            { id: "css", label: "CSS", code: css, filename: "loader.css" },
            { id: "html", label: "HTML", code: out.html },
            { id: "both", label: t.both, code: `${out.html}\n\n<style>\n${css}\n</style>` },
          ]}
        />
      </div>
    </div>
  );
}
