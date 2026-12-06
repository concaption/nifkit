"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Lightbulb, Pencil, RefreshCw, Undo2, Wand2, X as Eraser } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { PEERS, generate, isConsistent, parse, solve, stringify, type Grid, type Level } from "./_games-sc/sudoku";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, load, save, useClock, useSaved } from "./_games-sc/ui";

type Snap = { values: Grid; notes: number[] };
/** The game in progress, saved so a reload or a closed tab carries on where it stopped. */
type Saved = { level: Level; givens: Grid; solution: Grid; values: Grid; notes: number[]; mistakes: number; hints: number; secs: number };
const CURRENT = "sudoku:current";
const okGrid = (g: unknown) => Array.isArray(g) && g.length === 81 && g.every((x) => Number.isInteger(x) && x >= 0 && x <= 511);

export default function Sudoku({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"play" | "solver">("play");
  const [level, setLevel] = useState<Level>("easy");
  const [givens, setGivens] = useState<Grid>(() => new Array(81).fill(0));
  const [solution, setSolution] = useState<Grid>(() => new Array(81).fill(0));
  const [values, setValues] = useState<Grid>(() => new Array(81).fill(0));
  const [notes, setNotes] = useState<number[]>(() => new Array(81).fill(0));
  const [history, setHistory] = useState<Snap[]>([]);
  const [sel, setSel] = useState(40);
  const [noteMode, setNoteMode] = useState(false);
  const [showMistakes, setShowMistakes] = useSaved("sudoku:mistakes", true);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [gameId, setGameId] = useState(0);
  const [best, setBest] = useSaved<Record<string, number>>("sudoku:best", {});
  const [importText, setImportText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [resumeSecs, setResumeSecs] = useState(0);
  const firstRun = useRef(true);
  const skipLevel = useRef(false);

  const newGame = useCallback((lv: Level) => {
    const { puzzle, solution } = generate(lv, randInt);
    setGivens(puzzle);
    setSolution(solution);
    setValues(puzzle.slice());
    setNotes(new Array(81).fill(0));
    setHistory([]);
    setMistakes(0);
    setHints(0);
    setErr(null);
    setResumeSecs(0);
    setGameId((g) => g + 1);
  }, []);

  useEffect(() => {
    if (skipLevel.current) {
      skipLevel.current = false;
      return;
    }
    if (firstRun.current && mode === "play") {
      firstRun.current = false;
      const g = load<Saved | null>(CURRENT, null);
      if (g && okGrid(g.givens) && okGrid(g.solution) && okGrid(g.values) && okGrid(g.notes) && ["easy", "medium", "hard", "expert"].includes(g.level)) {
        setGivens(g.givens);
        setSolution(g.solution);
        setValues(g.values);
        setNotes(g.notes);
        setHistory([]);
        setMistakes(g.mistakes || 0);
        setHints(g.hints || 0);
        setResumeSecs(g.secs || 0);
        setGameId((x) => x + 1);
        if (g.level !== level) {
          skipLevel.current = true;
          setLevel(g.level);
        }
        return;
      }
    }
    firstRun.current = false;
    if (mode === "play") newGame(level);
    else {
      const blank = new Array(81).fill(0);
      setGivens(blank);
      setSolution(blank);
      setValues(blank);
      setNotes(new Array(81).fill(0));
      setHistory([]);
      setErr(null);
    }
  }, [mode, level, newGame]);

  const solved = mode === "play" && solution[0] !== 0 && values.every((v, i) => v === solution[i]);
  const secs = useClock(mode === "play" && !solved, gameId, resumeSecs);

  // Save the game in progress; forget it once solved.
  useEffect(() => {
    if (mode !== "play" || solution[0] === 0) return;
    if (solved) save(CURRENT, null);
    else save(CURRENT, { level, givens, solution, values, notes, mistakes, hints, secs } satisfies Saved);
  }, [mode, level, givens, solution, values, notes, mistakes, hints, secs, solved]);
  const counted = useRef(-1);
  useEffect(() => {
    if (!solved || counted.current === gameId) return;
    counted.current = gameId;
    if (!hints && (!best[level] || secs < best[level])) setBest((b) => ({ ...b, [level]: secs }));
  }, [solved, gameId, hints, best, level, secs, setBest]);

  const conflicts = useMemo(() => {
    const s = new Set<number>();
    for (let i = 0; i < 81; i++) if (values[i] && PEERS[i].some((j) => values[j] === values[i])) s.add(i);
    return s;
  }, [values]);

  const push = () => setHistory((h) => [...h.slice(-199), { values: values.slice(), notes: notes.slice() }]);

  const enter = useCallback(
    (d: number) => {
      if (mode === "play" && (givens[sel] || solved)) return;
      push();
      if (mode === "solver") {
        const v = values.slice();
        v[sel] = d;
        setValues(v);
        setGivens(v);
        setErr(null);
        return;
      }
      if (noteMode && d) {
        if (values[sel]) return;
        const n = notes.slice();
        n[sel] ^= 1 << d;
        setNotes(n);
        return;
      }
      const v = values.slice();
      v[sel] = v[sel] === d ? 0 : d;
      setValues(v);
      if (d && v[sel] === d) {
        if (d !== solution[sel]) setMistakes((m) => m + 1);
        // Placing a digit clears it from the notes of every peer.
        const n = notes.slice();
        n[sel] = 0;
        for (const j of PEERS[sel]) n[j] &= ~(1 << d);
        setNotes(n);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, givens, sel, solved, noteMode, values, notes, solution],
  );

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setValues(last.values);
    setNotes(last.notes);
    if (mode === "solver") setGivens(last.values);
    setHistory((h) => h.slice(0, -1));
  };

  const hint = () => {
    if (solved) return;
    let i = !givens[sel] && values[sel] !== solution[sel] ? sel : -1;
    if (i < 0) {
      const open = values.map((v, k) => (v !== solution[k] ? k : -1)).filter((k) => k >= 0);
      if (!open.length) return;
      i = open[randInt(open.length)];
    }
    push();
    const v = values.slice();
    v[i] = solution[i];
    setValues(v);
    setSel(i);
    setHints((h) => h + 1);
  };

  const runSolver = () => {
    setErr(null);
    if (!isConsistent(values)) return setErr(t.inconsistent);
    const out: Grid = new Array(81).fill(0);
    const n = solve(values, 2, undefined, out);
    if (n === 0) return setErr(t.noSolution);
    push();
    setSolution(out);
    setValues(out);
    if (n > 1) setErr(t.multiple);
  };

  const doImport = () => {
    const g = parse(importText);
    if (!g) return setErr(t.badImport);
    if (!isConsistent(g) || solve(g, 1) === 0) return setErr(t.noSolution);
    const out: Grid = new Array(81).fill(0);
    const n = solve(g, 2, undefined, out);
    setMode("play");
    // Let the mode effect run first, then load the imported puzzle.
    setTimeout(() => {
      setGivens(g);
      setSolution(out);
      setValues(g.slice());
      setNotes(new Array(81).fill(0));
      setHistory([]);
      setMistakes(0);
      setHints(0);
      setGameId((x) => x + 1);
      setErr(n > 1 ? t.multiple : null);
    }, 0);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const r = Math.floor(sel / 9), col = sel % 9;
    const k = e.key;
    if (k === "ArrowUp") setSel(((r + 8) % 9) * 9 + col);
    else if (k === "ArrowDown") setSel(((r + 1) % 9) * 9 + col);
    else if (k === "ArrowLeft") setSel(r * 9 + ((col + 8) % 9));
    else if (k === "ArrowRight") setSel(r * 9 + ((col + 1) % 9));
    else if (/^[1-9]$/.test(k)) enter(Number(k));
    else if (k === "Backspace" || k === "Delete" || k === "0") enter(0);
    else if (k === "n" || k === "N") setNoteMode((m) => !m);
    else if ((k === "z" || k === "Z") && (e.ctrlKey || e.metaKey)) undo();
    else return;
    e.preventDefault();
  };

  // Digits, erase, notes and undo also work when focus is elsewhere on the page (after tapping the number pad).
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.defaultPrevented || el?.closest("input, textarea, select, [contenteditable=true], [role=grid], [role=listbox], [role=combobox]")) return;
      if (e.altKey || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() !== "z")) return;
      if (!/^[0-9nN]$/.test(e.key) && e.key !== "Backspace" && e.key !== "Delete" && e.key.toLowerCase() !== "z") return;
      onKeyRef.current(e as unknown as React.KeyboardEvent);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (!gridRef.current?.contains(document.activeElement)) return;
    gridRef.current.querySelector<HTMLElement>(`[data-i="${sel}"]`)?.focus({ preventScroll: true });
  }, [sel]);

  const selVal = values[sel];
  const digitCount = (d: number) => values.filter((v) => v === d).length;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={mode} onChange={setMode} label={t.mode} showLabel options={[{ value: "play", label: t.play }, { value: "solver", label: t.solver }]} />
        {mode === "play" && (
          <Segmented value={level} onChange={setLevel} label={t.difficulty} showLabel options={[{ value: "easy", label: t.easy }, { value: "medium", label: t.medium }, { value: "hard", label: t.hard }, { value: "expert", label: t.expert }]} />
        )}
        {mode === "play" && <Check label={t.showMistakes} v={showMistakes} set={setShowMistakes} />}
      </Controls>

      {mode === "play" && (
        <Stats className="grid-cols-4 gap-2 sm:grid-cols-4 sm:gap-3">
          <Stat label={t.time} value={clock(secs)} />
          <Stat label={t.mistakes} value={mistakes} />
          <Stat label={t.hintsUsed} value={hints} />
          <Stat label={t.bestTime} value={best[level] ? clock(best[level]) : "-"} />
        </Stats>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,28rem)_1fr] lg:items-start">
        <div className="space-y-3">
          {solved && <Banner tone="win">{fmt(hints ? t.solvedHints : t.solved, { time: clock(secs), n: hints })}</Banner>}
          <div
            ref={gridRef}
            dir="ltr"
            role="grid"
            aria-label={t.board}
            onKeyDown={onKey}
            className="mx-auto grid w-full max-w-md grid-cols-9 overflow-hidden rounded-xl border-2 border-text-primary bg-surface-card"
          >
            {values.map((v, i) => {
              const r = Math.floor(i / 9), col = i % 9;
              const given = !!givens[i] && mode === "play";
              const peer = PEERS[sel].includes(i);
              const same = !!v && v === selVal;
              const wrong = mode === "play" && showMistakes && v && !given && v !== solution[i];
              const clash = conflicts.has(i);
              return (
                <button
                  key={i}
                  type="button"
                  data-i={i}
                  role="gridcell"
                  tabIndex={i === sel ? 0 : -1}
                  onClick={() => setSel(i)}
                  aria-label={fmt(t.cellLabel, { r: r + 1, c: col + 1, v: v || t.emptyCell })}
                  aria-selected={i === sel}
                  className={cn(
                    "relative grid aspect-square place-items-center border-border text-lg font-medium focus:outline-none sm:text-2xl",
                    col % 3 !== 2 && "border-e",
                    col % 3 === 2 && col !== 8 && "border-e-2 border-e-text-primary",
                    r % 3 !== 2 && "border-b",
                    r % 3 === 2 && r !== 8 && "border-b-2 border-b-text-primary",
                    peer && "bg-surface-section",
                    same && "bg-brand-primary-light",
                    i === sel && "bg-brand-primary/25",
                    given ? "text-text-primary font-bold" : "text-brand-primary",
                    (wrong || (clash && mode === "solver")) && "text-semantic-error",
                  )}
                >
                  {v ? (
                    v
                  ) : notes[i] ? (
                    <span className="grid h-full w-full grid-cols-3 p-px text-[8px] leading-none text-text-tertiary sm:text-[10px]" aria-hidden="true">
                      {Array.from({ length: 9 }, (_, d) => (
                        <span key={d} className="grid place-items-center">{notes[i] & (1 << (d + 1)) ? d + 1 : ""}</span>
                      ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div dir="ltr" className="mx-auto grid w-full max-w-md grid-cols-9 gap-1">
            {Array.from({ length: 9 }, (_, d) => (
              <button
                key={d}
                type="button"
                onClick={() => enter(d + 1)}
                disabled={mode === "play" && digitCount(d + 1) >= 9}
                className="h-12 rounded-lg border border-border bg-surface-card text-lg font-semibold text-text-primary shadow-xs hover:border-border-hover hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-35"
                aria-label={fmt(noteMode ? t.noteDigit : t.placeDigit, { d: d + 1 })}
              >
                <span className="block leading-none">{d + 1}</span>
                {mode === "play" && solution[0] !== 0 && (
                  <span className="mt-0.5 block text-[10px] font-normal leading-none text-text-tertiary" aria-hidden="true">
                    {Math.max(0, 9 - digitCount(d + 1))}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {mode === "play" ? (
              <>
                <Button variant="primary" onClick={() => newGame(level)} className="gap-1.5">
                  <RefreshCw size={15} aria-hidden="true" />
                  {t.newGame}
                </Button>
                <Button variant={noteMode ? "accent" : "secondary"} onClick={() => setNoteMode((m) => !m)} aria-pressed={noteMode} className="gap-1.5">
                  <Pencil size={15} aria-hidden="true" />
                  {noteMode ? t.notesOn : t.notesOff}
                </Button>
                <Button variant="secondary" onClick={hint} disabled={solved} className="gap-1.5">
                  <Lightbulb size={15} aria-hidden="true" />
                  {t.hint}
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={runSolver} className="gap-1.5">
                <Wand2 size={15} aria-hidden="true" />
                {t.solve}
              </Button>
            )}
            <Button variant="secondary" onClick={() => enter(0)} className="gap-1.5">
              <Eraser size={15} aria-hidden="true" />
              {t.erase}
            </Button>
            <Button variant="secondary" onClick={undo} disabled={!history.length} className="gap-1.5">
              <Undo2 size={15} aria-hidden="true" />
              {t.undo}
            </Button>
            {mode === "play" && (
              <Button variant="ghost" onClick={() => { push(); setValues(solution.slice()); setHints((h) => h + 81); }} disabled={solved}>
                {t.reveal}
              </Button>
            )}
            {mode === "solver" && (
              <Button variant="ghost" onClick={() => { push(); setValues(new Array(81).fill(0)); setGivens(new Array(81).fill(0)); setErr(null); }}>
                {c.clear}
              </Button>
            )}
          </div>
          <ErrorText msg={err} />
          <div className="panel space-y-2">
            <label htmlFor="sudoku-import" className="label">{t.importLabel}</label>
            <textarea id="sudoku-import" className="code-field min-h-20" dir="ltr" value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79" spellCheck={false} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={doImport} disabled={!importText.trim()}>
                {t.importPlay}
              </Button>
              <CopyButton text={stringify(mode === "play" ? givens : values)} c={c} label={t.copyPuzzle} />
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{mode === "play" ? t.help : t.solverHelp}</p>
        </div>
      </div>
    </div>
  );
}
