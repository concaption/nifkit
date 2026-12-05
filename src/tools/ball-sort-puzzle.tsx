"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Lightbulb, RefreshCw, RotateCcw, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { apply, canMove, generate, isSolved, solve, type Tubes } from "./_games-sc/ballsort";
import { randInt } from "./_games-sc/rng";
import { Banner, useSaved } from "./_games-sc/ui";

const CAP = 4;
// Ball colours are game content; each also has a letter for the "show labels" option.
const BALLS = ["#e5484d", "#2563eb", "#16a34a", "#f5b301", "#7c3aed", "#ea580c", "#0891b2", "#db2777", "#65a30d", "#78350f", "#64748b", "#111827"];
const LETTERS = "RBGYPOCMLNSK";

export default function BallSortPuzzle({ t }: ToolProps) {
  const [colours, setColours] = useSaved("ball-sort:colours", 5);
  const [spare, setSpare] = useState<"2" | "1">("2");
  const [start, setStart] = useState<Tubes>(() => generate(5, CAP, 2, randInt));
  const [hist, setHist] = useState<Tubes[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [labels, setLabels] = useSaved("ball-sort:labels", false);
  const [hint, setHint] = useState<[number, number] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [wins, setWins] = useSaved("ball-sort:wins", 0);
  const [counted, setCounted] = useState(false);

  const tubes = hist.length ? hist[hist.length - 1] : start;
  const solved = isSolved(tubes, CAP);

  const newLevel = (n = colours, s = spare) => {
    // One spare tube makes most big shuffles unsolvable, so it is limited to 7 colours.
    setStart(generate(s === "1" ? Math.min(n, 7) : n, CAP, Number(s), randInt));
    setHist([]);
    setSel(null);
    setHint(null);
    setMsg(null);
    setCounted(false);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => newLevel(colours, spare), [colours, spare]);

  useEffect(() => {
    if (!solved || counted || !hist.length) return;
    setCounted(true);
    setWins((w) => w + 1);
  }, [solved, counted, hist.length, setWins]);

  const tap = (i: number) => {
    if (solved) return;
    setMsg(null);
    if (sel == null) {
      if (tubes[i].length) setSel(i);
      return;
    }
    if (sel === i) return setSel(null);
    if (canMove(tubes, sel, i, CAP)) {
      setHist((h) => [...h, apply(tubes, sel, i, CAP)]);
      setHint(null);
      setSel(null);
    } else setSel(tubes[i].length ? i : null);
  };

  const askHint = () => {
    const path = solve(tubes, CAP);
    if (!path) return setMsg(t.stuck);
    if (!path.length) return;
    setHint(path[0]);
    setSel(null);
  };

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = tubes.length;
    const go = (j: number) => (e.currentTarget.parentElement?.children[j] as HTMLElement | undefined)?.focus();
    if (e.key === "ArrowRight") go((i + 1) % n);
    else if (e.key === "ArrowLeft") go((i - 1 + n) % n);
    else return;
    e.preventDefault();
  };

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-48">
          <Slider label={t.colours} min={3} max={spare === "1" ? 7 : 12} value={spare === "1" ? Math.min(colours, 7) : colours} onChange={setColours} thumbLabel={t.colours} showValue />
        </div>
        <Segmented value={spare} onChange={setSpare} label={t.spare} showLabel options={[{ value: "2", label: t.twoSpare }, { value: "1", label: t.oneSpare }]} />
        <Check label={t.showLabels} v={labels} set={setLabels} />
      </Controls>

      <Stats>
        <Stat label={t.moves} value={hist.length} live />
        <Stat label={t.colours} value={tubes.length - Number(spare)} />
        <Stat label={t.tubes} value={tubes.length} />
        <Stat label={t.solvedCount} value={wins} />
      </Stats>

      {solved && hist.length > 0 && (
        <Banner tone="win" className="flex flex-wrap items-center justify-between gap-2">
          <span>{fmt(t.won, { n: hist.length })}</span>
          <Button size="sm" variant="secondary" onClick={() => (colours < 12 ? setColours(colours + 1) : newLevel())}>
            {t.nextLevel}
          </Button>
        </Banner>
      )}
      {msg && <Banner tone="lose">{msg}</Banner>}

      <div dir="ltr" role="group" aria-label={t.board} className="flex flex-wrap justify-center gap-3 rounded-2xl border border-border bg-surface-section p-4 sm:gap-4">
        {tubes.map((tube, i) => {
          const isHintFrom = hint?.[0] === i, isHintTo = hint?.[1] === i;
          const desc = tube.length ? tube.map((b) => t[`colour${b}`] ?? LETTERS[b]).join(", ") : t.emptyTube;
          return (
            <button
              key={i}
              type="button"
              onClick={() => tap(i)}
              onKeyDown={(e) => onKey(e, i)}
              aria-pressed={sel === i}
              aria-label={fmt(t.tubeLabel, { n: i + 1, balls: desc })}
              className={cn(
                "flex h-56 w-12 flex-col-reverse items-center gap-1 rounded-b-3xl rounded-t-md border-2 bg-surface-card px-1 pb-1.5 pt-6 transition-transform focus-visible:shadow-focus focus-visible:outline-none sm:h-64 sm:w-14",
                sel === i ? "-translate-y-2 border-brand-primary" : "border-border-hover",
                (isHintFrom || isHintTo) && "border-semantic-warning",
              )}
            >
              {tube.map((b, k) => (
                <span
                  key={k}
                  className={cn("grid aspect-square w-full place-items-center rounded-full text-[11px] font-bold text-white shadow-xs", sel === i && k === tube.length - 1 && "-translate-y-3")}
                  style={{ background: BALLS[b] }}
                  aria-hidden="true"
                >
                  {labels ? LETTERS[b] : ""}
                </span>
              ))}
            </button>
          );
        })}
      </div>
      {hint && <p className="text-sm text-text-secondary">{fmt(t.hintText, { from: hint[0] + 1, to: hint[1] + 1 })}</p>}

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => newLevel()} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.newLevel}
        </Button>
        <Button variant="secondary" onClick={() => { setHist((h) => h.slice(0, -1)); setHint(null); setMsg(null); }} disabled={!hist.length} className="gap-1.5">
          <Undo2 size={15} aria-hidden="true" />
          {t.undo}
        </Button>
        <Button variant="secondary" onClick={() => { setHist([]); setHint(null); setMsg(null); setSel(null); }} disabled={!hist.length} className="gap-1.5">
          <RotateCcw size={15} aria-hidden="true" />
          {t.restart}
        </Button>
        <Button variant="secondary" onClick={askHint} disabled={solved} className="gap-1.5">
          <Lightbulb size={15} aria-hidden="true" />
          {t.hint}
        </Button>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
