"use client";
import { useRef, useState } from "react";
import { Controls, Segmented, fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, HUES, Help, TouchPad, overlay, prep, rr, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { BH, BR, BW, H, PH, PW, PY, W, launch, newBreaker, step, type Breaker } from "./_arcade-sc/bricks";

const SPEED = { slow: 240, normal: 300, fast: 370 } as const;
type Speed = keyof typeof SPEED;

export default function BrickBreaker({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [speed, setSpeed] = useState<Speed>("normal");
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 });
  const [best, submit] = useBest("brick-breaker");
  const g = useRef<Breaker>(newBreaker());
  const keys = useRef({ l: false, r: false });
  const banner = useRef(0);

  const sync = () => setHud({ score: g.current.score, lives: g.current.lives, level: g.current.level });
  const start = () => {
    g.current = newBreaker(SPEED[speed]);
    sync();
    setStatus("playing");
    banner.current = 1.2;
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");

  const key = (k: string, down: boolean) => {
    if (k === "ArrowLeft" || k === "a") keys.current.l = down;
    if (k === "ArrowRight" || k === "d") keys.current.r = down;
    if (!down) return;
    if (k === " " || k === "Enter" || k === "ArrowUp") {
      if (st.current === "ready" || st.current === "over") start();
      else if (st.current === "playing") launch(g.current);
      else if (st.current === "paused") pause();
    } else if ((k === "p" || k === "Escape") && (st.current === "playing" || st.current === "paused")) pause();
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down" && (st.current === "ready" || st.current === "over")) return start();
    if (st.current !== "playing") return;
    if (p.type === "down" || p.type === "move") g.current.px = Math.max(PW / 2, Math.min(W - PW / 2, p.x));
    if (p.type === "up") launch(g.current);
  };

  useLoop((dt) => {
    const b = g.current;
    if (st.current === "playing") {
      const dir = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
      b.px = Math.max(PW / 2, Math.min(W - PW / 2, b.px + dir * 460 * dt));
      const n = 6;
      let changed = false;
      for (let i = 0; i < n; i++) {
        const ev = step(b, dt / n);
        if (ev === "brick" || ev === "break") changed = true;
        if (ev === "lost") {
          changed = true;
          if (b.lives <= 0) {
            submit(b.score);
            setStatus("over");
            break;
          }
        }
        if (ev === "clear") {
          changed = true;
          banner.current = 1.5;
        }
      }
      if (changed) sync();
    }
    banner.current = Math.max(0, banner.current - dt);
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    for (const k of b.bricks) {
      if (k.hp <= 0) continue;
      ctx.fillStyle = HUES[(k.max - 1 + b.level - 1) % HUES.length];
      ctx.globalAlpha = 0.45 + 0.55 * (k.hp / k.max);
      rr(ctx, k.x, k.y, BW, BH, 4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.text;
    rr(ctx, b.px - PW / 2, PY, PW, PH, 6);
    ctx.fill();
    ctx.fillStyle = p.brand;
    ctx.beginPath();
    ctx.arc(b.ball.x, b.ball.y, BR, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < b.lives; i++) {
      ctx.beginPath();
      ctx.arc(14 + i * 16, 22, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (st.current === "playing" && b.ball.stuck) {
      ctx.fillStyle = p.muted;
      ctx.font = "500 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t.launchHint, W / 2, PY - 40);
    }
    if (st.current === "playing" && banner.current > 0) overlay(ctx, W, H, p, fmt(t.levelN, { n: b.level }));
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: b.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.speed} showLabel value={speed} onChange={setSpeed} options={[{ value: "slow", label: t.slow }, { value: "normal", label: t.normal }, { value: "fast", label: t.fast }]} />
      </Controls>
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: hud.score }, { label: t.level, value: hud.level }, { label: t.best, value: best }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={440} />
      <TouchPad t={t} onKey={key} up={false} action=" " actionLabel={t.launch} />
      <Help>{t.help}</Help>
    </div>
  );
}
