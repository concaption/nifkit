"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { FormulaNote, Headline, NumIn, Table, nf } from "./_health/ui";

const FORMULAS: { key: string; f: (w: number, r: number) => number; eq: string }[] = [
  { key: "Epley", f: (w, r) => w * (1 + r / 30), eq: "Epley (1985): w × (1 + r / 30)" },
  { key: "Brzycki", f: (w, r) => (w * 36) / (37 - r), eq: "Brzycki (1993): w × 36 / (37 − r)" },
  { key: "Lombardi", f: (w, r) => w * Math.pow(r, 0.1), eq: "Lombardi (1989): w × r^0.10" },
  { key: "Lander", f: (w, r) => (100 * w) / (101.3 - 2.67123 * r), eq: "Lander (1985): 100 × w / (101.3 − 2.67123 × r)" },
  { key: "Mayhew", f: (w, r) => (100 * w) / (52.2 + 41.9 * Math.exp(-0.055 * r)), eq: "Mayhew (1992): 100 × w / (52.2 + 41.9 × e^(−0.055 × r))" },
  { key: "O'Conner", f: (w, r) => w * (1 + 0.025 * r), eq: "O'Conner (1989): w × (1 + 0.025 × r)" },
  { key: "Wathan", f: (w, r) => (100 * w) / (48.8 + 53.8 * Math.exp(-0.075 * r)), eq: "Wathan (1994): 100 × w / (48.8 + 53.8 × e^(−0.075 × r))" },
];
const PCTS = [100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50];

export default function OneRepMaxCalculator({ t, c }: ToolProps) {
  const [unit, setUnit] = useState<"kg" | "lb">("kg");
  const [w, setW] = useState<number | null>(100);
  const [reps, setReps] = useState<number | null>(5);
  const [pick, setPick] = useState("avg");
  const [round, setRound] = useState("2.5");

  const r = Math.round(reps ?? 0);
  const ok = (w ?? 0) > 0 && r >= 1 && r <= 20;
  const vals = FORMULAS.map((f) => ({ key: f.key, v: r === 1 ? w! : f.f(w ?? 0, r) }));
  const avg = vals.reduce((a, x) => a + x.v, 0) / vals.length;
  const orm = pick === "avg" ? avg : vals.find((x) => x.key === pick)!.v;
  const step = Number(round) * (unit === "lb" ? 2 : 1);
  const rd = (x: number) => (step > 0 ? Math.round(x / step) * step : x);
  // Reps at a % of 1RM, from the Epley equation solved for r.
  const repsAt = (p: number) => (p >= 100 ? 1 : Math.max(1, Math.round(30 * (100 / p - 1))));

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.unit} className="w-full sm:w-auto">
          <Segmented size="field"
            value={unit}
            onChange={(u) => {
              if (w !== null && u !== unit) setW(Math.round((u === "lb" ? w * 2.20462 : w / 2.20462) * 10) / 10);
              setUnit(u);
            }}
            label={t.unit}
            options={[
              { value: "kg", label: "kg" },
              { value: "lb", label: "lb" },
            ]}
          />
        </Field>
        <NumIn label={t.weight} value={w} onChange={setW} suffix={unit} className="w-[calc(50%-0.5rem)] sm:w-36" />
        <NumIn label={t.reps} value={reps} onChange={setReps} decimals={0} hint={t.repsHint} className="w-[calc(50%-0.5rem)] sm:w-32" />
        <div className="w-full sm:w-52">
          <Select label={t.formula} value={pick} onChange={setPick} options={[{ value: "avg", label: t.average }, ...FORMULAS.map((f) => ({ value: f.key, label: f.key }))]} />
        </div>
        <div className="w-full sm:w-44">
          <Select
            label={t.rounding}
            value={round}
            onChange={setRound}
            options={[
              { value: "0", label: t.noRounding },
              { value: "1.25", label: unit === "kg" ? "1.25 kg" : "2.5 lb" },
              { value: "2.5", label: unit === "kg" ? "2.5 kg" : "5 lb" },
              { value: "5", label: unit === "kg" ? "5 kg" : "10 lb" },
            ]}
          />
        </div>
      </Controls>
      {ok ? (
        <>
          <Headline label={t.oneRm} value={`${nf(rd(orm), 1)} ${unit}`} sub={fmt(t.oneRmSub, { w: nf(w!, 1), u: unit, r, f: pick === "avg" ? t.average : pick })} copy={String(rd(orm))} c={c} />
          {r > 10 && <p className="text-sm text-semantic-warning">{t.highReps}</p>}
          <Stats>
            {vals.map((x) => (
              <Stat key={x.key} label={x.key} value={`${nf(x.v, 1)} ${unit}`} />
            ))}
            <Stat label={t.average} value={`${nf(avg, 1)} ${unit}`} />
          </Stats>
          <Table
            caption={t.pctTitle}
            head={[t.pct, t.load, t.repsCol, t.use]}
            rows={PCTS.map((p) => [
              <span key="p" dir="ltr">{`${p}%`}</span>,
              <span key="l" dir="ltr">{`${nf(rd((orm * p) / 100), 1)} ${unit}`}</span>,
              <span key="r" dir="ltr">{repsAt(p)}</span>,
              p >= 90 ? t.strength : p >= 80 ? t.power : p >= 65 ? t.hypertrophy : t.endurance,
            ])}
          />
          <FormulaNote title={t.formulasTitle} lines={[...FORMULAS.map((f) => f.eq), t.legend]} />
          <p className="text-sm text-text-tertiary">{t.safety}</p>
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
