"use client";
import { useRef, useState } from "react";
import { fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, prep, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { BALL_R, H, LANE_X, PLUNGE_Y, W, launch, newTable, resetBall, step, tip, type Table } from "./_arcade-sc/pinball";

const SUB = 8;

export default function Pinball({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [hud, setHud] = useState({ score: 0, balls: 3, mult: 1 });
  const [best, submit] = useBest("pinball");
  const T = useRef<Table>(newTable());
  const charging = useRef(false);
  const touches = useRef(new Map<number, "l" | "r" | "p">());
  const lastScore = useRef(0);

  const sync = () => setHud({ score: T.current.score, balls: T.current.balls, mult: T.current.mult });
  const start = () => {
    T.current = newTable();
    lastScore.current = 0;
    sync();
    setStatus("playing");
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");
  const flip = (side: 0 | 1, down: boolean) => {
    T.current.flippers[side].held = down && st.current === "playing";
  };
  const plunge = (down: boolean) => {
    if (st.current !== "playing") return;
    if (down) charging.current = true;
    else if (charging.current) {
      charging.current = false;
      launch(T.current);
    }
  };

  useKeys(
    (k, down) => {
      if (k === "ArrowLeft" || k === "z" || k === "a") return flip(0, down);
      if (k === "ArrowRight" || k === "/" || k === "m" || k === "l") return flip(1, down);
      if (k === " " || k === "ArrowDown" || k === "s") {
        if (down && (st.current === "ready" || st.current === "over")) return start();
        return plunge(down);
      }
      if (down && k === "Enter" && (st.current === "ready" || st.current === "over")) start();
      if (down && (k === "p" || k === "Escape") && (st.current === "playing" || st.current === "paused")) pause();
    },
    status === "playing",
  );

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down" && (st.current === "ready" || st.current === "over")) return start();
    if (st.current !== "playing") return;
    if (p.type === "down") {
      const tb = T.current;
      const role = tb.inLane && tb.ball.y >= PLUNGE_Y - 2 ? "p" : p.x < W / 2 ? "l" : "r";
      touches.current.set(p.id, role);
      if (role === "p") plunge(true);
      else flip(role === "l" ? 0 : 1, true);
    } else if (p.type === "up") {
      const role = touches.current.get(p.id);
      touches.current.delete(p.id);
      if (role === "p") plunge(false);
      else if (role) flip(role === "l" ? 0 : 1, [...touches.current.values()].includes(role));
    }
  };

  useLoop((dt) => {
    const tb = T.current;
    if (st.current === "playing") {
      if (charging.current) tb.plunger = Math.min(1, tb.plunger + dt * 1.1);
      for (let i = 0; i < SUB; i++) {
        const r = step(tb, dt / SUB);
        if (r.drained) {
          tb.balls--;
          if (tb.balls <= 0) {
            sync();
            submit(tb.score);
            setStatus("over");
            break;
          }
          resetBall(tb);
          tb.mult = 1;
          sync();
        }
      }
      if (tb.score !== lastScore.current) {
        lastScore.current = tb.score;
        sync();
      }
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.section;
    ctx.fillRect(0, 0, W, H);
    // Playfield shape under the walls.
    ctx.fillStyle = p.bg;
    ctx.beginPath();
    ctx.moveTo(12, 600);
    ctx.lineTo(12, 168);
    ctx.arc(180, 168, 168, Math.PI, Math.PI * 2);
    ctx.lineTo(348, 600);
    ctx.fill();
    ctx.lineCap = "round";
    for (const s of tb.walls) {
      ctx.strokeStyle = s.target !== undefined ? (tb.targets[s.target] ? p.success : p.warning) : s.slings ? p.brand : p.text;
      ctx.lineWidth = s.target !== undefined ? 6 : s.slings ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(s.ax, s.ay);
      ctx.lineTo(s.bx, s.by);
      ctx.stroke();
    }
    for (const bm of tb.bumpers) {
      ctx.fillStyle = bm.lit > 0 ? p.warning : p.brand;
      ctx.beginPath();
      ctx.arc(bm.x, bm.y, bm.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = p.bg;
      ctx.beginPath();
      ctx.arc(bm.x, bm.y, bm.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const f of tb.flippers) {
      const [tx, ty] = tip(f);
      ctx.strokeStyle = p.text;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(f.px, f.py);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    // Plunger.
    const py = PLUNGE_Y + BALL_R + 2 + tb.plunger * 24;
    ctx.fillStyle = p.muted;
    ctx.fillRect(LANE_X + 5, py, 344 - LANE_X - 8, 6);
    ctx.fillStyle = p.error;
    ctx.globalAlpha = 0.25 + tb.plunger * 0.75;
    ctx.fillRect(LANE_X + 5, 594, (344 - LANE_X - 8) * tb.plunger, 4);
    ctx.globalAlpha = 1;
    // Ball.
    ctx.fillStyle = p.dark ? "#e5e7eb" : "#374151";
    ctx.beginPath();
    ctx.arc(tb.ball.x, tb.ball.y, BALL_R, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.beginPath();
    ctx.arc(tb.ball.x - 2.5, tb.ball.y - 2.5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.text;
    ctx.font = "700 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(tb.score), 180, 58);
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.fillStyle = tb.flash > 0 ? p.success : p.muted;
    ctx.fillText(`x${tb.mult}`, 180, 78);
    if (st.current === "playing" && tb.inLane && tb.ball.y >= PLUNGE_Y - 2) {
      ctx.fillStyle = p.muted;
      ctx.font = "500 12px system-ui, sans-serif";
      ctx.fillText(t.plungeHint, 170, 560);
    }
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: tb.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: hud.score }, { label: t.ballsLeft, value: hud.balls }, { label: t.best, value: best }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={400} />
      <Help>{t.help}</Help>
    </div>
  );
}
