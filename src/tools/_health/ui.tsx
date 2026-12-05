"use client";
// Shared inputs and display pieces for the health pack. All body values are stored metric (cm, kg)
// and shown in the unit system the user picks.
import { useEffect, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Field, Segmented, type Common, CopyButton } from "../kit";

export type Units = "metric" | "imperial";
export type Sex = "male" | "female";
export const LB = 2.2046226218;
export const IN = 2.54;

/** Parse "1,5" or "1.5". NaN when empty. */
export function num(s: string): number {
  const v = s.trim().replace(",", ".");
  if (!v || !/^[+-]?(\d+\.?\d*|\.\d+)$/.test(v)) return NaN;
  return Number(v);
}

const round = (x: number, d: number) => {
  const f = 10 ** d;
  return Math.round(x * f) / f;
};

/**
 * Text input for a number that updates on every keystroke. `value` is the source of truth (null = empty);
 * the text follows outside changes (unit switch) unless it already parses to the same number.
 */
export function NumIn({
  label,
  value,
  onChange,
  suffix,
  hint,
  className,
  ariaLabel,
  decimals = 1,
  placeholder,
}: {
  label?: ReactNode;
  value: number | null;
  onChange: (v: number | null) => void;
  suffix?: ReactNode;
  hint?: ReactNode;
  className?: string;
  ariaLabel?: string;
  decimals?: number;
  placeholder?: string;
}) {
  const id = useId();
  const show = (v: number | null) => (v === null || !Number.isFinite(v) ? "" : String(round(v, decimals)));
  const [text, setText] = useState(show(value));
  useEffect(() => {
    setText((cur) => {
      const p = num(cur);
      if (value === null) return Number.isNaN(p) ? cur : "";
      return Number.isFinite(p) && Math.abs(p - value) < 10 ** -decimals / 2 + 1e-9 ? cur : show(value);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, decimals]);
  return (
    <div className={cn("min-w-0", className)}>
      {label != null && (
        <label className="label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-card px-4 shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={text}
          onChange={(e) => {
            const s = e.target.value;
            setText(s);
            const v = num(s);
            onChange(Number.isFinite(v) ? v : null);
          }}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:outline-none touch:min-h-11 touch:text-base"
        />
        {suffix != null && <span className="shrink-0 text-sm text-text-tertiary">{suffix}</span>}
      </div>
      {hint != null && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

type T = Record<string, string>;

export function UnitsField({ t, units, setUnits }: { t: T; units: Units; setUnits: (u: Units) => void }) {
  return (
    <Field label={t.units} className="w-full sm:w-auto">
      <Segmented
        value={units}
        onChange={setUnits}
        label={t.units}
        options={[
          { value: "metric", label: t.metric },
          { value: "imperial", label: t.imperial },
        ]}
      />
    </Field>
  );
}

export function SexField({ t, sex, setSex }: { t: T; sex: Sex; setSex: (s: Sex) => void }) {
  return (
    <Field label={t.sex} className="w-full sm:w-auto">
      <Segmented
        value={sex}
        onChange={setSex}
        label={t.sex}
        options={[
          { value: "female", label: t.female },
          { value: "male", label: t.male },
        ]}
      />
    </Field>
  );
}

const half = "w-[calc(50%-0.5rem)] sm:w-36";

export function AgeField({ t, age, setAge, className = half }: { t: T; age: number | null; setAge: (v: number | null) => void; className?: string }) {
  return <NumIn label={t.age} value={age} onChange={setAge} decimals={0} suffix={t.years} className={className} />;
}

/** Height: cm, or feet + inches. */
export function HeightField({ t, units, cm, setCm, label }: { t: T; units: Units; cm: number | null; setCm: (v: number | null) => void; label?: string }) {
  if (units === "metric") return <NumIn label={label ?? t.height} value={cm} onChange={setCm} suffix="cm" className={half} />;
  const total = cm ? cm / IN : 0;
  let ft = Math.floor(total / 12);
  let inch = round(total - ft * 12, 1);
  if (inch >= 12) {
    ft += 1;
    inch = 0;
  }
  return (
    <div className="flex w-full gap-2 sm:w-auto">
      <NumIn label={label ?? t.height} value={cm ? ft : null} onChange={(v) => setCm(v === null && !inch ? null : ((v ?? 0) * 12 + inch) * IN)} suffix="ft" decimals={0} className="w-1/2 sm:w-24" />
      <NumIn label={<span className="invisible">in</span>} ariaLabel={`${label ?? t.height} (in)`} value={cm ? inch : null} onChange={(v) => setCm((ft * 12 + (v ?? 0)) * IN || null)} suffix="in" className="w-1/2 sm:w-24" />
    </div>
  );
}

/** Weight: kg or lb. */
export function WeightField({ t, units, kg, setKg, label, className = half }: { t: T; units: Units; kg: number | null; setKg: (v: number | null) => void; label?: ReactNode; className?: string }) {
  return units === "metric" ? (
    <NumIn label={label ?? t.weight} value={kg} onChange={setKg} suffix="kg" className={className} />
  ) : (
    <NumIn label={label ?? t.weight} value={kg === null ? null : kg * LB} onChange={(v) => setKg(v === null ? null : v / LB)} suffix="lb" className={className} />
  );
}

/** A body measurement (neck, waist, hip): cm or in. */
export function LengthField({ units, cm, setCm, label, className = half, hint }: { units: Units; cm: number | null; setCm: (v: number | null) => void; label: ReactNode; className?: string; hint?: ReactNode }) {
  return units === "metric" ? (
    <NumIn label={label} value={cm} onChange={setCm} suffix="cm" className={className} hint={hint} />
  ) : (
    <NumIn label={label} value={cm === null ? null : cm / IN} onChange={(v) => setCm(v === null ? null : v * IN)} suffix="in" className={className} hint={hint} />
  );
}

export const showKg = (kg: number, units: Units, d = 1) => (units === "metric" ? `${nf(kg, d)} kg` : `${nf(kg * LB, d)} lb`);
export const showCm = (cm: number, units: Units, d = 1) => (units === "metric" ? `${nf(cm, d)} cm` : `${nf(cm / IN, d)} in`);
export const showKm = (km: number, units: Units, d = 2) => (units === "metric" ? `${nf(km, d)} km` : `${nf(km / 1.609344, d)} mi`);

export function nf(x: number, max = 1, min = 0) {
  if (!Number.isFinite(x)) return "-";
  return x.toLocaleString(undefined, { maximumFractionDigits: max, minimumFractionDigits: Math.min(min, max) });
}

/** The headline answer: label, big value, sub line, optional copy. */
export function Headline({ label, value, sub, copy, c }: { label: ReactNode; value: ReactNode; sub?: ReactNode; copy?: string; c?: Common }) {
  return (
    <div className="panel flex flex-wrap items-start justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
      <div className="min-w-0">
        <div className="text-sm text-text-secondary">{label}</div>
        <div className="mt-1 break-words text-[30px] font-semibold leading-9 tracking-tight text-text-primary tabular-nums" dir="ltr">
          {value}
        </div>
        {sub != null && <div className="mt-1 text-sm text-text-secondary">{sub}</div>}
      </div>
      {copy != null && c && <CopyButton text={copy} c={c} />}
    </div>
  );
}

/** Names the formula used, with the equation in monospace. */
export function FormulaNote({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="panel space-y-1.5 text-sm">
      <p className="font-medium text-text-primary">{title}</p>
      {lines.map((l, i) => (
        <p key={i} className="overflow-x-auto whitespace-pre-wrap font-mono text-[12.5px] leading-5 text-text-secondary" dir="ltr">
          {l}
        </p>
      ))}
    </div>
  );
}

/** "Estimate, not medical advice" footer. */
export function Disclaimer({ t }: { t: T }) {
  return <p className="text-sm text-text-tertiary">{t.disclaimer}</p>;
}

/** Simple table; first column start-aligned, others end-aligned. `hl` highlights a row index. */
export function Table({ head, rows, hl, caption }: { head: ReactNode[]; rows: ReactNode[][]; hl?: number; caption?: ReactNode }) {
  return (
    <div className="panel p-0">
      {caption != null && <div className="border-b border-border px-4 py-3 text-sm font-medium text-text-primary">{caption}</div>}
      <div className="max-h-[28rem] overflow-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="sticky top-0 bg-surface-section text-text-secondary">
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col" className={cn("whitespace-nowrap px-4 py-2 font-medium", i === 0 ? "text-start" : "text-end")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={cn("border-t border-border", i === hl && "bg-brand-primary-light font-medium")}>
                {r.map((v, j) => (
                  <td key={j} className={cn("px-4 py-1.5 text-text-primary", j === 0 ? "text-start" : "whitespace-nowrap text-end")}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A horizontal scale with colored bands and a marker. Bands: [{to, color, label}], domain lo..hi. */
export function Gauge({ lo, hi, value, bands, ticks }: { lo: number; hi: number; value: number; bands: { to: number; color: string; label?: string }[]; ticks: number[] }) {
  const pos = ((Math.min(hi, Math.max(lo, value)) - lo) / (hi - lo)) * 100;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full" dir="ltr">
        {bands.map((b, i) => {
          const from = Math.max(lo, i ? bands[i - 1].to : lo),
            to = Math.min(hi, b.to);
          return <div key={i} title={b.label} style={{ width: `${(Math.max(0, to - from) / (hi - lo)) * 100}%`, background: b.color }} />;
        })}
      </div>
      <div className="relative h-4" dir="ltr">
        <div className="absolute top-0 h-0 w-0 -translate-x-1/2 border-x-[7px] border-b-[9px] border-x-transparent border-b-text-primary transition-[left] duration-300" style={{ left: `${pos}%` }} />
      </div>
      <div className="flex justify-between font-mono text-xs text-text-tertiary" dir="ltr">
        {ticks.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
    </div>
  );
}

/** Proportion bar for several parts (e.g. macros). Colors fixed so parts stay distinct in both themes. */
export function PartsBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const tot = parts.reduce((a, p) => a + p.value, 0);
  if (!(tot > 0)) return null;
  return (
    <div className="panel space-y-2">
      <div className="flex h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr">
        {parts.map((p) => (
          <div key={p.label} style={{ width: `${(p.value / tot) * 100}%`, background: p.color }} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
        {parts.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden="true" />
            {p.label} {((p.value / tot) * 100).toFixed(0)}%
          </span>
        ))}
      </div>
    </div>
  );
}
