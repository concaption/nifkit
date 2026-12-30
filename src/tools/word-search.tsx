"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Eye, Print as Printer, RefreshCw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, DownloadButton, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { build, cleanWords, line } from "./_games-sc/wordsearch";
import { SEARCH_THEMES } from "./_games-sc/words";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, esc, printHtml, useClock } from "./_games-sc/ui";

const themeWords = (k: string) => SEARCH_THEMES[k].slice(0, 12).map((w) => w.toUpperCase()).join("\n");

export default function WordSearch({ t, c }: ToolProps) {
  const [theme, setTheme] = useState("animals");
  const [text, setText] = useState(() => themeWords("animals"));
  const [size, setSize] = useState(14);
  const [diagonal, setDiagonal] = useState(true);
  const [backwards, setBackwards] = useState(false);
  const [seed, setSeed] = useState(0);
  const [found, setFound] = useState<string[]>([]);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [focus, setFocus] = useState(0);
  const [reveal, setReveal] = useState(false);
  const dragging = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const words = useMemo(() => cleanWords(text).slice(0, 40), [text]);
  const puzzle = useMemo(
    () => build(words, { size, diagonal, backwards }, randInt),
    // seed forces a fresh layout on "New puzzle"
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [words, size, diagonal, backwards, seed],
  );
  useEffect(() => {
    setFound([]);
    setAnchor(null);
    setReveal(false);
  }, [puzzle]);

  const total = puzzle.placed.length;
  const done = total > 0 && found.length === total;
  const secs = useClock(found.length > 0 && !done, puzzle);

  const foundCells = useMemo(() => {
    const s = new Set<number>();
    for (const p of puzzle.placed) if (found.includes(p.word) || reveal) p.cells.forEach((i) => s.add(i));
    return s;
  }, [puzzle, found, reveal]);

  const sel = anchor != null && hover != null ? line(anchor, hover, size) ?? [anchor] : anchor != null ? [anchor] : [];

  const tryWord = (cells: number[]) => {
    const key = cells.join(",");
    const rev = [...cells].reverse().join(",");
    const hit = puzzle.placed.find((p) => !found.includes(p.word) && (p.cells.join(",") === key || p.cells.join(",") === rev));
    if (hit) setFound((f) => [...f, hit.word]);
  };

  const finish = (end: number) => {
    if (anchor == null) return;
    const cells = line(anchor, end, size);
    if (cells && cells.length > 1) tryWord(cells);
    setAnchor(null);
    setHover(null);
  };

  const cellAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const i = el?.closest<HTMLElement>("[data-i]")?.dataset.i;
    return i != null ? Number(i) : null;
  };

  const onDown = (e: React.PointerEvent) => {
    const i = cellAt(e.clientX, e.clientY);
    if (i == null) return;
    e.preventDefault();
    if (anchor != null && anchor !== i) return finish(i); // second tap of tap-tap selection
    dragging.current = true;
    setAnchor(i);
    setHover(i);
    setFocus(i);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const i = cellAt(e.clientX, e.clientY);
    if (i != null) setHover(i);
  };
  const onUp = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    dragging.current = false;
    const i = cellAt(e.clientX, e.clientY);
    if (i != null && i !== anchor) finish(i);
  };

  const onKey = (e: React.KeyboardEvent) => {
    const r = Math.floor(focus / size), col = focus % size;
    let n = focus;
    if (e.key === "ArrowLeft") n = r * size + Math.max(0, col - 1);
    else if (e.key === "ArrowRight") n = r * size + Math.min(size - 1, col + 1);
    else if (e.key === "ArrowUp") n = Math.max(0, r - 1) * size + col;
    else if (e.key === "ArrowDown") n = Math.min(size - 1, r + 1) * size + col;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (anchor == null) {
        setAnchor(focus);
        setHover(focus);
      } else finish(focus);
      return;
    } else if (e.key === "Escape") {
      setAnchor(null);
      setHover(null);
      return;
    } else return;
    e.preventDefault();
    setFocus(n);
    if (anchor != null) setHover(n);
    gridRef.current?.querySelector<HTMLElement>(`[data-i="${n}"]`)?.focus();
  };

  const rows = Array.from({ length: size }, (_, r) => puzzle.grid.slice(r * size, r * size + size));
  const plain = rows.map((r) => r.join(" ")).join("\n") + "\n\n" + puzzle.placed.map((p) => p.word).sort().join("\n");

  const print = (key: boolean) => {
    const answer = new Set(puzzle.placed.flatMap((p) => p.cells));
    const table = (showKey: boolean) =>
      `<table>${rows.map((r, ri) => `<tr>${r.map((ch, ci) => `<td class="${showKey && answer.has(ri * size + ci) ? "k" : ""}">${ch}</td>`).join("")}</tr>`).join("")}</table>`;
    const list = `<ul>${puzzle.placed.map((p) => p.word).sort().map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`;
    printHtml(
      t.printTitle,
      `<h1>${esc(t.printTitle)}</h1>${table(false)}${list}${key ? `<h1 class="pb">${esc(t.answerKey)}</h1>${table(true)}` : ""}`,
      "table{border-collapse:collapse;margin:12px 0}td{width:26px;height:26px;text-align:center;font:600 16px monospace;border:1px solid #ddd}td.k{background:#ffe08a}ul{columns:3;font:14px monospace;padding:0;list-style:none}",
    );
  };

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-48">
          <Select label={t.theme} value={theme} onChange={(v) => { setTheme(v); setText(themeWords(v)); }} options={Object.keys(SEARCH_THEMES).map((k) => ({ value: k, label: t[`cat_${k}`] ?? k }))} />
        </div>
        <div className="w-48">
          <Slider label={t.gridSize} min={8} max={20} value={size} onChange={setSize} thumbLabel={t.gridSize} showValue formatValue={(v: number) => `${v} x ${v}`} />
        </div>
        <Check label={t.diagonal} v={diagonal} set={setDiagonal} />
        <Check label={t.backwards} v={backwards} set={setBackwards} />
      </Controls>

      <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20 lg:self-start">
          {done && <Banner tone="win">{fmt(t.won, { n: total, time: clock(secs) })}</Banner>}
          <div className="overflow-auto rounded-xl border border-border bg-surface-card p-2">
            <div
              ref={gridRef}
              dir="ltr"
              role="grid"
              aria-label={t.board}
              aria-describedby="ws-help"
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onKeyDown={onKey}
              className="mx-auto grid w-max touch-none select-none"
              style={{ gridTemplateColumns: `repeat(${size}, auto)` }}
            >
              {puzzle.grid.map((ch, i) => (
                <div
                  key={i}
                  data-i={i}
                  role="gridcell"
                  tabIndex={i === focus ? 0 : -1}
                  aria-label={fmt(t.cellLabel, { l: ch, r: Math.floor(i / size) + 1, c: (i % size) + 1 })}
                  aria-selected={sel.includes(i)}
                  className={cn(
                    "grid cursor-pointer place-items-center rounded-md font-mono font-semibold uppercase focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
                    size > 15 ? "h-6 w-6 text-xs sm:h-7 sm:w-7 sm:text-sm" : "h-7 w-7 text-sm sm:h-8 sm:w-8 sm:text-base",
                    sel.includes(i) ? "bg-brand-primary text-brand-on-primary" : foundCells.has(i) ? "bg-semantic-warning-muted text-semantic-warning-muted-foreground" : "text-text-primary",
                  )}
                >
                  {ch}
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => setSeed((s) => s + 1)} className="gap-1.5">
              <RefreshCw size={15} aria-hidden="true" />
              {t.newPuzzle}
            </Button>
            <Button variant="secondary" onClick={() => setReveal((r) => !r)} aria-pressed={reveal} className="gap-1.5">
              <Eye size={15} aria-hidden="true" />
              {reveal ? t.hideAnswers : t.showAnswers}
            </Button>
            <Button variant="secondary" onClick={() => print(false)} className="gap-1.5">
              <Printer size={15} aria-hidden="true" />
              {t.print}
            </Button>
            <Button variant="secondary" onClick={() => print(true)}>
              {t.printKey}
            </Button>
            <DownloadButton data={plain} filename="word-search.txt" c={c} />
          </div>
          <p id="ws-help" className="text-xs text-text-tertiary">{t.help}</p>
        </div>

        <div className="space-y-3">
          <Stats className="grid-cols-2 sm:grid-cols-2 lg:grid-cols-2">
            <Stat label={t.found} value={`${found.length} / ${total}`} live />
            <Stat label={t.time} value={clock(secs)} />
          </Stats>
          <ul className="panel grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-sm lg:grid-cols-1" aria-label={t.wordList}>
            {puzzle.placed.map((p) => p.word).sort().map((w) => (
              <li key={w} className={cn(found.includes(w) ? "text-text-muted line-through" : "text-text-primary")}>
                {w}
              </li>
            ))}
          </ul>
          <ErrorText msg={puzzle.skipped.length ? fmt(t.skipped, { words: puzzle.skipped.join(", ") }) : null} />
          <div>
            <label htmlFor="ws-words" className="label">{t.yourWords}</label>
            <textarea id="ws-words" className="code-field min-h-40" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" />
            <p className="mt-1 text-xs text-text-tertiary">{t.wordsHint}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
