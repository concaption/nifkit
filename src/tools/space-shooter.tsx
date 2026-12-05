"use client";
import { useRef, useState } from "react";
import { Controls, Check, fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, TouchPad, overlay, prep, rand, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { H, W, newSpace, update, type Space } from "./_arcade-sc/space";

const ALIEN_COLORS = ["#22c55e", "#3b82f6", "#a855f7"];

export default function SpaceShooter({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [auto, setAuto] = useState(true);
  const [hud, setHud] = useState({ score: 0, lives: 3, wave: 1 });
  const [best, submit] = useBest("space-shooter");
  const g = useRef<Space>(newSpace());
  const keys = useRef({ l: false, r: false, fire: false });
  const touchX = useRef<number | null>(null);
  const stars = useRef(Array.from({ length: 60 }, () => ({ x: rand() * W, y: rand() * H, s: 0.3 + rand() * 1.2 })));

  const start = () => {
    g.current = newSpace();
    setHud({ score: 0, lives: 3, wave: 1 });
    setStatus("playing");
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");

  const key = (k: string, down: boolean) => {
    if (k === "ArrowLeft" || k === "a") keys.current.l = down;
    if (k === "ArrowRight" || k === "d") keys.current.r = down;
    if (k === " " || k === "ArrowUp" || k === "w") {
      keys.current.fire = down;
      if (down && (st.current === "ready" || st.current === "over")) start();
    }
    if (!down) return;
    if (k === "Enter" && (st.current === "ready" || st.current === "over")) start();
    if ((k === "p" || k === "Escape") && (st.current === "playing" || st.current === "paused")) pause();
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down" && (st.current === "ready" || st.current === "over")) return start();
    touchX.current = p.type === "up" ? null : p.x;
  };

  useLoop((dt) => {
    const s = g.current;
    if (st.current === "playing") {
      let move = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
      const tx = touchX.current;
      if (tx !== null) move = Math.max(-1, Math.min(1, (tx - s.x) / 30));
      const before = s.wave;
      const ev = update(s, dt, move, auto || keys.current.fire || tx !== null, rand);
      if (ev || s.wave !== before) setHud({ score: s.score, lives: s.lives, wave: s.wave });
      if (ev === "dead") {
        submit(s.score);
        setStatus("over");
      }
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.dark ? "#0b0b14" : "#111827";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#e5e7eb";
    for (const star of stars.current) {
      if (st.current === "playing") star.y = (star.y + star.s * 40 * dt) % H;
      ctx.globalAlpha = 0.3 + star.s * 0.4;
      ctx.fillRect(star.x, star.y, star.s * 1.6, star.s * 1.6);
    }
    ctx.globalAlpha = 1;
    for (const a of s.aliens) {
      if (!a.alive) continue;
      ctx.fillStyle = ALIEN_COLORS[a.kind];
      ctx.beginPath();
      ctx.ellipse(a.x, a.y, 13, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(a.x - 13, a.y, 4, 9);
      ctx.fillRect(a.x + 9, a.y, 4, 9);
      ctx.fillStyle = "#0b0b14";
      ctx.fillRect(a.x - 6, a.y - 3, 4, 4);
      ctx.fillRect(a.x + 2, a.y - 3, 4, 4);
      if (a.kind === 2 && a.hp === 1) {
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(a.x - 8, a.y - 8);
        ctx.lineTo(a.x + 4, a.y + 6);
        ctx.stroke();
      }
    }
    ctx.fillStyle = "#fde047";
    for (const b of s.shots) ctx.fillRect(b.x - 1.5, b.y - 8, 3, 12);
    ctx.fillStyle = "#f87171";
    for (const b of s.bombs) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const sp of s.sparks) {
      ctx.globalAlpha = Math.max(0, sp.life * 2);
      ctx.fillStyle = sp.color;
      ctx.fillRect(sp.x - 1.5, sp.y - 1.5, 3, 3);
    }
    ctx.globalAlpha = s.invuln > 0 && Math.floor(s.invuln * 10) % 2 ? 0.3 : 1;
    ctx.fillStyle = p.brand;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y - 18);
    ctx.lineTo(s.x + 15, s.y + 12);
    ctx.lineTo(s.x + 5, s.y + 7);
    ctx.lineTo(s.x - 5, s.y + 7);
    ctx.lineTo(s.x - 15, s.y + 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#93c5fd";
    ctx.fillRect(s.x - 2.5, s.y - 6, 5, 7);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "start";
    ctx.textBaseline = "top";
    ctx.fillText(`${t.score} ${s.score}`, 10, 10);
    ctx.textAlign = "end";
    ctx.fillText(`${t.lives} ${"▲".repeat(Math.max(0, s.lives))}`, W - 10, 10);
    if (st.current === "playing" && s.waveDelay > 0.2) overlay(ctx, W, H, p, fmt(t.waveN, { n: s.wave }));
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: s.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.autoFire} v={auto} set={setAuto} />
      </Controls>
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: hud.score }, { label: t.wave, value: hud.wave }, { label: t.best, value: best }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={420} />
      <TouchPad t={t} onKey={key} up={false} action=" " actionLabel={t.fire} />
      <Help>{t.help}</Help>
    </div>
  );
}
