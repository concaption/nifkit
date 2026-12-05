"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";

// Approximate conversions for non-austenitic steels, through Vickers (HV) as the hub. Empirical fits:
//   HRC = 116 - 1500 / sqrt(HV)          (published power-law correlation, HRC 20-68)
//   HRB = 132.6 - 7826 / HV              (hyperbolic fit to published conversion data, HRB 55-100)
//   HB  = 0.95 HV                        (Brinell, 10 mm carbide ball, 3000 kgf; up to about HB 650)
//   UTS = 3.45 HB MPa                    (tensile strength, steels only)
// These are not the ASTM E140 / ISO 18265 tables: expect differences of a few points.
type Scale = "HV" | "HB" | "HRC" | "HRB" | "UTS";
const SCALES: Scale[] = ["HV", "HB", "HRC", "HRB", "UTS"];
const RANGE: Record<Scale, [number, number]> = { HV: [85, 940], HB: [80, 650], HRC: [20, 68], HRB: [55, 100], UTS: [280, 2240] };

function toHV(s: Scale, v: number): number | null {
  switch (s) {
    case "HV":
      return v;
    case "HB":
      return v / 0.95;
    case "HRC":
      return v >= 116 ? null : (1500 / (116 - v)) ** 2;
    case "HRB":
      return v >= 132.6 ? null : 7826 / (132.6 - v);
    case "UTS":
      return v / 3.45 / 0.95;
  }
}
function fromHV(s: Scale, hv: number): number {
  switch (s) {
    case "HV":
      return hv;
    case "HB":
      return 0.95 * hv;
    case "HRC":
      return 116 - 1500 / Math.sqrt(hv);
    case "HRB":
      return 132.6 - 7826 / hv;
    case "UTS":
      return 3.45 * 0.95 * hv;
  }
}
const inRange = (s: Scale, v: number) => v >= RANGE[s][0] - 1e-9 && v <= RANGE[s][1] + 1e-9;
const round = (s: Scale, v: number) => (s === "HRC" || s === "HRB" ? v.toFixed(1) : String(Math.round(v)));

export default function HardnessConversion({ t, c }: ToolProps) {
  const [scale, setScale] = useState<Scale>("HRC");
  const [value, setValue] = useState<number | null>(40);
  const [table, setTable] = useState<"HRC" | "HRB">("HRC");

  const hv = value === null ? null : toHV(scale, value);
  const results = SCALES.map((s) => {
    if (hv === null || !Number.isFinite(hv) || hv <= 0) return { s, v: null as number | null, ok: false };
    const v = fromHV(s, hv);
    return { s, v, ok: inRange(s, v) };
  });

  const unit = (s: Scale) => (s === "UTS" ? " MPa" : "");
  const summary = results.filter((r) => r.v !== null && r.ok).map((r) => `${t[`s_${r.s}`]}: ${round(r.s, r.v!)}${unit(r.s)}`).join("\n");

  const rows: Row[] = useMemo(() => {
    const out: Row[] = [];
    const [lo, hi, step] = table === "HRC" ? [20, 68, 1] : [55, 100, 1];
    for (let x = hi; x >= lo; x -= step) {
      const h = toHV(table, x)!;
      const r: Row = {};
      for (const s of SCALES) {
        const v = fromHV(s, h);
        r[s] = inRange(s, v) ? Number(round(s, v)) : null;
      }
      r.ksi = r.UTS === null ? null : Math.round(Number(r.UTS) / 6.894757);
      out.push(r);
    }
    return out;
  }, [table]);
  const cols: Col[] = [
    ...SCALES.map((s) => ({ key: s, label: s === "UTS" ? `${t.s_UTS} (MPa)` : s, num: true, className: s === table ? "font-medium text-text-primary" : undefined }) as Col),
    { key: "ksi", label: `${t.s_UTS} (ksi)`, num: true },
  ];

  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-semantic-warning/40 bg-semantic-warning/10 px-3 py-2 text-sm text-text-primary">{t.approx}</p>
      <div className="panel grid gap-4 sm:grid-cols-2">
        <Select label={t.fromScale} value={scale} onChange={(v) => setScale(v as Scale)} options={SCALES.map((s) => ({ value: s, label: t[`s_${s}`] }))} />
        <NumberField label={t.value} value={value} onChange={setValue} step={scale === "HRC" || scale === "HRB" ? 0.5 : 1} min={0} suffix={scale === "UTS" ? "MPa" : scale} hint={fmt(t.range, { lo: RANGE[scale][0], hi: RANGE[scale][1] })} />
      </div>
      <Stats>
        {results.map((r) => (
          <Stat
            key={r.s}
            label={t[`s_${r.s}`]}
            value={<span dir="ltr">{r.v === null ? "-" : `${round(r.s, r.v)}${unit(r.s)}`}</span>}
            hint={r.v !== null && !r.ok ? <span className="text-semantic-warning">{t.outside}</span> : r.s === "UTS" && r.v !== null ? <span dir="ltr">{Math.round(r.v / 6.894757)} ksi</span> : undefined}
            live={r.s === "HV"}
          />
        ))}
      </Stats>
      <div className="flex justify-end">
        <CopyButton text={summary} c={c} />
      </div>
      <DataTable
        cols={cols}
        rows={rows}
        c={c}
        s={tableStrings(t)}
        filename={`approx-hardness-${table}`}
        caption={t.tableCaption}
        searchable={false}
        toolbar={<Segmented label={t.tableBasis} value={table} onChange={setTable} options={[{ value: "HRC", label: t.byHRC }, { value: "HRB", label: t.byHRB }]} />}
      />
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
