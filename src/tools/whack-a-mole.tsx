"use client";
import { useRef, useState } from "react";
import { Controls, Check, Segmented, fmt, type ToolProps } from "./kit";
import { GameBar, Help, rand, randInt, useBest, useKeys, useLoop, useStatus } from "./_arcade-sc/shell";
import { cn } from "@/lib/utils";

type Hole = { kind: "mole" | "bomb" | null; until: number; hit: number };
const KEYS = ["7", "8", "9", "4", "5", "6", "1", "2", "3"]; // numpad layout
const KEYS_ALT = ["q", "w", "e", "a", "s", "d", "z", "x", "c"];
// Mole colours are game data, not UI chrome.
const MOLE = { fur: "#a16207", eye: "#111" } as const;

export default function WhackAMole({ t }: ToolProps) {
  const [status, setStatus, st] = useStatus();
  const [secs, setSecs] = useState("30");
  const [bombs, setBombs] = useState(true);
  const [holes, setHoles] = useState<Hole[]>(() => Array.from({ length: 9 }, () => ({ kind: null, until: 0, hit: 0 })));
  const [hud, setHud] = useState({ score: 0, hits: 0, misses: 0, left: 30 });
  const [best, submit] = useBest(`whack-a-mole-${secs}`);
  const clock = useRef(0);
  const nextSpawn = useRef(0);
  const h = useRef(holes);
  const stats = useRef({ score: 0, hits: 0, misses: 0, streak: 0 });

  const commit = () => setHoles(h.current.map((x) => ({ ...x })));
  const start = () => {
    clock.current = 0;
    nextSpawn.current = 0.5;
    stats.current = { score: 0, hits: 0, misses: 0, streak: 0 };
    h.current = Array.from({ length: 9 }, () => ({ kind: null, until: 0, hit: 0 }));
    commit();
    setHud({ score: 0, hits: 0, misses: 0, left: Number(secs) });
    setStatus("playing");
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");

  const whack = (i: number) => {
    if (st.current !== "playing") return;
    const hole = h.current[i];
    const s = stats.current;
    if (hole.kind === "mole" && !hole.hit) {
      s.streak++;
      s.hits++;
      s.score += 10 + Math.min(10, s.streak - 1) * 2;
      hole.hit = clock.current;
      hole.until = clock.current + 0.25;
    } else if (hole.kind === "bomb" && !hole.hit) {
      s.streak = 0;
      s.score = Math.max(0, s.score - 25);
      hole.hit = clock.current;
      hole.until = clock.current + 0.35;
    } else {
      s.streak = 0;
      s.misses++;
    }
    commit();
    setHud((x) => ({ ...x, score: s.score, hits: s.hits, misses: s.misses }));
  };

  useKeys((k, down) => {
    if (!down) return;
    const i = KEYS.indexOf(k) >= 0 ? KEYS.indexOf(k) : KEYS_ALT.indexOf(k);
    if (i >= 0) return whack(i);
    if ((k === " " || k === "Enter") && (st.current === "ready" || st.current === "over")) start();
    else if ((k === "p" || k === "Escape" || k === " ") && (st.current === "playing" || st.current === "paused")) pause();
  }, status === "playing");

  useLoop((dt) => {
    if (st.current !== "playing") return;
    clock.current += dt;
    const total = Number(secs);
    const now = clock.current;
    const progress = now / total;
    let dirty = false;
    h.current.forEach((x) => {
      if (x.kind && now >= x.until) {
        if (x.kind === "mole" && !x.hit) stats.current.streak = 0;
        x.kind = null;
        x.hit = 0;
        dirty = true;
      }
    });
    if (now >= nextSpawn.current) {
      const free = h.current.map((x, i) => (x.kind ? -1 : i)).filter((i) => i >= 0);
      if (free.length) {
        const i = free[randInt(free.length)];
        const stay = Math.max(0.55, 1.3 - progress * 0.7) * (0.8 + rand() * 0.4);
        h.current[i] = { kind: bombs && rand() < 0.15 ? "bomb" : "mole", until: now + stay, hit: 0 };
        dirty = true;
      }
      nextSpawn.current = now + Math.max(0.28, 0.85 - progress * 0.5) * (0.7 + rand() * 0.6);
    }
    if (dirty) commit();
    const left = Math.max(0, Math.ceil(total - now));
    setHud((x) => (x.left === left ? x : { ...x, left }));
    if (now >= total) {
      submit(stats.current.score);
      h.current.forEach((x) => (x.kind = null));
      commit();
      setStatus("over");
    }
  });

  const acc = hud.hits + hud.misses ? Math.round((hud.hits / (hud.hits + hud.misses)) * 100) : 0;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.roundLength} showLabel value={secs} onChange={(v) => (setSecs(v), setStatus("ready"))} options={["30", "60", "90"].map((v) => ({ value: v, label: fmt(t.seconds, { n: v }) }))} />
        <Check label={t.bombs} v={bombs} set={setBombs} />
      </Controls>
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: hud.score }, { label: t.timeLeft, value: `${hud.left}s` }, { label: t.best, value: best }]} />
      <div className="relative mx-auto w-full max-w-md">
        <div className="grid grid-cols-3 gap-3 rounded-2xl border border-border bg-surface-section p-3 shadow-card" dir="ltr">
          {holes.map((x, i) => (
            <button
              key={i}
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                whack(i);
              }}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), e.stopPropagation(), whack(i))}
              aria-label={fmt(t.holeLabel, { n: i + 1, state: x.kind === "mole" ? t.mole : x.kind === "bomb" ? t.bomb : t.empty })}
              className="relative aspect-square touch-none select-none overflow-hidden rounded-full border-2 border-border bg-surface-card outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              <span className="absolute inset-x-[18%] bottom-[12%] h-[22%] rounded-[50%] bg-text-primary/15" />
              <span
                className={cn(
                  "absolute inset-x-[22%] bottom-[16%] flex h-[62%] items-start justify-center rounded-t-full pt-[14%] transition-transform duration-150 ease-out",
                  x.kind === "bomb" && "bg-text-primary",
                  x.kind ? "translate-y-0" : "translate-y-[110%]",
                  x.hit && "scale-90 opacity-60",
                )}
                style={x.kind === "bomb" ? undefined : { backgroundColor: MOLE.fur }}
              >
                {x.kind === "mole" && (
                  <span className="flex gap-[18%]" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: MOLE.eye }} />
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: MOLE.eye }} />
                  </span>
                )}
                {x.kind === "bomb" && <span className="mt-[10%] h-3 w-3 rounded-full bg-semantic-error" aria-hidden="true" />}
              </span>
              <span className="absolute start-2 top-1 text-xs text-text-tertiary">{KEYS[i]}</span>
            </button>
          ))}
        </div>
        {status !== "playing" && (
          <button type="button" onClick={status === "paused" ? pause : start} className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-2xl bg-surface-card/85 p-4 text-center outline-none focus-visible:ring-2 focus-visible:ring-brand-primary">
            <span className="text-2xl font-bold text-text-primary">{status === "over" ? t.timeUp : status === "paused" ? t.paused : t.title}</span>
            <span className="text-sm text-text-secondary">{status === "over" ? fmt(t.result, { score: hud.score, hits: hud.hits, acc }) : status === "paused" ? t.pressResume : t.pressStart}</span>
          </button>
        )}
      </div>
      <p className="text-center text-sm text-text-secondary">{fmt(t.accuracyLine, { hits: hud.hits, misses: hud.misses, acc })}</p>
      <Help>{t.help}</Help>
    </div>
  );
}
