"use client";
// Shared inputs for the thermofluids pack: a number + unit field that keeps SI internally, an SI/imperial
// switch that converts every field, and a "Working" panel that lists formulas with substituted values.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Select } from "@/components/ui/Select";
import { fmtEng } from "../eng-plot";
import { Field, Panel, Segmented } from "../kit";
import { defaultUnit, fromSI, toSI, UNITS, type GroupKey, type Sys, type Unit } from "./units";

export { fmtEng };

/** Number to an editable string: 6 significant digits, no trailing zeros. */
export function numStr(v: number): string {
  if (!Number.isFinite(v)) return "";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e7 || a < 1e-4) return v.toExponential(5).replace(/\.?0+e/, "e");
  return String(+v.toPrecision(6));
}

/** Parse a typed number. Accepts "1e-5" and a comma decimal separator. */
export function parseNum(s: string): number {
  const t = s.trim().replace(/\s/g, "");
  if (!t) return NaN;
  const n = Number(t.includes(",") && !t.includes(".") ? t.replace(",", ".") : t);
  return n;
}

export type Qty = {
  group: GroupKey;
  unit: string;
  text: string;
  si: number;
  setText: (s: string) => void;
  setUnit: (u: string) => void;
  setSI: (v: number) => void;
};

/**
 * A quantity input state. `pref` overrides the default display unit for [SI, imperial]
 * (for example mm / in for a pipe diameter). Switching `sys` converts the shown value.
 */
export function useQty(group: GroupKey, si0: number, sys: Sys, pref?: [string, string]): Qty {
  const pick = (s: Sys) => (pref ? (s === "si" ? pref[0] : pref[1]) : defaultUnit(group, s));
  const [unit, setUnitRaw] = useState(() => pick(sys));
  const [text, setText] = useState(() => numStr(fromSI(group, si0, pick(sys))));
  const n = parseNum(text);
  const si = Number.isFinite(n) ? toSI(group, n, unit) : NaN;
  const last = useRef(sys);
  const siRef = useRef(si);
  siRef.current = si;
  useEffect(() => {
    if (last.current === sys) return;
    last.current = sys;
    const nu = pick(sys);
    if (Number.isFinite(siRef.current)) setText(numStr(fromSI(group, siRef.current, nu)));
    setUnitRaw(nu);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sys]);
  return {
    group,
    unit,
    text,
    si,
    setText,
    setUnit: (u) => {
      if (Number.isFinite(si)) setText(numStr(fromSI(group, si, u)));
      setUnitRaw(u);
    },
    setSI: (v) => setText(numStr(fromSI(group, v, unit))),
  };
}

/** A plain number input state (ratios, gamma, counts). */
export type Num = { text: string; v: number; setText: (s: string) => void; set: (v: number) => void };
export function useNum(v0: number): Num {
  const [text, setText] = useState(numStr(v0));
  return { text, v: parseNum(text), setText, set: (v) => setText(numStr(v)) };
}

function NumberInput({ id, value, onChange, invalid, label }: { id: string; value: string; onChange: (s: string) => void; invalid: boolean; label?: string }) {
  return (
    <input
      id={id}
      className="field min-w-0 flex-1 tabular-nums"
      inputMode="decimal"
      dir="ltr"
      spellCheck={false}
      autoComplete="off"
      aria-invalid={invalid || undefined}
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Labelled number + unit select for a quantity. */
export function QtyField({ q, label, hint, className, units }: { q: Qty; label: ReactNode; hint?: ReactNode; className?: string; units?: string[] }) {
  const id = useId();
  const list = (UNITS[q.group].units as Unit[]).filter((u) => !units || units.includes(u.id));
  const invalid = q.text.trim() !== "" && !Number.isFinite(parseNum(q.text));
  return (
    <Field label={label} htmlFor={id} hint={hint} className={className ?? "w-full sm:w-56"}>
      <div className="flex gap-2">
        <NumberInput id={id} value={q.text} onChange={q.setText} invalid={invalid} />
        {list.length > 1 ? (
          <Select
            size="md"
            value={q.unit}
            onChange={q.setUnit}
            options={list.map((u) => ({ value: u.id, label: u.id }))}
            aria-label={typeof label === "string" ? label : undefined}
            containerClassName="w-28 shrink-0"
            searchable={false}
          />
        ) : (
          <span className="grid shrink-0 place-items-center px-1 text-sm text-text-secondary">{list[0]?.id}</span>
        )}
      </div>
    </Field>
  );
}

/** Labelled plain number field, optional suffix text. */
export function NumField({ n, label, hint, suffix, className }: { n: Num; label: ReactNode; hint?: ReactNode; suffix?: string; className?: string }) {
  const id = useId();
  const invalid = n.text.trim() !== "" && !Number.isFinite(n.v);
  return (
    <Field label={label} htmlFor={id} hint={hint} className={className ?? "w-full sm:w-40"}>
      <div className="flex gap-2">
        <NumberInput id={id} value={n.text} onChange={n.setText} invalid={invalid} />
        {suffix && <span className="grid shrink-0 place-items-center px-1 text-sm text-text-secondary">{suffix}</span>}
      </div>
    </Field>
  );
}

/** SI / imperial switch. */
export function SysToggle({ sys, set, t }: { sys: Sys; set: (s: Sys) => void; t: Record<string, string> }) {
  return (
    <Segmented
      value={sys}
      onChange={set}
      label={t.units}
      showLabel
      options={[
        { value: "si", label: t.unitsSI },
        { value: "imp", label: t.unitsImp },
      ]}
    />
  );
}

/** Format an SI value in the display unit for the system (or a preferred pair). */
export function showQ(group: GroupKey, si: number, sys: Sys, pref?: [string, string], digits = 4): string {
  const u = pref ? (sys === "si" ? pref[0] : pref[1]) : defaultUnit(group, sys);
  return `${fmtEng(fromSI(group, si, u), digits)} ${u}`;
}

export type WorkLine = { label?: string; eq: string } | string;

/** "Working" panel: formulas with the numbers substituted, for checking by hand. */
export function Working({ title, lines, children }: { title: string; lines: WorkLine[]; children?: ReactNode }) {
  return (
    <Panel className="space-y-2">
      <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
      <div className="space-y-1.5 overflow-x-auto">
        {lines.map((l, i) =>
          typeof l === "string" ? (
            <p key={i} className="text-xs font-medium text-text-secondary">
              {l}
            </p>
          ) : (
            <div key={i} className="text-[13px] leading-5">
              {l.label && <span className="me-2 text-text-tertiary">{l.label}</span>}
              <code dir="ltr" className="whitespace-pre-wrap break-words font-mono text-text-primary">
                {l.eq}
              </code>
            </div>
          ),
        )}
      </div>
      {children}
    </Panel>
  );
}

/** Simple responsive key/value table with optional copy-friendly layout. */
export function DataTable({ head, rows, caption }: { head: ReactNode[]; rows: ReactNode[][]; caption?: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full min-w-max text-sm" aria-label={caption}>
        <thead className="bg-surface-section text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="px-3 py-1.5 text-start font-medium text-text-primary">
                    {c}
                  </th>
                ) : (
                  <td key={j} className="px-3 py-1.5 tabular-nums text-text-primary" dir="ltr">
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** f(x) formatted for working lines. */
export const n4 = (v: number) => fmtEng(v, 4);

/**
 * Controlled number field for lists whose length changes (no hooks per item): the value lives in SI in the
 * parent, the field shows it in the system unit (or `unit`) and reports SI back while typing.
 */
export function SysInput({ group, si, onSI, sys, label, unit, className, hideLabel }: { group: GroupKey; si: number; onSI: (v: number) => void; sys: Sys; label: string; unit?: string; className?: string; hideLabel?: boolean }) {
  const id = useId();
  const u = unit ?? defaultUnit(group, sys);
  const [text, setText] = useState(() => numStr(fromSI(group, si, u)));
  const shown = useRef({ u, si });
  useEffect(() => {
    const parsed = parseNum(text);
    const cur = Number.isFinite(parsed) ? toSI(group, parsed, shown.current.u) : NaN;
    if (shown.current.u !== u || !(Math.abs(cur - si) <= 1e-9 * Math.max(1, Math.abs(si)))) {
      if (shown.current.u !== u || Number.isFinite(si)) setText(numStr(fromSI(group, si, u)));
    }
    shown.current = { u, si };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [u, si]);
  const invalid = text.trim() !== "" && !Number.isFinite(parseNum(text));
  return (
    <div className={className ?? "min-w-0"}>
      {!hideLabel && (
        <label className="label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="flex items-center gap-2">
        <input
          id={id}
          className="field min-w-0 flex-1 tabular-nums"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={hideLabel ? label : undefined}
          aria-invalid={invalid || undefined}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = parseNum(e.target.value);
            const v = Number.isFinite(n) ? toSI(group, n, u) : NaN;
            shown.current = { u, si: v };
            onSI(v);
          }}
        />
        <span className="shrink-0 text-sm text-text-secondary">{u}</span>
      </div>
    </div>
  );
}
