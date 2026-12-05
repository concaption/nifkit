"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { RotateCcw, Shuffle } from "@/components/icons";
import { Check, Controls, CopyButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { randInt, shuffle } from "./_random/rng";

type Suit = "S" | "H" | "D" | "C";
type Card = { rank: string; suit: Suit | "J"; id: string; color?: "red" | "black" };

const SUITS: Suit[] = ["S", "H", "D", "C"];
const SYM: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const DECKS: Record<string, string[]> = {
  "52": RANKS,
  "36": ["A", "6", "7", "8", "9", "10", "J", "Q", "K"],
  "32": ["A", "7", "8", "9", "10", "J", "Q", "K"],
  "24": ["A", "9", "10", "J", "Q", "K"],
};

function build(kind: string, decks: number, jokers: boolean): Card[] {
  const out: Card[] = [];
  for (let d = 0; d < decks; d++) {
    for (const s of SUITS) for (const r of DECKS[kind]) out.push({ rank: r, suit: s, id: `${d}${s}${r}` });
    if (jokers) {
      out.push({ rank: "JK", suit: "J", color: "red", id: `${d}JR` });
      out.push({ rank: "JK", suit: "J", color: "black", id: `${d}JB` });
    }
  }
  return shuffle(out);
}

const red = (c: Card) => c.suit === "H" || c.suit === "D" || (c.suit === "J" && c.color === "red");

function CardFace({ card, label }: { card: Card; label: string }) {
  const sym = card.suit === "J" ? "★" : SYM[card.suit];
  const tone = red(card) ? "#dc2626" : "#111827";
  return (
    <div
      role="img"
      aria-label={label}
      className="relative h-32 w-[5.6rem] shrink-0 rounded-xl border border-border bg-white shadow-card sm:h-36 sm:w-[6.3rem]"
      style={{ color: tone, animation: "cardIn 260ms ease-out" }}
      dir="ltr"
    >
      <div className="absolute start-1.5 top-1 flex flex-col items-center leading-none">
        <span className="text-base font-bold">{card.rank === "JK" ? "J" : card.rank}</span>
        <span className="text-sm">{sym}</span>
      </div>
      <div className="absolute inset-0 grid place-items-center">
        {card.suit === "J" ? <span className="text-xs font-bold tracking-widest">JOKER</span> : <span className="text-4xl">{sym}</span>}
      </div>
      <div className="absolute bottom-1 end-1.5 flex rotate-180 flex-col items-center leading-none">
        <span className="text-base font-bold">{card.rank === "JK" ? "J" : card.rank}</span>
        <span className="text-sm">{sym}</span>
      </div>
    </div>
  );
}

export default function PlayingCardDraw({ t, c }: ToolProps) {
  const [kind, setKind] = useState("52");
  const [decks, setDecks] = useState<number | null>(1);
  const [jokers, setJokers] = useState(false);
  const [replace, setReplace] = useState(false);
  const [n, setN] = useState<number | null>(5);
  const [deck, setDeck] = useState<Card[]>(() => build("52", 1, false));
  const [hand, setHand] = useState<Card[]>([]);
  const [drawn, setDrawn] = useState<Card[]>([]);
  const [round, setRound] = useState(0);

  const suitName = (s: Card["suit"]) => (s === "J" ? t.joker : t["suit" + s]);
  const name = (cd: Card) => (cd.suit === "J" ? (cd.color === "red" ? t.redJoker : t.blackJoker) : fmt(t.cardName, { rank: t["rank" + cd.rank] ?? cd.rank, suit: suitName(cd.suit) }));
  const short = (cd: Card) => (cd.suit === "J" ? (cd.color === "red" ? t.redJoker : t.blackJoker) : cd.rank + SYM[cd.suit]);

  const reset = (k = kind, d = decks, j = jokers) => {
    setDeck(build(k, Math.max(1, Math.min(8, d ?? 1)), j));
    setHand([]);
    setDrawn([]);
  };

  const draw = () => {
    const k = Math.max(1, Math.min(52, n ?? 1));
    let got: Card[];
    if (replace) {
      // Each card comes from a freshly shuffled full deck.
      const full = build(kind, Math.max(1, decks ?? 1), jokers);
      got = Array.from({ length: k }, (_, i) => ({ ...full[randInt(full.length)], id: `${round}-${i}` }));
    } else {
      got = deck.slice(0, k);
      setDeck(deck.slice(k));
    }
    setHand(got);
    setDrawn((h) => [...h, ...got]);
    setRound((r) => r + 1);
  };

  const total = (DECKS[kind].length * 4 + (jokers ? 2 : 0)) * Math.max(1, decks ?? 1);

  return (
    <div className="space-y-4">
      <style>{`@keyframes cardIn{from{opacity:0;transform:translateY(-12px) rotate(-4deg)}to{opacity:1;transform:none}}@media (prefers-reduced-motion: reduce){[style*="cardIn"]{animation:none!important}}`}</style>
      <Controls>
        <Select
          label={t.deckType}
          containerClassName="w-full sm:w-56"
          value={kind}
          onChange={(v) => (setKind(v), reset(v))}
          options={[
            { value: "52", label: t.deck52 },
            { value: "36", label: t.deck36 },
            { value: "32", label: t.deck32 },
            { value: "24", label: t.deck24 },
          ]}
        />
        <div className="w-28">
          <NumberField label={t.decks} value={decks} onChange={(v) => (setDecks(v), reset(kind, v))} min={1} max={8} />
        </div>
        <div className="w-28">
          <NumberField label={t.cards} value={n} onChange={setN} min={1} max={52} />
        </div>
        <Check label={t.jokers} v={jokers} set={(v) => (setJokers(v), reset(kind, decks, v))} />
        <Check label={t.replace} v={replace} set={setReplace} />
      </Controls>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="lg" className="gap-2" onClick={draw} disabled={!replace && deck.length === 0}>
          {fmt(n === 1 ? t.drawOne : t.draw, { n: Math.max(1, Math.min(52, n ?? 1)) })}
        </Button>
        <Button variant="secondary" size="lg" className="gap-2" onClick={() => reset()}>
          <Shuffle size={16} aria-hidden="true" />
          {t.shuffle}
        </Button>
        <Button variant="ghost" size="lg" className="gap-2" onClick={() => setDeck((d) => shuffle(d))} disabled={replace || deck.length < 2}>
          <RotateCcw size={16} aria-hidden="true" />
          {t.reshuffleRest}
        </Button>
      </div>

      <Panel className="min-h-48 space-y-3">
        {hand.length ? (
          <>
            <div className="flex flex-wrap justify-center gap-2" aria-live="polite">
              {hand.map((cd) => (
                <CardFace key={`${round}-${cd.id}`} card={cd} label={name(cd)} />
              ))}
            </div>
            <div className="flex items-center justify-center gap-2">
              <p className="text-sm text-text-secondary" dir="ltr">
                {hand.map(short).join("  ")}
              </p>
              <CopyButton text={hand.map(name).join("\n")} c={c} />
            </div>
          </>
        ) : (
          <p className="py-14 text-center text-sm text-text-tertiary">{!replace && deck.length === 0 ? t.deckEmpty : t.empty}</p>
        )}
      </Panel>

      <Stats className="lg:grid-cols-3">
        <Stat label={t.remaining} value={replace ? total : `${deck.length} / ${total}`} />
        <Stat label={t.drawnCount} value={drawn.length} />
        <Stat label={t.redBlack} value={`${drawn.filter(red).length} / ${drawn.filter((x) => !red(x)).length}`} />
      </Stats>

      {drawn.length > hand.length && (
        <Panel className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{t.history}</p>
            <CopyButton text={drawn.map(name).join("\n")} c={c} />
          </div>
          <p className="flex flex-wrap gap-1.5 text-sm" dir="ltr">
            {drawn.map((cd, i) => (
              <span key={i} className={`rounded-md border border-border px-1.5 py-0.5 font-medium ${red(cd) ? "text-semantic-error" : "text-text-primary"}`} title={name(cd)}>
                {short(cd)}
              </span>
            ))}
          </p>
        </Panel>
      )}
      <p className="text-xs text-text-tertiary">{t.fair}</p>
    </div>
  );
}
