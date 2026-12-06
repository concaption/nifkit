"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { ErrorText, Field, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Scales, type Series } from "./eng-plot";
import { cstrSeries, cstrVolume, fromData, parsePairs, pfrVolume, powerLaw, type F } from "./_eng-reference/reactor";

type Mode = "kinetic" | "data";
const SAMPLE = "0, 0.45\n0.1, 0.42\n0.2, 0.37\n0.3, 0.33\n0.4, 0.30\n0.5, 0.25\n0.6, 0.195\n0.7, 0.13\n0.8, 0.07";
const sig = (v: number) => (Number.isFinite(v) ? String(+v.toPrecision(5)) : "-");

export default function ReactorSizing({ t }: ToolProps) {
  const [mode, setMode] = useState<Mode>("kinetic");
  const [FA0, setFA0] = useState<number | null>(1);
  const [CA0, setCA0] = useState<number | null>(1);
  const [k, setK] = useState<number | null>(0.1);
  const [n, setN] = useState("1");
  const [eps, setEps] = useState<number | null>(0);
  const [X, setX] = useState<number | null>(0.9);
  const [N, setNs] = useState(2);
  const [data, setData] = useState(SAMPLE);

  const pairs = useMemo(() => parsePairs(data), [data]);
  const xMaxData = pairs.length ? Math.max(...pairs.map((p) => p[0])) : 0;
  const order = Number(n);

  const model = useMemo((): { f: F; xmax: number; err?: string } | null => {
    const fa0 = FA0 ?? 1;
    if (mode === "kinetic") {
      if (!(fa0 > 0) || !((CA0 ?? 0) > 0) || !((k ?? 0) > 0)) return { f: () => NaN, xmax: 0.999, err: t.errPositive };
      return { f: powerLaw(fa0, CA0!, k!, order, eps ?? 0), xmax: order === 0 ? 1 : 0.9999 };
    }
    if (pairs.length < 2) return { f: () => NaN, xmax: 0, err: t.errData };
    return { f: fromData(fa0, pairs), xmax: xMaxData };
  }, [mode, FA0, CA0, k, order, eps, pairs, xMaxData, t]);

  const Xt = Math.min(X ?? 0.9, model ? model.xmax : 0.99);
  const valid = model && !model.err && Xt > 0;
  const res = useMemo(() => {
    if (!valid || !model) return null;
    const vC = cstrVolume(model.f, Xt);
    const vP = pfrVolume(model.f, Xt);
    const ser = cstrSeries(model.f, N, Xt, mode === "data" ? model.xmax : 0.999999);
    return { vC, vP, ser };
  }, [valid, model, Xt, N, mode]);

  const v0 = mode === "kinetic" && FA0 && CA0 ? FA0 / CA0 : null;
  const xOver = (X ?? 0) > (model?.xmax ?? 1) + 1e-9;

  const curveTo = mode === "data" ? model?.xmax ?? 0.9 : Math.min(0.995, Math.max(Xt + 0.05, Xt * 1.05));
  const curve: [number, number][] = [];
  if (valid && model) for (let i = 0; i <= 300; i++) {
    const x = (curveTo * i) / 300;
    curve.push([x, model.f(x)]);
  }
  const areaPts = curve.filter((p) => p[0] <= Xt).concat(valid && model ? [[Xt, model.f(Xt)] as [number, number]] : []);
  const series: Series[] = valid ? [{ points: areaPts, area: true, color: "#22c55e", width: 0 }, { points: curve, width: 2.2 }] : [];
  const yMax = valid && model ? model.f(Xt) * 1.15 : 1;

  const overlay = (s: Scales) =>
    res && model ? (
      <g>
        <rect x={s.x(0)} y={s.y(model.f(Xt))} width={s.x(Xt) - s.x(0)} height={s.y(0) - s.y(model.f(Xt))} fill="none" stroke="#ef4444" strokeWidth={1.8} strokeDasharray="6 4" />
        {N > 1 &&
          res.ser.xs.map((x, i) => {
            const x0 = i ? res.ser.xs[i - 1] : 0;
            const h = model.f(x);
            return <rect key={i} x={s.x(x0)} y={s.y(h)} width={s.x(x) - s.x(x0)} height={s.y(0) - s.y(h)} fill="#a855f7" fillOpacity={0.12} stroke="#a855f7" strokeWidth={1.4} />;
          })}
      </g>
    ) : null;

  const vUnit = "L";

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "kinetic", label: t.modeKinetic }, { value: "data", label: t.modeData }]} />
      <div className="panel grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <NumberField label={t.fa0} value={FA0} onChange={setFA0} min={0} step={0.1} suffix="mol/s" />
        {mode === "kinetic" ? (
          <>
            <NumberField label={t.ca0} value={CA0} onChange={setCA0} min={0} step={0.1} suffix="mol/L" />
            <Select label={t.order} value={n} onChange={setN} options={["0", "0.5", "1", "1.5", "2", "3"].map((v) => ({ value: v, label: fmt(t.orderN, { n: v }) }))} />
            <NumberField label={t.k} value={k} onChange={setK} min={0} step={0.01} hint={<span dir="ltr">{order === 1 ? "1/s" : order === 0 ? "mol/(L·s)" : `(L/mol)^${+(order - 1).toFixed(2)} / s`}</span>} />
            <NumberField label={t.eps} value={eps} onChange={setEps} min={-0.99} max={5} step={0.1} hint={t.epsHint} />
          </>
        ) : (
          <Field label={t.dataLabel} hint={fmt(t.dataHint, { n: pairs.length })} className="sm:col-span-2">
            <textarea className="code-field h-40 w-full" dir="ltr" value={data} onChange={(e) => setData(e.target.value)} aria-label={t.dataLabel} spellCheck={false} />
          </Field>
        )}
        <NumberField label={t.x} value={X} onChange={setX} min={0.01} max={0.9999} step={0.01} hint={xOver ? fmt(t.xCapped, { x: sig(model?.xmax ?? 0) }) : undefined} />
      </div>

      {model?.err ? (
        <ErrorText msg={model.err} />
      ) : (
        res && (
          <>
            <Stats>
              <Stat label={t.vCstr} value={<span dir="ltr">{sig(res.vC)} {vUnit}</span>} hint={v0 ? <span dir="ltr">τ = {sig(res.vC / v0)} s</span> : undefined} live />
              <Stat label={t.vPfr} value={<span dir="ltr">{sig(res.vP)} {vUnit}</span>} hint={v0 ? <span dir="ltr">τ = {sig(res.vP / v0)} s</span> : undefined} />
              <Stat label={fmt(t.vSeries, { n: N })} value={<span dir="ltr">{sig(res.ser.total)} {vUnit}</span>} hint={<span dir="ltr">{fmt(t.each, { v: sig(res.ser.V) })}</span>} />
              <Stat label={t.ratio} value={<span dir="ltr">{sig(res.vC / res.vP)}</span>} hint={t.ratioHint} />
            </Stats>
            <div className="panel space-y-3">
              <Slider label={fmt(t.nSeries, { n: N })} value={N} onChange={setNs} min={1} max={10} step={1} />
              {N > 1 && (
                <p className="text-sm text-text-secondary" dir="ltr">
                  {res.ser.xs.map((x, i) => `X${i + 1} = ${x.toFixed(4)}`).join(",  ")}
                </p>
              )}
              <Plot series={series} xDomain={[0, mode === "data" ? model!.xmax : curveTo]} yDomain={[0, yMax]} xLabel={t.xAxis} yLabel={mode === "kinetic" ? t.yAxis : t.yAxisData} height={380} legend={false} overlay={overlay} exportName="levenspiel-plot" ariaLabel={t.chart} />
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 rounded-sm bg-brand-primary" aria-hidden="true" /><span dir="ltr">FA0 / (-rA)</span></span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm bg-[#22c55e]/30" aria-hidden="true" />{t.pfrArea}</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border-2 border-dashed border-[#ef4444]" aria-hidden="true" />{t.cstrArea}</span>
                {N > 1 && <span className="inline-flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm border border-[#a855f7] bg-[#a855f7]/15" aria-hidden="true" />{t.seriesArea}</span>}
              </div>
            </div>
          </>
        )
      )}
      <p className="text-xs text-text-tertiary">{t.sources}</p>
    </div>
  );
}
