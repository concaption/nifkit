"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, Field, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { clock, nfx, num } from "./_utilities-2/num";

type Solve = "pace" | "time" | "distance";
type U = "km" | "mi";
const MI = 1.609344;
const RACES: [string, number][] = [
  ["5K", 5],
  ["10K", 10],
  ["15K", 15],
  ["Half", 21.0975],
  ["Marathon", 42.195],
];

/** "1:23:45", "23:45", "45" (minutes) -> seconds. */
function parseTime(s: string): number {
  const p = s.trim().split(":").map(Number);
  if (!s.trim() || p.some((x) => !isFinite(x) || x < 0)) return NaN;
  if (p.length === 1) return p[0] * 60;
  if (p.length === 2) return p[0] * 60 + p[1];
  if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
  return NaN;
}
const hms = (sec: number) => clock(Math.round(sec) * 1000);

export default function PaceCalculator({ t }: ToolProps) {
  const [solve, setSolve] = useState<Solve>("pace");
  const [unit, setUnit] = useState<U>("km");
  const [dist, setDist] = useState("10");
  const [time, setTime] = useState("50:00");
  const [pace, setPace] = useState("5:00");

  const uk = unit === "km" ? 1 : MI;
  let km = num(dist) * uk, sec = parseTime(time), pk = parseTime(pace) / uk; // pk = seconds per km
  if (solve === "pace") pk = sec / km;
  else if (solve === "time") sec = pk * km;
  else km = sec / pk;
  const ok = [km, sec, pk].every((x) => isFinite(x) && x > 0);
  const err = !ok && (dist || time || pace) ? t.invalid : null;

  const splitUnit = unit === "km" ? 1 : MI;
  const splits = ok && km / splitUnit <= 100 ? Array.from({ length: Math.ceil(km / splitUnit - 1e-9) }, (_, i) => Math.min((i + 1) * splitUnit, km)) : [];

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.solveFor}>
          <Segmented size="field"
            value={solve}
            onChange={setSolve}
            label={t.solveFor}
            options={[
              { value: "pace", label: t.pace },
              { value: "time", label: t.time },
              { value: "distance", label: t.distance },
            ]}
          />
        </Field>
        <Field label={t.units}>
          <Segmented size="field"
            value={unit}
            onChange={setUnit}
            label={t.units}
            options={[
              { value: "km", label: "km" },
              { value: "mi", label: "mi" },
            ]}
          />
        </Field>
      </Controls>
      <Controls>
        {solve !== "distance" && (
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <Input label={`${t.distance} (${unit})`} value={dist} onChange={(e) => setDist(e.target.value)} inputMode="decimal" dir="ltr" />
          </div>
        )}
        {solve !== "time" && (
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <Input label={t.timeLabel} value={time} onChange={(e) => setTime(e.target.value)} dir="ltr" className="font-mono" placeholder="h:mm:ss" />
          </div>
        )}
        {solve !== "pace" && (
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <Input label={`${t.pace} (/${unit})`} value={pace} onChange={(e) => setPace(e.target.value)} dir="ltr" className="font-mono" placeholder="mm:ss" />
          </div>
        )}
        {solve !== "distance" && (
          <div className="flex flex-wrap gap-1.5">
            {RACES.map(([k, d]) => (
              <Button key={k} size="sm" variant="secondary" onClick={() => setDist(String(Number((d / uk).toFixed(4))))}>
                {t[k] ?? k}
              </Button>
            ))}
          </div>
        )}
      </Controls>
      <ErrorText msg={err} />
      {ok && (
        <>
          <Stats>
            <Stat label={t.pacePerKm} value={<span dir="ltr">{hms(pk)}</span>} />
            <Stat label={t.pacePerMi} value={<span dir="ltr">{hms(pk * MI)}</span>} />
            <Stat label={t.speed} value={`${nfx(3600 / pk, 2)} km/h`} hint={`${nfx(3600 / pk / MI, 2)} mph`} />
            <Stat label={solve === "time" ? t.time : t.distance} value={<span dir="ltr">{solve === "time" ? hms(sec) : `${nfx(km / uk, 2)} ${unit}`}</span>} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="overflow-auto">
              <p className="mb-1 text-sm font-medium text-text-primary">{t.predictions}</p>
              <p className="mb-2 text-xs text-text-tertiary">{t.predictionsHint}</p>
              <table className="w-full text-sm">
                <tbody>
                  {RACES.map(([k, d]) => {
                    const tt = sec * Math.pow(d / km, 1.06);
                    return (
                      <tr key={k} className="border-t border-border">
                        <td className="py-1.5">{t[k] ?? k}</td>
                        <td className="py-1.5 text-end font-mono" dir="ltr">
                          {hms(tt)}
                        </td>
                        <td className="py-1.5 text-end font-mono text-text-tertiary" dir="ltr">
                          {hms((tt / d) * uk)}/{unit}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Panel>
            {splits.length > 0 && (
              <Panel className="max-h-96 overflow-auto">
                <p className="mb-2 text-sm font-medium text-text-primary">{t.splits}</p>
                <table className="w-full text-sm">
                  <tbody>
                    {splits.map((d, i) => (
                      <tr key={i} className="border-t border-border">
                        <td className="py-1.5 font-mono" dir="ltr">
                          {nfx(d / uk, d === km ? 2 : 0)} {unit}
                        </td>
                        <td className="py-1.5 text-end font-mono" dir="ltr">
                          {hms(d * pk)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            )}
          </div>
        </>
      )}
    </div>
  );
}
