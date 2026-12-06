"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { AgeField, Disclaimer, FormulaNote, NumIn, nf } from "./_health/ui";

const MAXF: Record<string, (a: number) => number> = {
  tanaka: (a) => 208 - 0.7 * a,
  fox: (a) => 220 - a,
  gellish: (a) => 207 - 0.7 * a,
  gulati: (a) => 206 - 0.88 * a,
  custom: () => NaN,
};
const ZONES = [
  { n: 1, lo: 50, hi: 60, color: "#93c5fd", key: "z1" },
  { n: 2, lo: 60, hi: 70, color: "#4ade80", key: "z2" },
  { n: 3, lo: 70, hi: 80, color: "#facc15", key: "z3" },
  { n: 4, lo: 80, hi: 90, color: "#fb923c", key: "z4" },
  { n: 5, lo: 90, hi: 100, color: "#ef4444", key: "z5" },
];

export default function HeartRateZones({ t }: ToolProps) {
  const [age, setAge] = useState<number | null>(35);
  const [rest, setRest] = useState<number | null>(60);
  const [maxF, setMaxF] = useState("tanaka");
  const [custom, setCustom] = useState<number | null>(null);
  const [method, setMethod] = useState<"karvonen" | "max">("karvonen");

  const a = age ?? 0;
  const max = maxF === "custom" ? (custom ?? NaN) : MAXF[maxF](a);
  const r = rest ?? NaN;
  const ok = (maxF === "custom" || (a >= 10 && a <= 100)) && max > 100 && max < 230 && (method === "max" || (r >= 30 && r < max));
  const reserve = max - r;
  const bpm = (p: number) => Math.round(method === "karvonen" ? r + (p / 100) * reserve : (p / 100) * max);

  return (
    <div className="space-y-4">
      <Controls>
        <AgeField t={t} age={age} setAge={setAge} />
        <NumIn label={t.rest} value={rest} onChange={setRest} decimals={0} suffix="bpm" hint={t.restHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
        <div className="w-full sm:w-64">
          <Select label={t.maxFormula} value={maxF} onChange={setMaxF} options={Object.keys(MAXF).map((k) => ({ value: k, label: t[k] }))} />
        </div>
        {maxF === "custom" && <NumIn label={t.measuredMax} value={custom} onChange={setCustom} decimals={0} suffix="bpm" className="w-[calc(50%-0.5rem)] sm:w-40" />}
        <Field label={t.method} className="w-full sm:w-auto">
          <Segmented size="field" value={method} onChange={setMethod} label={t.method} options={[{ value: "karvonen", label: t.karvonen }, { value: "max", label: t.pctMax }]} />
        </Field>
      </Controls>
      {ok ? (
        <>
          <Stats>
            <Stat label={t.maxHr} value={`${nf(max, 0)} bpm`} hint={t[maxF]} />
            <Stat label={t.reserve} value={Number.isFinite(reserve) ? `${nf(reserve, 0)} bpm` : "-"} hint={t.reserveHint} />
            <Stat label={t.fatBurn} value={`${bpm(60)} - ${bpm(70)} bpm`} hint={t.zone2} />
            <Stat label={t.aerobic} value={`${bpm(70)} - ${bpm(80)} bpm`} hint={t.zone3} />
          </Stats>
          <div className="space-y-2" aria-live="polite">
            {ZONES.map((z) => (
              <Panel key={z.n} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-semibold text-black" style={{ background: z.color }}>
                  Z{z.n}
                </span>
                <div className="min-w-0 flex-1 basis-48">
                  <p className="font-medium text-text-primary">{t[z.key]}</p>
                  <p className="text-xs text-text-tertiary">{t[z.key + "Desc"]}</p>
                </div>
                <div className="text-end">
                  <p className="font-mono text-lg font-semibold tabular-nums text-text-primary" dir="ltr">
                    {bpm(z.lo)} - {bpm(z.hi)} bpm
                  </p>
                  <p className="text-xs text-text-tertiary" dir="ltr">
                    {z.lo}-{z.hi}% {method === "karvonen" ? "HRR" : "HRmax"}
                  </p>
                </div>
              </Panel>
            ))}
          </div>
          {Number.isFinite(reserve) && reserve > 0 && <Panel className="text-sm text-text-secondary">{fmt(t.compare, { k: `${Math.round(r + 0.7 * reserve)}-${Math.round(r + 0.8 * reserve)}`, m: `${Math.round(0.7 * max)}-${Math.round(0.8 * max)}` })}</Panel>}
          <FormulaNote
            title={t.formulasTitle}
            lines={[
              "Tanaka (2001): HRmax = 208 − 0.7 × age",
              "Fox (1971): HRmax = 220 − age",
              "Gellish (2007): HRmax = 207 − 0.7 × age",
              "Gulati (2010, women): HRmax = 206 − 0.88 × age",
              "Karvonen: target = resting HR + % × (HRmax − resting HR)",
              "% of max: target = % × HRmax",
            ]}
          />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
