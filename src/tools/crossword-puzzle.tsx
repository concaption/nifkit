"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { CheckCircle, Eye, Print, RefreshCw, Wand2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { makeLayout, parseList, solutionGrid, type Layout, type Placement } from "./_games-sc/crossword";
import { CLUES } from "./_games-sc/words";
import { dayNumber, hashSeed, randInt, seeded, shuffle, todayKey } from "./_games-sc/rng";
import { Banner, clock, esc, printHtml, useClock } from "./_games-sc/ui";

const SAMPLE = `SUN - Star at the centre of our solar system
MOON - Earth's natural satellite
ORBIT - Path around a planet
COMET - Icy visitor with a glowing tail
GALAXY - Huge system of stars
ROCKET - Vehicle that launches into space
PLANET - Mars or Venus, for example
ASTRONAUT - Person trained to travel in space`;

type Mode = "daily" | "random" | "custom";

function bankLayout(seed: number): Layout {
  const rnd = seeded(seed);
  const picks = shuffle(CLUES, rnd).slice(0, 14).map(([answer, clue]) => ({ answer, clue }));
  return makeLayout(picks, rnd);
}

export default function CrosswordPuzzle({ t }: ToolProps) {
  const [mode, setMode] = useState<Mode>("daily");
  const [randomSeed, setRandomSeed] = useState(() => randInt(2 ** 31));
  const [customText, setCustomText] = useState(SAMPLE);
  const [customLayout, setCustomLayout] = useState<Layout>(() => makeLayout(parseList(SAMPLE), randInt));
  const layout = useMemo(() => {
    if (mode === "daily") return bankLayout(hashSeed("crossword:" + todayKey()));
    if (mode === "random") return bankLayout(randomSeed);
    return customLayout;
  }, [mode, randomSeed, customLayout]);

  const sol = useMemo(() => solutionGrid(layout), [layout]);
  const [fill, setFill] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [autoCheck, setAutoCheck] = useState(false);
  const [sel, setSel] = useState<{ i: number; dir: "across" | "down" }>({ i: 0, dir: "across" });
  const [revealed, setRevealed] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const { rows, cols } = layout;

  useEffect(() => {
    setFill(Array(rows * cols).fill(""));
    setChecked(false);
    setRevealed(0);
    const first = layout.placed[0];
    if (first) setSel({ i: first.row * cols + first.col, dir: first.dir });
  }, [layout, rows, cols]);

  const numbers = useMemo(() => {
    const m = new Map<number, number>();
    for (const p of layout.placed) m.set(p.row * cols + p.col, p.num);
    return m;
  }, [layout, cols]);

  const cellsOf = (p: Placement) => Array.from({ length: p.answer.length }, (_, k) => (p.row + (p.dir === "down" ? k : 0)) * cols + p.col + (p.dir === "across" ? k : 0));
  const wordAt = (i: number, dir: "across" | "down") => layout.placed.find((p) => p.dir === dir && cellsOf(p).includes(i));
  const active = wordAt(sel.i, sel.dir) ?? wordAt(sel.i, sel.dir === "across" ? "down" : "across");
  const activeCells = active ? cellsOf(active) : [];

  const complete = sol.length > 0 && fill.length === sol.length && sol.every((ch, i) => !ch || fill[i] === ch);
  const started = fill.some(Boolean);
  const secs = useClock(started && !complete, layout);

  const focusCell = (i: number) => gridRef.current?.querySelector<HTMLInputElement>(`[data-i="${i}"]`)?.focus();
  const select = (i: number, dir?: "across" | "down") => {
    const d = dir ?? (wordAt(i, sel.dir) ? sel.dir : sel.dir === "across" ? "down" : "across");
    setSel({ i, dir: wordAt(i, d) ? d : d === "across" ? "down" : "across" });
    focusCell(i);
  };

  const setLetter = (i: number, ch: string) => setFill((f) => f.map((v, k) => (k === i ? ch : v)));

  const advance = (i: number, delta: 1 | -1) => {
    if (!active) return;
    const cells = cellsOf(active);
    const k = cells.indexOf(i) + delta;
    if (k >= 0 && k < cells.length) select(cells[k], active.dir);
  };

  const nextWord = (delta: 1 | -1) => {
    const idx = active ? layout.placed.indexOf(active) : -1;
    const p = layout.placed[(idx + delta + layout.placed.length) % layout.placed.length];
    const firstEmpty = cellsOf(p).find((i) => !fill[i]) ?? p.row * cols + p.col;
    select(firstEmpty, p.dir);
  };

  const onKey = (e: React.KeyboardEvent, i: number) => {
    const r = Math.floor(i / cols), c = i % cols;
    const moveTo = (rr: number, cc: number, dir: "across" | "down") => {
      while (rr >= 0 && rr < rows && cc >= 0 && cc < cols) {
        if (sol[rr * cols + cc]) return select(rr * cols + cc, dir);
        rr += dir === "down" ? Math.sign(rr - r) || 0 : 0;
        cc += dir === "across" ? Math.sign(cc - c) || 0 : 0;
        if (rr === r && cc === c) break;
      }
    };
    if (/^[a-zA-Z]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setLetter(i, e.key.toUpperCase());
      advance(i, 1);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      if (fill[i]) setLetter(i, "");
      else advance(i, -1);
    } else if (e.key === "Delete") setLetter(i, "");
    else if (e.key === "ArrowRight") (e.preventDefault(), moveTo(r, c + 1, "across"));
    else if (e.key === "ArrowLeft") (e.preventDefault(), moveTo(r, c - 1, "across"));
    else if (e.key === "ArrowDown") (e.preventDefault(), moveTo(r + 1, c, "down"));
    else if (e.key === "ArrowUp") (e.preventDefault(), moveTo(r - 1, c, "down"));
    else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      const other = sel.dir === "across" ? "down" : "across";
      if (wordAt(i, other)) setSel({ i, dir: other });
    } else if (e.key === "Tab") {
      e.preventDefault();
      nextWord(e.shiftKey ? -1 : 1);
    }
  };

  const reveal = (cells: number[]) => {
    setFill((f) => f.map((v, k) => (cells.includes(k) ? sol[k] : v)));
    setRevealed((n) => n + cells.filter((k) => fill[k] !== sol[k]).length);
  };

  const [customErr, setCustomErr] = useState<string | null>(null);
  const buildCustom = () => {
    const entries = parseList(customText);
    if (entries.length < 2) return setCustomErr(t.needTwo);
    const l = makeLayout(entries, randInt);
    setCustomErr(l.skipped.length ? fmt(t.skipped, { words: l.skipped.map((s) => s.answer.toUpperCase()).join(", ") }) : null);
    setCustomLayout(l);
  };

  const print = (withKey: boolean) => {
    const table = (key: boolean) =>
      `<table>${Array.from({ length: rows }, (_, r) => `<tr>${Array.from({ length: cols }, (_, c) => {
        const i = r * cols + c;
        if (!sol[i]) return `<td class="b"></td>`;
        return `<td>${numbers.has(i) ? `<sup>${numbers.get(i)}</sup>` : ""}${key ? sol[i] : ""}</td>`;
      }).join("")}</tr>`).join("")}</table>`;
    const list = (dir: "across" | "down") => `<h2>${esc(dir === "across" ? t.across : t.down)}</h2><ol>${layout.placed.filter((p) => p.dir === dir).map((p) => `<li value="${p.num}">${esc(p.clue || "...")} (${p.answer.length})</li>`).join("")}</ol>`;
    printHtml(
      t.printTitle,
      `<h1>${esc(t.printTitle)}</h1>${table(false)}<div class="cl">${list("across")}${list("down")}</div>${withKey ? `<h1 class="pb">${esc(t.answerKey)}</h1>${table(true)}` : ""}`,
      "table{border-collapse:collapse;margin:12px 0}td{width:30px;height:30px;border:1px solid #000;position:relative;text-align:center;font:600 16px sans-serif;vertical-align:middle}td.b{background:#000}sup{position:absolute;top:1px;left:2px;font-size:9px;font-weight:400}.cl{columns:2;font-size:13px}",
    );
  };

  const clueList = (dir: "across" | "down") => (
    <div className="min-w-0">
      <h3 className="mb-1.5 text-sm font-semibold text-text-primary">{dir === "across" ? t.across : t.down}</h3>
      <ol className="space-y-1 text-sm">
        {layout.placed.filter((p) => p.dir === dir).map((p) => {
          const on = active === p;
          const done = cellsOf(p).every((i) => fill[i]);
          return (
            <li key={`${dir}${p.num}`}>
              <button
                type="button"
                onClick={() => select(cellsOf(p).find((i) => !fill[i]) ?? p.row * cols + p.col, p.dir)}
                className={cn("w-full rounded-md px-2 py-1 text-start focus-visible:shadow-focus focus-visible:outline-none", on ? "bg-brand-primary-light text-text-primary" : "text-text-secondary hover:bg-surface-section", done && !on && "text-text-muted")}
              >
                <span className="me-1.5 font-semibold tabular-nums">{p.num}</span>
                {p.clue || t.noClue} <span className="text-text-tertiary">({p.answer.length})</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );

  const cellPx = cols > 18 ? 26 : cols > 13 ? 30 : 36;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={mode} onChange={setMode} label={t.mode} showLabel options={[{ value: "daily", label: fmt(t.daily, { n: dayNumber() }) }, { value: "random", label: t.random }, { value: "custom", label: t.custom }]} />
        <Check label={t.autoCheck} v={autoCheck} set={setAutoCheck} />
      </Controls>

      {mode === "custom" && (
        <div className="panel space-y-2">
          <label htmlFor="cw-list" className="label">{t.listLabel}</label>
          <textarea id="cw-list" className="code-field min-h-40" dir="auto" value={customText} onChange={(e) => setCustomText(e.target.value)} spellCheck={false} />
          <p className="text-xs text-text-tertiary">{t.listHint}</p>
          <Button variant="primary" onClick={buildCustom} className="gap-1.5">
            <Wand2 size={15} aria-hidden="true" />
            {t.build}
          </Button>
          <ErrorText msg={customErr} />
        </div>
      )}

      <Stats>
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.words} value={layout.placed.length} />
        <Stat label={t.filled} value={`${fill.filter(Boolean).length} / ${sol.filter(Boolean).length}`} />
        <Stat label={t.revealedLetters} value={revealed} />
      </Stats>

      {complete && <Banner tone="win">{fmt(revealed ? t.wonRevealed : t.won, { time: clock(secs), n: revealed })}</Banner>}

      {active && (
        <div className="rounded-xl bg-brand-primary-light px-4 py-2.5 text-sm text-text-primary" aria-live="polite">
          <span className="me-2 font-semibold">{active.num} {active.dir === "across" ? t.acrossShort : t.downShort}</span>
          {active.clue || t.noClue}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[auto_1fr] lg:items-start">
        <div className="overflow-auto rounded-xl border border-border bg-surface-section p-2">
          <div ref={gridRef} dir="ltr" role="grid" aria-label={t.board} className="mx-auto grid w-max" style={{ gridTemplateColumns: `repeat(${cols}, ${cellPx}px)`, gridAutoRows: `${cellPx}px` }}>
            {Array.from({ length: rows * cols }, (_, i) => {
              if (!sol[i]) return <div key={i} aria-hidden="true" />;
              const wrong = (checked || autoCheck) && fill[i] && fill[i] !== sol[i];
              const num = numbers.get(i);
              return (
                <div key={i} className="relative">
                  {num && <span className="pointer-events-none absolute start-0.5 top-0 z-10 text-[9px] leading-none text-text-tertiary">{num}</span>}
                  <input
                    data-i={i}
                    value={fill[i] ?? ""}
                    onChange={(e) => {
                      // Mobile keyboards deliver letters through onChange.
                      const ch = e.target.value.replace(/[^a-zA-Z]/g, "").slice(-1).toUpperCase();
                      if (ch) {
                        setLetter(i, ch);
                        advance(i, 1);
                      }
                    }}
                    onKeyDown={(e) => onKey(e, i)}
                    onFocus={() => sel.i !== i && setSel((s) => ({ i, dir: wordAt(i, s.dir) ? s.dir : s.dir === "across" ? "down" : "across" }))}
                    onClick={() => sel.i === i && wordAt(i, sel.dir === "across" ? "down" : "across") && setSel({ i, dir: sel.dir === "across" ? "down" : "across" })}
                    maxLength={2}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    aria-label={fmt(t.cellLabel, { r: Math.floor(i / cols) + 1, c: (i % cols) + 1, v: fill[i] || t.emptyCell })}
                    className={cn(
                      "h-full w-full border border-text-primary/60 text-center font-semibold uppercase caret-transparent focus:outline-none",
                      cellPx < 30 ? "text-sm" : "text-lg",
                      i === sel.i ? "bg-brand-primary/30" : activeCells.includes(i) ? "bg-brand-primary-light" : "bg-surface-card",
                      wrong ? "text-semantic-error" : "text-text-primary",
                    )}
                  />
                </div>
              );
            })}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {clueList("across")}
          {clueList("down")}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {mode === "random" && (
          <Button variant="primary" onClick={() => setRandomSeed(randInt(2 ** 31))} className="gap-1.5">
            <RefreshCw size={15} aria-hidden="true" />
            {t.newPuzzle}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setChecked(true)} className="gap-1.5">
          <CheckCircle size={15} aria-hidden="true" />
          {t.check}
        </Button>
        <Button variant="secondary" onClick={() => reveal([sel.i])}>{t.revealLetter}</Button>
        <Button variant="secondary" onClick={() => reveal(activeCells)}>{t.revealWord}</Button>
        <Button variant="secondary" onClick={() => reveal(sol.map((ch, i) => (ch ? i : -1)).filter((i) => i >= 0))} className="gap-1.5">
          <Eye size={15} aria-hidden="true" />
          {t.revealAll}
        </Button>
        <Button variant="ghost" onClick={() => { setFill(Array(rows * cols).fill("")); setChecked(false); }}>{t.clearGrid}</Button>
        <Button variant="secondary" onClick={() => print(false)} className="gap-1.5">
          <Print size={15} aria-hidden="true" />
          {t.print}
        </Button>
        <Button variant="ghost" onClick={() => print(true)}>{t.printKey}</Button>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
