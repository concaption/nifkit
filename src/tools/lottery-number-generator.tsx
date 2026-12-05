"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Sparkles } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, MoreOptions, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { sample, shuffle, randInt } from "./_random/rng";

type Pool = { count: number; min: number; max: number };
type Game = { id: string; name: string; main: Pool; bonus?: Pool; bonusKey?: string; repeats?: boolean };

// Number pools as published by each lottery operator.
const GAMES: Game[] = [
  { id: "powerball", name: "Powerball (US)", main: { count: 5, min: 1, max: 69 }, bonus: { count: 1, min: 1, max: 26 }, bonusKey: "powerball" },
  { id: "megamillions", name: "Mega Millions (US)", main: { count: 5, min: 1, max: 70 }, bonus: { count: 1, min: 1, max: 24 }, bonusKey: "megaBall" },
  { id: "euromillions", name: "EuroMillions", main: { count: 5, min: 1, max: 50 }, bonus: { count: 2, min: 1, max: 12 }, bonusKey: "luckyStars" },
  { id: "eurojackpot", name: "Eurojackpot", main: { count: 5, min: 1, max: 50 }, bonus: { count: 2, min: 1, max: 12 }, bonusKey: "euroNumbers" },
  { id: "uklotto", name: "UK Lotto", main: { count: 6, min: 1, max: 59 } },
  { id: "thunderball", name: "UK Thunderball", main: { count: 5, min: 1, max: 39 }, bonus: { count: 1, min: 1, max: 14 }, bonusKey: "thunderball" },
  { id: "lotto649", name: "Lotto 6/49 (Canada)", main: { count: 6, min: 1, max: 49 } },
  { id: "lottomax", name: "Lotto Max (Canada)", main: { count: 7, min: 1, max: 50 } },
  { id: "ozpowerball", name: "Powerball (Australia)", main: { count: 7, min: 1, max: 35 }, bonus: { count: 1, min: 1, max: 20 }, bonusKey: "powerball" },
  { id: "ozlotto", name: "Oz Lotto (Australia)", main: { count: 7, min: 1, max: 47 } },
  { id: "superenalotto", name: "SuperEnalotto (Italy)", main: { count: 6, min: 1, max: 90 } },
  { id: "lottode", name: "Lotto 6aus49 (Germany)", main: { count: 6, min: 1, max: 49 }, bonus: { count: 1, min: 0, max: 9 }, bonusKey: "superzahl" },
  { id: "pick3", name: "Pick 3", main: { count: 3, min: 0, max: 9 }, repeats: true },
  { id: "pick4", name: "Pick 4", main: { count: 4, min: 0, max: 9 }, repeats: true },
  { id: "custom", name: "", main: { count: 6, min: 1, max: 49 } },
];

function choose(n: number, k: number) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return Math.round(r);
}

function parseNums(s: string) {
  return new Set(
    s
      .split(/[\s,;]+/)
      .map((x) => parseInt(x, 10))
      .filter((x) => Number.isFinite(x)),
  );
}

type Line = { main: number[]; bonus: number[] };

export default function LotteryNumberGenerator({ t, c }: ToolProps) {
  const [gameId, setGameId] = useState("powerball");
  const [lines, setLines] = useState<number | null>(5);
  const [sort, setSort] = useState(true);
  const [uniqueLines, setUniqueLines] = useState(true);
  const [lucky, setLucky] = useState("");
  const [exclude, setExclude] = useState("");
  const [cMain, setCMain] = useState<Pool>({ count: 6, min: 1, max: 49 });
  const [cBonus, setCBonus] = useState<Pool>({ count: 0, min: 1, max: 10 });
  const [cRepeats, setCRepeats] = useState(false);
  const [out, setOut] = useState<Line[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const preset = GAMES.find((g) => g.id === gameId)!;
  const game: Game = gameId === "custom" ? { ...preset, main: cMain, bonus: cBonus.count > 0 ? cBonus : undefined, repeats: cRepeats } : preset;
  const luckySet = useMemo(() => parseNums(lucky), [lucky]);
  const exSet = useMemo(() => parseNums(exclude), [exclude]);

  const odds = useMemo(() => {
    const m = game.main;
    const span = m.max - m.min + 1;
    const a = game.repeats ? Math.pow(span, m.count) : choose(span, m.count);
    const b = game.bonus ? choose(game.bonus.max - game.bonus.min + 1, game.bonus.count) : 1;
    return a * b;
  }, [game]);

  const generate = () => {
    setErr(null);
    const m = game.main;
    const span = m.max - m.min + 1;
    if (m.count < 1 || span < 1 || (!game.repeats && m.count > span)) return setErr(t.badPool);
    const luckyIn = [...luckySet].filter((x) => x >= m.min && x <= m.max && !exSet.has(x));
    if (!game.repeats && luckyIn.length > m.count) return setErr(fmt(t.tooManyLucky, { n: m.count }));
    const available = span - [...exSet].filter((x) => x >= m.min && x <= m.max).length;
    if (!game.repeats && available < m.count) return setErr(t.tooManyExcluded);
    const n = Math.max(1, Math.min(100, lines ?? 1));
    const seen = new Set<string>();
    const res: Line[] = [];
    let guard = 0;
    while (res.length < n && guard++ < n * 50) {
      let main: number[];
      if (game.repeats) {
        const allowed: number[] = [];
        for (let v = m.min; v <= m.max; v++) if (!exSet.has(v)) allowed.push(v);
        main = Array.from({ length: m.count }, () => allowed[randInt(allowed.length)]);
      } else {
        const fixed = shuffle(luckyIn).slice(0, m.count);
        const rest = sample(m.min, m.max, m.count - fixed.length, new Set([...exSet, ...fixed]));
        main = shuffle([...fixed, ...rest]);
      }
      if (sort && !game.repeats) main.sort((a, b) => a - b);
      const bonus = game.bonus ? sample(game.bonus.min, game.bonus.max, game.bonus.count) : [];
      if (sort) bonus.sort((a, b) => a - b);
      const key = main.join(",") + "|" + bonus.join(",");
      if (uniqueLines && seen.has(key)) continue;
      seen.add(key);
      res.push({ main, bonus });
    }
    setOut(res);
  };

  const pad = (v: number) => (game.main.max >= 10 ? String(v).padStart(2, "0") : String(v));
  const text = out.map((l) => l.main.map(pad).join(" ") + (l.bonus.length ? `  +  ${l.bonus.map(pad).join(" ")}` : "")).join("\n");
  const bonusName = game.bonusKey ? t[game.bonusKey] : t.bonus;

  const poolFields = (p: Pool, set: (p: Pool) => void, label: string, allowZero = false) => (
    <div className="grid w-full grid-cols-3 gap-3">
      <NumberField label={fmt(t.howMany, { pool: label })} value={p.count} onChange={(v) => set({ ...p, count: v ?? (allowZero ? 0 : 1) })} min={allowZero ? 0 : 1} max={20} />
      <NumberField label={t.from} value={p.min} onChange={(v) => set({ ...p, min: v ?? 0 })} min={0} max={999} />
      <NumberField label={t.to} value={p.max} onChange={(v) => set({ ...p, max: v ?? 1 })} min={1} max={999} />
    </div>
  );

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.game}
          containerClassName="w-full sm:w-72"
          value={gameId}
          onChange={(v) => (setGameId(v), setOut([]))}
          options={GAMES.map((g) => ({ value: g.id, label: g.id === "custom" ? t.custom : g.name }))}
        />
        <div className="w-32">
          <NumberField label={t.lines} value={lines} onChange={setLines} min={1} max={100} />
        </div>
        <Check label={t.sort} v={sort} set={setSort} />
        <Check label={t.uniqueLines} v={uniqueLines} set={setUniqueLines} />
        {gameId === "custom" && (
          <div className="w-full space-y-3">
            {poolFields(cMain, setCMain, t.main)}
            {poolFields(cBonus, setCBonus, t.bonus, true)}
            <Check label={t.repeats} v={cRepeats} set={setCRepeats} />
          </div>
        )}
        <MoreOptions c={c} className="w-full">
          <div className="grid w-full gap-3 sm:grid-cols-2">
            <Input label={t.lucky} value={lucky} onChange={(e) => setLucky(e.target.value)} placeholder="7, 13" dir="ltr" />
            <Input label={t.exclude} value={exclude} onChange={(e) => setExclude(e.target.value)} placeholder="1, 2, 3" dir="ltr" />
          </div>
        </MoreOptions>
      </Controls>

      <p className="text-sm text-text-secondary" dir="auto">
        {fmt(t.rules, { count: game.main.count, min: game.main.min, max: game.main.max })}
        {game.bonus && ` ${fmt(t.rulesBonus, { count: game.bonus.count, min: game.bonus.min, max: game.bonus.max, name: bonusName })}`}
      </p>

      <Button variant="primary" size="lg" className="gap-2" onClick={generate}>
        <Sparkles size={18} aria-hidden="true" />
        {t.generate}
      </Button>
      <ErrorText msg={err} />

      {out.length > 0 && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.yourLines, { n: out.length })}</p>
            <div className="flex gap-2">
              <CopyButton text={text} c={c} />
              <DownloadButton data={text} filename={`lottery-${game.id}.txt`} c={c} />
            </div>
          </div>
          <ol className="space-y-2" aria-live="polite">
            {out.map((l, i) => (
              <li key={i} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-card px-3 py-2" dir="ltr">
                <span className="w-6 shrink-0 text-end font-mono text-xs text-text-tertiary">{i + 1}</span>
                {l.main.map((v, j) => (
                  <span key={j} className={`grid h-9 w-9 place-items-center rounded-full border text-sm font-semibold tabular-nums ${luckySet.has(v) ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border-hover bg-surface-section text-text-primary"}`}>
                    {pad(v)}
                  </span>
                ))}
                {l.bonus.length > 0 && <span className="mx-1 text-text-tertiary">+</span>}
                {l.bonus.map((v, j) => (
                  <span key={j} className="grid h-9 w-9 place-items-center rounded-full bg-brand-primary text-sm font-semibold tabular-nums text-brand-on-primary" title={bonusName}>
                    {pad(v)}
                  </span>
                ))}
              </li>
            ))}
          </ol>
        </Panel>
      )}

      <Stats className="lg:grid-cols-3">
        <Stat label={t.jackpotOdds} value={odds > 0 ? `1 : ${odds.toLocaleString()}` : "-"} />
        <Stat label={t.withLines} value={odds > 0 && out.length ? `1 : ${Math.round(odds / out.length).toLocaleString()}` : "-"} hint={out.length ? fmt(t.linesHint, { n: out.length }) : undefined} />
        <Stat label={t.combos} value={odds > 0 ? odds.toLocaleString() : "-"} />
      </Stats>
      <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
    </div>
  );
}
