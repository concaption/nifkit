"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Play, Shuffle, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, Field, Panel, Presets, Segmented, fmt, usePresets, useUrlState, type ToolProps } from "./kit";
import { rand, shuffle, weightedIndex } from "./_random/rng";

type Entry = { label: string; weight: number };

const PALETTES: Record<string, string[]> = {
  bright: ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899", "#14b8a6", "#f97316"],
  pastel: ["#fecaca", "#fde68a", "#bbf7d0", "#bfdbfe", "#ddd6fe", "#fbcfe8", "#99f6e4", "#fed7aa"],
  ocean: ["#0c4a6e", "#0369a1", "#0ea5e9", "#38bdf8", "#7dd3fc", "#0284c7", "#075985", "#bae6fd"],
  mono: ["#18181b", "#3f3f46", "#52525b", "#71717a", "#a1a1aa", "#27272a", "#d4d4d8", "#e4e4e7"],
};

/** "Pizza", "Pizza *3", "Pizza x3" or "Pizza, 3" give an entry and its weight. */
function parse(text: string): Entry[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^(.*?)\s*(?:[*x×]\s*|,\s*)(\d+(?:\.\d+)?)$/.exec(l);
      return m && m[1] ? { label: m[1], weight: Math.max(0, Number(m[2])) } : { label: l, weight: 1 };
    })
    .filter((e) => e.weight > 0);
}

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

const TAU = Math.PI * 2;
const SAMPLE = "Pizza\nSushi\nTacos\nBurgers\nPasta\nSalad";
const KEY = "nifkit:wheel";

/** Text without the first line whose entry is `label`. */
function withoutEntry(text: string, label: string) {
  const lines = text.split(/\r?\n/);
  const idx = lines.findIndex((l) => parse(l)[0]?.label === label);
  return idx < 0 ? text : lines.filter((_, i) => i !== idx).join("\n");
}
const ease = (x: number) => 1 - Math.pow(1 - x, 4);

export default function SpinTheWheel({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [palette, setPalette] = useState("bright");
  const [removeWinner, setRemoveWinner] = useState(false);
  const [showWeights, setShowWeights] = useState(true);
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const cv = useRef<HTMLCanvasElement>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // The last wheel (entries and options) comes back on the next visit; a ?w= link wins over it.
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (typeof d.text === "string" && !new URLSearchParams(location.search).has("w")) setText(d.text);
      if (d.palette in PALETTES) setPalette(d.palette);
      if (typeof d.removeWinner === "boolean") setRemoveWinner(d.removeWinner);
      if (typeof d.showWeights === "boolean") setShowWeights(d.showWeights);
    } catch {}
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({ text, palette, removeWinner, showWeights }));
    } catch {}
  }, [text, palette, removeWinner, showWeights]);
  // Shareable wheel: ?w= holds the entries (one per line), so the page link reopens this wheel.
  useUrlState({ w: { value: text.trim(), set: setText, default: SAMPLE, maxLen: 3000 } });
  // Ready-made wheels: one click fills the entries.
  const presets = usePresets(
    [
      { id: "yes-no", label: t.pYesNo ?? "Yes or no", hint: t.pYesNoHint, values: { text: t.pYesNoList ?? "Yes\nNo" } },
      { id: "1-10", label: "1-10", hint: t.pNumbersHint, values: { text: "1\n2\n3\n4\n5\n6\n7\n8\n9\n10" } },
      { id: "food", label: t.pFood ?? "What to eat", hint: t.pFoodHint, values: { text: SAMPLE } },
      { id: "truth-or-dare", label: t.pTruthDare ?? "Truth or dare", hint: t.pTruthDareHint, values: { text: t.pTruthDareList ?? "Truth\nDare" } },
      { id: "days", label: t.pDays ?? "Day of the week", hint: t.pDaysHint, values: { text: t.pDaysList ?? "Monday\nTuesday\nWednesday\nThursday\nFriday\nSaturday\nSunday" } },
    ],
    { text: [text, setText] },
  );

  const entries = useMemo(() => parse(text), [text]);
  const total = entries.reduce((s, e) => s + e.weight, 0);
  const colors = PALETTES[palette];

  // Draw the wheel. Angle 0 puts the first slice's start at the pointer (top).
  useEffect(() => {
    const el = cv.current;
    if (!el) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = el.clientWidth || 420;
    el.width = size * dpr;
    el.height = size * dpr;
    const x = el.getContext("2d")!;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const r = size / 2 - 6;
    const cx = size / 2;
    x.clearRect(0, 0, size, size);
    if (!entries.length) {
      x.beginPath();
      x.arc(cx, cx, r, 0, TAU);
      x.fillStyle = "#e4e4e7";
      x.fill();
      return;
    }
    let a = -Math.PI / 2 + angle;
    entries.forEach((e, i) => {
      const span = (e.weight / total) * TAU;
      // Avoid two neighbouring slices (first and last) sharing a colour.
      let col = colors[i % colors.length];
      if (i === entries.length - 1 && i % colors.length === 0 && i > 0) col = colors[1];
      x.beginPath();
      x.moveTo(cx, cx);
      x.arc(cx, cx, r, a, a + span);
      x.closePath();
      x.fillStyle = col;
      x.fill();
      x.strokeStyle = "rgba(255,255,255,0.85)";
      x.lineWidth = entries.length > 40 ? 0.5 : 2;
      x.stroke();
      // Label along the slice's middle radius.
      x.save();
      x.translate(cx, cx);
      x.rotate(a + span / 2);
      const fs = Math.max(9, Math.min(22, r * span * 0.42, r / 9));
      x.font = `600 ${fs}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
      x.fillStyle = lum(col) > 0.6 ? "#111827" : "#ffffff";
      x.textAlign = "end";
      x.textBaseline = "middle";
      let s = e.label + (showWeights && e.weight !== 1 ? ` ×${e.weight}` : "");
      const max = r - 34;
      while (s.length > 1 && x.measureText(s).width > max) s = s.slice(0, -2) + "…";
      if (span * r > fs * 0.9) x.fillText(s, r - 14, 0);
      x.restore();
      a += span;
    });
    // Hub.
    x.beginPath();
    x.arc(cx, cx, Math.max(14, r * 0.09), 0, TAU);
    x.fillStyle = "#ffffff";
    x.fill();
    x.lineWidth = 3;
    x.strokeStyle = "#18181b";
    x.stroke();
    // Rim.
    x.beginPath();
    x.arc(cx, cx, r, 0, TAU);
    x.lineWidth = 4;
    x.strokeStyle = "#18181b";
    x.stroke();
  }, [entries, total, angle, colors, showWeights]);

  const spin = () => {
    if (spinning || !entries.length) return;
    setWinner(null);
    // The winner is decided first (crypto RNG, weighted), then the wheel is animated to land on it.
    const wi = weightedIndex(entries.map((e) => e.weight));
    const before = entries.slice(0, wi).reduce((s, e) => s + e.weight, 0);
    const start = (before / total) * TAU;
    const span = (entries[wi].weight / total) * TAU;
    const inside = start + span * (0.1 + 0.8 * rand());
    // Pointer at the top: the wheel must rotate so that `inside` sits at angle 0.
    const from = angle % TAU;
    const baseTarget = (TAU - inside) % TAU;
    const turns = 5 + Math.floor(rand() * 3);
    const to = from + turns * TAU + ((baseTarget - from + TAU) % TAU);
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const dur = reduce ? 1 : 4200 + rand() * 1200;
    const t0 = performance.now();
    setSpinning(true);
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      setAngle(from + (to - from) * ease(p));
      if (p < 1) raf.current = requestAnimationFrame(step);
      else {
        setSpinning(false);
        const w = entries[wi].label;
        setWinner(w);
        setHistory((h) => [w, ...h].slice(0, 100));
        if (removeWinner) setText((cur) => withoutEntry(cur, w));
      }
    };
    raf.current = requestAnimationFrame(step);
  };

  const spinRef = useRef(spin);
  spinRef.current = spin;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== " " || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, button, a, [role=button], [contenteditable=true], [role=listbox], [role=option]")) return;
      e.preventDefault();
      spinRef.current();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const controls = (
      <Controls>
        <Field label={t.colors}>
          <Segmented size="field"
            value={palette}
            onChange={setPalette}
            label={t.colors}
            options={[
              { value: "bright", label: t.bright },
              { value: "pastel", label: t.pastel },
              { value: "ocean", label: t.ocean },
              { value: "mono", label: t.mono },
            ]}
          />
        </Field>
        <Check label={t.removeWinner} v={removeWinner} set={setRemoveWinner} />
        <Check label={t.showWeights} v={showWeights} set={setShowWeights} />
      </Controls>
  );

  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel className="flex flex-col items-center gap-4">
          <div className="relative w-full max-w-[480px]">
            <canvas
              ref={cv}
              className="block aspect-square w-full cursor-pointer select-none"
              onClick={spin}
              role="img"
              aria-label={winner ? fmt(t.result, { name: winner }) : t.wheel}
            />
            {/* Pointer */}
            <svg className="pointer-events-none absolute start-1/2 top-0 -translate-x-1/2 -translate-y-1 rtl:translate-x-1/2" width="34" height="40" viewBox="0 0 34 40" aria-hidden="true">
              <path d="M17 38 L3 6 Q17 -2 31 6 Z" fill="#18181b" stroke="#ffffff" strokeWidth="2.5" strokeLinejoin="round" />
            </svg>
          </div>
          <Button variant="primary" size="lg" className="gap-2" onClick={spin} disabled={spinning || !entries.length}>
            <Play size={18} aria-hidden="true" />
            {spinning ? t.spinning : t.spin}
          </Button>
          <div className="text-center" aria-live="polite">
            {winner ? (
              <>
                <p className="text-xs uppercase tracking-wide text-text-tertiary">{t.winner}</p>
                <p className="text-3xl font-semibold text-text-primary" dir="auto">
                  {winner}
                </p>
                {!removeWinner && parse(text).some((e) => e.label === winner) && (
                  <Button size="sm" variant="ghost" className="mt-2 gap-1.5" disabled={spinning} onClick={() => setText((cur) => withoutEntry(cur, winner))}>
                    <Trash2 size={14} aria-hidden="true" />
                    {fmt(t.removeOne, { name: winner })}
                  </Button>
                )}
              </>
            ) : (
              <p className="text-xs text-text-tertiary">{t.spaceHint}</p>
            )}
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel>
            <Presets ctl={presets} c={c} className="mb-3" />
            <Field label={fmt(t.entries, { n: entries.length })} hint={t.entriesHint}>
              <textarea className="field min-h-64 resize-y" dir="auto" value={text} onChange={(e) => setText(e.target.value)} disabled={spinning} aria-label={fmt(t.entries, { n: entries.length })} />
            </Field>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" disabled={spinning || entries.length < 2} onClick={() => setText(shuffle(text.split(/\r?\n/).filter((l) => l.trim())).join("\n"))}>
                <Shuffle size={14} aria-hidden="true" />
                {t.shuffle}
              </Button>
              <Button size="sm" variant="ghost" className="gap-1.5" disabled={spinning || !text} onClick={() => setText("")}>
                <Trash2 size={14} aria-hidden="true" />
                {c.clear}
              </Button>
            </div>
          </Panel>
          {history.length > 0 && (
            <Panel className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-text-primary">{fmt(t.history, { n: history.length })}</p>
                <div className="flex gap-2">
                  <CopyButton text={history.join("\n")} c={c} />
                  <Button size="sm" variant="ghost" onClick={() => setHistory([])}>
                    {c.clear}
                  </Button>
                </div>
              </div>
              <ol className="max-h-56 space-y-1 overflow-auto text-sm">
                {history.map((h, i) => (
                  <li key={i} className="flex gap-2 text-text-secondary">
                    <span className="w-6 shrink-0 text-end font-mono text-xs text-text-tertiary">{history.length - i}</span>
                    <span className="min-w-0 truncate text-text-primary" dir="auto">
                      {h}
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
          )}
        </div>
      </div>
      {controls}
      <p className="text-xs text-text-tertiary">{t.fair}</p>
    </div>
  );
}
