"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Pause, Play, Plus, Trash2 } from "@/components/icons";
import { Check, Controls, Field, Panel, type ToolProps } from "./kit";
import { Chips, CodeOut, Sl } from "./_frontend/ui";

type K = { at: number; tx: number; ty: number; scale: number; rotate: number; skew: number; opacity: number; extra: string };
const base: Omit<K, "at"> = { tx: 0, ty: 0, scale: 1, rotate: 0, skew: 0, opacity: 1, extra: "" };
const k = (at: number, p: Partial<K> = {}): K => ({ ...base, at, ...p });

type Preset = { frames: K[]; dur: number; ease: string; count: string; dir: string };
const P = (frames: K[], dur = 1, ease = "ease", count = "infinite", dir = "normal"): Preset => ({ frames, dur, ease, count, dir });
const PRESETS: Record<string, Preset> = {
  fadeIn: P([k(0, { opacity: 0 }), k(100)], 0.8, "ease-out", "1"),
  slideUp: P([k(0, { ty: 40, opacity: 0 }), k(100)], 0.6, "cubic-bezier(0.16, 1, 0.3, 1)", "1"),
  slideIn: P([k(0, { tx: -120, opacity: 0 }), k(100)], 0.6, "cubic-bezier(0.16, 1, 0.3, 1)", "1"),
  zoomIn: P([k(0, { scale: 0.3, opacity: 0 }), k(100)], 0.5, "cubic-bezier(0.34, 1.56, 0.64, 1)", "1"),
  bounce: P([k(0), k(20), k(40, { ty: -30 }), k(50), k(60, { ty: -15 }), k(80), k(100)], 1.2, "ease"),
  pulse: P([k(0), k(50, { scale: 1.08 }), k(100)], 1.4, "ease-in-out"),
  heartbeat: P([k(0), k(14, { scale: 1.2 }), k(28), k(42, { scale: 1.2 }), k(70)], 1.3, "ease-in-out"),
  shake: P([k(0), k(15, { tx: -10 }), k(30, { tx: 10 }), k(45, { tx: -10 }), k(60, { tx: 10 }), k(75, { tx: -5 }), k(100)], 0.6, "ease"),
  wobble: P([k(0), k(15, { tx: -25, rotate: -5 }), k(30, { tx: 20, rotate: 3 }), k(45, { tx: -15, rotate: -3 }), k(60, { tx: 10, rotate: 2 }), k(75, { tx: -5, rotate: -1 }), k(100)], 1, "ease"),
  spin: P([k(0), k(100, { rotate: 360 })], 1.2, "linear"),
  swing: P([k(0), k(20, { rotate: 15 }), k(40, { rotate: -10 }), k(60, { rotate: 5 }), k(80, { rotate: -5 }), k(100)], 1, "ease-in-out"),
  float: P([k(0), k(100, { ty: -16 })], 1.6, "ease-in-out", "infinite", "alternate"),
  jello: P([k(0), k(22, { skew: -12 }), k(33, { skew: 6 }), k(44, { skew: -3 }), k(55, { skew: 1.5 }), k(100)], 1, "ease"),
  blink: P([k(0), k(50, { opacity: 0 }), k(100)], 1, "steps(1, end)"),
};

const EASES = ["ease", "ease-in", "ease-out", "ease-in-out", "linear", "steps(4, end)", "cubic-bezier(0.34, 1.56, 0.64, 1)", "cubic-bezier(0.16, 1, 0.3, 1)", "custom"];

function transform(f: K) {
  const parts: string[] = [];
  if (f.tx || f.ty) parts.push(`translate(${f.tx}px, ${f.ty}px)`);
  if (f.scale !== 1) parts.push(`scale(${f.scale})`);
  if (f.rotate) parts.push(`rotate(${f.rotate}deg)`);
  if (f.skew) parts.push(`skewX(${f.skew}deg)`);
  return parts.join(" ") || "none";
}

function frameCss(f: K, ind = "    ") {
  const lines = [`transform: ${transform(f)};`, `opacity: ${f.opacity};`];
  for (const l of f.extra.split(/;|\n/)) if (l.trim()) lines.push(l.trim() + ";");
  return lines.map((l) => ind + l).join("\n");
}

export default function CssAnimationGenerator({ t, c }: ToolProps) {
  const [preset, setPreset] = useState("bounce");
  const [frames, setFrames] = useState<K[]>(PRESETS.bounce.frames);
  const [sel, setSel] = useState(0);
  const [name, setName] = useState("bounce");
  const [dur, setDur] = useState(1.2);
  const [delay, setDelay] = useState(0);
  const [ease, setEase] = useState("ease");
  const [custom, setCustom] = useState("cubic-bezier(0.25, 0.1, 0.25, 1)");
  const [count, setCount] = useState("infinite");
  const [infinite, setInfinite] = useState(true);
  const [dir, setDir] = useState("normal");
  const [fill, setFill] = useState("both");
  const [playing, setPlaying] = useState(true);
  const [run, setRun] = useState(0);

  const sorted = useMemo(() => [...frames].sort((a, b) => a.at - b.at), [frames]);
  const cur = frames[Math.min(sel, frames.length - 1)];
  const timing = ease === "custom" ? custom : ease;
  const iter = infinite ? "infinite" : count || "1";
  const safeName = name.trim().replace(/[^a-zA-Z0-9_-]/g, "-") || "my-animation";
  const keyframes = `@keyframes ${safeName} {\n${sorted.map((f) => `  ${f.at}% {\n${frameCss(f)}\n  }`).join("\n")}\n}`;
  const shorthand = `${safeName} ${dur}s ${timing} ${delay}s ${iter} ${dir} ${fill}`;
  const css = `${keyframes}\n\n.${safeName} {\n  animation: ${shorthand};\n}`;
  const previewCss = `@keyframes cag-${run} {\n${sorted.map((f) => `  ${f.at}% {\n${frameCss(f)}\n  }`).join("\n")}\n}`;

  function load(p: string) {
    const v = PRESETS[p];
    setPreset(p);
    setFrames(v.frames);
    setSel(0);
    setName(p.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()));
    setDur(v.dur);
    if (EASES.includes(v.ease)) setEase(v.ease);
    else (setEase("custom"), setCustom(v.ease));
    setInfinite(v.count === "infinite");
    setCount(v.count === "infinite" ? "1" : v.count);
    setDir(v.dir);
    setRun((n) => n + 1);
  }
  const upd = (p: Partial<K>) => setFrames(frames.map((f, i) => (i === sel ? { ...f, ...p } : f)));
  function add() {
    const used = new Set(frames.map((f) => f.at));
    let at = 50;
    for (const cand of [50, 25, 75, 10, 90, 40, 60, 30, 70]) if (!used.has(cand)) { at = cand; break; }
    setFrames([...frames, { ...cur, at }]);
    setSel(frames.length);
  }

  return (
    <div className="space-y-4">
      <style>{previewCss}</style>
      <Panel>
        <Chips label={t.presets} items={Object.keys(PRESETS).map((p) => ({ v: p, name: t[p] ?? p }))} onPick={load} active={preset} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-4">
          <div className="relative flex min-h-72 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-10">
            <div
              key={run}
              className="grid h-24 w-24 place-items-center rounded-2xl bg-brand-primary text-sm font-semibold text-brand-on-primary shadow-elevated"
              style={{ animation: `cag-${run} ${dur}s ${timing} ${delay}s ${iter} ${dir} ${fill}`, animationPlayState: playing ? "running" : "paused" }}
            >
              {safeName.slice(0, 10)}
            </div>
            <div className="absolute bottom-3 end-3 flex gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setPlaying(!playing)}>
                {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                {playing ? t.pause : t.play}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => (setRun((n) => n + 1), setPlaying(true))}>
                {t.replay}
              </Button>
            </div>
          </div>
          <Panel className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-text-primary">{t.timeline}</span>
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={add}>
                <Plus size={14} aria-hidden="true" />
                {t.addKeyframe}
              </Button>
            </div>
            <div dir="ltr" className="relative mx-3 h-10">
              <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-border" />
              {frames.map((f, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSel(i)}
                  aria-label={`${t.keyframe} ${f.at}%`}
                  aria-pressed={i === sel}
                  className={`absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-sm border-2 focus-visible:shadow-focus focus-visible:outline-none ${i === sel ? "border-brand-primary bg-brand-primary" : "border-text-tertiary bg-surface-card hover:border-brand-primary"}`}
                  style={{ left: `${f.at}%` }}
                />
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {frames.map((f, i) => (
                <button key={i} type="button" onClick={() => setSel(i)} className={`rounded-md border px-2 py-0.5 font-mono text-xs ${i === sel ? "border-brand-primary text-brand-primary" : "border-border text-text-secondary"}`}>
                  {f.at}%
                </button>
              ))}
            </div>
          </Panel>
        </div>
        <Panel className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-end gap-2">
            <NumberField label={t.offset} value={cur.at} min={0} max={100} suffix="%" onChange={(v) => v !== null && upd({ at: Math.min(100, Math.max(0, Math.round(v))) })} className="flex-1" />
            <Button variant="danger" size="md" className="gap-1.5" disabled={frames.length <= 2} onClick={() => (setFrames(frames.filter((_, i) => i !== sel)), setSel(0))}>
              <Trash2 size={15} aria-hidden="true" />
              {c.remove}
            </Button>
          </div>
          <Sl label={t.translateX} v={cur.tx} set={(tx) => upd({ tx })} min={-200} max={200} unit="px" />
          <Sl label={t.translateY} v={cur.ty} set={(ty) => upd({ ty })} min={-200} max={200} unit="px" />
          <Sl label={t.scale} v={cur.scale} set={(scale) => upd({ scale })} min={0} max={3} step={0.01} />
          <Sl label={t.rotate} v={cur.rotate} set={(rotate) => upd({ rotate })} min={-360} max={360} unit="deg" />
          <Sl label={t.skew} v={cur.skew} set={(skew) => upd({ skew })} min={-45} max={45} unit="deg" />
          <Sl label={t.opacity} v={cur.opacity} set={(opacity) => upd({ opacity })} min={0} max={1} step={0.01} />
          <Field label={t.extra} hint={t.extraHint}>
            <textarea className="code-field min-h-20" dir="ltr" rows={3} value={cur.extra} placeholder="background-color: #f97316" onChange={(e) => upd({ extra: e.target.value })} aria-label={t.extra} spellCheck={false} />
          </Field>
        </Panel>
      </div>
      <Controls>
        <Field label={t.name} className="w-44">
          <input className="field font-mono" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} aria-label={t.name} />
        </Field>
        <NumberField label={t.duration} value={dur} min={0.05} step={0.1} suffix="s" onChange={(v) => v !== null && setDur(v)} className="w-32" />
        <NumberField label={t.delay} value={delay} step={0.1} suffix="s" onChange={(v) => v !== null && setDelay(v)} className="w-32" />
        <Select label={t.timing} value={ease} onChange={setEase} options={EASES.map((e) => ({ value: e, label: e === "custom" ? t.custom : e }))} containerClassName="w-64" />
        {ease === "custom" && (
          <Field label={t.custom} className="w-72">
            <input className="field font-mono" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label={t.custom} />
          </Field>
        )}
        <div className="flex items-end gap-2">
          <Check label={t.infinite} v={infinite} set={setInfinite} />
          {!infinite && <NumberField label={t.iterations} value={Number(count) || 1} min={1} step={1} onChange={(v) => setCount(String(v ?? 1))} className="w-28" />}
        </div>
        <Select label={t.direction} value={dir} onChange={setDir} options={["normal", "reverse", "alternate", "alternate-reverse"].map((v) => ({ value: v, label: v }))} containerClassName="w-48" />
        <Select label={t.fillMode} value={fill} onChange={setFill} options={["none", "forwards", "backwards", "both"].map((v) => ({ value: v, label: v }))} containerClassName="w-40" />
      </Controls>
      <CodeOut c={c} label="CSS" code={css} filename={`${safeName}.css`} />
    </div>
  );
}
