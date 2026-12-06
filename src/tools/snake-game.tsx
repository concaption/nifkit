"use client";
import { useEffect, useRef, useState } from "react";
import { Controls, Check, Segmented, fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, TouchPad, prep, rand, rr, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { newSnake, step, turn, type Dir, type Snake } from "./_arcade-sc/snake";

const COLS = 20;
const ROWS = 20;
const CELL = 20;
const W = COLS * CELL;
const H = ROWS * CELL;
const SPEEDS = { slow: 7, normal: 10, fast: 14 } as const;
type Speed = keyof typeof SPEEDS;

const KEY_DIR: Record<string, Dir> = { ArrowUp: "up", w: "up", ArrowDown: "down", s: "down", ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right" };

export default function SnakeGame({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [speed, setSpeed] = useState<Speed>("normal");
  const [wrap, setWrap] = useState(false);
  const [score, setScore] = useState(0);
  const [best, submit] = useBest("snake");
  const game = useRef<Snake>(newSnake(COLS, ROWS, false, rand));
  const acc = useRef(0);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  // When the last game ended, so a key still held from the crash does not restart at once.
  const overAt = useRef(0);
  const newBest = useRef(false);

  // Remember speed and wrap mode in this browser.
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem("arcade:snake:opts") || "{}");
      if (v.speed in SPEEDS) setSpeed(v.speed);
      if (typeof v.wrap === "boolean") setWrap(v.wrap);
    } catch {
      /* storage blocked */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("arcade:snake:opts", JSON.stringify({ speed, wrap }));
    } catch {
      /* storage blocked */
    }
  }, [speed, wrap]);

  const start = (dir?: Dir) => {
    game.current = newSnake(COLS, ROWS, wrap, rand);
    if (dir) turn(game.current, dir);
    acc.current = 0;
    setScore(0);
    setStatus("playing");
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");
  const end = () => {
    newBest.current = game.current.score > 0 && game.current.score > best;
    submit(game.current.score);
    overAt.current = performance.now();
    setStatus("over");
  };

  const key = (k: string, down: boolean, e?: KeyboardEvent) => {
    if (!down) return;
    const idle = st.current === "ready" || st.current === "over";
    if (k === " " || k === "Enter") {
      if (idle && performance.now() - overAt.current > 500) start();
      else if (k === " ") pause();
      return;
    }
    if (k === "p" || k === "Escape") {
      if (st.current === "playing" || st.current === "paused") pause();
      return;
    }
    const d = KEY_DIR[k];
    if (!d) return;
    if (st.current === "playing") turn(game.current, d);
    else if (st.current === "paused") {
      setStatus("playing");
      turn(game.current, d);
    } else if (idle && performance.now() - overAt.current > 500) {
      // Like most snake games: the first arrow key starts the game heading that way.
      e?.preventDefault();
      start(d);
    }
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down") {
      swipe.current = { x: p.x, y: p.y };
      if (st.current !== "playing" && st.current !== "paused" && performance.now() - overAt.current > 500) start();
    } else if (p.type === "move" && swipe.current) {
      const dx = p.x - swipe.current.x;
      const dy = p.y - swipe.current.y;
      if (Math.hypot(dx, dy) > 18) {
        turn(game.current, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up");
        swipe.current = { x: p.x, y: p.y };
      }
    } else if (p.type === "up") swipe.current = null;
  };

  useLoop((dt) => {
    const g = game.current;
    if (st.current === "playing") {
      acc.current += dt;
      const tick = 1 / (SPEEDS[speed] + Math.min(6, Math.floor(g.score / 5)));
      while (acc.current >= tick && st.current === "playing") {
        acc.current -= tick;
        const r = step(g, rand);
        if (r === "eat") setScore(g.score);
        if (!g.alive) end();
      }
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = p.section;
    for (let y = 0; y < ROWS; y++) for (let x = (y % 2); x < COLS; x += 2) ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
    if (!wrap) {
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, W - 2, H - 2);
    }
    const [fx, fy] = g.food;
    if (fx >= 0) {
      ctx.fillStyle = p.error;
      ctx.beginPath();
      ctx.arc(fx * CELL + CELL / 2, fy * CELL + CELL / 2, CELL * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }
    g.body.forEach(([x, y], i) => {
      ctx.fillStyle = p.brand;
      ctx.globalAlpha = i === 0 ? 1 : Math.max(0.45, 1 - i / (g.body.length * 1.4));
      rr(ctx, x * CELL + 1.5, y * CELL + 1.5, CELL - 3, CELL - 3, 5);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { title: newBest.current ? t.newBest : t.gameOver, sub: fmt(t.overSub ?? t.finalScore, { score: g.score }) } : undefined);
  });

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.speed} showLabel value={speed} onChange={(v) => setSpeed(v)} options={[{ value: "slow", label: t.slow }, { value: "normal", label: t.normal }, { value: "fast", label: t.fast }]} />
        <Check label={t.wrapWalls} v={wrap} set={(v) => (setWrap(v), status !== "ready" && setStatus("ready"))} />
      </Controls>
      <GameBar t={t} status={status} onStart={() => start()} onPause={pause} onRestart={() => start()} stats={[{ label: t.score, value: score }, { label: t.best, value: best }, { label: t.length, value: game.current.body.length }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} />
      <TouchPad t={t} onKey={key} />
      <Help>{t.help}</Help>
    </div>
  );
}
