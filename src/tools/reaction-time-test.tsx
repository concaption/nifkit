"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CopyButton, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { between } from "./_random/rng";
import { fasterThan, mean, median, stdev } from "./_media-device/stats";

type Phase = "idle" | "wait" | "go" | "early" | "shown" | "done";
const KEY = "nifkit.reaction-time.best";

export default function ReactionTimeTest({ t, c }: ToolProps) {
  const [rounds, setRounds] = useState<"5" | "10">("5");
  const [phase, setPhase] = useState<Phase>("idle");
  const [times, setTimes] = useState<number[]>([]);
  const [last, setLast] = useState<number | null>(null);
  const [early, setEarly] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const goAt = useRef(0);
  const timer = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const total = +rounds;

  useEffect(() => {
    try {
      const v = Number(localStorage.getItem(KEY));
      if (v > 0) setBest(v);
    } catch {}
    return () => clearTimeout(timer.current);
  }, []);

  const arm = () => {
    clearTimeout(timer.current);
    setPhase("wait");
    // Random 1.5 to 4.5 s wait, so the moment cannot be guessed.
    timer.current = window.setTimeout(() => {
      goAt.current = performance.now();
      setPhase("go");
    }, between(1500, 4500));
  };

  const hit = (stamp: number) => {
    if (phase === "idle" || phase === "shown" || phase === "early") return arm();
    if (phase === "done") {
      setTimes([]);
      setEarly(0);
      setLast(null);
      return arm();
    }
    if (phase === "wait") {
      clearTimeout(timer.current);
      setEarly((n) => n + 1);
      return setPhase("early");
    }
    if (phase === "go") {
      const ms = Math.max(0, Math.round(stamp - goAt.current));
      const next = [...times, ms];
      setTimes(next);
      setLast(ms);
      if (next.length >= total) {
        setPhase("done");
        const avg = Math.round(mean(next));
        if (!best || avg < best) {
          setBest(avg);
          try {
            localStorage.setItem(KEY, String(avg));
          } catch {}
        }
      } else setPhase("shown");
    }
  };

  // Event timestamps are taken from the input event itself, which is closer to the real press than reading the clock later.
  const onPointer = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    hit(e.timeStamp);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.repeat || (e.key !== " " && e.key !== "Enter")) return;
    e.preventDefault();
    hit(e.timeStamp);
  };

  const avg = Math.round(mean(times));
  const fastest = times.length ? Math.min(...times) : 0;
  const face: Record<Phase, { cls: string; big: string; small: string }> = {
    idle: { cls: "bg-brand-primary text-brand-on-primary", big: t.startBig, small: t.startSmall },
    wait: { cls: "bg-semantic-error text-white", big: t.waitBig, small: t.waitSmall },
    go: { cls: "bg-semantic-success text-white", big: t.goBig, small: "" },
    early: { cls: "bg-semantic-warning text-white", big: t.earlyBig, small: t.again },
    shown: { cls: "bg-brand-primary text-brand-on-primary", big: `${last} ms`, small: fmt(t.progress, { n: times.length, total }) + " · " + t.again },
    done: { cls: "bg-brand-primary text-brand-on-primary", big: fmt(t.avgBig, { ms: avg }), small: t.restart },
  };
  const f = face[phase];
  const summary = times.length ? fmt(t.summary, { avg, best: fastest, n: times.length, list: times.join(", ") }) : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          showLabel
          label={t.rounds}
          value={rounds}
          onChange={(v) => {
            clearTimeout(timer.current);
            setRounds(v);
            setTimes([]);
            setLast(null);
            setEarly(0);
            setPhase("idle");
          }}
          options={[
            { value: "5", label: "5" },
            { value: "10", label: "10" },
          ]}
        />
        {best != null && <span className="text-sm text-text-secondary">{fmt(t.personalBest, { ms: best })}</span>}
      </div>
      <div
        ref={box}
        role="button"
        tabIndex={0}
        aria-label={t.area}
        onPointerDown={onPointer}
        onKeyDown={onKey}
        className={cn("grid min-h-72 cursor-pointer touch-manipulation select-none place-items-center rounded-2xl p-6 text-center focus-visible:shadow-focus focus-visible:outline-none sm:min-h-80", f.cls)}
      >
        <div aria-live="assertive">
          <p className="text-3xl font-bold sm:text-5xl" dir="auto">
            {f.big}
          </p>
          {f.small && <p className="mt-3 text-sm opacity-90 sm:text-base">{f.small}</p>}
        </div>
      </div>
      {times.length > 0 && (
        <>
          <Stats>
            <Stat label={t.average} value={`${avg} ms`} hint={phase === "done" ? fmt(t.faster, { p: fasterThan(avg) }) : undefined} />
            <Stat label={t.fastest} value={`${fastest} ms`} />
            <Stat label={t.median} value={`${Math.round(median(times))} ms`} />
            <Stat label={t.spread} value={times.length > 1 ? `± ${Math.round(stdev(times))} ms` : "-"} hint={early ? fmt(t.earlyCount, { n: early }) : undefined} />
          </Stats>
          <Panel className="space-y-3">
            <div className="flex items-end gap-1.5" style={{ height: 96 }} aria-hidden="true">
              {times.map((ms, i) => (
                <div key={i} className="flex flex-1 flex-col items-center justify-end gap-1">
                  <div className={cn("w-full rounded-t", ms === fastest ? "bg-semantic-success" : "bg-brand-primary/70")} style={{ height: `${Math.max(6, Math.min(80, (ms / Math.max(...times)) * 80))}px` }} />
                  <span className="text-[11px] text-text-tertiary tabular-nums">{ms}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-text-tertiary">{t.scale}</p>
              <CopyButton text={summary} c={c} />
            </div>
          </Panel>
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
