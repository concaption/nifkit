"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";
import { BOLT_CLASSES, CLEARANCE, THREADS, threadDims } from "./_eng-reference/threads";

type Series = "all" | "coarse" | "fine";
const f3 = (v: number) => String(+v.toFixed(3));
const sizeName = (d: number, p: number, coarse: boolean) => (coarse ? `M${d}` : `M${d}×${p}`);

export default function MetricThreadChart({ t, c }: ToolProps) {
  const [series, setSeries] = useState<Series>("all");
  const [d, setD] = useState<number | null>(10);
  const [p, setP] = useState<number | null>(1.5);

  const rows: Row[] = THREADS.filter((th) => series === "all" || th.series === series).map((th) => {
    const k = threadDims(th.d, th.p);
    const cl = CLEARANCE[th.d];
    return {
      size: sizeName(th.d, th.p, th.series === "coarse"),
      d: th.d,
      p: th.p,
      series: t[th.series],
      choice: th.choice,
      d2: +k.d2.toFixed(3),
      d3: +k.d3.toFixed(3),
      D1: +k.D1.toFixed(3),
      tap: +k.tap.toFixed(2),
      As: +k.As.toFixed(1),
      clF: cl?.[0] ?? null,
      clM: cl?.[1] ?? null,
      clC: cl?.[2] ?? null,
    };
  });
  const cols: Col[] = [
    { key: "size", label: t.size, ltr: true, className: "font-medium text-text-primary" },
    { key: "d", label: `${t.nominal} d (mm)`, num: true },
    { key: "p", label: `${t.pitch} P (mm)`, num: true },
    { key: "series", label: t.series },
    { key: "choice", label: t.choice, num: true },
    { key: "d2", label: `${t.pitchDia} d₂`, num: true },
    { key: "d3", label: `${t.minorExt} d₃`, num: true },
    { key: "D1", label: `${t.minorInt} D₁`, num: true },
    { key: "tap", label: t.tapDrill, num: true, className: "font-medium text-text-primary" },
    { key: "As", label: `${t.stressArea} (mm²)`, num: true },
    { key: "clF", label: `${t.clearance} ${t.fine}`, num: true },
    { key: "clM", label: `${t.clearance} ${t.medium}`, num: true },
    { key: "clC", label: `${t.clearance} ${t.coarseFit}`, num: true },
  ];

  const ok = d !== null && p !== null && d > 0 && p > 0 && p < d / 1.3;
  const k = ok ? threadDims(d!, p!) : null;
  const std = THREADS.find((th) => th.d === d && th.p === p);
  const big = (d ?? 0) > 16 ? 1 : 0;
  const summary = k
    ? [
        `${sizeName(d!, p!, std?.series === "coarse")}`,
        `d2 = ${f3(k.d2)} mm`,
        `d3 = ${f3(k.d3)} mm`,
        `D1 = ${f3(k.D1)} mm`,
        `${t.tapDrill} = ${f3(k.tap)} mm`,
        `As = ${k.As.toFixed(2)} mm²`,
      ].join("\n")
    : "";

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.calculator}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField label={t.nominal} value={d} onChange={setD} min={0.5} max={300} step={0.1} suffix="mm" />
          <NumberField label={t.pitch} value={p} onChange={setP} min={0.075} max={8} step={0.05} suffix="mm" />
        </div>
        {k ? (
          <>
            <p className="text-sm text-text-secondary">
              {std ? fmt(t.isStandard, { name: sizeName(d!, p!, std.series === "coarse"), series: t[std.series] }) : t.notStandard}
            </p>
            <Stats>
              <Stat label={t.tapDrill} value={<span dir="ltr">{f3(k.tap)} mm</span>} live />
              <Stat label={t.stressArea} value={<span dir="ltr">{k.As.toFixed(2)} mm²</span>} />
              <Stat label={`${t.pitchDia} d₂`} value={<span dir="ltr">{f3(k.d2)} mm</span>} />
              <Stat label={`${t.minorExt} d₃`} value={<span dir="ltr">{f3(k.d3)} mm</span>} />
              <Stat label={`${t.minorInt} D₁`} value={<span dir="ltr">{f3(k.D1)} mm</span>} />
              <Stat label={t.tpi} value={<span dir="ltr">{k.tpi.toFixed(2)}</span>} />
            </Stats>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="mb-2 text-start text-sm font-medium text-text-primary">{t.loads}</caption>
                <thead>
                  <tr className="border-b border-border text-text-secondary">
                    <th className="px-3 py-1.5 text-start font-medium">{t.propertyClass}</th>
                    <th className="px-3 py-1.5 text-end font-medium">{t.proofStress}</th>
                    <th className="px-3 py-1.5 text-end font-medium">{t.proofLoad}</th>
                    <th className="px-3 py-1.5 text-end font-medium">{t.minTensile}</th>
                    <th className="px-3 py-1.5 text-end font-medium">{t.minBreaking}</th>
                  </tr>
                </thead>
                <tbody dir="ltr">
                  {BOLT_CLASSES.map((b) => (
                    <tr key={b.cls} className="border-b border-border last:border-0">
                      <td className="px-3 py-1.5 text-start font-medium">{b.cls}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{b.sp[big]} MPa</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{((b.sp[big] * k.As) / 1000).toFixed(1)} kN</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{b.rm[big]} MPa</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{((b.rm[big] * k.As) / 1000).toFixed(1)} kN</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <CopyButton text={summary} c={c} />
            </div>
          </>
        ) : (
          <p className="text-sm text-semantic-error">{t.badInput}</p>
        )}
      </div>

      <DataTable
        cols={cols}
        rows={rows}
        c={c}
        s={tableStrings(t)}
        filename={`iso-metric-threads-${series}`}
        caption={t.chart}
        onRowClick={(r) => {
          setD(Number(r.d));
          setP(Number(r.p));
        }}
        selected={(r) => r.d === d && r.p === p}
        toolbar={<Segmented label={t.series} value={series} onChange={setSeries} options={[{ value: "all", label: t.all }, { value: "coarse", label: t.coarse }, { value: "fine", label: t.fine }]} />}
      />
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
