"use client";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RefreshCw, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { canMove, move, spawn, type Dir, type Grid } from "./_games-sc/merge2048";
import { randInt } from "./_games-sc/rng";
import { Banner, useSaved, useSwipe } from "./_games-sc/ui";

type State = { grid: Grid; score: number };

function fresh(size: number): State {
  return { grid: spawn(spawn(Array(size * size).fill(0), randInt), randInt), score: 0 };
}

// Tile colours are game data. The 512/1024 step sits between warning and error and has no token.
const TILE = { orange: "#e8590c" } as const;

// Tile colour by power of two: brand tint that deepens, then warm colours for the big tiles.
function tileClass(v: number): string {
  if (v <= 2) return "bg-surface-section text-text-primary";
  if (v <= 4) return "bg-brand-primary-light text-text-primary";
  if (v <= 8) return "bg-brand-primary/40 text-text-primary";
  if (v <= 16) return "bg-brand-primary/60 text-white";
  if (v <= 32) return "bg-brand-primary/80 text-white";
  if (v <= 64) return "bg-brand-primary text-white";
  if (v <= 256) return "bg-semantic-warning text-white";
  if (v <= 1024) return "text-white"; // background from TILE.orange (style)
  return "bg-semantic-error text-white";
}

export default function NumberMerge({ t }: ToolProps) {
  const [size, setSize] = useState(4);
  const [state, setState] = useState<State>(() => fresh(4));
  const [prev, setPrev] = useState<State | null>(null);
  const [best, setBest] = useSaved<Record<string, number>>("2048:best", {});
  const [keepGoing, setKeepGoing] = useState(false);
  const [moves, setMoves] = useState(0);

  const restart = useCallback((s = size) => {
    setState(fresh(s));
    setPrev(null);
    setKeepGoing(false);
    setMoves(0);
  }, [size]);
  useEffect(() => restart(size), [size, restart]);

  const maxTile = Math.max(...state.grid);
  const won = maxTile >= 2048 && !keepGoing;
  const lost = !canMove(state.grid, size);

  const go = useCallback(
    (d: Dir) => {
      if (won || lost) return;
      const r = move(state.grid, size, d);
      if (!r.moved) return;
      setPrev(state);
      const next = { grid: spawn(r.grid, randInt), score: state.score + r.gained };
      setState(next);
      setMoves((m) => m + 1);
      if (next.score > (best[size] ?? 0)) setBest((b) => ({ ...b, [size]: next.score }));
    },
    [state, size, won, lost, best, setBest],
  );

  useEffect(() => {
    const map: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", w: "up", s: "down", a: "left", d: "right", W: "up", S: "down", A: "left", D: "right" };
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea,[role=radiogroup],[role=listbox]")) return;
      const d = map[e.key];
      if (!d) return;
      e.preventDefault();
      go(d);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const swipe = useSwipe(go);
  const fontFor = (v: number) => (v >= 1024 ? (size >= 5 ? "text-base" : "text-2xl") : v >= 128 ? (size >= 5 ? "text-xl" : "text-3xl") : size >= 5 ? "text-2xl" : "text-4xl");

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={String(size)} onChange={(v) => setSize(Number(v))} label={t.boardSize} showLabel options={[3, 4, 5, 6].map((n) => ({ value: String(n), label: `${n} x ${n}` }))} />
        <Button variant="primary" onClick={() => restart()} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.newGame}
        </Button>
        <Button variant="secondary" onClick={() => prev && (setState(prev), setPrev(null))} disabled={!prev} className="gap-1.5">
          <Undo2 size={15} aria-hidden="true" />
          {t.undo}
        </Button>
      </Controls>

      <Stats>
        <Stat label={t.score} value={state.score} live />
        <Stat label={t.best} value={Math.max(best[size] ?? 0, state.score)} />
        <Stat label={t.biggest} value={maxTile} />
        <Stat label={t.moves} value={moves} />
      </Stats>

      <div className="flex flex-col items-center gap-3">
        {(won || lost) && (
          <Banner tone={won ? "win" : "lose"} className="flex w-full max-w-md flex-wrap items-center justify-between gap-2">
            <span>{won ? t.won : fmt(t.lost, { score: state.score })}</span>
            {won ? (
              <Button size="sm" variant="secondary" onClick={() => setKeepGoing(true)}>
                {t.keepGoing}
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => restart()}>
                {t.tryAgain}
              </Button>
            )}
          </Banner>
        )}
        <div
          dir="ltr"
          role="grid"
          aria-label={fmt(t.boardLabel, { score: state.score })}
          {...swipe}
          className="grid w-full max-w-md touch-none select-none gap-2 rounded-2xl border border-border bg-surface-muted p-2 sm:gap-3 sm:p-3"
          style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}
        >
          {state.grid.map((v, i) => (
            <div key={i} role="gridcell" aria-label={v ? String(v) : t.empty} className={cn("grid aspect-square place-items-center rounded-xl font-bold tabular-nums transition-colors", v ? tileClass(v) : "bg-surface-card/60", fontFor(v))} style={v > 256 && v <= 1024 ? { backgroundColor: TILE.orange } : undefined}>
              {v || ""}
            </div>
          ))}
        </div>
        {/* On-screen arrows for keyboard-less devices and switch users. */}
        <div dir="ltr" className="grid grid-cols-3 gap-1">
          <span />
          <IconButton label={t.up} variant="secondary" onClick={() => go("up")}><ArrowUp /></IconButton>
          <span />
          <IconButton label={t.left} variant="secondary" onClick={() => go("left")}><ArrowLeft /></IconButton>
          <IconButton label={t.down} variant="secondary" onClick={() => go("down")}><ArrowDown /></IconButton>
          <IconButton label={t.right} variant="secondary" onClick={() => go("right")}><ArrowRight /></IconButton>
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
