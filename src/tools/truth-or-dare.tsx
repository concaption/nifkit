"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { RotateCw, Shuffle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, fmt, type ToolProps } from "./kit";
import { PlayersBox, PromptCard, lines, parsePlayers, useDeck } from "./_party-sc/deck";
import { rand, randInt } from "./_random/rng";

const CATS = ["family", "friends", "party", "couples"] as const;
type Level = "mild" | "all" | "bold";

/** Lines starting with "!" are the bolder prompts. */
function pool(raw: string | undefined, level: Level) {
  return lines(raw)
    .map((l) => ({ bold: l.startsWith("!"), text: l.replace(/^!\s*/, "") }))
    .filter((x) => (level === "all" ? true : level === "bold" ? x.bold : !x.bold))
    .map((x) => x.text);
}

export default function TruthOrDare({ t }: ToolProps) {
  const [players, setPlayers] = useState("Alex\nSam\nJordan\nRiley");
  const [cat, setCat] = useState<(typeof CATS)[number]>("friends");
  const [level, setLevel] = useState<Level>("all");
  const [angle, setAngle] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [who, setWho] = useState<number | null>(null);
  const [kind, setKind] = useState<"truth" | "dare" | null>(null);
  const [tally, setTally] = useState<Record<string, { truth: number; dare: number }>>({});
  const names = useMemo(() => parsePlayers(players).slice(0, 16), [players]);

  const truths = useMemo(() => pool(t[`truth_${cat}`], level), [t, cat, level]);
  const dares = useMemo(() => pool(t[`dare_${cat}`], level), [t, cat, level]);
  const tDeck = useDeck(truths, `${cat}-${level}-t`);
  const dDeck = useDeck(dares, `${cat}-${level}-d`);

  const spin = () => {
    if (names.length < 2 || spinning) return;
    const pick = randInt(names.length);
    const slice = 360 / names.length;
    // The bottle points up at 0deg; player i sits at i * slice. Add whole turns plus a little wobble inside the slice.
    const target = pick * slice + (rand() - 0.5) * slice * 0.6;
    const base = angle - (angle % 360);
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setAngle(base + (reduce ? 360 : 360 * (4 + randInt(3))) + target);
    setSpinning(true);
    setKind(null);
    setWho(null);
    setTimeout(
      () => {
        setSpinning(false);
        setWho(pick);
      },
      reduce ? 50 : 3200,
    );
  };
  const draw = (k: "truth" | "dare") => {
    setKind(k);
    (k === "truth" ? tDeck : dDeck).draw();
    const name = who != null ? names[who] : null;
    if (name) setTally((x) => ({ ...x, [name]: { truth: (x[name]?.truth ?? 0) + (k === "truth" ? 1 : 0), dare: (x[name]?.dare ?? 0) + (k === "dare" ? 1 : 0) } }));
  };
  const card = kind === "truth" ? tDeck.card : kind === "dare" ? dDeck.card : null;
  const R = 130;

  return (
    <div className="space-y-4">
      <Controls>
        <PlayersBox value={players} onChange={setPlayers} label={t.players} hint={t.playersHint} />
        <div className="flex flex-col gap-4">
          <Select label={t.category} value={cat} onChange={(v) => setCat(v as typeof cat)} containerClassName="w-full sm:w-56" options={CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))} />
          <Select label={t.level} value={level} onChange={(v) => setLevel(v as Level)} containerClassName="w-full sm:w-56" options={[{ value: "mild", label: t.mild }, { value: "all", label: t.mixed }, { value: "bold", label: t.bold }]} />
        </div>
      </Controls>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="panel flex flex-col items-center gap-4">
          {names.length >= 2 ? (
            <svg viewBox="-170 -170 340 340" className="h-auto w-full max-w-sm" role="img" aria-label={who != null ? fmt(t.bottleOn, { n: names[who] }) : t.bottle} direction="ltr">
              <circle r={R + 22} className="fill-surface-section stroke-border" />
              {names.map((n, i) => {
                const a = ((i * 360) / names.length - 90) * (Math.PI / 180);
                return (
                  <text key={i} x={Math.cos(a) * R} y={Math.sin(a) * R} textAnchor="middle" dominantBaseline="middle" fontSize={names.length > 10 ? 11 : 14} className={cn(who === i ? "fill-brand-primary font-bold" : "fill-text-primary")}>
                    {n.length > 12 ? `${n.slice(0, 11)}...` : n}
                  </text>
                );
              })}
              <g style={{ transform: `rotate(${angle}deg)`, transition: spinning ? "transform 3.1s cubic-bezier(0.15, 0.6, 0.1, 1)" : "none" }}>
                <rect x={-13} y={-10} width={26} height={78} rx={10} className="fill-semantic-success" opacity={0.85} />
                <path d="M -13 -6 Q -13 -30 -6 -40 L -6 -78 L 6 -78 L 6 -40 Q 13 -30 13 -6 Z" className="fill-semantic-success" />
                <rect x={-7} y={-86} width={14} height={10} rx={2} className="fill-brand-primary" />
              </g>
              <circle r={4} className="fill-surface-card" />
            </svg>
          ) : (
            <p className="py-10 text-sm text-text-tertiary">{t.needTwo}</p>
          )}
          <Button variant="primary" size="lg" className="gap-2" onClick={spin} disabled={names.length < 2 || spinning}>
            <RotateCw size={16} aria-hidden="true" />
            {t.spin}
          </Button>
        </div>

        <div className="space-y-4">
          <PromptCard eyebrow={kind ? `${who != null ? `${names[who]}: ` : ""}${kind === "truth" ? t.truth : t.dare}` : who != null ? fmt(t.yourTurn, { n: names[who] }) : t.spinFirst} tone={kind === "dare" ? "error" : kind === "truth" ? "brand" : "plain"}>
            {card ?? (who != null ? t.choose : t.howTo)}
          </PromptCard>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="secondary" size="lg" onClick={() => draw("truth")} disabled={spinning || !truths.length}>
              {t.truth}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => draw("dare")} disabled={spinning || !dares.length}>
              {t.dare}
            </Button>
            <Button variant="ghost" size="lg" className="gap-1.5" onClick={() => draw(randInt(2) ? "truth" : "dare")} disabled={spinning}>
              <Shuffle size={16} aria-hidden="true" />
              {t.random}
            </Button>
          </div>
          {Object.keys(tally).length > 0 && (
            <div className="panel">
              <div className="mb-2 flex items-center justify-between text-sm font-medium text-text-primary">
                <span>{t.score}</span>
                <Button size="sm" variant="ghost" onClick={() => setTally({})}>
                  {t.reset}
                </Button>
              </div>
              <ul className="space-y-1 text-sm">
                {Object.entries(tally).map(([n, s]) => (
                  <li key={n} className="flex justify-between gap-2">
                    <span className="text-text-primary" dir="auto">
                      {n}
                    </span>
                    <span className="tabular-nums text-text-secondary">{fmt(t.tally, { t: s.truth, d: s.dare })}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
