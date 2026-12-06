"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Flag, RefreshCw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, Controls, ScoreStrip, fmt, type ToolProps } from "./kit";
import { chord, isWon, layMines, reveal, type Cell } from "./_games-sc/mines";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, useClock, useSaved } from "./_games-sc/ui";

type Level = "beginner" | "intermediate" | "expert" | "custom";
const PRESETS: Record<Exclude<Level, "custom">, { w: number; h: number; m: number }> = {
  beginner: { w: 9, h: 9, m: 10 },
  intermediate: { w: 16, h: 16, m: 40 },
  expert: { w: 30, h: 16, m: 99 },
};
// Classic per-count number colours: game data, not UI chrome (7 and 8 use the text tokens).
const NUM_COLOUR = ["", "#2563eb", "#16a34a", "#dc2626", "#7c3aed", "#b45309", "#0891b2", "var(--color-text-primary)", "var(--color-text-tertiary)"] as const;

const blank = (w: number, h: number): Cell[] => Array.from({ length: w * h }, () => ({ mine: false, n: 0, open: false, flag: false }));

export default function Minesweeper({ t }: ToolProps) {
  // Level and custom size are remembered in this browser.
  const [level, setLevel] = useSaved<Level>("minesweeper:level", "beginner");
  const [custom, setCustom] = useSaved("minesweeper:custom", { w: 12, h: 12, m: 25 });
  const cfg = level === "custom" ? custom : PRESETS[level];
  const { w, h, m } = cfg;
  const [cells, setCells] = useState<Cell[]>(() => blank(9, 9));
  const [started, setStarted] = useState(false);
  const [state, setState] = useState<"play" | "won" | "lost">("play");
  const [flagMode, setFlagMode] = useState(false);
  const [focus, setFocus] = useState(0);
  const [gameId, setGameId] = useState(0);
  const [best, setBest] = useSaved<Record<string, number>>("minesweeper:best", {});
  const gridRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ i: number; timer: ReturnType<typeof setTimeout> | null; long: boolean } | null>(null);

  const reset = () => {
    setCells(blank(w, h));
    setStarted(false);
    setState("play");
    setGameId((g) => g + 1);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reset, [w, h, m]);

  const secs = useClock(started && state === "play", gameId);
  const flags = useMemo(() => cells.filter((c) => c.flag).length, [cells]);
  const key = level === "custom" ? `${w}x${h}x${m}` : level;

  const finish = (next: Cell[], boom: boolean) => {
    if (boom) {
      setCells(next.map((c) => (c.mine ? { ...c, open: true } : c)));
      setState("lost");
    } else if (isWon(next)) {
      setCells(next.map((c) => (c.mine ? { ...c, flag: true } : c)));
      setState("won");
      if (!best[key] || secs < best[key]) setBest((b) => ({ ...b, [key]: secs }));
    } else setCells(next);
  };

  const open = (i: number) => {
    if (state !== "play") return;
    let cur = cells;
    if (!started) {
      cur = layMines(w, h, m, i, randInt);
      setStarted(true);
    }
    const c = cur[i];
    if (c.flag) return;
    const r = c.open ? chord(cur, i, w, h) : reveal(cur, i, w, h);
    finish(r.cells, r.boom);
  };

  const toggleFlag = (i: number) => {
    if (state !== "play" || cells[i].open) return;
    setCells(cells.map((c, k) => (k === i ? { ...c, flag: !c.flag } : c)));
  };

  const act = (i: number, flag: boolean) => {
    setFocus(i);
    if (flag && !cells[i].open) toggleFlag(i);
    else open(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const x = focus % w, y = Math.floor(focus / w);
    let n = focus;
    if (e.key === "ArrowLeft") n = y * w + Math.max(0, x - 1);
    else if (e.key === "ArrowRight") n = y * w + Math.min(w - 1, x + 1);
    else if (e.key === "ArrowUp") n = Math.max(0, y - 1) * w + x;
    else if (e.key === "ArrowDown") n = Math.min(h - 1, y + 1) * w + x;
    else if (e.key === "Enter" || e.key === " ") return e.preventDefault(), act(focus, flagMode);
    else if (e.key === "f" || e.key === "F") return e.preventDefault(), toggleFlag(focus);
    else if (e.key === "n" || e.key === "N" || e.key === "F2") return e.preventDefault(), reset();
    else return;
    e.preventDefault();
    setFocus(n);
  };
  useEffect(() => {
    // Focus only moves while the grid already has it (never steal focus on load).
    if (!gridRef.current?.contains(document.activeElement)) return;
    gridRef.current.querySelector<HTMLElement>(`[data-i="${focus}"]`)?.focus();
  }, [focus]);

  // Long press on touch flags a cell.
  const down = (i: number, e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    press.current = { i, long: false, timer: setTimeout(() => {
      if (press.current) press.current.long = true;
      toggleFlag(i);
      navigator.vibrate?.(20);
    }, 400) };
  };
  const up = () => {
    if (press.current?.timer) clearTimeout(press.current.timer);
  };

  // Cells as big as the board allows: phones scroll wide boards inside the panel, desktops get bigger targets.
  const size = w > 20 ? "h-7 w-7 text-xs" : w > 12 ? "h-7 w-7 text-sm sm:h-8 sm:w-8 lg:h-9 lg:w-9 lg:text-base" : "h-9 w-9 text-base sm:h-11 sm:w-11 sm:text-lg";
  const smiley = state === "won" ? t.won : state === "lost" ? t.lost : null;

  return (
    <div className="space-y-4">
      <Controls>
        <ChipGroup value={level} onChange={setLevel} label={t.level} showLabel options={[{ value: "beginner", label: t.beginner }, { value: "intermediate", label: t.intermediate }, { value: "expert", label: t.expert }, { value: "custom", label: t.custom }]} />
        {level === "custom" && (
          <>
            <div className="w-28"><NumberField label={t.width} value={custom.w} min={5} max={40} onChange={(v) => setCustom((s) => ({ ...s, w: Math.max(5, Math.min(40, v ?? 5)) }))} /></div>
            <div className="w-28"><NumberField label={t.height} value={custom.h} min={5} max={30} onChange={(v) => setCustom((s) => ({ ...s, h: Math.max(5, Math.min(30, v ?? 5)) }))} /></div>
            <div className="w-28"><NumberField label={t.mines} value={custom.m} min={1} max={custom.w * custom.h - 1} onChange={(v) => setCustom((s) => ({ ...s, m: Math.max(1, Math.min(s.w * s.h - 1, v ?? 1)) }))} /></div>
          </>
        )}
      </Controls>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <ScoreStrip
          className="sm:min-w-0 sm:max-w-lg sm:flex-1"
          items={[
            [t.minesLeft, m - flags],
            [t.time, clock(secs)],
            [t.board, `${w} x ${h}`],
            [t.bestTime, best[key] != null ? clock(best[key]) : "-"],
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={reset} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newGame}
          </Button>
          <Button variant={flagMode ? "accent" : "secondary"} aria-pressed={flagMode} onClick={() => setFlagMode((f) => !f)} className="gap-1.5">
            <Flag size={15} aria-hidden="true" />
            {flagMode ? t.flagOn : t.flagOff}
          </Button>
        </div>
      </div>

      {smiley && <Banner tone={state === "won" ? "win" : "lose"}>{state === "won" ? fmt(t.won, { time: clock(secs) }) : t.lost}</Banner>}

      <div className="subpanel overflow-auto p-2">
        <div
          ref={gridRef}
          dir="ltr"
          role="grid"
          aria-label={fmt(t.gridLabel, { w, h, m })}
          onKeyDown={onKey}
          onContextMenu={(e) => e.preventDefault()}
          className="mx-auto grid w-max select-none gap-px"
          style={{ gridTemplateColumns: `repeat(${w}, auto)` }}
        >
          {cells.map((c, i) => {
            const label = c.open ? (c.mine ? t.mine : c.n ? String(c.n) : t.emptyCell) : c.flag ? t.flagged : t.hidden;
            return (
              <button
                key={i}
                type="button"
                data-i={i}
                role="gridcell"
                tabIndex={i === focus ? 0 : -1}
                aria-label={fmt(t.cellLabel, { r: Math.floor(i / w) + 1, c: (i % w) + 1, v: label })}
                onClick={() => {
                  if (press.current?.long) return void (press.current = null);
                  press.current = null;
                  act(i, flagMode);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setFocus(i);
                  toggleFlag(i);
                }}
                onPointerDown={(e) => down(i, e)}
                onPointerUp={up}
                onPointerLeave={up}
                className={cn(
                  "grid place-items-center rounded-sm font-bold leading-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                  size,
                  c.open ? "bg-surface-card" : "bg-brand-primary/20 shadow-xs hover:bg-brand-primary/35",
                  c.open && c.mine && "bg-semantic-error-muted",
                )}
                style={c.open && !c.mine && c.n ? { color: NUM_COLOUR[c.n] } : undefined}
              >
                {c.open ? (
                  c.mine ? <span className="h-3 w-3 rounded-full bg-text-primary" aria-hidden="true" /> : c.n || ""
                ) : c.flag ? (
                  <Flag size={14} className={state === "lost" && !c.mine ? "text-text-tertiary line-through opacity-60" : "text-semantic-error"} aria-hidden="true" />
                ) : (
                  ""
                )}
              </button>
            );
          })}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}

