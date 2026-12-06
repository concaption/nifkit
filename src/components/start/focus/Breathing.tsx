"use client";
// Guided breathing (Start page widget + breathing-exercise tool): box 4-4-4-4, 4-7-8, coherent 5.5, custom.
// Time comes from a start timestamp (rAF only paints), so a slow frame never shifts the rhythm. The circle
// is drawn per frame; with prefers-reduced-motion it stays still and a thin bar shows the phase instead.
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Settings2, Square } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { chime, getCtx } from "@/lib/focus/audio";
import { DEFAULT_BREATH, KEY, PATTERN_IDS, breathTone, cleanBreath, position, sizeAt, stepsOf, type BreathPhase, type BreathPrefs, type Steps } from "@/lib/focus/breathing";
import { cn } from "@/lib/utils";

type S = Record<string, string>;
const f = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const MINUTES = [1, 2, 3, 5, 10, 15, 20, 0];

function usePrefs(): [BreathPrefs, (p: Partial<BreathPrefs>) => void] {
  const [p, setP] = useState<BreathPrefs>(DEFAULT_BREATH);
  useEffect(() => {
    try {
      setP(cleanBreath(JSON.parse(localStorage.getItem(KEY) || "null")));
    } catch {}
  }, []);
  const set = (patch: Partial<BreathPrefs>) =>
    setP((cur) => {
      const next = cleanBreath({ ...cur, ...patch });
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  return [p, set];
}

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

const fmtSec = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export const stepsLabel = (s: Steps) => s.filter((x, i) => x > 0 || i === 0 || i === 2).map(fmtSec).join("-");

/** `dense`: Start page card - smaller circle box and the session length folded into the pattern line. */
export default function Breathing({ s, compact = false, dense = false, onBreak = false }: { s: S; compact?: boolean; dense?: boolean; onBreak?: boolean }) {
  const [p, set] = usePrefs();
  const reduced = useReducedMotion();
  const steps = stepsOf(p);
  const [run, setRun] = useState<{ t0: number; paused: number | null } | null>(null);
  const [view, setView] = useState<{ phase: BreathPhase; left: number; cycle: number; elapsed: number } | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const circle = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const lastPhase = useRef("");
  const total = p.minutes * 60;
  /** Resting circle scale: the dense card uses a smaller box, so the circle starts larger to stay readable. */
  const rest = dense ? 0.66 : 0.5;

  useEffect(() => {
    if (!run || run.paused != null) return;
    let raf = 0;
    const frame = () => {
      const t = (performance.now() - run.t0) / 1000;
      if (total && t >= total) {
        const pos = position(steps, total);
        setRun(null);
        setView(null);
        setDone(pos.cycle || 1);
        lastPhase.current = "";
        if (p.tones) chime("done", 0.15);
        return;
      }
      const pos = position(steps, t);
      const frac = pos.into / pos.dur;
      const size = sizeAt(pos.phase, frac);
      if (circle.current) circle.current.style.transform = `scale(${reduced ? 0.8 : rest + size * (1 - rest)})`;
      if (bar.current) bar.current.style.transform = `scaleX(${frac})`;
      const key = `${pos.cycle}:${pos.index}`;
      if (key !== lastPhase.current) {
        lastPhase.current = key;
        if (p.tones) breathTone(pos.phase, pos.dur);
      }
      setView((v) => {
        const left = Math.ceil(pos.left);
        const elapsed = Math.floor(t);
        return v && v.phase === pos.phase && v.left === left && v.cycle === pos.cycle && v.elapsed === elapsed ? v : { phase: pos.phase, left, cycle: pos.cycle, elapsed };
      });
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, reduced, p.tones, total, steps.join()]);

  const startStop = () => {
    getCtx(); // unlock audio inside the click
    setDone(null);
    if (!run) {
      lastPhase.current = "";
      setRun({ t0: performance.now(), paused: null });
    } else if (run.paused == null) setRun({ ...run, paused: performance.now() });
    else setRun({ t0: run.t0 + (performance.now() - run.paused), paused: null });
  };
  const stop = () => {
    setRun(null);
    setView(null);
    lastPhase.current = "";
    if (circle.current) circle.current.style.transform = `scale(${rest})`;
    if (bar.current) bar.current.style.transform = "scaleX(0)";
  };
  // Changing the pattern mid-session restarts it cleanly.
  useEffect(() => {
    if (run) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.pattern, p.custom.join(), p.minutes]);
  useEffect(() => stop, []);

  const phaseText = view ? s[`ph_${view.phase}`] : done != null ? s.done : s.ready;
  const remaining = total && view ? Math.max(0, total - view.elapsed) : 0;
  const size = dense ? "h-[7.5rem] w-[7.5rem]" : compact ? "h-40 w-40" : "h-56 w-56 @xl:h-64 @xl:w-64";
  const setStep = (i: number, v: number | null) => {
    const c = [...p.custom] as Steps;
    c[i] = v ?? 0;
    set({ custom: c, pattern: "custom" });
  };

  return (
    <div className={cn("@container space-y-4", compact && "space-y-3", dense && "space-y-2.5")}>
      {onBreak && !run && <p className="rounded-xl bg-semantic-success/10 px-3 py-2 text-center text-[13px] text-text-primary">{s.breakHint}</p>}
      <div className="flex justify-center">
        <Segmented value={p.pattern} onChange={(v) => set({ pattern: v })} label={s.pattern} size="sm" options={PATTERN_IDS.map((id) => ({ value: id, label: s[`p_${id}`] }))} />
      </div>
      <p className="text-center text-[12.5px] text-text-tertiary">
        <span dir="ltr">{stepsLabel(steps)}</span> · {s[`pd_${p.pattern}`]}
        {dense && total > 0 && !view && <> · {f(s.session, { n: p.minutes })}</>}
      </p>
      <div className="flex justify-center">
        <div className={cn("relative grid place-items-center", size)}>
          <div
            ref={circle}
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-brand-primary/15 ring-1 ring-brand-primary/30"
            style={{ transform: `scale(${rest})`, willChange: "transform" }}
          />
          <div className="relative text-center" role="timer" aria-live="off">
            <p className={cn("font-semibold text-text-primary", dense ? "text-[17px]" : compact ? "text-[20px]" : "text-[26px]")}>{phaseText}</p>
            {view && (
              <p className="mt-0.5 text-[28px] font-semibold tabular-nums leading-9 text-brand-primary" dir="ltr">
                {view.left}
              </p>
            )}
            {done != null && <p className="mt-1 text-[13px] text-text-secondary">{f(s.cycles, { n: done })}</p>}
          </div>
        </div>
      </div>
      {reduced && (
        <div className="mx-auto h-1 max-w-56 overflow-hidden rounded-full bg-border" aria-hidden="true">
          <div ref={bar} className="h-full ltr:origin-left rtl:origin-right bg-brand-primary" style={{ transform: "scaleX(0)" }} />
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {view ? s[`ph_${view.phase}`] : done != null ? s.done : ""}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="primary" size={compact ? "md" : "lg"} className="min-w-28 gap-2" onClick={startStop}>
          {run && run.paused == null ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {run && run.paused == null ? s.pause : run ? s.resume : s.start}
        </Button>
        {run && (
          <IconButton label={s.stop} variant="secondary" onClick={stop}>
            <Square aria-hidden="true" />
          </IconButton>
        )}
        <IconButton label={s.settings} variant="secondary" active={open} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          <Settings2 aria-hidden="true" />
        </IconButton>
      </div>
      <p className={cn("text-center text-[12.5px] text-text-tertiary", dense && !view && total > 0 && "hidden")} dir="auto">
        {total ? (view ? f(s.left, { t: `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}` }) : f(s.session, { n: p.minutes })) : s.open}
      </p>
      {open && (
        <div className="space-y-3 rounded-xl border border-border bg-surface-section p-3">
          <div className="grid grid-cols-2 gap-3 @xl:grid-cols-4">
            {(["in", "holdIn", "out", "holdOut"] as const).map((ph, i) => (
              <NumberField key={ph} label={s[`ph_${ph}`] + " (s)"} value={p.custom[i]} onChange={(v) => setStep(i, v)} min={i % 2 ? 0 : 1} max={20} step={0.5} />
            ))}
          </div>
          <div className="grid items-end gap-3 @xl:grid-cols-2">
            <Select
              size="sm"
              label={s.length}
              value={String(p.minutes)}
              onChange={(v) => set({ minutes: Number(v) })}
              options={MINUTES.map((m) => ({ value: String(m), label: m ? f(s.minutes, { n: m }) : s.open }))}
            />
            <Switch size="sm" checked={p.tones} onChange={(v) => (getCtx(), set({ tones: v }))} label={s.tones} />
          </div>
          <p className="text-[12.5px] leading-5 text-text-secondary">{s.safety}</p>
        </div>
      )}
    </div>
  );
}
