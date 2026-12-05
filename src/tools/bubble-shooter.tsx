"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Controls, Check, Segmented, fmt, type ToolProps } from "./kit";
import { GameBar, GameCanvas, HUES, Help, TouchPad, overlay, prep, rand, randInt, statusOverlay, useBest, useKeys, useLoop, usePalette, useStatus, type PointerInfo } from "./_arcade-sc/shell";
import { COLS, DANGER, H, R, ROWS, W, addRow, colorsLeft, colsIn, lowest, newBoard, place, pos, snap, type Board } from "./_arcade-sc/bubbles";

const SX = W / 2;
const SY = H - 36;
const SPEED = 900;
const LEVELS = { easy: { colors: 4, rows: 5, every: 8 }, normal: { colors: 5, rows: 6, every: 6 }, hard: { colors: 6, rows: 7, every: 5 } } as const;
type Level = keyof typeof LEVELS;
type Fly = { x: number; y: number; vx: number; vy: number; color: number };
type Fall = { x: number; y: number; vy: number; color: number; pop: boolean; life: number };

export default function BubbleShooter({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [status, setStatus, st] = useStatus();
  const [level, setLevel] = useState<Level>("normal");
  const [guide, setGuide] = useState(true);
  const [score, setScore] = useState(0);
  const [best, submit] = useBest(`bubble-shooter-${level}`);
  const b = useRef<Board>(newBoard(LEVELS.normal.rows, LEVELS.normal.colors, rand));
  const angle = useRef(-Math.PI / 2);
  const cur = useRef(0);
  const nxt = useRef(1);
  const fly = useRef<Fly | null>(null);
  const falls = useRef<Fall[]>([]);
  const misses = useRef(0);
  const pts = useRef(0);
  const turnKeys = useRef({ l: false, r: false });
  const won = useRef(false);

  const pick = () => {
    const left = colorsLeft(b.current);
    return left.length ? left[randInt(left.length)] : randInt(LEVELS[level].colors);
  };
  const start = () => {
    const L = LEVELS[level];
    b.current = newBoard(L.rows, L.colors, rand);
    cur.current = pick();
    nxt.current = pick();
    fly.current = null;
    falls.current = [];
    misses.current = 0;
    pts.current = 0;
    won.current = false;
    setScore(0);
    setStatus("playing");
    canvas.current?.focus();
  };
  const pause = () => setStatus(st.current === "paused" ? "playing" : "paused");
  const shoot = () => {
    if (st.current !== "playing" || fly.current) return;
    const a = angle.current;
    fly.current = { x: SX, y: SY, vx: Math.cos(a) * SPEED, vy: Math.sin(a) * SPEED, color: cur.current };
    cur.current = nxt.current;
    nxt.current = pick();
  };
  const swap = () => {
    if (st.current !== "playing") return;
    [cur.current, nxt.current] = [nxt.current, cur.current];
  };
  const aimAt = (x: number, y: number) => {
    const a = Math.atan2(y - SY, x - SX);
    angle.current = Math.max(-Math.PI + 0.12, Math.min(-0.12, a > Math.PI / 2 ? -Math.PI + 0.12 : a > 0 ? -0.12 : a));
  };
  const finish = (win: boolean) => {
    won.current = win;
    if (win) pts.current += 500;
    setScore(pts.current);
    submit(pts.current);
    setStatus("over");
  };

  const key = (k: string, down: boolean) => {
    if (k === "ArrowLeft" || k === "a") turnKeys.current.l = down;
    if (k === "ArrowRight" || k === "d") turnKeys.current.r = down;
    if (!down) return;
    if (k === " " || k === "ArrowUp" || k === "Enter") {
      if (st.current === "ready" || st.current === "over") start();
      else if (st.current === "paused") pause();
      else shoot();
    } else if (k === "x" || k === "ArrowDown" || k === "s") swap();
    else if ((k === "p" || k === "Escape") && (st.current === "playing" || st.current === "paused")) pause();
  };
  useKeys(key, status === "playing");

  const onPointer = (p: PointerInfo) => {
    if (p.type === "down" && (st.current === "ready" || st.current === "over")) return start();
    if (st.current !== "playing") return;
    if (Math.hypot(p.x - (SX + 60), p.y - SY) < 24 && p.type === "down") return swap();
    if (p.y < SY - 10) aimAt(p.x, p.y);
    if (p.type === "up" && p.y < SY - 10) shoot();
  };

  useLoop((dt) => {
    const board = b.current;
    if (st.current === "playing") {
      const turnDir = (turnKeys.current.r ? 1 : 0) - (turnKeys.current.l ? 1 : 0);
      if (turnDir) angle.current = Math.max(-Math.PI + 0.12, Math.min(-0.12, angle.current + turnDir * 1.6 * dt));
      const f = fly.current;
      if (f) {
        const steps = 8;
        for (let i = 0; i < steps && fly.current; i++) {
          f.x += (f.vx * dt) / steps;
          f.y += (f.vy * dt) / steps;
          if (f.x < R) (f.x = R), (f.vx = Math.abs(f.vx));
          if (f.x > W - R) (f.x = W - R), (f.vx = -Math.abs(f.vx));
          let stop = f.y <= R;
          if (!stop)
            outer: for (let r = 0; r < board.grid.length; r++)
              for (let c = 0; c < colsIn(board, r); c++) {
                if (board.grid[r][c] === null) continue;
                const [px, py] = pos(board, r, c);
                if ((px - f.x) ** 2 + (py - f.y) ** 2 < (2 * R - 6) ** 2) {
                  stop = true;
                  break outer;
                }
              }
          if (stop) {
            const [r, c] = snap(board, f.x, Math.max(R, f.y));
            fly.current = null;
            const { popped, dropped } = place(board, r, c, f.color);
            for (const [pr, pc] of popped) {
              const [x, y] = pos(board, pr, pc);
              falls.current.push({ x, y, vy: 0, color: f.color, pop: true, life: 0.25 });
            }
            for (const [dr, dc, color] of dropped) {
              const [x, y] = pos(board, dr, dc);
              falls.current.push({ x, y, vy: -80 - rand() * 80, color, pop: false, life: 2 });
            }
            if (popped.length) {
              pts.current += popped.length * 10 + dropped.length * 20 + (dropped.length ? 2 ** Math.min(dropped.length, 8) * 5 : 0);
              setScore(pts.current);
            } else if (++misses.current >= LEVELS[level].every) {
              misses.current = 0;
              addRow(board, LEVELS[level].colors, rand);
            }
            if (!colorsLeft(board).length) finish(true);
            else if (lowest(board) >= ROWS - 1) finish(false);
            else {
              const left = colorsLeft(board);
              if (!left.includes(cur.current)) cur.current = pick();
              if (!left.includes(nxt.current)) nxt.current = pick();
            }
          }
        }
      }
    }
    for (const fl of falls.current) {
      fl.life -= dt;
      if (!fl.pop) (fl.vy += 1400 * dt), (fl.y += fl.vy * dt);
    }
    falls.current = falls.current.filter((fl) => fl.life > 0 && fl.y < H + R);

    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = p.error;
    ctx.globalAlpha = 0.35;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(0, DANGER);
    ctx.lineTo(W, DANGER);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    const ball = (x: number, y: number, color: number, alpha = 1, r = R - 1) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = HUES[color % HUES.length];
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    };
    board.grid.forEach((row, r) => row.forEach((v, c) => v !== null && c < colsIn(board, r) && ball(...pos(board, r, c), v)));
    for (const fl of falls.current) ball(fl.x, fl.y, fl.color, fl.pop ? fl.life * 4 : 1, fl.pop ? (R - 1) * (1 + (0.25 - fl.life) * 2) : R - 1);
    if (fly.current) ball(fly.current.x, fly.current.y, fly.current.color);
    if (guide && st.current === "playing" && !fly.current) {
      // Dotted aim line with up to one wall bounce.
      ctx.fillStyle = p.muted;
      let x = SX;
      let y = SY;
      let vx = Math.cos(angle.current);
      const vy = Math.sin(angle.current);
      for (let i = 0; i < 28 && y > R; i++) {
        x += vx * 14;
        y += vy * 14;
        if (x < R || x > W - R) vx = -vx;
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = p.text;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(SX, SY);
    ctx.lineTo(SX + Math.cos(angle.current) * 34, SY + Math.sin(angle.current) * 34);
    ctx.stroke();
    if (st.current !== "ready") {
      ball(SX, SY, cur.current);
      ball(SX + 60, SY, nxt.current, 0.9, R - 5);
      ctx.fillStyle = p.muted;
      ctx.font = "500 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t.next, SX + 60, SY + R + 6);
      ctx.textAlign = "start";
      ctx.fillText(fmt(t.shotsUntilRow, { n: LEVELS[level].every - misses.current }), 10, SY + 4);
    }
    if (st.current === "over" && won.current) overlay(ctx, W, H, p, t.cleared, fmt(t.finalScore, { score: pts.current }));
    else statusOverlay(ctx, W, H, p, st.current, t, st.current === "over" ? { sub: fmt(t.finalScore, { score: pts.current }) } : undefined);
    void COLS;
  });

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.difficulty} showLabel value={level} onChange={(v) => (setLevel(v), setStatus("ready"))} options={[{ value: "easy", label: t.easy }, { value: "normal", label: t.normal }, { value: "hard", label: t.hard }]} />
        <Check label={t.aimGuide} v={guide} set={setGuide} />
      </Controls>
      <GameBar t={t} status={status} onStart={start} onPause={pause} onRestart={start} stats={[{ label: t.score, value: score }, { label: t.best, value: best }, { label: t.difficulty, value: t[level] }]}>
        <Button variant="ghost" size="sm" onClick={swap} disabled={status !== "playing"}>
          {t.swap}
        </Button>
      </GameBar>
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={430} />
      <TouchPad t={t} onKey={key} up={false} action=" " actionLabel={t.shoot} />
      <Help>{t.help}</Help>
    </div>
  );
}
