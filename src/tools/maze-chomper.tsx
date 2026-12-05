"use client";
import { useRef, useState } from "react";
import { fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, TouchPad, overlay, prep, rand, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { MH, MW, newMaze, pos, resetActors, update, type Dir, type Maze } from "./_arcade-sc/maze";

const C = 20;
const W = MW * C;
const H = MH * C;
const GHOST = ["#ef4444", "#ec4899", "#06b6d4", "#f59e0b"];
const KEY_DIR: Record<string, Dir> = { ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0] };

export default function MazeChomper({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1 });
  const [best, submit] = useBest("maze-chomper");
  const z = useRef<Maze>(newMaze());
  const pause = useRef(0); // short freeze after a death or a cleared level
  const msg = useRef("");
  const mouth = useRef(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  const sync = () => setHud({ score: z.current.score, lives: z.current.lives, level: z.current.level });
  const start = () => {
    z.current = newMaze();
    pause.current = 1.2;
    msg.current = t.ready;
    sync();
    setStatus("playing");
    canvas.current?.focus();
  };
  const togglePause = () => setStatus(st.current === "paused" ? "playing" : "paused");

  const key = (k: string, down: boolean) => {
    if (!down) return;
    const d = KEY_DIR[k];
    if (d && st.current === "playing") z.current.want = d;
    if ((k === " " || k === "Enter") && (st.current === "ready" || st.current === "over")) start();
    else if ((k === "p" || k === "Escape" || k === " ") && (st.current === "playing" || st.current === "paused")) togglePause();
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down") {
      if (st.current === "ready" || st.current === "over") return start();
      swipe.current = { x: p.x, y: p.y };
    } else if (p.type === "move" && swipe.current) {
      const dx = p.x - swipe.current.x;
      const dy = p.y - swipe.current.y;
      if (Math.hypot(dx, dy) > 16) {
        z.current.want = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
        swipe.current = { x: p.x, y: p.y };
      }
    } else swipe.current = null;
  };

  useLoop((dt) => {
    const m = z.current;
    if (st.current === "playing") {
      if (pause.current > 0) pause.current -= dt;
      else {
        mouth.current += dt * 12;
        const ev = update(m, dt, rand);
        if (ev.ate || ev.ghost) sync();
        if (ev.died) {
          sync();
          if (m.lives <= 0) {
            submit(m.score);
            setStatus("over");
          } else {
            resetActors(m);
            pause.current = 1.2;
            msg.current = t.ready;
          }
        } else if (ev.cleared) {
          z.current = newMaze(m.level + 1, m.score, m.lives);
          pause.current = 1.6;
          msg.current = fmt(t.levelN, { n: m.level + 1 });
          sync();
        }
      }
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    const mm = z.current;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = p.brand;
    ctx.lineWidth = 2;
    for (let y = 0; y < MH; y++)
      for (let x = 0; x < MW; x++) {
        const c = mm.cells[y][x];
        if (c === "#") {
          ctx.fillStyle = p.section;
          ctx.fillRect(x * C, y * C, C, C);
          const wall = (xx: number, yy: number) => xx < 0 || yy < 0 || xx >= MW || yy >= MH || mm.cells[yy][xx] === "#";
          ctx.beginPath();
          if (!wall(x, y - 1)) ctx.moveTo(x * C, y * C + 1), ctx.lineTo(x * C + C, y * C + 1);
          if (!wall(x, y + 1)) ctx.moveTo(x * C, y * C + C - 1), ctx.lineTo(x * C + C, y * C + C - 1);
          if (!wall(x - 1, y)) ctx.moveTo(x * C + 1, y * C), ctx.lineTo(x * C + 1, y * C + C);
          if (!wall(x + 1, y)) ctx.moveTo(x * C + C - 1, y * C), ctx.lineTo(x * C + C - 1, y * C + C);
          ctx.stroke();
        } else if (c === "-") {
          ctx.fillStyle = p.muted;
          ctx.fillRect(x * C, y * C + C / 2 - 2, C, 4);
        } else if (c === "." || c === "o") {
          ctx.fillStyle = p.text;
          const r = c === "o" ? 5 + Math.sin(performance.now() / 150) : 2.2;
          ctx.beginPath();
          ctx.arc(x * C + C / 2, y * C + C / 2, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    // Player.
    const [px, py] = pos(mm.pac);
    const open = (Math.sin(mouth.current) + 1) * 0.22 + 0.04;
    const ang = Math.atan2(mm.pac.dir[1], mm.pac.dir[0]);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(px * C + C / 2, py * C + C / 2);
    ctx.arc(px * C + C / 2, py * C + C / 2, C * 0.45, ang + open * Math.PI, ang - open * Math.PI + Math.PI * 2);
    ctx.closePath();
    ctx.fill();
    // Chasers.
    for (const g of mm.ghosts) {
      const [gx, gy] = pos(g);
      const cx = gx * C + C / 2;
      const cy = gy * C + C / 2;
      const r = C * 0.45;
      const blink = mm.fright > 0 && mm.fright < 2 && Math.floor(mm.fright * 6) % 2 === 0;
      if (g.mode !== "eaten") {
        ctx.fillStyle = g.mode === "fright" ? (blink ? "#e5e7eb" : "#1d4ed8") : GHOST[g.id];
        ctx.beginPath();
        ctx.arc(cx, cy - 1, r, Math.PI, 0);
        ctx.lineTo(cx + r, cy + r);
        for (let i = 0; i < 3; i++) ctx.lineTo(cx + r - ((i + 0.5) * 2 * r) / 3, cy + r - 4), ctx.lineTo(cx + r - ((i + 1) * 2 * r) / 3, cy + r);
        ctx.closePath();
        ctx.fill();
      }
      if (g.mode !== "fright") {
        ctx.fillStyle = "#fff";
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(cx + s * 3.5, cy - 2, 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#1e3a8a";
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.arc(cx + s * 3.5 + g.dir[0] * 1.5, cy - 2 + g.dir[1] * 1.5, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    if (st.current === "playing" && pause.current > 0) overlay(ctx, W, H, p, msg.current);
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: mm.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <GameBar t={t} status={status} onStart={start} onPause={togglePause} onRestart={start} stats={[{ label: t.score, value: hud.score }, { label: t.lives, value: hud.lives }, { label: t.best, value: best }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={460} />
      <TouchPad t={t} onKey={key} />
      <Help>{fmt(t.help, { level: hud.level })}</Help>
    </div>
  );
}
