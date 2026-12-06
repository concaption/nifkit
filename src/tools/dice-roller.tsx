"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, ErrorText, Panel, PresetCards, Presets, Segmented, Stat, Stats, fmt, usePresets, type ToolProps } from "./kit";
import { randInt } from "./_utilities-2/num";

type Term = { sign: number; count: number; sides: number; keep?: { hi: boolean; n: number } } | { sign: number; flat: number };
type Roll = { expr: string; groups: { sides: number; values: number[]; kept: boolean[]; sign: number }[]; flat: number; total: number };

function parse(expr: string): Term[] | null {
  const s = expr.replace(/\s+/g, "").toLowerCase();
  if (!s) return null;
  const re = /([+-]?)(?:(\d*)d(\d+|%)(?:k([hl]?)(\d+))?|(\d+))/gy;
  const out: Term[] = [];
  let pos = 0;
  for (const m of s.matchAll(re)) {
    if (m.index !== pos) return null;
    pos += m[0].length;
    const sign = m[1] === "-" ? -1 : 1;
    if (m[6] !== undefined) out.push({ sign, flat: Number(m[6]) });
    else {
      const count = m[2] ? Number(m[2]) : 1;
      const sides = m[3] === "%" ? 100 : Number(m[3]);
      if (count < 1 || count > 1000 || sides < 2 || sides > 100000) return null;
      const keep = m[5] ? { hi: m[4] !== "l", n: Math.min(count, Number(m[5])) } : undefined;
      out.push({ sign, count, sides, keep });
    }
  }
  return pos === s.length && out.length ? out : null;
}

function roll(expr: string, terms: Term[]): Roll {
  let total = 0, flat = 0;
  const groups: Roll["groups"] = [];
  for (const tm of terms) {
    if ("flat" in tm) {
      flat += tm.sign * tm.flat;
      continue;
    }
    const values = Array.from({ length: tm.count }, () => randInt(tm.sides) + 1);
    let kept = values.map(() => true);
    if (tm.keep) {
      const order = values.map((v, i) => [v, i]).sort((a, b) => (tm.keep!.hi ? b[0] - a[0] : a[0] - b[0]));
      const keepIdx = new Set(order.slice(0, tm.keep.n).map((x) => x[1]));
      kept = values.map((_, i) => keepIdx.has(i));
    }
    total += tm.sign * values.reduce((s, v, i) => s + (kept[i] ? v : 0), 0);
    groups.push({ sides: tm.sides, values, kept, sign: tm.sign });
  }
  return { expr, groups, flat, total: total + flat };
}

const PIPS: Record<number, number[]> = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

function Die({ v, sides, kept }: { v: number; sides: number; kept: boolean }) {
  const base = `grid h-14 w-14 place-items-center rounded-xl border-2 border-border bg-surface-card shadow-xs ${kept ? "" : "opacity-35"}`;
  if (sides === 6)
    return (
      <div className={`${base} grid-cols-3 grid-rows-3 p-2`} aria-label={String(v)} role="img">
        {Array.from({ length: 9 }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full ${PIPS[v].includes(i) ? "bg-text-primary" : ""}`} />
        ))}
      </div>
    );
  return <div className={`${base} font-mono text-lg font-semibold text-text-primary`}>{v}</div>;
}

export default function DiceRoller({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"dice" | "coin">("dice");
  const [expr, setExpr] = useState("2d6");
  const [history, setHistory] = useState<Roll[]>([]);
  const [coins, setCoins] = useState<number | null>(1);
  const [flips, setFlips] = useState<boolean[]>([]);
  const [tally, setTally] = useState({ h: 0, t: 0 });
  const terms = parse(expr);

  const doRoll = (e = expr) => {
    const tm = parse(e);
    if (tm) setHistory((h) => [roll(e, tm), ...h].slice(0, 30));
  };
  const flip = () => {
    const n = Math.max(1, Math.min(100, coins ?? 1));
    const r = Array.from({ length: n }, () => randInt(2) === 0);
    setFlips(r);
    const h = r.filter(Boolean).length;
    setTally((x) => ({ h: x.h + h, t: x.t + n - h }));
  };
  const cur = history[0];
  // Roll once on arrival so the page shows dice instead of an empty box.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) doRoll("2d6");
    first.current = false;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Game presets: a pick sets the notation and rolls it.
  const GAMES = [
    { id: "board-game", label: t.pBoard ?? "Board game", hint: t.pBoardHint, expr: "2d6" },
    { id: "d20", label: t.pD20 ?? "D&D d20", hint: t.pD20Hint, expr: "1d20" },
    { id: "ability-scores", label: t.pAbility ?? "Ability score", hint: t.pAbilityHint, expr: "4d6k3" },
    { id: "yahtzee", label: t.pYahtzee ?? "Five dice", hint: t.pYahtzeeHint, expr: "5d6" },
    { id: "percentile", label: t.pPercentile ?? "Percentile", hint: t.pPercentileHint, expr: "1d100" },
  ];
  const presets = usePresets(
    GAMES.map((g) => ({ id: g.id, label: g.label, hint: g.hint, values: { mode: "dice" as const, expr: g.expr } })),
    { mode: [mode, setMode], expr: [expr, setExpr] },
    { onPick: (id) => doRoll(GAMES.find((g) => g.id === id)?.expr) },
  );

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <Segmented
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "dice", label: t.dice },
          { value: "coin", label: t.coin },
        ]}
      />
      {mode === "dice" ? (
        <>
          <Controls>
            <div className="flex w-full items-end gap-2 sm:w-auto">
              <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
                <Input label={t.notation} value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" className="font-mono" onKeyDown={(e) => e.key === "Enter" && doRoll()} />
              </div>
              <Button variant="primary" className="mb-0.5" disabled={!terms} onClick={() => doRoll()}>
                {t.roll}
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[4, 6, 8, 10, 12, 20, 100].map((s) => (
                <Button key={s} size="sm" variant="secondary" onClick={() => (setExpr(`1d${s}`), doRoll(`1d${s}`))}>
                  d{s}
                </Button>
              ))}
            </div>
          </Controls>
          <p className="text-sm text-text-tertiary">{t.notationHint}</p>
          {!terms && expr.trim() && <ErrorText msg={t.invalid} />}
          {cur && (
            <Panel className="space-y-4 text-center">
              <p className="font-mono text-sm text-text-secondary" dir="ltr">
                {cur.expr}
              </p>
              <div className="flex flex-wrap justify-center gap-2" dir="ltr">
                {cur.groups.flatMap((g, gi) => g.values.map((v, i) => <Die key={`${gi}-${i}-${history.length}`} v={v} sides={g.sides} kept={g.kept[i]} />))}
              </div>
              <p className="font-mono text-5xl font-semibold tabular-nums text-text-primary" aria-live="polite">
                {cur.total}
              </p>
            </Panel>
          )}
          {history.length > 1 && (
            <Panel>
              <p className="mb-2 text-sm font-medium text-text-primary">{t.history}</p>
              <ul className="space-y-1 font-mono text-[13px]" dir="ltr">
                {history.slice(1).map((h, i) => (
                  <li key={i} className="flex justify-between gap-3 text-text-secondary">
                    <span className="truncate">
                      {h.expr}: [{h.groups.map((g) => g.values.map((v, j) => (g.kept[j] ? v : `(${v})`)).join(", ")).join(" | ")}]{h.flat ? ` ${h.flat > 0 ? "+" : ""}${h.flat}` : ""}
                    </span>
                    <span className="font-semibold text-text-primary">{h.total}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      ) : (
        <>
          <Controls>
            <div className="w-32">
              <NumberField label={t.coins} value={coins} onChange={setCoins} min={1} max={100} />
            </div>
            <Button variant="primary" onClick={flip}>
              {t.flip}
            </Button>
            <Button variant="ghost" onClick={() => (setTally({ h: 0, t: 0 }), setFlips([]))}>
              {t.reset}
            </Button>
          </Controls>
          {flips.length > 0 && (
            <Panel className="flex flex-wrap justify-center gap-3" aria-live="polite">
              {flips.map((h, i) => (
                <div key={`${i}-${tally.h + tally.t}`} className={`grid h-20 w-20 place-items-center rounded-full border-4 text-sm font-semibold ${h ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border-hover bg-surface-section text-text-primary"}`}>
                  {h ? t.heads : t.tails}
                </div>
              ))}
            </Panel>
          )}
          <Stats className="lg:grid-cols-3">
            <Stat label={t.heads} value={tally.h} hint={tally.h + tally.t ? `${((100 * tally.h) / (tally.h + tally.t)).toFixed(1)}%` : undefined} />
            <Stat label={t.tails} value={tally.t} hint={tally.h + tally.t ? `${((100 * tally.t) / (tally.h + tally.t)).toFixed(1)}%` : undefined} />
            <Stat label={t.total} value={fmt(t.flips, { n: tally.h + tally.t })} />
          </Stats>
        </>
      )}
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
