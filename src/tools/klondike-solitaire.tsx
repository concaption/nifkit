"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RefreshCw, RotateCcw, Undo2, Wand2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { autoDest, autoStep, canAutoComplete, cardsAt, deal, draw, isWon, moveTo, red, type Card, type Game, type Src } from "./_games-sc/klondike";
import { randInt } from "./_games-sc/rng";
import { Banner, clock, useClock, useSaved } from "./_games-sc/ui";

// U+FE0E keeps the suit symbols as text glyphs instead of emoji.
const SUITS = ["♠︎", "♥︎", "♦︎", "♣︎"];
const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
// Card and felt colours are game data (a real deck on a green table), not UI chrome.
const TABLE = { felt: "#1f6f43", red: "#d62f3a", black: "#111" } as const;

function Face({ c }: { c: Card }) {
  return (
    <span className="flex h-full w-full flex-col justify-between rounded-[inherit] bg-white p-0.5 leading-none sm:p-1" style={{ color: red(c) ? TABLE.red : TABLE.black }}>
      <span className="text-start text-[11px] font-bold sm:text-sm">
        {RANKS[c.r]}
        <span className="ms-px">{SUITS[c.s]}</span>
      </span>
      <span className="text-center text-lg sm:text-3xl">{SUITS[c.s]}</span>
      <span className="h-2" />
    </span>
  );
}

export default function KlondikeSolitaire({ t }: ToolProps) {
  const [drawN, setDrawN] = useSaved<"1" | "3">("klondike:draw", "1");
  const [oneTap, setOneTap] = useSaved("klondike:onetap", true);
  const [hist, setHist] = useState<Game[]>(() => [deal(randInt)]);
  const [sel, setSel] = useState<Src | null>(null);
  const [gameId, setGameId] = useState(0);
  const [moves, setMoves] = useState(0);
  const [record, setRecord] = useSaved("klondike:record", { played: 0, won: 0, bestTime: 0 });
  const [counted, setCounted] = useState(-1);
  const [autoRunning, setAutoRunning] = useState(false);

  const g = hist[hist.length - 1];
  const won = isWon(g);
  const secs = useClock(moves > 0 && !won, gameId);

  const push = (n: Game | null) => {
    if (!n) return false;
    setHist((h) => [...h.slice(-300), n]);
    setMoves((m) => m + 1);
    setSel(null);
    return true;
  };

  const newGame = () => {
    if (moves > 0 && !won) setRecord((r) => ({ ...r, played: r.played + 1 }));
    setHist([deal(randInt)]);
    setSel(null);
    setMoves(0);
    setGameId((x) => x + 1);
  };

  useEffect(() => {
    if (!won || counted === gameId) return;
    setCounted(gameId);
    setRecord((r) => ({ played: r.played + 1, won: r.won + 1, bestTime: r.bestTime && r.bestTime < secs ? r.bestTime : secs }));
  }, [won, counted, gameId, secs, setRecord]);

  // Auto-complete plays one card at a time so the finish is visible.
  useEffect(() => {
    if (!autoRunning) return;
    const id = setTimeout(() => {
      const n = autoStep(g);
      if (n) push(n);
      else setAutoRunning(false);
    }, 90);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRunning, g]);

  const same = (a: Src | null, b: Src) => !!a && a.pile === b.pile && ("i" in a ? "i" in b && a.i === b.i : true) && ("k" in a ? "k" in b && a.k === b.k : true);

  const clickCard = (src: Src) => {
    if (won || autoRunning) return;
    if (sel) {
      if (same(sel, src)) return setSel(null);
      const dest = src.pile === "waste" ? null : { pile: src.pile, i: src.i };
      if (dest && push(moveTo(g, sel, dest))) return;
    }
    if (!cardsAt(g, src).length) return setSel(null);
    if (oneTap && push(autoDest(g, src))) return;
    setSel(src);
  };

  const clickEmpty = (dest: { pile: "found" | "tab"; i: number }) => {
    if (!sel) return;
    if (!push(moveTo(g, sel, dest))) setSel(null);
  };

  const sendHome = (src: Src) => {
    const n = autoDest(g, src);
    push(n);
  };

  const cardLabel = (c: Card) => fmt(t.cardName, { rank: t[`rank${c.r}`] ?? RANKS[c.r], suit: t[`suit${c.s}`] });
  const base = "relative aspect-[5/7] w-full rounded-md border text-start shadow-xs focus-visible:shadow-focus focus-visible:outline-none";
  const back = "border-brand-primary-strong bg-brand-primary bg-[repeating-linear-gradient(45deg,transparent_0_4px,rgb(255_255_255/0.15)_4px_8px)]";
  const slot = "border-dashed border-border-hover bg-surface-card/40";
  const selRing = "ring-2 ring-semantic-warning ring-offset-1";

  const wasteShown = g.waste.slice(drawN === "3" ? -3 : -1);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={drawN} onChange={setDrawN} label={t.drawMode} showLabel options={[{ value: "1", label: t.draw1 }, { value: "3", label: t.draw3 }]} />
        <Check label={t.oneTap} v={oneTap} set={setOneTap} />
      </Controls>

      <Stats>
        <Stat label={t.score} value={g.score} live />
        <Stat label={t.moves} value={moves} />
        <Stat label={t.time} value={clock(secs)} />
        <Stat label={t.record} value={fmt(t.recordValue, { won: record.won, played: record.played })} hint={record.bestTime ? fmt(t.bestTime, { time: clock(record.bestTime) }) : undefined} />
      </Stats>

      {won && <Banner tone="win">{fmt(t.won, { time: clock(secs), moves, score: g.score })}</Banner>}

      <div dir="ltr" className="mx-auto max-w-3xl space-y-3 rounded-2xl p-2 sm:p-4" style={{ backgroundColor: TABLE.felt }} role="application" aria-label={t.table}>
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          <button type="button" onClick={() => !won && push(draw(g, Number(drawN) as 1 | 3))} aria-label={g.stock.length ? fmt(t.stock, { n: g.stock.length }) : t.recycle} className={cn(base, g.stock.length ? back : slot, "grid place-items-center")}>
            {!g.stock.length && <RotateCcw className="h-5 w-5 text-white/70" aria-hidden="true" />}
          </button>
          <div className="relative col-span-2 flex">
            {wasteShown.length === 0 && <div className={cn(base, slot, "w-[calc(50%-0.125rem)]")} aria-hidden="true" />}
            {wasteShown.map((c, k) => {
              const top = k === wasteShown.length - 1;
              return (
                <button
                  key={`${c.s}-${c.r}`}
                  type="button"
                  disabled={!top}
                  onClick={() => clickCard({ pile: "waste" })}
                  onDoubleClick={() => sendHome({ pile: "waste" })}
                  aria-label={top ? fmt(t.wasteTop, { card: cardLabel(c) }) : cardLabel(c)}
                  className={cn(base, "w-[calc(50%-0.125rem)] shrink-0 border-border p-0", k > 0 && "-ms-[25%]", top && sel?.pile === "waste" && selRing)}
                >
                  <Face c={c} />
                </button>
              );
            })}
          </div>
          {g.found.map((f, i) => {
            const top = f[f.length - 1];
            return (
              <button
                key={i}
                type="button"
                onClick={() => (top ? clickCard({ pile: "found", i }) : clickEmpty({ pile: "found", i }))}
                aria-label={top ? fmt(t.foundation, { n: i + 1, card: cardLabel(top) }) : fmt(t.foundationEmpty, { n: i + 1 })}
                className={cn(base, top ? "border-border p-0" : slot, sel?.pile === "found" && sel.i === i && selRing, i === 0 && "col-start-4")}
              >
                {top ? <Face c={top} /> : <span className="grid h-full place-items-center text-xl text-white/40">A</span>}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {g.tab.map((col, i) => {
            // Offsets: face-down cards stack tighter than face-up ones.
            let y = 0;
            const tops = col.map((c, k) => {
              const top = y;
              if (k < col.length - 1) y += c.up ? 1.45 : 0.55;
              return top;
            });
            return (
              <div key={i} className="relative">
                {/* Spacer gives the column the height of its fanned cards. */}
                <div aria-hidden="true" className="aspect-[5/7] w-full" style={{ marginBottom: `${y}rem` }} />
                {col.length === 0 && <button type="button" onClick={() => clickEmpty({ pile: "tab", i })} aria-label={fmt(t.columnEmpty, { n: i + 1 })} className={cn(base, slot, "absolute start-0 top-0")} />}
                {col.map((c, k) => (
                  <button
                    key={`${c.s}-${c.r}`}
                    type="button"
                    disabled={!c.up}
                    onClick={() => clickCard({ pile: "tab", i, k })}
                    onDoubleClick={() => k === col.length - 1 && sendHome({ pile: "tab", i, k })}
                    aria-label={c.up ? fmt(t.inColumn, { card: cardLabel(c), n: i + 1 }) : fmt(t.faceDown, { n: i + 1 })}
                    className={cn(base, "absolute start-0 p-0", c.up ? "border-border" : back, sel?.pile === "tab" && sel.i === i && k >= sel.k && selRing)}
                    style={{ top: `${tops[k]}rem` }}
                  >
                    {c.up && <Face c={c} />}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={newGame} className="gap-1.5">
          <RefreshCw size={15} aria-hidden="true" />
          {t.newGame}
        </Button>
        <Button variant="secondary" onClick={() => { setHist((h) => (h.length > 1 ? h.slice(0, -1) : h)); setSel(null); }} disabled={hist.length < 2 || autoRunning} className="gap-1.5">
          <Undo2 size={15} aria-hidden="true" />
          {t.undo}
        </Button>
        <Button variant="secondary" onClick={() => setAutoRunning(true)} disabled={!canAutoComplete(g) || autoRunning} className="gap-1.5">
          <Wand2 size={15} aria-hidden="true" />
          {t.autoComplete}
        </Button>
      </div>
      <p className="text-xs text-text-tertiary">{t.help}</p>
    </div>
  );
}
