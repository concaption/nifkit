"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Controls, Check, Segmented, fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, Help, TouchPad, prep, rand, rr, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type Pal, type PointerInfo } from "./_arcade-sc/shell";
import { COLS, ROWS, cells, fits, ghostY, gravity, hardDrop, hold, move, newGame, shape, softDrop, turn, type Game, type Kind } from "./_arcade-sc/blocks";

const CELL = 24;
const SIDE = 112;
const W = COLS * CELL + SIDE;
const H = ROWS * CELL;
const COLOR: Record<Kind, string> = { I: "#06b6d4", O: "#eab308", T: "#a855f7", S: "#22c55e", Z: "#ef4444", J: "#3b82f6", L: "#f97316" };
const DAS = 0.17;
const ARR = 0.05;

export default function FallingBlocks({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [startLevel, setStartLevel] = useState("1");
  const [ghost, setGhost] = useState(true);
  const [hud, setHud] = useState({ score: 0, lines: 0, level: 1 });
  const [best, submit] = useBest("falling-blocks");
  const g = useRef<Game>(newGame(rand));
  const fall = useRef(0);
  const lockT = useRef(0);
  const resets = useRef(0);
  const held = useRef<Record<string, number>>({});
  const flash = useRef(0);
  const drag = useRef<{ x: number; y: number; t: number; moved: boolean } | null>(null);

  const sync = () => setHud({ score: g.current.score, lines: g.current.lines, level: g.current.level });
  const start = () => {
    g.current = newGame(rand, Number(startLevel));
    fall.current = 0;
    lockT.current = 0;
    held.current = {};
    sync();
    setStatus("playing");
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");
  const after = (cleared: number) => {
    if (cleared > 0) flash.current = 0.25;
    lockT.current = 0;
    resets.current = 0;
    sync();
    if (g.current.over) {
      submit(g.current.score);
      setStatus("over");
    }
  };
  const moved = () => {
    // Moving or turning on the floor buys a little more time, up to 15 times per piece.
    if (lockT.current > 0 && resets.current < 15) {
      lockT.current = 0;
      resets.current++;
    }
  };

  const act = (k: string) => {
    const game = g.current;
    if (k === "ArrowLeft" || k === "a") move(game, -1, 0) && moved();
    else if (k === "ArrowRight" || k === "d") move(game, 1, 0) && moved();
    else if (k === "ArrowDown" || k === "s") {
      const r = softDrop(game, rand);
      if (r >= 0) after(r);
      else sync();
      fall.current = 0;
    } else if (k === "ArrowUp" || k === "x" || k === "w") turn(game, 1) && moved();
    else if (k === "z" || k === "q") turn(game, -1) && moved();
    else if (k === " ") after(hardDrop(game, rand));
    else if (k === "c" || k === "Shift") {
      hold(game, rand);
      lockT.current = 0;
    }
  };

  const key = (k: string, down: boolean) => {
    if (!down) {
      delete held.current[k];
      return;
    }
    if (k === "Enter" && (st.current === "ready" || st.current === "over")) return start();
    if (k === " " && (st.current === "ready" || st.current === "over")) return start();
    if (k === "p" || k === "Escape") {
      if (st.current === "playing" || st.current === "paused") pause();
      return;
    }
    if (st.current !== "playing") return;
    if (held.current[k] !== undefined) return; // auto-repeat from the OS is replaced by our own
    if (["ArrowLeft", "ArrowRight", "ArrowDown", "a", "d", "s"].includes(k)) held.current[k] = -DAS;
    act(k);
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down") {
      if (st.current === "ready" || st.current === "over") return start();
      drag.current = { x: p.x, y: p.y, t: performance.now(), moved: false };
    } else if (p.type === "move" && drag.current && st.current === "playing") {
      const d = drag.current;
      if (Math.abs(p.x - d.x) > CELL) {
        act(p.x > d.x ? "ArrowRight" : "ArrowLeft");
        d.x = p.x;
        d.moved = true;
      } else if (p.y - d.y > CELL) {
        act("ArrowDown");
        d.y = p.y;
        d.moved = true;
      }
    } else if (p.type === "up" && drag.current) {
      const d = drag.current;
      drag.current = null;
      if (st.current !== "playing") return;
      const fast = performance.now() - d.t < 250;
      if (fast && p.y - d.y > 60) act(" ");
      else if (!d.moved) act("ArrowUp");
    }
  };

  useLoop((dt) => {
    const game = g.current;
    if (st.current === "playing") {
      for (const k of Object.keys(held.current)) {
        held.current[k] += dt;
        while (held.current[k] >= ARR) {
          held.current[k] -= ARR;
          act(k);
        }
      }
      const grounded = !fits(game.board, { ...game.cur, y: game.cur.y + 1 });
      if (grounded) {
        lockT.current += dt;
        if (lockT.current > 0.5) {
          const r = softDrop(game, rand);
          if (r >= 0) after(r);
        }
      } else {
        lockT.current = 0;
        fall.current += dt;
        const gv = gravity(game.level);
        while (fall.current >= gv) {
          fall.current -= gv;
          if (!move(game, 0, 1)) break;
        }
      }
    }
    flash.current = Math.max(0, flash.current - dt);
    render(prep(canvas.current, W, H), pal.current, game, ghost, flash.current);
    const ctx = canvas.current?.getContext("2d");
    if (ctx) statusOverlay(ctx, W, H, pal.current, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: game.score }) } : undefined);
  });

  const render = (ctx: CanvasRenderingContext2D | null, p: Pal, game: Game, showGhost: boolean, fl: number) => {
    if (!ctx) return;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = p.section;
    ctx.fillRect(0, 0, COLS * CELL, H);
    ctx.strokeStyle = p.border;
    ctx.lineWidth = 1;
    for (let x = 1; x < COLS; x++) {
      ctx.beginPath();
      ctx.moveTo(x * CELL + 0.5, 0);
      ctx.lineTo(x * CELL + 0.5, H);
      ctx.stroke();
    }
    const block = (x: number, y: number, color: string, alpha = 1, size = CELL, ox = 0, oy = 0) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      rr(ctx, ox + x * size + 1, oy + y * size + 1, size - 2, size - 2, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    game.board.forEach((row, y) => row.forEach((k, x) => k && block(x, y, COLOR[k])));
    if (st.current !== "ready") {
      if (showGhost) {
        const gy = ghostY(game);
        for (const [x, y] of cells({ ...game.cur, y: gy })) if (y >= 0) block(x, y, COLOR[game.cur.kind], 0.22);
      }
      for (const [x, y] of cells(game.cur)) if (y >= 0) block(x, y, COLOR[game.cur.kind]);
    }
    if (fl > 0) {
      ctx.globalAlpha = fl * 1.6;
      ctx.fillStyle = p.brand;
      ctx.fillRect(0, 0, COLS * CELL, H);
      ctx.globalAlpha = 1;
    }
    // Side panel: next and hold.
    const sx = COLS * CELL + 12;
    ctx.fillStyle = p.muted;
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "start";
    ctx.textBaseline = "top";
    ctx.fillText(t.next, sx, 10);
    game.next.slice(0, 3).forEach((k, i) => mini(ctx, k, sx, 30 + i * 62));
    ctx.fillStyle = p.muted;
    ctx.fillText(t.hold, sx, 232);
    if (game.hold) mini(ctx, game.hold, sx, 252, game.canHold ? 1 : 0.35);
    ctx.fillStyle = p.muted;
    ctx.fillText(t.level, sx, 340);
    ctx.fillStyle = p.text;
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.fillText(String(game.level), sx, 358);
    function mini(c: CanvasRenderingContext2D, k: Kind, x: number, y: number, alpha = 1) {
      const m = shape(k);
      const s = 18;
      const w = m.length * s;
      m.forEach((row, yy) => row.forEach((v, xx) => v && block(xx, yy, COLOR[k], alpha, s, x + (88 - w) / 2, y)));
      void c;
    }
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.startLevel} showLabel value={startLevel} onChange={setStartLevel} options={["1", "5", "10", "15"].map((v) => ({ value: v, label: v }))} />
        <Check label={t.showGhost} v={ghost} set={setGhost} />
      </Controls>
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: hud.score }, { label: t.lines, value: hud.lines }, { label: t.best, value: best }]} />
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={420} />
      <TouchPad t={t} onKey={key} action=" " actionLabel={t.drop} />
      <div className="flex justify-center gap-2 sm:hidden">
        <Button variant="secondary" size="sm" onClick={() => st.current === "playing" && act("z")}>
          {t.rotateLeft}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => st.current === "playing" && act("c")}>
          {t.hold}
        </Button>
      </div>
      <Help>{t.help}</Help>
    </div>
  );
}
