"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ArrowRight, Crown } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, fmt, type ToolProps } from "./kit";
import { PlayersBox, PromptCard, lines, parsePlayers, useDeck } from "./_party-sc/deck";

const CATS = ["all", "friends", "family", "work", "party", "funny"] as const;

export default function MostLikelyTo({ t, c }: ToolProps) {
  const [cat, setCat] = useState<(typeof CATS)[number]>("all");
  const [players, setPlayers] = useState("");
  const [round, setRound] = useState<Record<string, number>>({});
  const [titles, setTitles] = useState<Record<string, string[]>>({});
  const names = useMemo(() => parsePlayers(players).slice(0, 20), [players]);
  const items = useMemo(() => (cat === "all" ? CATS.slice(1).flatMap((k) => lines(t[`q_${k}`])) : lines(t[`q_${cat}`])), [t, cat]);
  const deck = useDeck(items, cat);

  const next = () => {
    // Award this card to the player(s) with the most votes.
    const top = Math.max(0, ...Object.values(round));
    if (deck.card && top > 0) {
      const winners = Object.entries(round).filter(([, v]) => v === top).map(([n]) => n);
      setTitles((tt) => {
        const out = { ...tt };
        for (const w of winners) out[w] = [...(out[w] ?? []), deck.card!];
        return out;
      });
    }
    setRound({});
    deck.draw();
  };
  const board = Object.entries(titles).sort((a, b) => b[1].length - a[1].length);
  const top = Math.max(0, ...Object.values(round));

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.category} value={cat} onChange={(v) => setCat(v as typeof cat)} containerClassName="w-full sm:w-56" options={CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))} />
        <PlayersBox value={players} onChange={setPlayers} label={t.players} hint={t.playersHint} rows={3} />
      </Controls>

      <PromptCard eyebrow={deck.card ? t.who : undefined} tone={deck.card ? "brand" : "plain"}>
        {deck.card ?? t.intro}
      </PromptCard>
      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="primary" size="lg" className="gap-1.5" onClick={next}>
          {deck.card ? t.next : t.start}
          <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
        {deck.card && <CopyButton text={`${t.who} ${deck.card}`} c={c} />}
      </div>

      {deck.card && names.length > 0 && (
        <div className="panel">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.vote}</div>
          <div className="flex flex-wrap gap-2" aria-live="polite">
            {names.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRound((r) => ({ ...r, [n]: (r[n] ?? 0) + 1 }))}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setRound((r) => ({ ...r, [n]: Math.max(0, (r[n] ?? 0) - 1) }));
                }}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm shadow-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11",
                  round[n] && round[n] === top ? "border-brand-primary bg-brand-primary-light/50 text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                )}
                aria-label={fmt(t.voteFor, { n, v: round[n] ?? 0 })}
              >
                <span dir="auto">{n}</span>
                {round[n] ? <span className="rounded-md bg-surface-section px-1.5 text-xs tabular-nums text-text-primary">{round[n]}</span> : null}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-text-tertiary">{t.voteHint}</p>
        </div>
      )}

      {board.length > 0 && (
        <div className="panel">
          <div className="mb-2 flex items-center justify-between text-sm font-medium text-text-primary">
            <span>{t.board}</span>
            <Button size="sm" variant="ghost" onClick={() => setTitles({})}>
              {t.reset}
            </Button>
          </div>
          <ol className="space-y-2 text-sm">
            {board.map(([n, list], i) => (
              <li key={n}>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-text-primary" dir="auto">
                    {i === 0 && <Crown size={14} aria-hidden="true" className="text-semantic-warning" />}
                    {n}
                  </span>
                  <span className="tabular-nums text-text-secondary">{fmt(t.titles, { n: list.length })}</span>
                </div>
                <p className="text-xs text-text-tertiary" dir="auto">
                  {list.slice(-3).join(" · ")}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
