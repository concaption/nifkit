"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { RotateCcw, Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";

type Mode = "show" | "find" | "name" | "color";
const FILES = "abcdefgh";
const nameOf = (sq: number) => FILES[sq % 8] + (Math.floor(sq / 8) + 1);
/** a1 is dark: a square is light when file + rank (0-based) is odd. */
const isLight = (sq: number) => ((sq % 8) + Math.floor(sq / 8)) % 2 === 1;
const parseSq = (s: string) => {
  const m = /^\s*([a-h])\s*([1-8])\s*$/i.exec(s);
  return m ? (+m[2] - 1) * 8 + FILES.indexOf(m[1].toLowerCase()) : -1;
};

export default function RandomChessSquare({ t }: ToolProps) {
  const [mode, setMode] = useState<Mode>("show");
  const [black, setBlack] = useState(false);
  const [coords, setCoords] = useState(true);
  const [sq, setSq] = useState(() => 28);
  const [flash, setFlash] = useState<{ sq: number; ok: boolean } | null>(null);
  const [guess, setGuess] = useState("");
  const [score, setScore] = useState({ right: 0, total: 0, streak: 0, best: 0, ms: 0 });
  const [feedback, setFeedback] = useState("");
  const [focus, setFocus] = useState(0);
  const since = useRef(0);
  const board = useRef<HTMLDivElement>(null);

  const next = useCallback(() => {
    setSq((prev) => {
      let n = randInt(64);
      while (n === prev) n = randInt(64);
      return n;
    });
    setGuess("");
    since.current = performance.now();
  }, []);
  useEffect(() => {
    setSq(randInt(64));
    since.current = performance.now();
  }, []);

  const reset = () => {
    setScore({ right: 0, total: 0, streak: 0, best: 0, ms: 0 });
    setFeedback("");
    next();
  };
  useEffect(reset, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const answer = (ok: boolean, shownSq: number, correctText: string) => {
    const ms = performance.now() - since.current;
    setScore((s) => {
      const streak = ok ? s.streak + 1 : 0;
      return { right: s.right + (ok ? 1 : 0), total: s.total + 1, streak, best: Math.max(s.best, streak), ms: s.ms + ms };
    });
    setFlash({ sq: shownSq, ok });
    setFeedback(ok ? fmt(t.right, { s: (ms / 1000).toFixed(2) }) : fmt(t.wrong, { a: correctText }));
    setTimeout(() => setFlash(null), 700);
    next();
  };

  const clickSquare = (n: number) => {
    setFocus(n);
    if (mode === "find") answer(n === sq, n, nameOf(sq));
    else if (mode === "show") setSq(n);
  };

  // Light/dark answers from the keyboard (L / D) while in that drill.
  useEffect(() => {
    if (mode !== "color") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea")) return;
      const k = e.key.toLowerCase();
      if (k === "l" || k === "d") answer((k === "l") === isLight(sq), sq, isLight(sq) ? t.light : t.dark);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Squares in screen order: rank 8 at the top for White, rank 1 at the top for Black.
  const order: number[] = [];
  for (let r = 0; r < 8; r++)
    for (let f = 0; f < 8; f++) {
      const rank = black ? r : 7 - r;
      const file = black ? 7 - f : f;
      order.push(rank * 8 + file);
    }

  const moveFocus = (e: React.KeyboardEvent, n: number) => {
    const i = order.indexOf(n);
    const step: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 8, ArrowUp: -8 };
    const d = step[e.key];
    if (!d) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(63, i + d));
    setFocus(order[j]);
    board.current?.querySelectorAll<HTMLButtonElement>("button")[j]?.focus();
  };

  const highlight = mode === "show" || mode === "name";
  const avg = score.total ? score.ms / score.total / 1000 : 0;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          showLabel
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "show", label: t.m_show },
            { value: "find", label: t.m_find },
            { value: "name", label: t.m_name },
            { value: "color", label: t.m_color },
          ]}
        />
        <Check label={t.asBlack} v={black} set={setBlack} />
        <Check label={t.coords} v={coords} set={setCoords} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Panel className="flex justify-center">
          <div className="w-full max-w-[30rem]" dir="ltr">
            <div ref={board} role="grid" aria-label={t.board} className="grid aspect-square w-full grid-cols-8 overflow-hidden rounded-lg border border-border">
              {order.map((n, i) => {
                const lit = isLight(n);
                const hot = highlight && n === sq;
                const fl = flash?.sq === n ? (flash.ok ? "ok" : "bad") : null;
                const row = Math.floor(i / 8),
                  col = i % 8;
                return (
                  <button
                    key={n}
                    type="button"
                    tabIndex={n === focus ? 0 : -1}
                    aria-label={coords || mode === "show" ? nameOf(n) : t.squareBtn}
                    onClick={() => clickSquare(n)}
                    onKeyDown={(e) => moveFocus(e, n)}
                    onFocus={() => setFocus(n)}
                    className="relative focus-visible:z-10 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-[-3px] focus-visible:outline-[#1d4ed8]"
                    style={{ background: fl === "ok" ? "#4ade80" : fl === "bad" ? "#f87171" : hot ? (lit ? "#f6e27a" : "#d9b53b") : lit ? "#f0d9b5" : "#b58863" }}
                  >
                    {coords && col === 0 && <span className={cn("absolute start-0.5 top-0.5 text-[10px] font-semibold sm:text-xs", lit ? "text-[#b58863]" : "text-[#f0d9b5]")}>{Math.floor(n / 8) + 1}</span>}
                    {coords && row === 7 && <span className={cn("absolute bottom-0.5 end-1 text-[10px] font-semibold sm:text-xs", lit ? "text-[#b58863]" : "text-[#f0d9b5]")}>{FILES[n % 8]}</span>}
                    {hot && <span className="absolute inset-[18%] rounded-full border-4 border-[#1f2937]/60" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel className="space-y-4 text-center" aria-live="polite">
            {mode === "show" && (
              <>
                <p className="text-sm text-text-secondary">{t.randomSquare}</p>
                <p className="font-mono text-6xl font-bold text-text-primary" dir="ltr">
                  {nameOf(sq)}
                </p>
                <p className="text-sm text-text-secondary">{isLight(sq) ? t.lightSquare : t.darkSquare}</p>
                <Button variant="primary" className="gap-1.5" onClick={next}>
                  <Shuffle size={15} aria-hidden="true" />
                  {t.newSquare}
                </Button>
              </>
            )}
            {mode === "find" && (
              <>
                <p className="text-sm text-text-secondary">{t.clickThis}</p>
                <p className="font-mono text-6xl font-bold text-text-primary" dir="ltr">
                  {nameOf(sq)}
                </p>
              </>
            )}
            {mode === "name" && (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const g = parseSq(guess);
                  if (g < 0) return setFeedback(t.typeLike);
                  answer(g === sq, sq, nameOf(sq));
                }}
              >
                <p className="text-sm text-text-secondary">{t.nameThis}</p>
                <Input label={t.yourAnswer} value={guess} onChange={(e) => setGuess(e.target.value)} placeholder="e4" dir="ltr" autoComplete="off" maxLength={2} className="text-center font-mono text-2xl" />
                <Button type="submit" variant="primary" className="w-full">
                  {t.check}
                </Button>
              </form>
            )}
            {mode === "color" && (
              <>
                <p className="text-sm text-text-secondary">{t.whatColor}</p>
                <p className="font-mono text-6xl font-bold text-text-primary" dir="ltr">
                  {nameOf(sq)}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="secondary" onClick={() => answer(isLight(sq), sq, t.dark)}>
                    {t.light} <Kbd>L</Kbd>
                  </Button>
                  <Button variant="secondary" onClick={() => answer(!isLight(sq), sq, t.light)}>
                    {t.dark} <Kbd>D</Kbd>
                  </Button>
                </div>
              </>
            )}
            {feedback && mode !== "show" && <p className="text-sm font-medium text-text-primary">{feedback}</p>}
          </Panel>
          {mode !== "show" && (
            <>
              <Stats className="grid-cols-2 sm:grid-cols-2 lg:grid-cols-2">
                <Stat label={t.score} value={`${score.right} / ${score.total}`} />
                <Stat label={t.accuracy} value={score.total ? `${Math.round((score.right / score.total) * 100)}%` : "-"} />
                <Stat label={t.streak} value={`${score.streak} (${fmt(t.bestN, { n: score.best })})`} />
                <Stat label={t.avgTime} value={score.total ? `${avg.toFixed(2)} s` : "-"} />
              </Stats>
              <Button variant="ghost" className="gap-1.5" onClick={reset}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.resetScore}
              </Button>
            </>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.tip}</p>
    </div>
  );
}
