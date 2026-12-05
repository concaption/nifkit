"use client";
import { useRef, useState } from "react";
import { fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, TouchPad, overlay, prep, rand, rr, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { GH, GW, generate, moveCrawlers, movePlayer, physics, type Dig } from "./_arcade-sc/digger";

const C = 26;
const W = GW * C;
const H = GH * C;
const DIR: Record<string, [number, number]> = { ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1], ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0] };

export default function TunnelDigger({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [hud, setHud] = useState({ score: 0, got: 0, need: 0, level: 1, lives: 3 });
  const [best, submit] = useBest("tunnel-digger");
  const d = useRef<Dig>(generate(1, rand));
  const lives = useRef(3);
  const held = useRef<string[]>([]);
  const moveT = useRef(0);
  const physT = useRef(0);
  const crawlT = useRef(0);
  const freeze = useRef(0);
  const msg = useRef("");
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const tap = useRef<[number, number] | null>(null);

  const sync = () => setHud({ score: d.current.score, got: d.current.got, need: d.current.need, level: d.current.level, lives: lives.current });
  const level = (n: number, score: number) => {
    d.current = generate(n, rand, score);
    freeze.current = 1.2;
    msg.current = fmt(t.levelN, { n });
    sync();
  };
  const start = () => {
    lives.current = 3;
    level(1, 0);
    setStatus("playing");
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");

  const step = (dx: number, dy: number) => {
    const r = movePlayer(d.current, dx, dy);
    if (r) sync();
  };
  const key = (k: string, down: boolean) => {
    if (DIR[k]) {
      held.current = held.current.filter((x) => x !== k);
      if (down) {
        held.current.push(k);
        if (st.current === "playing" && freeze.current <= 0) {
          step(...DIR[k]);
          moveT.current = 0.22;
        }
      }
      return;
    }
    if (!down) return;
    if ((k === " " || k === "Enter") && (st.current === "ready" || st.current === "over")) start();
    else if ((k === "p" || k === "Escape" || k === " ") && (st.current === "playing" || st.current === "paused")) pause();
    else if (k === "r" && st.current === "playing") {
      // Restart the level when stuck, at the cost of a life.
      d.current.alive = false;
    }
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down") {
      if (st.current === "ready" || st.current === "over") return start();
      swipe.current = { x: p.x, y: p.y };
      tap.current = null;
    } else if (p.type === "move" && swipe.current) {
      const dx = p.x - swipe.current.x;
      const dy = p.y - swipe.current.y;
      if (Math.hypot(dx, dy) > C * 0.8 && st.current === "playing") {
        const dir: [number, number] = Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx), 0] : [0, Math.sign(dy)];
        tap.current = dir;
        step(...dir);
        swipe.current = { x: p.x, y: p.y };
      }
    } else {
      swipe.current = null;
      tap.current = null;
    }
  };

  useLoop((dt) => {
    const g = d.current;
    if (st.current === "playing") {
      if (freeze.current > 0) freeze.current -= dt;
      else if (g.alive && !g.won) {
        moveT.current -= dt;
        const k = held.current[held.current.length - 1];
        if (k && moveT.current <= 0) {
          step(...DIR[k]);
          moveT.current = 0.13;
        }
        physT.current += dt;
        if (physT.current >= 0.14) {
          physT.current = 0;
          if (physics(g)) sync();
        }
        crawlT.current += dt;
        if (crawlT.current >= Math.max(0.2, 0.42 - g.level * 0.02)) {
          crawlT.current = 0;
          moveCrawlers(g, rand);
        }
      }
      if (g.won && freeze.current <= 0) level(g.level + 1, g.score);
      else if (!g.alive && freeze.current <= 0) {
        lives.current--;
        if (lives.current <= 0) {
          sync();
          submit(g.score);
          setStatus("over");
        } else {
          const lvl = g.level;
          const sc = g.score;
          d.current = generate(lvl, rand, sc);
          freeze.current = 1.2;
          msg.current = fmt(t.livesLeft, { n: lives.current });
          sync();
        }
      }
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    const gg = d.current;
    ctx.fillStyle = p.dark ? "#1c1410" : "#f5efe6";
    ctx.fillRect(0, 0, W, H);
    for (let y = 0; y < GH; y++)
      for (let x = 0; x < GW; x++) {
        const c = gg.g[y][x];
        const X = x * C;
        const Y = y * C;
        if (c === "wall") {
          ctx.fillStyle = p.dark ? "#3f3f46" : "#71717a";
          ctx.fillRect(X, Y, C, C);
        } else if (c === "dirt") {
          ctx.fillStyle = p.dark ? "#5b3a1e" : "#b7834f";
          ctx.fillRect(X, Y, C, C);
          ctx.fillStyle = p.dark ? "#6b4626" : "#a87445";
          ctx.fillRect(X + 5, Y + 6, 3, 3);
          ctx.fillRect(X + 16, Y + 15, 3, 3);
          ctx.fillRect(X + 9, Y + 19, 2, 2);
        } else if (c === "rock") {
          ctx.fillStyle = "#9ca3af";
          ctx.beginPath();
          ctx.arc(X + C / 2, Y + C / 2, C * 0.44, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#6b7280";
          ctx.beginPath();
          ctx.arc(X + C / 2 + 4, Y + C / 2 + 4, C * 0.18, 0, Math.PI * 2);
          ctx.fill();
        } else if (c === "gem") {
          ctx.fillStyle = "#22d3ee";
          ctx.beginPath();
          ctx.moveTo(X + C / 2, Y + 3);
          ctx.lineTo(X + C - 4, Y + C / 2);
          ctx.lineTo(X + C / 2, Y + C - 3);
          ctx.lineTo(X + 4, Y + C / 2);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = "rgba(255,255,255,0.6)";
          ctx.fillRect(X + C / 2 - 2, Y + 8, 4, 4);
        } else if (c === "exit") {
          ctx.fillStyle = p.success;
          rr(ctx, X + 3, Y + 2, C - 6, C - 4, 5);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.fillRect(X + C - 10, Y + C / 2, 3, 3);
        }
      }
    for (const k of gg.crawlers) {
      if (!k.alive) continue;
      ctx.fillStyle = p.error;
      ctx.beginPath();
      ctx.ellipse(k.x * C + C / 2, k.y * C + C / 2, C * 0.42, C * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.fillRect(k.x * C + C / 2 - 6 + k.dx * 3, k.y * C + C / 2 - 4, 4, 4);
      ctx.fillRect(k.x * C + C / 2 + 2 + k.dx * 3, k.y * C + C / 2 - 4, 4, 4);
    }
    if (gg.alive || Math.floor(performance.now() / 120) % 2) {
      const X = gg.px * C;
      const Y = gg.py * C;
      ctx.fillStyle = p.brand;
      rr(ctx, X + 4, Y + 6, C - 8, C - 8, 6);
      ctx.fill();
      ctx.fillStyle = "#facc15";
      rr(ctx, X + 5, Y + 2, C - 10, 8, 4);
      ctx.fill();
      ctx.fillStyle = "#111";
      ctx.fillRect(X + 9, Y + 12, 3, 3);
      ctx.fillRect(X + C - 12, Y + 12, 3, 3);
    }
    if (st.current === "playing" && freeze.current > 0 && gg.alive && !gg.won) overlay(ctx, W, H, p, msg.current, fmt(t.collect, { n: gg.need }));
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: gg.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.gems, value: `${hud.got} / ${hud.need}` }, { label: t.score, value: hud.score }, { label: t.best, value: best }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={520} />
      <TouchPad t={t} onKey={key} />
      <Help>{fmt(t.help, { level: hud.level, lives: hud.lives })}</Help>
    </div>
  );
}
