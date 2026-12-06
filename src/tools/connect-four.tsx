"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowDown, RefreshCw, RotateCcw, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { COLS, ROWS, bestColumn, dropRow, empty, findWin, type Board, type Disc } from "./_games-sc/connect4";
import { randInt } from "./_games-sc/rng";
import { Banner, useSaved } from "./_games-sc/ui";

type Level = "easy" | "medium" | "hard";
const DEPTH: Record<Level, number> = { easy: 2, medium: 4, hard: 8 };
// Disc colours are game data (red and yellow players), not UI chrome.
const DISC = { 1: "#e5484d", 2: "#f5b301" } as const;

export default function ConnectFour({ t }: ToolProps) {
  const [opp, setOpp] = useState<"ai" | "friend">("ai");
  const [level, setLevel] = useState<Level>("medium");
  const [first, setFirst] = useState<"you" | "ai">("you");
  const [history, setHistory] = useState<Board[]>([empty()]);
  const [col, setCol] = useState(3);
  const [score, setScore] = useSaved("connect-four:score", { p1: 0, p2: 0, draw: 0 });
  const [counted, setCounted] = useState(false);

  const board = history[history.length - 1];
  const moves = board.filter(Boolean).length;
  const turn: Disc = moves % 2 === 0 ? 1 : 2;
  const human: Disc = first === "you" ? 1 : 2;
  const ai: Disc = human === 1 ? 2 : 1;
  const win = findWin(board);
  const draw = !win && moves === ROWS * COLS;
  const over = !!win || draw;
  const aiTurn = opp === "ai" && turn === ai && !over;

  const reset = () => {
    setHistory([empty()]);
    setCounted(false);
  };

  const drop = (c: number) => {
    if (over) return;
    const r = dropRow(board, c);
    if (r < 0) return;
    const n = board.slice();
    n[r * COLS + c] = turn;
    setHistory((h) => [...h, n]);
  };

  useEffect(() => {
    if (!aiTurn) return;
    const id = setTimeout(() => {
      // Easy also plays a random legal move now and then so it is beatable.
      const legal = Array.from({ length: COLS }, (_, c) => c).filter((c) => dropRow(board, c) >= 0);
      const c = level === "easy" && randInt(3) === 0 ? legal[randInt(legal.length)] : bestColumn(board, ai, DEPTH[level], randInt);
      drop(c);
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiTurn, board]);

  useEffect(() => {
    if (!over || counted) return;
    setCounted(true);
    setScore((s) => (win ? (win.who === 1 ? { ...s, p1: s.p1 + 1 } : { ...s, p2: s.p2 + 1 }) : { ...s, draw: s.draw + 1 }));
  }, [over, counted, win, setScore]);

  const undo = () => {
    if (over) return;
    // Against the computer, step back to your previous turn.
    const steps = opp === "ai" ? (turn === human ? 2 : 1) : 1;
    setHistory((h) => (h.length > steps ? h.slice(0, h.length - steps) : h));
  };

  const name = (d: Disc) => (opp === "ai" ? (d === human ? t.you : t.computer) : fmt(t.player, { p: d }));
  const colour = (d: Disc) => (d === 1 ? t.red : t.yellow);
  const status = win ? fmt(t.wins, { who: name(win.who) }) : draw ? t.draw : aiTurn ? t.thinking : fmt(t.toMove, { who: name(turn), colour: colour(turn) });

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowLeft") setCol((c) => Math.max(0, c - 1));
    else if (e.key === "ArrowRight") setCol((c) => Math.min(COLS - 1, c + 1));
    else if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") !aiTurn && drop(col);
    else if (/^[1-7]$/.test(e.key)) !aiTurn && drop(Number(e.key) - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={opp} onChange={(v) => { setOpp(v); reset(); }} label={t.opponent} showLabel options={[{ value: "ai", label: t.computer }, { value: "friend", label: t.friend }]} />
        {opp === "ai" && (
          <>
            <Segmented value={level} onChange={(v) => { setLevel(v); reset(); }} label={t.level} showLabel options={[{ value: "easy", label: t.easy }, { value: "medium", label: t.medium }, { value: "hard", label: t.hard }]} />
            <Segmented value={first} onChange={(v) => { setFirst(v); reset(); }} label={t.first} showLabel options={[{ value: "you", label: t.youFirst }, { value: "ai", label: t.aiFirst }]} />
          </>
        )}
      </Controls>

      <div className="flex flex-col items-center gap-3">
        <Banner tone={win ? (opp === "ai" && win.who === ai ? "lose" : "win") : "info"} className="w-full max-w-md text-center">
          {status}
        </Banner>
        <div
          dir="ltr"
          tabIndex={0}
          role="grid"
          aria-label={t.board}
          aria-describedby="c4-help"
          onKeyDown={onKey}
          className="w-full max-w-md rounded-2xl bg-brand-primary p-2 shadow-card focus-visible:shadow-focus focus-visible:outline-none sm:p-3"
        >
          <div className="mb-1 grid grid-cols-7 gap-1.5 sm:gap-2" aria-hidden="true">
            {Array.from({ length: COLS }, (_, c) => (
              <div key={c} className={cn("flex h-5 justify-center text-brand-on-primary", c === col && !over ? "opacity-100" : "opacity-0")}>
                <ArrowDown size={16} />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {Array.from({ length: ROWS * COLS }, (_, i) => {
              const c = i % COLS;
              const v = board[i];
              const isWin = win?.cells.includes(i);
              return (
                <button
                  key={i}
                  type="button"
                  tabIndex={-1}
                  onClick={() => !aiTurn && (setCol(c), drop(c))}
                  onMouseEnter={() => setCol(c)}
                  aria-label={fmt(t.cell, { row: Math.floor(i / COLS) + 1, col: c + 1, v: v ? colour(v) : t.emptyCell })}
                  className={cn(
                    "aspect-square rounded-full transition-colors",
                    v === 0 && "bg-surface-page",
                    isWin && "ring-4 ring-white",
                  )}
                  style={v === 1 || v === 2 ? { backgroundColor: DISC[v] } : undefined}
                />
              );
            })}
          </div>
        </div>
        <p id="c4-help" className="text-xs text-text-tertiary">{t.keys}</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={reset} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newGame}
          </Button>
          <Button variant="secondary" onClick={undo} disabled={history.length < 2 || over || aiTurn} className="gap-1.5">
            <Undo2 size={15} aria-hidden="true" />
            {t.undo}
          </Button>
          <Button variant="ghost" onClick={() => setScore({ p1: 0, p2: 0, draw: 0 })} className="gap-1.5">
            <RotateCcw size={15} aria-hidden="true" />
            {t.resetScore}
          </Button>
        </div>
      </div>

      <Stats className="sm:grid-cols-3 lg:grid-cols-3">
        <Stat label={fmt(t.winsOf, { who: `${name(1)} (${t.red})` })} value={score.p1} />
        <Stat label={t.draws} value={score.draw} />
        <Stat label={fmt(t.winsOf, { who: `${name(2)} (${t.yellow})` })} value={score.p2} />
      </Stats>
    </div>
  );
}
