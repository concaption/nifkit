"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { ErrorText, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, sample, type Series } from "./eng-plot";
import { DataTable, tableStrings, type Col, type Row } from "./_eng-reference/DataTable";
import { solve, yEq } from "./_eng-reference/mccabe";

type RMode = "factor" | "value";
const f4 = (v: number) => (Number.isFinite(v) ? String(+v.toFixed(4)) : "-");

export default function McCabeThiele({ t, c }: ToolProps) {
  const [alpha, setAlpha] = useState<number | null>(2.5);
  const [zF, setZF] = useState<number | null>(0.5);
  const [xD, setXD] = useState<number | null>(0.95);
  const [xB, setXB] = useState<number | null>(0.05);
  const [q, setQ] = useState<number | null>(1);
  const [mode, setMode] = useState<RMode>("factor");
  const [factor, setFactor] = useState<number | null>(1.5);
  const [Rabs, setRabs] = useState<number | null>(2);

  const a = alpha ?? 2.5, z = zF ?? 0.5, d = xD ?? 0.95, b = xB ?? 0.05, qq = q ?? 1;
  const res = useMemo(() => {
    const pre = solve(a, z, d, b, qq, 1e9);
    const R = mode === "factor" ? (factor ?? 1.5) * pre.Rmin : Rabs ?? 2;
    return solve(a, z, d, b, qq, R);
  }, [a, z, d, b, qq, mode, factor, Rabs]);

  const gilliland = (() => {
    if (!res.ok) return NaN;
    const X = (res.R - res.Rmin) / (res.R + 1);
    const Y = 0.75 * (1 - X ** 0.5668);
    return (res.Nmin + Y) / (1 - Y);
  })();

  const series: Series[] = [
    { points: [[0, 0], [1, 1]], color: "var(--color-text-tertiary)", width: 1, label: t.diagonal },
    { points: sample((x) => yEq(a, x), 0, 1, 200), label: t.equilibrium, width: 2.2 },
  ];
  if (res.ok) {
    series.push(
      { points: [[d, d], res.inter], color: "#22c55e", label: t.rectifying },
      { points: [[b, b], res.inter], color: "#a855f7", label: t.stripping },
      { points: [[z, z], res.inter], color: "#f59e0b", label: t.qline, dashed: true },
      { points: res.steps, color: "#ef4444", width: 1.4, label: t.stages },
    );
  }

  const stageRows: Row[] = [];
  if (res.ok) {
    for (let i = 1; i < res.steps.length; i += 2) {
      const n = (i + 1) / 2;
      stageRows.push({ n, x: +res.steps[i][0].toFixed(5), y: +res.steps[i][1].toFixed(5), section: n < res.feedStage ? t.rectifying : n === res.feedStage ? t.feed : t.stripping });
    }
    if (stageRows.length) stageRows[stageRows.length - 1].section = t.reboiler;
  }
  const cols: Col[] = [
    { key: "n", label: t.stage, num: true },
    { key: "x", label: t.xLiquid, num: true },
    { key: "y", label: t.yVapour, num: true },
    { key: "section", label: t.section },
  ];

  const qPreset = [
    { v: 1, label: t.q1 },
    { v: 0, label: t.q0 },
    { v: 0.5, label: t.qHalf },
  ];

  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <NumberField label={t.alpha} value={alpha} onChange={setAlpha} min={1.01} max={50} step={0.05} />
        <NumberField label={t.zF} value={zF} onChange={setZF} min={0.001} max={0.999} step={0.01} />
        <NumberField label={t.xD} value={xD} onChange={setXD} min={0.001} max={0.9999} step={0.005} />
        <NumberField label={t.xB} value={xB} onChange={setXB} min={0.0001} max={0.999} step={0.005} />
        <NumberField label={t.q} value={q} onChange={setQ} min={-5} max={5} step={0.05} hint={qPreset.find((p) => p.v === q)?.label ?? (qq > 1 ? t.qSub : qq < 0 ? t.qSuper : t.qPartial)} />
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <Segmented label={t.reflux} showLabel value={mode} onChange={setMode} options={[{ value: "factor", label: t.rFactor }, { value: "value", label: t.rValue }]} />
        <div className="w-full sm:w-56">
          {mode === "factor" ? (
            <NumberField label={t.factorLabel} value={factor} onChange={setFactor} min={1.01} max={20} step={0.05} suffix="× Rmin" />
          ) : (
            <NumberField label={t.rLabel} value={Rabs} onChange={setRabs} min={0.01} max={100} step={0.1} />
          )}
        </div>
      </div>

      {!res.ok && <ErrorText msg={res.error === "reflux" ? fmt(t.err_reflux, { r: f4(res.Rmin) }) : t[`err_${res.error}`]} />}

      <Stats>
        <Stat label={t.stagesTotal} value={<span dir="ltr">{res.ok ? res.whole : "-"}</span>} hint={res.ok ? <span dir="ltr">{fmt(t.fractional, { n: res.stages.toFixed(2) })}</span> : undefined} live />
        <Stat label={t.feedStage} value={<span dir="ltr">{res.ok ? res.feedStage : "-"}</span>} hint={t.fromTop} />
        <Stat label={t.rmin} value={<span dir="ltr">{f4(res.Rmin)}</span>} hint={res.ok ? <span dir="ltr">R = {f4(res.R)}</span> : undefined} />
        <Stat label={t.nmin} value={<span dir="ltr">{Number.isFinite(res.Nmin) ? res.Nmin.toFixed(2) : "-"}</span>} hint={t.fenske} />
        <Stat label={t.trays} value={<span dir="ltr">{res.ok ? res.whole - 1 : "-"}</span>} hint={t.traysHint} />
        <Stat label={t.gilliland} value={<span dir="ltr">{Number.isFinite(gilliland) ? gilliland.toFixed(1) : "-"}</span>} hint={t.gillilandHint} />
        <Stat label="D/F" value={<span dir="ltr">{f4(res.DoverF)}</span>} hint={t.dfHint} />
        <Stat label={t.boilup} value={<span dir="ltr">{res.ok ? f4(((res.R + 1) * res.DoverF - (1 - qq)) / (1 - res.DoverF)) : "-"}</span>} hint={t.boilupHint} />
      </Stats>

      <div className="panel">
        <div className="mx-auto max-w-xl">
          <Plot series={series} xDomain={[0, 1]} yDomain={[0, 1]} equalAspect xLabel={t.xAxis} yLabel={t.yAxis} height={560} exportName="mccabe-thiele" ariaLabel={t.chart} markers={[{ x: d, y: d, label: "xD" }, { x: b, y: b, label: "xB" }, { x: z, y: z, label: "zF" }]} />
        </div>
      </div>

      {res.ok && <DataTable cols={cols} rows={stageRows} c={c} s={tableStrings(t)} filename="mccabe-thiele-stages" caption={t.stageTable} searchable={false} maxHeight="22rem" />}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
