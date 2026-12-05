"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { CopyButton, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { cps } from "./_media-device/stats";

type Dur = "1" | "5" | "10" | "30" | "60";
type Phase = "ready" | "run" | "done";
const KEY = "nifkit.click-speed.best";

export default function ClickSpeedTest({ t, c }: ToolProps) {
  const [dur, setDur] = useState<Dur>("5");
  const [phase, setPhase] = useState<Phase>("ready");
  const [clicks, setClicks] = useState(0);
  const [left, setLeft] = useState(5000);
  const [perSec, setPerSec] = useState<number[]>([]);
  const [best, setBest] = useState<Record<string, number>>({});
  const [ripple, setRipple] = useState<{ x: number; y: number; k: number }[]>([]);
  const start = useRef(0);
  const stamps = useRef<number[]>([]);
  const raf = useRef(0);
  const ms = +dur * 1000;

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (v && typeof v === "object") setBest(v);
    } catch {}
    return () => cancelAnimationFrame(raf.current);
  }, []);

  const reset = (d: Dur = dur) => {
    cancelAnimationFrame(raf.current);
    setPhase("ready");
    setClicks(0);
    setLeft(+d * 1000);
    setPerSec([]);
    stamps.current = [];
  };

  const finish = () => {
    setPhase("done");
    const n = stamps.current.length;
    const buckets = Array.from({ length: +dur }, (_, i) => stamps.current.filter((s) => s >= i * 1000 && s < (i + 1) * 1000).length);
    setPerSec(buckets);
    const score = cps(n, ms);
    if (score > (best[dur] ?? 0)) {
      const nb = { ...best, [dur]: Math.round(score * 100) / 100 };
      setBest(nb);
      try {
        localStorage.setItem(KEY, JSON.stringify(nb));
      } catch {}
    }
  };

  const tick = () => {
    const el = performance.now() - start.current;
    if (el >= ms) {
      setLeft(0);
      finish();
      return;
    }
    setLeft(ms - el);
    raf.current = requestAnimationFrame(tick);
  };

  const press = (stamp: number, x?: number, y?: number) => {
    if (phase === "done") return;
    if (phase === "ready") {
      start.current = stamp;
      setPhase("run");
      raf.current = requestAnimationFrame(tick);
    } else if (stamp - start.current >= ms) return;
    stamps.current.push(stamp - start.current);
    setClicks(stamps.current.length);
    if (x != null && y != null) setRipple((r) => [...r.slice(-6), { x, y, k: stamps.current.length }]);
  };

  const onPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const r = e.currentTarget.getBoundingClientRect();
    press(e.timeStamp, e.clientX - r.left, e.clientY - r.top);
  };
  const onKey = (e: React.KeyboardEvent) => {
    // Held keys repeat, so only fresh presses count.
    if (e.repeat || (e.key !== " " && e.key !== "Enter")) return;
    e.preventDefault();
    press(e.timeStamp);
  };

  const elapsed = phase === "done" ? ms : ms - left;
  const live = phase === "ready" ? 0 : cps(clicks, Math.max(elapsed, 100));
  const final = cps(clicks, ms);
  const peak = perSec.length ? Math.max(...perSec) : 0;
  const rank = final >= 10 ? t.r_pro : final >= 8 ? t.r_fast : final >= 6 ? t.r_good : final >= 4 ? t.r_avg : t.r_slow;
  const summary = fmt(t.summary, { cps: final.toFixed(2), n: clicks, s: dur });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          showLabel
          label={t.duration}
          value={dur}
          onChange={(v) => {
            setDur(v);
            reset(v);
          }}
          options={(["1", "5", "10", "30", "60"] as Dur[]).map((d) => ({ value: d, label: fmt(t.seconds, { n: d }) }))}
        />
        {best[dur] != null && <span className="text-sm text-text-secondary">{fmt(t.best, { cps: best[dur].toFixed(2), s: dur })}</span>}
      </div>
      <div
        role="button"
        tabIndex={0}
        aria-label={t.area}
        aria-disabled={phase === "done"}
        onPointerDown={onPointer}
        onKeyDown={onKey}
        onContextMenu={(e) => e.preventDefault()}
        className={cn(
          "relative grid min-h-72 cursor-pointer touch-manipulation select-none place-items-center overflow-hidden rounded-2xl border-2 p-6 text-center focus-visible:shadow-focus focus-visible:outline-none sm:min-h-80",
          phase === "run" ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card",
          phase === "done" && "cursor-default",
        )}
      >
        {ripple.map((r) => (
          <span key={r.k} className="pointer-events-none absolute size-10 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-brand-primary/30" style={{ left: r.x, top: r.y }} aria-hidden="true" />
        ))}
        <div className="relative">
          {phase === "ready" && (
            <>
              <p className="text-2xl font-bold text-text-primary sm:text-4xl">{t.clickToStart}</p>
              <p className="mt-2 text-sm text-text-secondary">{fmt(t.startHint, { s: dur })}</p>
            </>
          )}
          {phase === "run" && (
            <>
              <p className="text-6xl font-bold text-brand-primary tabular-nums sm:text-7xl">{clicks}</p>
              <p className="mt-2 text-sm text-text-secondary tabular-nums">{fmt(t.timeLeft, { s: (left / 1000).toFixed(1) })}</p>
            </>
          )}
          {phase === "done" && (
            <div aria-live="polite">
              <p className="text-5xl font-bold text-text-primary tabular-nums sm:text-6xl">{final.toFixed(2)}</p>
              <p className="mt-1 text-sm text-text-secondary">{t.cpsLong}</p>
              <p className="mt-3 text-base font-medium text-text-primary">{rank}</p>
            </div>
          )}
        </div>
        {phase === "run" && <div className="absolute inset-x-0 bottom-0 h-1.5 bg-brand-primary transition-none" style={{ width: `${(left / ms) * 100}%` }} aria-hidden="true" />}
      </div>
      <Stats>
        <Stat label={t.clicks} value={clicks} />
        <Stat label={t.cps} value={(phase === "done" ? final : live).toFixed(2)} live={phase === "run"} />
        <Stat label={t.peakSec} value={phase === "done" ? peak : "-"} />
        <Stat label={t.time} value={`${(elapsed / 1000).toFixed(1)} / ${dur} s`} />
      </Stats>
      {phase === "done" && (
        <Panel className="space-y-3">
          {perSec.length > 1 && (
            <div className="flex items-end gap-1" style={{ height: 90 }} role="img" aria-label={fmt(t.chartLabel, { list: perSec.join(", ") })}>
              {perSec.map((n, i) => (
                <div key={i} className="flex-1 rounded-t bg-brand-primary/70" style={{ height: `${peak ? Math.max(3, (n / peak) * 100) : 3}%` }} title={fmt(t.secN, { i: i + 1, n })} />
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => reset()}>
              {t.tryAgain}
            </Button>
            <CopyButton text={summary} c={c} />
          </div>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
