"use client";
// One converter for four tools: CGPA to percentage, percentage to CGPA (10-point board and university presets
// plus 4.0, 5.0 and a custom linear formula), percentage to GPA and GPA to percentage (US letter bands or linear).
import { useMemo, useState } from "react";
import { ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, fmt, useUrlState, type ToolProps } from "../kit";
import { Num } from "../_utilities/ui";
import { CGPA_PRESETS, US_BANDS, bandOf, gpaToPctBand, nice, type Preset } from "./convert";

export type Dir = "cgpa2pct" | "pct2cgpa" | "pct2gpa" | "gpa2pct";

export default function ScoreConvert({ t, c, dir }: ToolProps & { dir: Dir }) {
  const cgpaDir = dir === "cgpa2pct" || dir === "pct2cgpa";
  const fromPct = dir === "pct2cgpa" || dir === "pct2gpa";
  const def = dir === "cgpa2pct" ? "8.4" : dir === "pct2cgpa" ? "82" : dir === "pct2gpa" ? "88" : "3.5";
  const [x, setX] = useState(def);
  const [preset, setPreset] = useState(cgpaDir ? "cbse" : "us");
  const [a, setA] = useState("9.5");
  const [b, setB] = useState("0");
  useUrlState({
    v: { value: x.trim(), set: setX, default: def },
    p: { value: preset, set: setPreset, default: cgpaDir ? "cbse" : "us", maxLen: 20 },
    a: { value: a.trim(), set: setA, default: "9.5" },
    b: { value: b.trim(), set: setB, default: "0" },
  });

  const P: Preset | null = useMemo(() => {
    if (!cgpaDir) return null;
    if (preset === "custom") {
      const av = Number(a),
        bv = Number(b);
      if (!Number.isFinite(av) || av === 0 || !Number.isFinite(bv)) return null;
      return { id: "custom", max: 10, toPct: (g) => av * g + bv, toGpa: (p) => (p - bv) / av, formula: `% = ${av} × CGPA ${bv < 0 ? "-" : "+"} ${Math.abs(bv)}`, inverse: `CGPA = (% ${bv < 0 ? "+" : "-"} ${Math.abs(bv)}) ÷ ${av}` };
    }
    return CGPA_PRESETS.find((p) => p.id === preset) ?? CGPA_PRESETS[0];
  }, [cgpaDir, preset, a, b]);

  const v = Number(x.replace(",", "."));
  const max = cgpaDir ? (P?.max ?? 10) : 4;
  const valid = x.trim() !== "" && Number.isFinite(v) && v >= 0 && (fromPct ? v <= 100 : v <= (dir === "gpa2pct" ? 5 : max));
  let value = "",
    sub = "",
    label = "";
  if (valid) {
    if (dir === "cgpa2pct" && P) {
      value = `${nice(P.toPct(v))}%`;
      sub = P.formula;
      label = t.percentage;
    } else if (dir === "pct2cgpa" && P) {
      const g = P.toGpa(v);
      value = nice(Math.min(Math.max(g, 0), P.max));
      sub = P.inverse + (g > P.max ? ` (${t.capped})` : g < 0 ? ` (${t.floored})` : "");
      label = fmt(t.cgpaOf, { max: P.max });
    } else if (dir === "pct2gpa") {
      if (preset === "linear") {
        value = nice((v / 100) * 4);
        sub = t.linearPct;
      } else {
        const band = bandOf(v);
        value = `${band.p.toFixed(1)} (${band.g})`;
        sub = fmt(t.bandNote, { g: band.g, lo: band.min, hi: Math.floor(band.max) });
      }
      label = t.gpa4;
    } else if (dir === "gpa2pct") {
      if (preset === "linear" || v > 4) {
        value = `${nice((v / 4) * 100)}%`;
        sub = t.linearGpa;
      } else {
        const r = gpaToPctBand(v)!;
        value = r.lo === r.hi ? `${nice(r.lo, 1)}%` : `${nice(r.lo, 0)} - ${nice(r.hi, 0)}%`;
        sub = fmt(t.letterNote, { g: r.letter });
      }
      label = t.percentage;
    }
  }

  const presetOpts = cgpaDir
    ? [...CGPA_PRESETS.map((p) => ({ value: p.id, label: t[`p_${p.id}`] })), { value: "custom", label: t.p_custom }]
    : [
        { value: "us", label: t.p_us },
        { value: "linear", label: t.p_linear },
      ];

  const table = cgpaDir && P ? Array.from({ length: Math.round(P.max * 2) - 1 }, (_, i) => P.max - i * 0.5).filter((g) => g >= 1).map((g) => ({ g, p: P.toPct(g) })) : [];

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Num className="max-w-xs" label={fromPct ? t.inPct : cgpaDir ? fmt(t.inCgpa, { max }) : t.inGpa} value={x} onChange={setX} suffix={fromPct ? "%" : undefined} />
        <Field label={cgpaDir ? t.formula : t.method}>
          <ChipGroup label={cgpaDir ? t.formula : t.method} value={preset} onChange={setPreset} options={presetOpts} />
        </Field>
        {preset === "custom" && (
          <div className="flex flex-wrap items-end gap-3">
            <Num className="w-28" label={t.multiplier} value={a} onChange={setA} />
            <Num className="w-28" label={t.offset} value={b} onChange={setB} />
            <p className="pb-2 text-xs text-text-tertiary" dir="ltr">
              % = a × CGPA + b
            </p>
          </div>
        )}
      </div>
      {x.trim() !== "" && !valid && <ErrorText msg={fromPct ? t.badPct : fmt(t.badGpa, { max: dir === "gpa2pct" ? 5 : max })} />}
      {valid && value && <ResultHero live label={label} value={value} sub={sub} action={<CopyButton text={value} c={c} />} />}
      <p className="text-xs text-text-tertiary">{cgpaDir ? t.noteCgpa : t.noteGpa}</p>
      {cgpaDir && P && (
        <DataTable
          title={t.table}
          rows={table}
          rowKey={(r) => r.g}
          dense
          columns={[
            { header: "CGPA", mono: true, render: (r) => nice(r.g, 1) },
            { header: t.percentage, mono: true, align: "end", render: (r) => `${nice(r.p, 1)}%` },
          ]}
        />
      )}
      {!cgpaDir && (
        <DataTable
          title={t.table}
          rows={US_BANDS}
          rowKey={(r) => r.g}
          dense
          rowClassName={(r) => (valid && ((fromPct && bandOf(v).g === r.g) || (!fromPct && Math.abs(r.p - v) < 1e-9)) ? "bg-brand-primary-light/40" : undefined)}
          columns={[
            { header: t.letter, render: (r) => r.g },
            { header: t.percentage, mono: true, render: (r) => `${r.min}-${Math.floor(r.max)}` },
            { header: t.gpa4, mono: true, align: "end", render: (r) => r.p.toFixed(1) },
          ]}
        />
      )}
    </div>
  );
}
