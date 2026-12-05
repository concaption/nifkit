"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Play } from "@/components/icons";
import { Check, Controls, ErrorText, Field, Panel, Segmented, type ToolProps } from "./kit";
import { CodeOut, Sl } from "./_frontend/ui";

type B = [number, number, number, number];

const PRESETS: Record<string, B> = {
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
  linear: [0, 0, 1, 1],
  easeInSine: [0.12, 0, 0.39, 0],
  easeOutSine: [0.61, 1, 0.88, 1],
  easeInOutSine: [0.37, 0, 0.63, 1],
  easeInQuad: [0.11, 0, 0.5, 0],
  easeOutQuad: [0.5, 1, 0.89, 1],
  easeInOutQuad: [0.45, 0, 0.55, 1],
  easeInCubic: [0.32, 0, 0.67, 0],
  easeOutCubic: [0.33, 1, 0.68, 1],
  easeInOutCubic: [0.65, 0, 0.35, 1],
  easeInQuart: [0.5, 0, 0.75, 0],
  easeOutQuart: [0.25, 1, 0.5, 1],
  easeInOutQuart: [0.76, 0, 0.24, 1],
  easeInExpo: [0.7, 0, 0.84, 0],
  easeOutExpo: [0.16, 1, 0.3, 1],
  easeInOutExpo: [0.87, 0, 0.13, 1],
  easeInCirc: [0.55, 0, 1, 0.45],
  easeOutCirc: [0, 0.55, 0.45, 1],
  easeInOutCirc: [0.85, 0, 0.15, 1],
  easeInBack: [0.36, 0, 0.66, -0.56],
  easeOutBack: [0.34, 1.56, 0.64, 1],
  easeInOutBack: [0.68, -0.6, 0.32, 1.6],
};

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Parse "cubic-bezier(a,b,c,d)", "a, b, c, d", a keyword or a preset name. */
export function parseBezier(s: string): B | null {
  const v = s.trim().replace(/;$/, "");
  const key = Object.keys(PRESETS).find((k) => k.toLowerCase() === v.toLowerCase());
  if (key) return PRESETS[key];
  const nums = v.replace(/^cubic-bezier\s*\(|\)$/gi, "").split(/[\s,]+/).filter(Boolean).map(Number);
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) return null;
  if (nums[0] < 0 || nums[0] > 1 || nums[2] < 0 || nums[2] > 1) return null;
  return nums as B;
}

/** y for a given x (progress) on the curve, by Newton + bisection. */
function solve(b: B, x: number) {
  const [x1, y1, x2, y2] = b;
  const bx = (t: number) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3;
  const by = (t: number) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  let lo = 0,
    hi = 1,
    t = x;
  for (let i = 0; i < 30; i++) {
    const cx = bx(t);
    if (Math.abs(cx - x) < 1e-6) break;
    if (cx < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return by(t);
}

const W = 300,
  PAD = 80; // y from -0.5 .. 1.5 shown
const H = W + PAD * 2;
const px = (x: number) => x * W;
const py = (y: number) => PAD + (1 - y) * W;

export default function CubicBezierEditor({ t, c }: ToolProps) {
  const [b, setB] = useState<B>(PRESETS.easeOutBack);
  const [text, setText] = useState("");
  const [dur, setDur] = useState(1);
  const [compare, setCompare] = useState(true);
  const [mode, setMode] = useState<"move" | "scale" | "opacity">("move");
  const [run, setRun] = useState(0);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<0 | 1 | null>(null);

  const value = `cubic-bezier(${b.map(r3).join(", ")})`;
  const parseErr = text && !parseBezier(text) ? t.invalid : null;

  useEffect(() => {
    const id = setTimeout(() => setRun((n) => n + 1), 150);
    return () => clearTimeout(id);
  }, [b, dur, mode]);

  function setPoint(i: 0 | 1, x: number, y: number) {
    setB((p) => {
      const n = [...p] as B;
      n[i * 2] = r3(clamp(x, 0, 1));
      n[i * 2 + 1] = r3(clamp(y, -1, 2));
      return n;
    });
  }
  function onMove(e: React.PointerEvent) {
    if (drag.current === null || !svg.current) return;
    const r = svg.current.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * (W + 20) - 10;
    const sy = ((e.clientY - r.top) / r.height) * (H + 20) - 10;
    setPoint(drag.current, sx / W, 1 - (sy - PAD) / W);
  }
  function key(i: 0 | 1, e: React.KeyboardEvent) {
    const step = e.shiftKey ? 0.1 : 0.01;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    setPoint(i, b[i * 2] + m[0], b[i * 2 + 1] + m[1]);
  }

  const path = `M${px(0)},${py(0)} C${px(b[0])},${py(b[1])} ${px(b[2])},${py(b[3])} ${px(1)},${py(1)}`;
  const anim = (ease: string) => {
    const kf = mode === "move" ? "cbz-move" : mode === "scale" ? "cbz-scale" : "cbz-fade";
    return { animation: `${kf} ${dur}s ${ease} infinite alternate` };
  };
  const samples = Array.from({ length: 11 }, (_, i) => i / 10);

  const css = `transition: transform ${dur}s ${value};\n/* or */\nanimation-timing-function: ${value};`;
  const js = `element.animate(keyframes, {\n  duration: ${Math.round(dur * 1000)},\n  easing: "${value}",\n});`;
  const tw = `ease-[cubic-bezier(${b.map(r3).join(",")})]`;
  const fm = `transition={{ ease: [${b.map(r3).join(", ")}], duration: ${dur} }}`;

  return (
    <div className="space-y-4">
      <style>{`@keyframes cbz-move{from{transform:translateX(0)}to{transform:translateX(100%)}}@keyframes cbz-scale{from{transform:scale(.3)}to{transform:scale(1)}}@keyframes cbz-fade{from{opacity:0}to{opacity:1}}`}</style>
      <Controls>
        <Field label={t.paste} className="min-w-0 flex-1 basis-64">
          <input className="field font-mono" dir="ltr" value={text} placeholder="cubic-bezier(0.34, 1.56, 0.64, 1)" spellCheck={false} onChange={(e) => {
            setText(e.target.value);
            const p = parseBezier(e.target.value);
            if (p) setB(p);
          }} aria-label={t.paste} />
          <ErrorText msg={parseErr} />
        </Field>
        <div className="w-48">
          <Sl label={t.duration} v={dur} set={setDur} min={0.1} max={5} step={0.1} unit="s" />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,360px)_1fr]">
        <Panel className="space-y-3">
          <svg
            ref={svg}
            viewBox={`-10 -10 ${W + 20} ${H + 20}`}
            className="mx-auto block w-full max-w-[340px] touch-none select-none"
            onPointerMove={onMove}
            onPointerUp={() => (drag.current = null)}
            onPointerLeave={() => (drag.current = null)}
            role="group"
            aria-label={t.curve}
          >
            <rect x={0} y={PAD} width={W} height={W} className="fill-surface-section stroke-border" />
            {[0.25, 0.5, 0.75].map((g) => (
              <g key={g} className="stroke-border" strokeDasharray="3 4">
                <line x1={px(g)} x2={px(g)} y1={PAD} y2={PAD + W} />
                <line y1={py(g)} y2={py(g)} x1={0} x2={W} />
              </g>
            ))}
            <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(1)} className="stroke-text-muted" strokeDasharray="4 4" />
            <line x1={px(0)} y1={py(0)} x2={px(b[0])} y2={py(b[1])} className="stroke-text-tertiary" strokeWidth={1.5} />
            <line x1={px(1)} y1={py(1)} x2={px(b[2])} y2={py(b[3])} className="stroke-text-tertiary" strokeWidth={1.5} />
            <path d={path} fill="none" className="stroke-brand-primary" strokeWidth={4} strokeLinecap="round" />
            {([0, 1] as const).map((i) => (
              <circle
                key={i}
                cx={px(b[i * 2])}
                cy={py(b[i * 2 + 1])}
                r={11}
                tabIndex={0}
                role="slider"
                aria-label={i === 0 ? t.p1 : t.p2}
                aria-valuetext={`${b[i * 2]}, ${b[i * 2 + 1]}`}
                className="cursor-grab fill-surface-card stroke-brand-primary focus:outline-none focus-visible:stroke-text-primary"
                strokeWidth={4}
                onPointerDown={(e) => {
                  (e.target as Element).setPointerCapture?.(e.pointerId);
                  drag.current = i;
                }}
                onKeyDown={(e) => key(i, e)}
              />
            ))}
          </svg>
          <p className="text-center text-xs text-text-tertiary">{t.dragHint}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
            {(["x1", "y1", "x2", "y2"] as const).map((k, i) => (
              <NumberField key={k} label={k} value={b[i]} step={0.01} min={i % 2 === 0 ? 0 : -1} max={i % 2 === 0 ? 1 : 2} onChange={(v) => v !== null && setB((p) => p.map((x, j) => (j === i ? r3(v) : x)) as B)} />
            ))}
          </div>
        </Panel>
        <div className="min-w-0 space-y-4">
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Segmented label={t.previewKind} value={mode} onChange={setMode} options={[{ value: "move", label: t.move }, { value: "scale", label: t.scale }, { value: "opacity", label: t.opacity }]} />
              <div className="flex items-center gap-3">
                <Check label={t.compare} v={compare} set={setCompare} />
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRun((n) => n + 1)}>
                  <Play size={14} aria-hidden="true" />
                  {t.replay}
                </Button>
              </div>
            </div>
            {[{ ease: value, label: t.yours, cls: "bg-brand-primary" }, ...(compare ? [{ ease: "linear", label: "linear", cls: "bg-text-muted" }] : [])].map((row) => (
              <div key={row.label + run} className="space-y-1">
                <span className="text-xs text-text-tertiary">{row.label}</span>
                <div dir="ltr" className="relative h-12 overflow-hidden rounded-xl bg-surface-section p-1">
                  <div className={mode === "move" ? "w-[calc(100%-2.5rem)]" : "w-10"} style={mode === "move" ? anim(row.ease) : undefined}>
                    <div className={`h-10 w-10 rounded-lg ${row.cls}`} style={mode === "move" ? undefined : anim(row.ease)} />
                  </div>
                </div>
              </div>
            ))}
            <div className="flex items-end gap-1" aria-hidden="true">
              {samples.map((s) => (
                <div key={s} className="flex-1 rounded-t bg-brand-primary/30" style={{ height: `${Math.max(2, clamp(solve(b, s), -0.5, 1.5) * 48 + 24)}px` }} />
              ))}
            </div>
          </Panel>
          <Panel>
            <span className="label">{t.presets}</span>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(PRESETS).map(([k, v]) => {
                const on = v.every((x, i) => x === b[i]);
                return (
                  <button key={k} type="button" onClick={() => (setB(v), setText(""))} aria-pressed={on} className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[12px] transition-colors focus-visible:shadow-focus focus-visible:outline-none ${on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover hover:text-text-primary"}`}>
                    <svg viewBox="-2 -12 24 44" className="h-5 w-3.5" aria-hidden="true">
                      <path d={`M0,20 C${v[0] * 20},${20 - v[1] * 20} ${v[2] * 20},${20 - v[3] * 20} 20,0`} fill="none" stroke="currentColor" strokeWidth={2.5} />
                    </svg>
                    {k}
                  </button>
                );
              })}
            </div>
          </Panel>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeOut c={c} label="CSS" code={`${value}\n\n${css}`} maxH="max-h-60" />
        <CodeOut c={c} label={t.otherFormats} code={`/* Web Animations API */\n${js}\n\n/* Tailwind */\n${tw}\n\n/* Framer Motion */\n${fm}`} maxH="max-h-60" />
      </div>
    </div>
  );
}
