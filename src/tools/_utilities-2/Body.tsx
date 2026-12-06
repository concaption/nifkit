"use client";
import { NumberField } from "@/components/ui/NumberField";
import { Field, Segmented } from "../kit";

export type Units = "metric" | "imperial";

/** Height + weight inputs in metric (cm/kg) or imperial (ft+in/lb). Values stored metric. */
export function BodyInputs({ t, units, setUnits, cm, setCm, kg, setKg }: { t: Record<string, string>; units: Units; setUnits: (u: Units) => void; cm: number | null; setCm: (v: number | null) => void; kg: number | null; setKg: (v: number | null) => void }) {
  const totalIn = cm ? cm / 2.54 : 0;
  const ft = Math.floor(totalIn / 12);
  const inch = Math.round((totalIn - ft * 12) * 10) / 10;
  const lb = kg ? Math.round(kg * 2.20462 * 10) / 10 : null;
  return (
    <>
      <Field label={t.units} className="w-full sm:w-auto">
        <Segmented size="field"
          value={units}
          onChange={setUnits}
          label={t.units}
          options={[
            { value: "metric", label: t.metric },
            { value: "imperial", label: t.imperial },
          ]}
        />
      </Field>
      {units === "metric" ? (
        <>
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <NumberField label={t.height} value={cm} onChange={setCm} min={50} max={260} step={0.5} suffix="cm" />
          </div>
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <NumberField label={t.weight} value={kg} onChange={setKg} min={2} max={400} step={0.1} suffix="kg" />
          </div>
        </>
      ) : (
        <>
          <div className="w-[calc(50%-0.5rem)] sm:w-28">
            <NumberField label={t.height} value={ft} onChange={(v) => setCm(((v ?? 0) * 12 + inch) * 2.54)} min={1} max={8} suffix="ft" />
          </div>
          <div className="w-[calc(50%-0.5rem)] sm:w-28">
            <NumberField label={<span className="invisible">in</span>} aria-label="in" value={inch} onChange={(v) => setCm((ft * 12 + (v ?? 0)) * 2.54)} min={0} max={11.9} step={0.1} suffix="in" />
          </div>
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <NumberField label={t.weight} value={lb} onChange={(v) => setKg(v === null ? null : v / 2.20462)} min={5} max={900} step={0.1} suffix="lb" />
          </div>
        </>
      )}
    </>
  );
}
