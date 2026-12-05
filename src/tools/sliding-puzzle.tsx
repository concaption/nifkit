"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RefreshCw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { isSolved, scramble, slideAt, solvedBoard } from "./_games-sc/slide";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, useClock, useSaved, useSwipe } from "./_games-sc/ui";

export default function SlidingPuzzle({ t }: ToolProps) {
  const [n, setN] = useState(4);
  const [board, setBoard] = useState<number[]>(() => scramble(4, randInt));
  const [moves, setMoves] = useState(0);
  const [gameId, setGameId] = useState(0);
  const [showTarget, setShowTarget] = useState(false);
  const [best, setBest] = useSaved<Record<string, number>>("sliding-puzzle:best", {});
  const counted = useRef(-1);

  const restart = useCallback((size: number) => {
    setBoard(scramble(size, randInt));
    setMoves(0);
    setGameId((g) => g + 1);
  }, []);

  const solved = isSolved(board);
  const secs = useClock(moves > 0 && !solved, gameId);
  useEffect(() => {
    if (!solved || !moves || counted.current === gameId) return;
    counted.current = gameId;
    if (!best[n] || moves < best[n]) setBest((b) => ({ ...b, [n]: moves }));
  }, [solved, moves, gameId, best, n, setBest]);

  const tap = useCallback(
    (i: number) => {
      if (solved) return;
      const next = slideAt(board, n, i);
      if (!next) return;
      setBoard(next);
      setMoves((m) => m + 1);
    },
    [board, n, solved],
  );

  // Arrow keys move the tile next to the gap in that direction (the tile slides the way the arrow points).
  const dirMove = useCallback(
    (d: "up" | "down" | "left" | "right") => {
      const g = board.indexOf(0);
      const r = Math.floor(g / n), c = g % n;
      const src = d === "up" ? (r < n - 1 ? g + n : -1) : d === "down" ? (r > 0 ? g - n : -1) : d === "left" ? (c < n - 1 ? g + 1 : -1) : c > 0 ? g - 1 : -1;
      if (src >= 0) tap(src);
    },
    [board, n, tap],
  );
  const swipe = useSwipe(dirMove);

  const onKey = (e: React.KeyboardEvent) => {
    const map: Record<string, "up" | "down" | "left" | "right"> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    const d = map[e.key];
    if (!d) return;
    e.preventDefault();
    dirMove(d);
  };

  const shown = showTarget ? solvedBoard(n) : board;
  const font = n >= 5 ? "text-xl" : n === 4 ? "text-2xl sm:text-3xl" : "text-3xl sm:text-4xl";

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={String(n)} onChange={(v) => { setN(Number(v)); restart(Number(v)); }} label={t.size} showLabel options={[3, 4, 5].map((k) => ({ value: String(k), label: `${k} x ${k}` }))} />
        <Button variant="primary" onClick={() => restart(n)} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.shuffle}
        </Button>
        <Check label={t.showTarget} v={showTarget} set={setShowTarget} />
      </Controls>

      <Stats>
        <Stat label={t.moves} value={moves} live />
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.best} value={best[n] ? fmt(t.movesValue, { n: best[n] }) : "-"} />
        <Stat label={t.minimumNote} value={n === 3 ? "31" : n === 4 ? "80" : "-"} hint={t.minimumHint} />
      </Stats>

      {solved && moves > 0 && <Banner tone="win">{fmt(t.won, { moves, time: clock(secs) })}</Banner>}

      <div
        dir="ltr"
        role="grid"
        tabIndex={0}
        aria-label={t.board}
        aria-describedby="sp-help"
        onKeyDown={onKey}
        {...swipe}
        className="mx-auto grid w-full max-w-sm touch-none select-none gap-1.5 rounded-2xl border border-border bg-surface-muted p-2 focus-visible:shadow-focus focus-visible:outline-none"
        style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
      >
        {shown.map((v, i) => (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            onClick={() => !showTarget && tap(i)}
            aria-label={v ? fmt(t.tile, { n: v }) : t.gap}
            className={cn(
              "grid aspect-square place-items-center rounded-xl font-bold tabular-nums transition-colors",
              font,
              v === 0 ? "bg-transparent" : v === i + 1 ? "bg-brand-primary text-brand-on-primary" : "bg-surface-card text-text-primary shadow-xs hover:bg-surface-section",
            )}
          >
            {v || ""}
          </button>
        ))}
      </div>
      <p id="sp-help" className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
