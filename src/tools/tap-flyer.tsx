"use client";
import { useRef, useState } from "react";
import { Controls, Segmented, fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, prep, rand, rr, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus } from "./_arcade-sc/shell";
import { BIRD_X, GATE_W, GROUND, H, R, TUNING, W, flap, newFlyer, update, type Flyer } from "./_arcade-sc/flyer";

type Level = keyof typeof TUNING;

export default function TapFlyer({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [level, setLevel] = useState<Level>("normal");
  const [score, setScore] = useState(0);
  const [best, submit] = useBest(`tap-flyer-${level}`);
  const f = useRef<Flyer>(newFlyer());
  const deadAt = useRef(0);

  const start = () => {
    f.current = newFlyer();
    setScore(0);
    setStatus("playing");
    flap(f.current, TUNING[level]);
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");
  const tap = () => {
    if (st.current === "playing") flap(f.current, TUNING[level]);
    else if (st.current === "paused") pause();
    else if (st.current === "ready" || (st.current === "over" && performance.now() - deadAt.current > 500)) start();
  };

  useKeys((k, down) => {
    if (!down) return;
    if (k === " " || k === "ArrowUp" || k === "w" || k === "Enter") tap();
    else if ((k === "p" || k === "Escape") && (st.current === "playing" || st.current === "paused")) pause();
  }, status === "playing");

  useLoop((dt) => {
    const fl = f.current;
    const k = TUNING[level];
    if (st.current === "playing") {
      if (update(fl, k, dt, rand)) setScore(fl.score);
      if (fl.dead) {
        submit(fl.score);
        deadAt.current = performance.now();
        setStatus("over");
      }
    } else if (st.current === "ready") {
      fl.t += dt;
      fl.y = H / 2 - 40 + Math.sin(fl.t * 3) * 8;
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.section;
    ctx.fillRect(0, 0, W, H);
    // Distant hills scroll slower than the gates.
    ctx.fillStyle = p.border;
    for (let i = -1; i < 5; i++) {
      const x = i * 120 - ((fl.dist * 0.3) % 120);
      ctx.beginPath();
      ctx.arc(x + 60, GROUND + 10, 70, Math.PI, 0);
      ctx.fill();
    }
    for (const g of fl.gates) {
      const top = g.gapY - k.gap / 2;
      const bot = g.gapY + k.gap / 2;
      ctx.fillStyle = p.success;
      rr(ctx, g.x, -10, GATE_W, top + 10, 6);
      ctx.fill();
      rr(ctx, g.x, bot, GATE_W, GROUND - bot, 6);
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(g.x - 4, top - 16, GATE_W + 8, 16);
      ctx.fillRect(g.x - 4, bot, GATE_W + 8, 16);
    }
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, GROUND, W, H - GROUND);
    ctx.fillStyle = p.border;
    ctx.fillRect(0, GROUND, W, 3);
    // The flyer: a round body tilted with its speed.
    ctx.save();
    ctx.translate(BIRD_X, fl.y);
    ctx.rotate(Math.max(-0.5, Math.min(1.1, fl.vy / 600)));
    ctx.fillStyle = p.brand;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(5, -4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath();
    ctx.arc(6.5, -4, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f59e0b";
    ctx.beginPath();
    ctx.moveTo(R - 2, 1);
    ctx.lineTo(R + 8, 4);
    ctx.lineTo(R - 2, 7);
    ctx.fill();
    ctx.restore();
    if (st.current === "playing") {
      ctx.fillStyle = p.text;
      ctx.font = "800 40px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(String(fl.score), W / 2, 24);
    }
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: fl.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.difficulty} showLabel value={level} onChange={(v) => (setLevel(v), setStatus("ready"), (f.current = newFlyer()))} options={[{ value: "easy", label: t.easy }, { value: "normal", label: t.normal }, { value: "hard", label: t.hard }]} />
      </Controls>
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: score }, { label: t.best, value: best }, { label: t.difficulty, value: t[level] }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={(p) => p.type === "down" && tap()} maxWidth={400} />
      <Help>{t.help}</Help>
    </div>
  );
}
