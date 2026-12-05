"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Controls, Check, Stat, Stats, fmt, type ToolProps } from "./kit";
import { GameCanvas, HUES, Help, overlay, prep, useBest, useKeys, useLoop, usePalette, type PointerInfo } from "./_arcade-sc/shell";
import { BR, LEVELS, MAX_POWER, POCKETS, PR, TH, TW, firstContact, moving, setup, step, type PBall } from "./_arcade-sc/billiards";
import { Play, RotateCcw } from "@/components/icons";

const M = 18; // rail width
const W = TW + 2 * M;
const H = TH + 2 * M;
type Phase = "aim" | "rolling" | "won" | "lost";

export default function BilliardsPuzzle({ t }: ToolProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pal = usePalette();
  const [level, setLevel] = useState(0);
  const [phase, setPhaseState] = useState<Phase>("aim");
  const phaseRef = useRef<Phase>("aim");
  const [power, setPower] = useState(55);
  const [guide, setGuide] = useState(true);
  const [shots, setShots] = useState(LEVELS[0].shots);
  const [left, setLeft] = useState(LEVELS[0].balls.length);
  const [cleared, saveCleared] = useBest("billiards-puzzle");
  const balls = useRef<PBall[]>(setup(0));
  const aim = useRef(0);
  const scratch = useRef(false);
  const pottedThisShot = useRef(0);

  const setPhase = (p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const load = (n: number) => {
    const L = ((n % LEVELS.length) + LEVELS.length) % LEVELS.length;
    balls.current = setup(L);
    aim.current = 0;
    setLevel(L);
    setShots(LEVELS[L].shots);
    setLeft(LEVELS[L].balls.length);
    setPhase("aim");
  };
  const cue = () => balls.current[0];
  const shoot = () => {
    if (phaseRef.current !== "aim") return;
    const sp = (power / 100) * MAX_POWER;
    cue().vx = Math.cos(aim.current) * sp;
    cue().vy = Math.sin(aim.current) * sp;
    scratch.current = false;
    pottedThisShot.current = 0;
    setShots((s) => s - 1);
    setPhase("rolling");
  };

  useKeys(
    (k, down, e) => {
      if (!down) return;
      const fine = e.shiftKey ? 0.004 : 0.03;
      if (k === "ArrowLeft" || k === "a") aim.current -= fine;
      else if (k === "ArrowRight" || k === "d") aim.current += fine;
      else if (k === "ArrowUp" || k === "w") setPower((p) => Math.min(100, p + 5));
      else if (k === "ArrowDown" || k === "s") setPower((p) => Math.max(5, p - 5));
      else if (k === " " || k === "Enter") {
        if (phaseRef.current === "aim") shoot();
        else if (phaseRef.current === "won") load(level + 1);
        else if (phaseRef.current === "lost") load(level);
      } else if (k === "r") load(level);
    },
    true,
  );

  const onPointer = (p: PointerInfo) => {
    if (phaseRef.current === "won" && p.type === "down") return load(level + 1);
    if (phaseRef.current === "lost" && p.type === "down") return load(level);
    if (phaseRef.current !== "aim") return;
    const c = cue();
    const x = p.x - M;
    const y = p.y - M;
    if (Math.hypot(x - c.x, y - c.y) > BR) aim.current = Math.atan2(y - c.y, x - c.x);
  };

  useLoop((dt) => {
    const bs = balls.current;
    if (phaseRef.current === "rolling") {
      const n = 8;
      for (let i = 0; i < n; i++) {
        for (const b of step(bs, dt / n)) {
          if (b.cue) scratch.current = true;
          else pottedThisShot.current++;
        }
      }
      if (!moving(bs)) {
        const remaining = bs.filter((b) => !b.cue && !b.potted).length;
        setLeft(remaining);
        if (scratch.current) {
          // Cue ball back on its start spot (nudged off any ball sitting there).
          const L = LEVELS[level];
          const c = bs[0];
          c.potted = false;
          c.x = L.cue[0] * TW;
          c.y = L.cue[1] * TH;
          for (let k = 0; k < 20 && bs.some((b) => b !== c && !b.potted && Math.hypot(b.x - c.x, b.y - c.y) < 2 * BR + 1); k++) c.y += k % 2 ? -(k + 1) * 4 : (k + 1) * 4;
        }
        if (remaining === 0) {
          saveCleared(level + 1);
          setPhase("won");
        } else setPhase(shotsLeftRef() <= 0 ? "lost" : "aim");
      }
    }
    const ctx = prep(canvas.current, W, H);
    if (!ctx) return;
    const p = pal.current;
    ctx.fillStyle = p.dark ? "#3f2a1c" : "#7c4a2a";
    ctx.beginPath();
    ctx.roundRect(0, 0, W, H, 14);
    ctx.fill();
    ctx.fillStyle = p.dark ? "#14532d" : "#15803d";
    ctx.fillRect(M, M, TW, TH);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.beginPath();
    ctx.arc(M + TW * 0.25, M + TH / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(M + TW * 0.25, M, 1, TH);
    ctx.fillStyle = "#0b0b0b";
    for (const [px, py] of POCKETS) {
      ctx.beginPath();
      ctx.arc(M + px, M + py, PR - 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const c = bs[0];
    if (phaseRef.current === "aim" && guide && !c.potted) {
      const dx = Math.cos(aim.current);
      const dy = Math.sin(aim.current);
      const f = firstContact(bs, c, dx, dy);
      const len = Math.min(f.ball ? f.t : 2000, 2000);
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(M + c.x, M + c.y);
      ctx.lineTo(M + c.x + dx * len, M + c.y + dy * len);
      ctx.stroke();
      ctx.setLineDash([]);
      if (f.ball) {
        const gx = c.x + dx * f.t;
        const gy = c.y + dy * f.t;
        ctx.beginPath();
        ctx.arc(M + gx, M + gy, BR, 0, Math.PI * 2);
        ctx.stroke();
        // Direction the object ball will take.
        const nx = f.ball.x - gx;
        const ny = f.ball.y - gy;
        const nl = Math.hypot(nx, ny) || 1;
        ctx.strokeStyle = "rgba(250,204,21,0.9)";
        ctx.beginPath();
        ctx.moveTo(M + f.ball.x, M + f.ball.y);
        ctx.lineTo(M + f.ball.x + (nx / nl) * 70, M + f.ball.y + (ny / nl) * 70);
        ctx.stroke();
      }
    }
    for (const b of bs) {
      if (b.potted) continue;
      ctx.fillStyle = b.cue ? "#f8fafc" : HUES[b.color % HUES.length];
      ctx.beginPath();
      ctx.arc(M + b.x, M + b.y, BR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.arc(M + b.x - 3, M + b.y - 3, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (phaseRef.current === "aim" && !c.potted) {
      // Cue stick, pulled back with power.
      const back = 14 + (power / 100) * 30;
      const dx = Math.cos(aim.current);
      const dy = Math.sin(aim.current);
      ctx.strokeStyle = "#d6b98c";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(M + c.x - dx * back, M + c.y - dy * back);
      ctx.lineTo(M + c.x - dx * (back + 150), M + c.y - dy * (back + 150));
      ctx.stroke();
    }
    if (phaseRef.current === "won") overlay(ctx, W, H, p, t.solved, t.nextHint);
    if (phaseRef.current === "lost") overlay(ctx, W, H, p, t.outOfShots, t.retryHint);
  });
  const shotsRef = useRef(shots);
  shotsRef.current = shots;
  const shotsLeftRef = () => shotsRef.current;

  return (
    <div className="space-y-4">
      <Controls>
        <Slider label={t.power} value={power} onChange={setPower} min={5} max={100} step={1} showValue formatValue={(v) => `${v}%`} className="min-w-48 flex-1" />
        <Check label={t.aimGuide} v={guide} set={setGuide} />
      </Controls>
      <Stats className="grid-cols-3 sm:grid-cols-3 lg:grid-cols-3">
        <Stat label={t.level} value={`${level + 1} / ${LEVELS.length}`} />
        <Stat label={t.shotsLeft} value={shots} />
        <Stat label={t.ballsLeft} value={left} />
      </Stats>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={shoot} disabled={phase !== "aim"}>
          <Play className="h-4 w-4" aria-hidden="true" />
          {t.shoot}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => load(level)}>
          <RotateCcw className="h-4 w-4" aria-hidden="true" />
          {t.retry}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => load(level - 1)}>
          {t.prevLevel}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => load(level + 1)} disabled={level + 1 > cleared}>
          {t.nextLevel}
        </Button>
      </div>
      <GameCanvas canvasRef={canvas} w={W} h={H} label={t.canvasLabel} onPointer={onPointer} maxWidth={620} />
      <Help>{fmt(t.help, { cleared })}</Help>
    </div>
  );
}
