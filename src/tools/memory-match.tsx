"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  Bell, Camera, Cloud, Compass, Cookie, Crown, Flame, Gift, Globe, Headphones, Heart, Key, Lightbulb, Moon, Palette, Puzzle, RefreshCw, Rocket, Snowflake, Star, Sun, Trophy, Zap,
} from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { shuffle } from "./_games-sc/rng";
import { Banner, clock, useClock, useSaved } from "./_games-sc/ui";

const FACES = [Heart, Star, Sun, Moon, Cloud, Flame, Snowflake, Rocket, Crown, Gift, Bell, Camera, Compass, Globe, Key, Lightbulb, Headphones, Puzzle, Trophy, Palette, Zap, Cookie];
// Face colours are game data (each pair has its own colour), not UI chrome.
const COLOURS = ["#e5484d", "#f5b301", "#16a34a", "#2563eb", "#7c3aed", "#db2777", "#0891b2", "#ea580c"] as const;

const SIZES = { "4x3": [4, 3], "4x4": [4, 4], "6x4": [6, 4], "6x5": [6, 5], "6x6": [6, 6] } as const;
type Size = keyof typeof SIZES;

type Card = { face: number; matched: boolean };

function deal(size: Size): Card[] {
  const [w, h] = SIZES[size];
  const pairs = (w * h) / 2;
  const faces = shuffle(FACES.map((_, i) => i)).slice(0, pairs);
  return shuffle([...faces, ...faces]).map((face) => ({ face, matched: false }));
}

export default function MemoryMatch({ t }: ToolProps) {
  const [size, setSize] = useState<Size>("4x4");
  const [cards, setCards] = useState<Card[]>(() => deal("4x4"));
  const [up, setUp] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [gameId, setGameId] = useState(0);
  const [best, setBest] = useSaved<Record<string, { moves: number; secs: number }>>("memory-match:best", {});
  const lock = useRef(false);

  const restart = (s = size) => {
    setCards(deal(s));
    setUp([]);
    setMoves(0);
    lock.current = false;
    setGameId((g) => g + 1);
  };

  const done = cards.every((c) => c.matched);
  const started = moves > 0 || up.length > 0;
  const secs = useClock(started && !done, gameId);
  const counted = useRef(-1);
  useEffect(() => {
    if (!done || counted.current === gameId) return;
    counted.current = gameId;
    const b = best[size];
    if (!b || moves < b.moves || (moves === b.moves && secs < b.secs)) setBest((x) => ({ ...x, [size]: { moves, secs } }));
  }, [done, gameId, best, size, moves, secs, setBest]);

  const flip = (i: number) => {
    if (lock.current || cards[i].matched || up.includes(i)) return;
    const next = [...up, i];
    setUp(next);
    if (next.length < 2) return;
    setMoves((m) => m + 1);
    const [a, b] = next;
    if (cards[a].face === cards[b].face) {
      setCards((cs) => cs.map((c, k) => (k === a || k === b ? { ...c, matched: true } : c)));
      setUp([]);
    } else {
      lock.current = true;
      setTimeout(() => {
        setUp([]);
        lock.current = false;
      }, 800);
    }
  };

  const [w] = SIZES[size];
  const pairsFound = cards.filter((c) => c.matched).length / 2;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={size} onChange={(v) => { setSize(v); restart(v); }} label={t.gridSize} showLabel options={(Object.keys(SIZES) as Size[]).map((k) => ({ value: k, label: fmt(t.pairsOpt, { size: k.replace("x", " x "), n: (SIZES[k][0] * SIZES[k][1]) / 2 }) }))} />
        <Button variant="primary" onClick={() => restart()} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.newGame}
        </Button>
      </Controls>

      <Stats>
        <Stat label={t.moves} value={moves} live />
        <Stat label={t.pairs} value={`${pairsFound} / ${cards.length / 2}`} />
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.best} value={best[size] ? fmt(t.bestValue, { moves: best[size].moves, time: clock(best[size].secs) }) : "-"} />
      </Stats>

      {done && <Banner tone="win">{fmt(t.won, { moves, time: clock(secs) })}</Banner>}

      <div dir="ltr" role="grid" aria-label={t.board} className="mx-auto grid max-w-2xl gap-2 sm:gap-3" style={{ gridTemplateColumns: `repeat(${w}, minmax(0, 1fr))` }}>
        {cards.map((card, i) => {
          const shown = card.matched || up.includes(i);
          const Icon = FACES[card.face];
          return (
            <button
              key={`${gameId}-${i}`}
              type="button"
              onClick={() => flip(i)}
              aria-label={shown ? fmt(t.cardShown, { n: i + 1, face: t[`face${card.face}`] ?? String(card.face + 1) }) : fmt(t.cardHidden, { n: i + 1 })}
              aria-pressed={shown}
              className={cn(
                "grid aspect-square place-items-center rounded-xl border-2 transition-all duration-200 focus-visible:shadow-focus focus-visible:outline-none",
                shown ? "border-border bg-surface-card" : "border-transparent bg-brand-primary hover:opacity-90",
                card.matched && "opacity-60",
              )}
            >
              {shown ? <Icon className="h-1/2 w-1/2" style={{ color: COLOURS[card.face % COLOURS.length] }} aria-hidden="true" /> : <span className="h-3 w-3 rounded-full bg-brand-on-primary/40" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
