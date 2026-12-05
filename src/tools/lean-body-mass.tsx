"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, Headline, HeightField, NumIn, PartsBar, SexField, Table, UnitsField, WeightField, nf, showKg, type Sex, type Units } from "./_health/ui";

const F: { key: string; m: (w: number, h: number) => number; f: (w: number, h: number) => number; eqM: string; eqF: string }[] = [
  { key: "Boer", m: (w, h) => 0.407 * w + 0.267 * h - 19.2, f: (w, h) => 0.252 * w + 0.473 * h - 48.3, eqM: "0.407 × W + 0.267 × H − 19.2", eqF: "0.252 × W + 0.473 × H − 48.3" },
  { key: "James", m: (w, h) => 1.1 * w - 128 * (w / h) ** 2, f: (w, h) => 1.07 * w - 148 * (w / h) ** 2, eqM: "1.1 × W − 128 × (W / H)²", eqF: "1.07 × W − 148 × (W / H)²" },
  { key: "Hume", m: (w, h) => 0.3281 * w + 0.33929 * h - 29.5336, f: (w, h) => 0.29569 * w + 0.41813 * h - 43.2933, eqM: "0.32810 × W + 0.33929 × H − 29.5336", eqF: "0.29569 × W + 0.41813 × H − 43.2933" },
];
const YEARS: Record<string, number> = { Boer: 1984, James: 1976, Hume: 1966 };

export default function LeanBodyMass({ t, c }: ToolProps) {
  const [units, setUnits] = useState<Units>("metric");
  const [sex, setSex] = useState<Sex>("male");
  const [cm, setCm] = useState<number | null>(178);
  const [kg, setKg] = useState<number | null>(80);
  const [fat, setFat] = useState<number | null>(null);
  const [pick, setPick] = useState("Boer");

  const h = cm ?? 0,
    w = kg ?? 0;
  const ok = h >= 120 && h <= 250 && w >= 25 && w <= 400;
  const vals = F.map((f) => ({ key: f.key, v: (sex === "male" ? f.m : f.f)(w, h) }));
  const fatOk = fat !== null && fat > 2 && fat < 70;
  const direct = fatOk ? w * (1 - fat! / 100) : NaN;
  const main = pick === "fat" ? direct : vals.find((x) => x.key === pick)!.v;
  const pctLean = (main / w) * 100;

  return (
    <div className="space-y-4">
      <Controls>
        <UnitsField t={t} units={units} setUnits={setUnits} />
        <SexField t={t} sex={sex} setSex={setSex} />
        <HeightField t={t} units={units} cm={cm} setCm={setCm} />
        <WeightField t={t} units={units} kg={kg} setKg={setKg} />
        <NumIn label={t.bodyFat} value={fat} onChange={setFat} suffix="%" hint={t.bodyFatHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
        <div className="w-full sm:w-56">
          <Select label={t.formula} value={pick} onChange={setPick} options={[...F.map((f) => ({ value: f.key, label: `${f.key} (${YEARS[f.key]})` })), { value: "fat", label: t.fromFat }]} />
        </div>
      </Controls>
      {ok && Number.isFinite(main) && main > 0 ? (
        <>
          <Headline label={t.lbm} value={showKg(main, units)} sub={fmt(t.lbmSub, { p: nf(pctLean, 0), f: nf(100 - pctLean, 0) })} copy={units === "metric" ? main.toFixed(1) : (main * 2.20462).toFixed(1)} c={c} />
          <Stats>
            {vals.map((x) => (
              <Stat key={x.key} label={`${x.key} (${YEARS[x.key]})`} value={showKg(x.v, units)} hint={fmt(t.pctHint, { p: nf((x.v / w) * 100, 0) })} />
            ))}
            <Stat label={t.fromFat} value={fatOk ? showKg(direct, units) : "-"} hint={fatOk ? fmt(t.pctHint, { p: nf(100 - fat!, 0) }) : t.enterFat} />
          </Stats>
          <PartsBar parts={[{ label: t.lean, value: main, color: "#6366f1" }, { label: t.fat, value: Math.max(0, w - main), color: "#f59e0b" }]} />
          <Table
            caption={t.compare}
            head={[t.formula, t.lean, t.fatMass, t.impliedFat]}
            rows={[...vals, ...(fatOk ? [{ key: t.fromFat, v: direct }] : [])].map((x) => [
              x.key,
              <span key="l" dir="ltr">{showKg(x.v, units)}</span>,
              <span key="f" dir="ltr">{showKg(w - x.v, units)}</span>,
              <span key="p" dir="ltr">{`${nf(100 - (x.v / w) * 100, 1)}%`}</span>,
            ])}
            hl={pick === "fat" ? 3 : F.findIndex((f) => f.key === pick)}
          />
          <FormulaNote title={t.formulasTitle} lines={[...F.map((f) => `${f.key}: ${sex === "male" ? f.eqM : f.eqF}`), t.legend]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{pick === "fat" && ok ? t.enterFat : t.enterValues}</p>
      )}
    </div>
  );
}
