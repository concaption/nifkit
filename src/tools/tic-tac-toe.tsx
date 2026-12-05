"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RefreshCw, RotateCcw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { randInt } from "./_games-sc/rng";
import { Banner, useSaved } from "./_games-sc/ui";

type Cell = "X" | "O" | null;
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function winner(b: Cell[]): { who: "X" | "O"; line: number[] } | null {
  for (const l of LINES) if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]]) return { who: b[l[0]]!, line: l };
  return null;
}

/** Negamax over the full tree (at most 9! leaves); prefers faster wins and slower losses. */
function minimax(b: Cell[], me: "X" | "O", depth = 0): number {
  const w = winner(b);
  if (w) return w.who === me ? 10 - depth : depth - 10;
  if (b.every(Boolean)) return 0;
  const turn = b.filter(Boolean).length % 2 === 0 ? "X" : "O";
  let best = turn === me ? -Infinity : Infinity;
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    b[i] = turn;
    const s = minimax(b, me, depth + 1);
    b[i] = null;
    best = turn === me ? Math.max(best, s) : Math.min(best, s);
  }
  return best;
}

function bestMoves(b: Cell[], me: "X" | "O"): number[] {
  let best = -Infinity;
  let moves: number[] = [];
  for (let i = 0; i < 9; i++) {
    if (b[i]) continue;
    const c = b.slice();
    c[i] = me;
    const s = minimax(c, me, 1);
    if (s > best) [best, moves] = [s, [i]];
    else if (s === best) moves.push(i);
  }
  return moves;
}

type Level = "easy" | "medium" | "hard";
function aiMove(b: Cell[], me: "X" | "O", level: Level): number {
  const empty = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  const random = level === "easy" ? 0.75 : level === "medium" ? 0.3 : 0;
  if (randInt(1000) < random * 1000) return empty[randInt(empty.length)];
  const m = bestMoves(b, me);
  return m[randInt(m.length)];
}

export default function TicTacToe({ t }: ToolProps) {
  const [opp, setOpp] = useState<"ai" | "friend">("ai");
  const [level, setLevel] = useState<Level>("hard");
  const [first, setFirst] = useState<"you" | "ai">("you");
  const [board, setBoard] = useState<Cell[]>(Array(9).fill(null));
  const [score, setScore] = useSaved("tic-tac-toe:score", { x: 0, o: 0, draw: 0 });
  const [counted, setCounted] = useState(false);

  const turn: "X" | "O" = board.filter(Boolean).length % 2 === 0 ? "X" : "O";
  const human = opp === "friend" ? turn : first === "you" ? "X" : "O";
  const ai: "X" | "O" = human === "X" ? "O" : "X";
  const win = winner(board);
  const draw = !win && board.every(Boolean);
  const over = !!win || draw;
  const aiTurn = opp === "ai" && turn === ai && !over;

  const reset = () => {
    setBoard(Array(9).fill(null));
    setCounted(false);
  };

  useEffect(() => {
    if (!aiTurn) return;
    const id = setTimeout(() => {
      setBoard((b) => {
        if (winner(b) || b.every(Boolean)) return b;
        const n = b.slice();
        n[aiMove(b, ai, level)] = ai;
        return n;
      });
    }, 350);
    return () => clearTimeout(id);
  }, [aiTurn, ai, level]);

  useEffect(() => {
    if (!over || counted) return;
    setCounted(true);
    setScore((s) => (win ? (win.who === "X" ? { ...s, x: s.x + 1 } : { ...s, o: s.o + 1 }) : { ...s, draw: s.draw + 1 }));
  }, [over, counted, win, setScore]);

  const play = (i: number) => {
    if (board[i] || over || aiTurn) return;
    const n = board.slice();
    n[i] = turn;
    setBoard(n);
  };

  // Number keys 1-9 map to cells like a phone keypad read left to right, top to bottom.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea")) return;
      if (/^[1-9]$/.test(e.key)) play(Number(e.key) - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const label = (who: "X" | "O") => (opp === "ai" ? (who === human ? t.you : t.computer) : fmt(t.player, { p: who }));
  const status = win ? fmt(t.wins, { who: label(win.who) }) : draw ? t.draw : aiTurn ? t.thinking : fmt(t.toMove, { who: label(turn), mark: turn });

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={opp} onChange={(v) => { setOpp(v); reset(); }} label={t.opponent} showLabel options={[{ value: "ai", label: t.computer }, { value: "friend", label: t.friend }]} />
        {opp === "ai" && (
          <>
            <Segmented value={level} onChange={(v) => { setLevel(v); reset(); }} label={t.level} showLabel options={[{ value: "easy", label: t.easy }, { value: "medium", label: t.medium }, { value: "hard", label: t.unbeatable }]} />
            <Segmented value={first} onChange={(v) => { setFirst(v); reset(); }} label={t.first} showLabel options={[{ value: "you", label: t.youFirst }, { value: "ai", label: t.aiFirst }]} />
          </>
        )}
      </Controls>

      <div className="flex flex-col items-center gap-4">
        <Banner tone={win ? (opp === "ai" && win.who === ai ? "lose" : "win") : "info"} className="w-full max-w-xs text-center">
          {status}
        </Banner>
        <div dir="ltr" role="grid" aria-label={t.board} className="grid w-full max-w-xs grid-cols-3 gap-2">
          {board.map((v, i) => (
            <button
              key={i}
              type="button"
              onClick={() => play(i)}
              disabled={!!v || over || aiTurn}
              aria-label={fmt(t.cell, { n: i + 1, v: v ?? t.empty })}
              className={cn(
                "aspect-square rounded-2xl border-2 border-border bg-surface-card text-5xl font-bold shadow-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none enabled:hover:border-border-hover enabled:hover:bg-surface-section",
                v === "X" ? "text-brand-primary" : "text-semantic-warning",
                win?.line.includes(i) && "border-semantic-success bg-semantic-success-muted",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button variant="primary" onClick={reset} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newGame}
          </Button>
          <Button variant="ghost" onClick={() => setScore({ x: 0, o: 0, draw: 0 })} className="gap-1.5">
            <RotateCcw size={15} aria-hidden="true" />
            {t.resetScore}
          </Button>
        </div>
      </div>

      <Stats className="sm:grid-cols-3 lg:grid-cols-3">
        <Stat label={fmt(t.winsOf, { who: label("X") + " (X)" })} value={score.x} />
        <Stat label={t.draws} value={score.draw} />
        <Stat label={fmt(t.winsOf, { who: label("O") + " (O)" })} value={score.o} />
      </Stats>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
