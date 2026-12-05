"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ArrowRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Field, Segmented, fmt, type ToolProps } from "./kit";
import { PlayersBox, PromptCard, lines, parsePlayers, useDeck } from "./_party-sc/deck";

const CATS = ["all", "clean", "friends", "travel", "school", "food", "bold"] as const;

export default function NeverHaveIEver({ t }: ToolProps) {
  const [cat, setCat] = useState<(typeof CATS)[number]>("clean");
  const [players, setPlayers] = useState("Alex\nSam\nJordan");
  const [mode, setMode] = useState<"points" | "lives">("points");
  const [lives, setLives] = useState(10);
  const [score, setScore] = useState<Record<string, number>>({});
  const [have, setHave] = useState<string[]>([]);
  const names = useMemo(() => parsePlayers(players).slice(0, 20), [players]);
  const items = useMemo(() => (cat === "all" ? CATS.slice(1, -1).flatMap((k) => lines(t[`q_${k}`])) : lines(t[`q_${cat}`])), [t, cat]);
  const deck = useDeck(items, cat);

  const val = (n: string) => score[n] ?? (mode === "lives" ? lives : 0);
  const alive = names.filter((n) => mode === "points" || val(n) > 0);
  const next = () => {
    if (deck.card && have.length) setScore((s) => {
      const out = { ...s };
      for (const n of have) out[n] = (out[n] ?? (mode === "lives" ? lives : 0)) + (mode === "lives" ? -1 : 1);
      return out;
    });
    setHave([]);
    deck.draw();
  };
  const reset = () => {
    setScore({});
    setHave([]);
  };
  const over = mode === "lives" && names.length > 1 && Object.keys(score).length > 0 && alive.length <= 1;
  const board = [...names].sort((a, b) => (mode === "points" ? val(b) - val(a) : val(b) - val(a)));

  return (
    <div className="space-y-4">
      <Controls>
        <PlayersBox value={players} onChange={setPlayers} label={t.players} hint={t.playersHint} rows={3} />
        <div className="flex flex-col gap-4">
          <Select label={t.category} value={cat} onChange={(v) => setCat(v as typeof cat)} containerClassName="w-full sm:w-56" options={CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))} />
          <Field label={t.mode}>
            <Segmented value={mode} onChange={(m) => (setMode(m), reset())} label={t.mode} options={[{ value: "points", label: t.points }, { value: "lives", label: t.lives }]} />
          </Field>
          {mode === "lives" && (
            <Select label={t.startLives} value={String(lives)} onChange={(v) => (setLives(Number(v)), reset())} containerClassName="w-full sm:w-40" options={[3, 5, 10].map((n) => ({ value: String(n), label: String(n) }))} />
          )}
        </div>
      </Controls>

      <PromptCard eyebrow={deck.card ? t.never : undefined} tone={over ? "success" : deck.card ? "brand" : "plain"}>
        {over ? fmt(t.winner, { n: alive[0] ?? "-" }) : deck.card ? `${deck.card}` : t.intro}
      </PromptCard>
      <div className="flex justify-center">
        <Button variant="primary" size="lg" className="gap-1.5" onClick={next} disabled={over}>
          {deck.card ? t.next : t.start}
          <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
        </Button>
      </div>

      {deck.card && names.length > 0 && !over && (
        <div className="panel">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.whoHas}</div>
          <div className="flex flex-wrap gap-2">
            {alive.map((n) => {
              const on = have.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setHave((h) => (on ? h.filter((x) => x !== n) : [...h, n]))}
                  className={cn(
                    "rounded-xl border px-3 py-2 text-sm shadow-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11",
                    on ? "border-brand-primary bg-brand-primary text-white" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                  )}
                >
                  <span dir="auto">{n}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-text-tertiary">{mode === "points" ? t.pointsHint : t.livesHint}</p>
        </div>
      )}

      {names.length > 0 && Object.keys(score).length > 0 && (
        <div className="panel">
          <div className="mb-2 flex items-center justify-between text-sm font-medium text-text-primary">
            <span>{mode === "points" ? t.board : t.livesLeft}</span>
            <Button size="sm" variant="ghost" onClick={reset}>
              {t.reset}
            </Button>
          </div>
          <ul className="space-y-1.5 text-sm" aria-live="polite">
            {board.map((n) => (
              <li key={n} className={cn("flex items-center justify-between gap-2", mode === "lives" && val(n) <= 0 && "opacity-50 line-through")}>
                <span className="text-text-primary" dir="auto">
                  {n}
                </span>
                <span className="tabular-nums text-text-secondary">{mode === "points" ? fmt(t.pts, { n: val(n) }) : `${"●".repeat(Math.max(0, val(n)))}${"○".repeat(Math.max(0, lives - val(n)))}`}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
