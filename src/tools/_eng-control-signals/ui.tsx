"use client";
// Shared UI for the control and signals tools: transfer function input, fraction display, error text,
// click-to-data conversion for charts and stem overlays.
import type { PointerEvent, ReactNode } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { fmt, Segmented } from "../kit";
import type { Scales } from "../eng-plot";
import { ParseError } from "./parse";
import { fmtPoly, type Poly } from "./poly";
import type { TfMode, TfState } from "./tf";

type T = Record<string, string>;

/** Localized message for a parser error (strings e_<code> live in every tool's t). */
export function errMsg(e: unknown, t: T): string {
  if (e instanceof ParseError) return fmt(t["e_" + e.code] ?? t.e_generic, { d: e.detail });
  return t.e_generic;
}

/** Run fn, returning [value, error message]. */
export function attempt<R>(fn: () => R, t: T): [R | null, string | null] {
  try {
    return [fn(), null];
  } catch (e) {
    return [null, errMsg(e, t)];
  }
}

export type TfExample = { key: string; state: Partial<TfState> };

export function TfInput({ t, value, onChange, v = "s", examples, error, fn = "G" }: { t: T; value: TfState; onChange: (s: TfState) => void; v?: string; examples?: TfExample[]; error?: string | null; fn?: string }) {
  const set = (p: Partial<TfState>) => onChange({ ...value, ...p });
  const hint = fmt(t.tfHint, { v });
  return (
    <div className="panel space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <Segmented<TfMode>
          label={t.inputForm}
          showLabel
          value={value.mode}
          onChange={(mode) => set({ mode })}
          options={[
            { value: "expr", label: t.modeExpr },
            { value: "poly", label: t.modePoly },
            { value: "zpk", label: t.modeZpk },
          ]}
        />
        {examples && examples.length > 0 && (
          <Select
            label={t.example}
            size="md"
            containerClassName="w-full sm:w-64"
            placeholder={t.pickExample}
            value=""
            onChange={(k) => {
              const ex = examples.find((e) => e.key === k);
              if (ex) onChange({ ...value, mode: "expr", ...ex.state });
            }}
            options={examples.map((e) => ({ value: e.key, label: t["ex_" + e.key] ?? e.key }))}
          />
        )}
      </div>
      {value.mode === "expr" && (
        <div>
          <Input label={`${fn}(${v}) =`} value={value.expr} onChange={(e) => set({ expr: e.target.value })} dir="ltr" spellCheck={false} className="font-mono" error={error ?? undefined} />
          {!error && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
        </div>
      )}
      {value.mode === "poly" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label={t.numerator} value={value.num} onChange={(e) => set({ num: e.target.value })} dir="ltr" spellCheck={false} className="font-mono" />
          <Input label={t.denominator} value={value.den} onChange={(e) => set({ den: e.target.value })} dir="ltr" spellCheck={false} className="font-mono" />
          <p className="text-xs text-text-tertiary sm:col-span-2">{fmt(t.polyHint, { v })}</p>
          {error && <p role="alert" className="text-sm text-semantic-error sm:col-span-2">{error}</p>}
        </div>
      )}
      {value.mode === "zpk" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Input label={t.zeros} value={value.zeros} onChange={(e) => set({ zeros: e.target.value })} dir="ltr" spellCheck={false} className="font-mono" />
          <Input label={t.poles} value={value.poles} onChange={(e) => set({ poles: e.target.value })} dir="ltr" spellCheck={false} className="font-mono" />
          <Input label={t.gain} value={value.gain} onChange={(e) => set({ gain: e.target.value })} dir="ltr" spellCheck={false} className="font-mono" />
          <p className="text-xs text-text-tertiary sm:col-span-3">{t.zpkHint}</p>
          {error && <p role="alert" className="text-sm text-semantic-error sm:col-span-3">{error}</p>}
        </div>
      )}
    </div>
  );
}

/** Pretty fraction N(v)/D(v). */
export function Frac({ num, den, v = "s", lhs }: { num: Poly; den: Poly; v?: string; lhs?: string }) {
  const n = fmtPoly(num, v, true), d = fmtPoly(den, v, true);
  const one = d === "1";
  return (
    <div dir="ltr" className="flex items-center gap-2 overflow-x-auto font-mono text-sm text-text-primary">
      {lhs && <span className="shrink-0">{lhs} =</span>}
      {one ? (
        <span className="whitespace-nowrap">{n}</span>
      ) : (
        <span className="inline-flex flex-col items-center">
          <span className="whitespace-nowrap px-1">{n}</span>
          <span className="h-px w-full bg-text-primary" aria-hidden="true" />
          <span className="whitespace-nowrap px-1">{d}</span>
        </span>
      )}
    </div>
  );
}

/** Plain-text form for copying: "(num)/(den)". */
export const tfText = (num: Poly, den: Poly, v = "s") => {
  const d = fmtPoly(den, v);
  return d === "1" ? fmtPoly(num, v) : `(${fmtPoly(num, v)}) / (${d})`;
};

/** Convert a pointer event inside a Plot overlay to data coordinates (linear axes). */
export function pointerToData(e: PointerEvent<SVGElement>, s: Scales): [number, number] | null {
  const svg = (e.currentTarget as SVGElement).ownerSVGElement;
  const m = svg?.getScreenCTM();
  if (!svg || !m) return null;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const p = pt.matrixTransform(m.inverse());
  const x0 = s.x(0), x1 = s.x(1), y0 = s.y(0), y1 = s.y(1);
  return [(p.x - x0) / (x1 - x0), (p.y - y0) / (y1 - y0)];
}

/** Transparent hit area over the plot; reports clicks in data coordinates. */
export function ClickLayer({ s, onPick, cursor = "crosshair" }: { s: Scales; onPick: (x: number, y: number) => void; cursor?: string }) {
  return (
    <rect
      x={s.inner.left}
      y={s.inner.top}
      width={s.inner.width}
      height={s.inner.height}
      fill="transparent"
      style={{ cursor }}
      onPointerDown={(e) => {
        const d = pointerToData(e, s);
        if (d) onPick(d[0], d[1]);
      }}
    />
  );
}

/** Vertical stems from y = 0 to each point (pair with a dots series for the heads). */
export function Stems({ s, pts, color = "var(--color-brand-primary)", width = 1.5 }: { s: Scales; pts: [number, number][]; color?: string; width?: number }) {
  return (
    <g>
      {pts.map(([x, y], i) =>
        Number.isFinite(y) ? <line key={i} x1={s.x(x)} x2={s.x(x)} y1={s.y(0)} y2={s.y(y)} stroke={color} strokeWidth={width} /> : null,
      )}
    </g>
  );
}

/** "x" marks for poles and "o" for zeros in a Plot overlay. */
export function PoleZeroMarks({ s, poles, zeros, size = 6, color = "var(--color-text-primary)" }: { s: Scales; poles: { re: number; im: number }[]; zeros: { re: number; im: number }[]; size?: number; color?: string }) {
  return (
    <g>
      {poles.map((p, i) => {
        const x = s.x(p.re), y = s.y(p.im);
        return (
          <g key={"p" + i} stroke={color} strokeWidth={2}>
            <line x1={x - size} y1={y - size} x2={x + size} y2={y + size} />
            <line x1={x - size} y1={y + size} x2={x + size} y2={y - size} />
          </g>
        );
      })}
      {zeros.map((z, i) => (
        <circle key={"z" + i} cx={s.x(z.re)} cy={s.y(z.im)} r={size} fill="var(--color-surface-card)" stroke={color} strokeWidth={2} />
      ))}
    </g>
  );
}

/** Small key/value table row list. */
export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-text-secondary">{k}</dt>
          <dd className="min-w-0 font-mono text-text-primary [overflow-wrap:anywhere]" dir="ltr">
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Generic data table with horizontal scroll on phones. */
export function DataTable({ head, rows, ltr = true }: { head: ReactNode[]; rows: ReactNode[][]; ltr?: boolean }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table className="w-full text-sm" dir={ltr ? "ltr" : undefined}>
        <thead className="bg-surface-section text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((c, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-1.5 font-mono text-text-primary">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Shared strings that every tool in this pack carries in its `t` (merged in by the strings file). */
export const COMMON_KEYS = ["inputForm", "modeExpr", "modePoly", "modeZpk", "example", "pickExample", "numerator", "denominator", "zeros", "poles", "gain", "tfHint", "polyHint", "zpkHint"] as const;
