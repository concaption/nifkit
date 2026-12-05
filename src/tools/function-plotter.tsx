"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Eye, EyeOff, Plus, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, SERIES_COLORS, type Pt, type Series } from "./eng-plot";
import { fmtNum } from "./_eng-math/field";
import { compile, derive, exprErrorParts, parse, show, type Node } from "./_eng-math/expr";
import { brackets, integrateAdaptive, refineRoot } from "./_eng-math/numerics";
import { DataTable, DecimalsField, ExprField, evalConst, exprMessage } from "./_eng-math/ui";

type Fn = { id: number; src: string; on: boolean };
const PRESETS = [
  { key: "trig", fns: ["sin(x)", "cos(x)"], x: ["-2pi", "2pi"] },
  { key: "poly", fns: ["x^3 - 3x + 1"], x: ["-3", "3"] },
  { key: "exp", fns: ["e^x", "ln(x)", "x"], x: ["-3", "4"] },
  { key: "damped", fns: ["e^(-x/4) sin(2x)"], x: ["0", "15"] },
  { key: "rational", fns: ["1/(x - 1)", "tan(x)"], x: ["-4", "4"] },
];

type Compiled = { id: number; src: string; on: boolean; color: string; f: ((x: number) => number) | null; node: Node | null; df: ((x: number) => number) | null; dText: string | null; error: string | null };

function sampleBroken(f: (x: number) => number, a: number, b: number, n: number): Pt[] {
  const out: Pt[] = [];
  let prev = NaN;
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    const y = f(x);
    // Break the line across a pole: large jump with a sign change.
    if (Number.isFinite(prev) && Number.isFinite(y) && prev * y < 0 && Math.abs(y - prev) > 50 * (Math.abs((b - a) / n) * 10 + 1) && Math.abs(y - prev) > 20) out.push([x, NaN]);
    out.push([x, y]);
    prev = y;
  }
  return out;
}

export default function FunctionPlotter({ t, c }: ToolProps) {
  const [fns, setFns] = useState<Fn[]>([
    { id: 1, src: "x^3 - 3x + 1", on: true },
    { id: 2, src: "2cos(x)", on: true },
  ]);
  const [nextId, setNextId] = useState(3);
  const [xminS, setXmin] = useState("-3");
  const [xmaxS, setXmax] = useState("3");
  const [autoY, setAutoY] = useState(true);
  const [yminS, setYmin] = useState("-5");
  const [ymaxS, setYmax] = useState("5");
  const [sel, setSel] = useState("1");
  const [showD, setShowD] = useState(true);
  const [showI, setShowI] = useState(false);
  const [showT, setShowT] = useState(true);
  const [showPts, setShowPts] = useState(true);
  const [x0S, setX0] = useState("1.5");
  const [aS, setA] = useState("0");
  const [bS, setB] = useState("1");
  const [step, setStep] = useState<number | null>(13);
  const [dec, setDec] = useState(4);

  const xmin = evalConst(xminS) ?? -5, xmax0 = evalConst(xmaxS) ?? 5;
  const xmax = xmax0 > xmin ? xmax0 : xmin + 1;
  const x0 = evalConst(x0S), a = evalConst(aS), b = evalConst(bS);

  const compiled: Compiled[] = useMemo(
    () =>
      fns.map((fn, i) => {
        const color = SERIES_COLORS[i % SERIES_COLORS.length];
        try {
          const node = parse(fn.src, ["x"]);
          const f = compile(node, ["x"]);
          let df: ((x: number) => number) | null = null, dText: string | null = null;
          try {
            const d = derive(node);
            df = compile(d, ["x"]);
            dText = show(d);
          } catch {
            df = (x) => (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;
          }
          return { ...fn, color, f: (x: number) => f(x), node, df, dText, error: null };
        } catch (e) {
          return { ...fn, color, f: null, node: null, df: null, dText: null, error: exprErrorParts(e).key === "empty" ? null : exprMessage(t, e) };
        }
      }),
    [fns, t],
  );
  const selFn = compiled.find((cf) => String(cf.id) === sel && cf.f) ?? compiled.find((cf) => cf.f);

  const analysis = useMemo(() => {
    if (!selFn?.f || !selFn.df) return null;
    const f = selFn.f, df = selFn.df;
    const roots = brackets(f, xmin, xmax, 800).map(([l, h]) => refineRoot(f, l, h)).filter((v): v is number => v !== null);
    const crit = brackets(df, xmin, xmax, 800).map(([l, h]) => refineRoot(df, l, h)).filter((v): v is number => v !== null);
    const extrema = crit.map((x) => {
      const h = 1e-4 * Math.max(1, Math.abs(x));
      const kind = f(x - h) < f(x) && f(x + h) < f(x) ? "max" : f(x - h) > f(x) && f(x + h) > f(x) ? "min" : null;
      return { x, y: f(x), kind };
    }).filter((e) => e.kind && Number.isFinite(e.y));
    const others = compiled.filter((cf) => cf.f && cf.on && cf.id !== selFn.id);
    const inter: { x: number; y: number; with: string }[] = [];
    others.forEach((o) => {
      const g = (x: number) => f(x) - o.f!(x);
      brackets(g, xmin, xmax, 800).forEach(([l, h]) => {
        const r = refineRoot(g, l, h);
        if (r !== null) inter.push({ x: r, y: f(r), with: o.src });
      });
    });
    const dedupe = <T extends { x: number }>(arr: T[]) => arr.filter((v, i) => i === 0 || Math.abs(v.x - arr[i - 1].x) > 1e-7 * Math.max(1, Math.abs(v.x)));
    const tangent = x0 !== null && Number.isFinite(f(x0)) ? { x0, y0: f(x0), m: df(x0) } : null;
    const integral = a !== null && b !== null && a !== b ? integrateAdaptive(f, a, b, 1e-10) : null;
    return { roots: dedupe(roots.map((x) => ({ x }))).map((r) => r.x), extrema: dedupe(extrema), inter: dedupe(inter), tangent, integral };
  }, [selFn, compiled, xmin, xmax, x0, a, b]);

  const plot = useMemo(() => {
    const series: Series[] = [];
    const N = 700;
    compiled.forEach((cf) => {
      if (!cf.f || !cf.on) return;
      series.push({ points: sampleBroken(cf.f, xmin, xmax, N), label: cf.src, color: cf.color });
    });
    if (selFn?.f && selFn.on) {
      if (showD && selFn.df) series.push({ points: sampleBroken(selFn.df, xmin, xmax, N), label: `${selFn.src} ′`, color: selFn.color, dashed: true, width: 1.5 });
      if (showI) {
        const lo = a !== null && a >= xmin && a <= xmax ? a : xmin;
        const f = selFn.f;
        const pts: Pt[] = [];
        const h = (xmax - xmin) / N;
        // Cumulative trapezoid outward from the lower limit.
        const i0 = Math.round((lo - xmin) / h);
        const xs = Array.from({ length: N + 1 }, (_, i) => xmin + i * h);
        const F = Array(N + 1).fill(NaN);
        F[i0] = 0;
        for (let i = i0 + 1; i <= N; i++) F[i] = F[i - 1] + ((f(xs[i - 1]) + f(xs[i])) / 2) * h;
        for (let i = i0 - 1; i >= 0; i--) F[i] = F[i + 1] - ((f(xs[i]) + f(xs[i + 1])) / 2) * h;
        xs.forEach((x, i) => pts.push([x, F[i]]));
        series.push({ points: pts, label: fmt(t.integralLabel, { a: fmtNum(lo, 3) }), color: "#64748b", dashed: true, width: 1.5 });
      }
      if (a !== null && b !== null && a !== b && showI) {
        const lo = Math.max(Math.min(a, b), xmin), hi = Math.min(Math.max(a, b), xmax);
        if (hi > lo) series.push({ points: sampleBroken(selFn.f, lo, hi, 200), area: true, color: selFn.color, width: 0 });
      }
      if (showT && analysis?.tangent && Number.isFinite(analysis.tangent.m)) {
        const { x0: tx, y0, m } = analysis.tangent;
        series.push({ points: [[xmin, y0 + m * (xmin - tx)], [xmax, y0 + m * (xmax - tx)]], label: t.tangent, color: "#ef4444", width: 1.2 });
      }
    }
    let yd: [number, number] | undefined;
    if (autoY) {
      const ys = series.filter((s) => !s.label?.includes("∫")).flatMap((s) => s.points.map((p) => p[1])).filter(Number.isFinite).sort((p, q) => p - q);
      if (ys.length) {
        let lo = ys[Math.floor(ys.length * 0.03)], hi = ys[Math.floor(ys.length * 0.97)];
        if (hi - lo < 1e-9) {
          lo -= 1;
          hi += 1;
        }
        const pad = (hi - lo) * 0.15;
        yd = [lo - pad, hi + pad];
      }
    } else {
      const y0 = evalConst(yminS), y1 = evalConst(ymaxS);
      if (y0 !== null && y1 !== null && y1 > y0) yd = [y0, y1];
    }
    const markers: { x: number; y: number; label?: string; color?: string }[] = [];
    if (showPts && analysis && selFn?.on) {
      analysis.roots.forEach((x) => markers.push({ x, y: 0, color: "#0ea5e9" }));
      analysis.extrema.forEach((e) => markers.push({ x: e.x, y: e.y, label: e.kind === "max" ? t.max : t.min, color: "#22c55e" }));
      analysis.inter.forEach((p) => markers.push({ x: p.x, y: p.y, color: "#a855f7" }));
    }
    if (showT && analysis?.tangent) markers.push({ x: analysis.tangent.x0, y: analysis.tangent.y0, color: "#ef4444" });
    return { series, yd, markers };
  }, [compiled, selFn, xmin, xmax, autoY, yminS, ymaxS, showD, showI, showT, showPts, analysis, a, b, t]);

  const tableData = useMemo(() => {
    const n = Math.max(2, Math.min(step ?? 13, 501));
    const live = compiled.filter((cf) => cf.f);
    const rows = Array.from({ length: n }, (_, i) => {
      const x = xmin + ((xmax - xmin) * i) / (n - 1);
      return [fmtNum(x, dec), ...live.map((cf) => fmtNum(cf.f!(x), dec))];
    });
    return { head: ["x", ...live.map((cf) => cf.src)], rows };
  }, [compiled, xmin, xmax, step, dec]);

  const update = (id: number, patch: Partial<Fn>) => setFns((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  const N = (v: number) => fmtNum(v, dec);
  const summary = analysis
    ? [
        `f(x) = ${selFn?.src}`,
        selFn?.dText ? `f'(x) = ${selFn.dText}` : "",
        `${t.roots}: ${analysis.roots.map(N).join(", ") || "-"}`,
        `${t.extrema}: ${analysis.extrema.map((e) => `${e.kind === "max" ? t.max : t.min} (${N(e.x)}, ${N(e.y)})`).join("; ") || "-"}`,
        analysis.tangent ? `${t.tangent}: y = ${N(analysis.tangent.m)}(x - ${N(analysis.tangent.x0)}) + ${N(analysis.tangent.y0)}` : "",
        analysis.integral !== null ? `∫ ${N(a!)}..${N(b!)} f(x) dx = ${N(analysis.integral)}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        {compiled.map((cf, i) => (
          <div key={cf.id} className="flex items-start gap-2">
            <span className="mt-[38px] h-3 w-3 shrink-0 rounded-full" style={{ background: cf.color }} aria-hidden="true" />
            <ExprField className="min-w-0 flex-1" label={fmt(t.fnN, { n: i + 1 })} prefix="y =" value={cf.src} onChange={(v) => update(cf.id, { src: v })} error={cf.error} />
            <div className="mt-[26px] flex gap-1">
              <IconButton label={cf.on ? t.hide : t.show} onClick={() => update(cf.id, { on: !cf.on })}>
                {cf.on ? <Eye size={16} /> : <EyeOff size={16} />}
              </IconButton>
              <IconButton label={c.remove} onClick={() => setFns((l) => l.filter((f) => f.id !== cf.id))} disabled={fns.length === 1}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={fns.length >= 8}
            onClick={() => {
              setFns((l) => [...l, { id: nextId, src: "", on: true }]);
              setNextId(nextId + 1);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </Button>
          <span className="ms-2 text-sm text-text-secondary">{t.examples}</span>
          {PRESETS.map((p) => (
            <Button
              key={p.key}
              size="sm"
              variant="ghost"
              onClick={() => {
                const list = p.fns.map((src, i) => ({ id: nextId + i, src, on: true }));
                setFns(list);
                setNextId(nextId + list.length);
                setSel(String(nextId));
                setXmin(p.x[0]);
                setXmax(p.x[1]);
              }}
            >
              {t[`eg_${p.key}`]}
            </Button>
          ))}
        </div>
      </Panel>

      <Controls>
        <ExprField className="w-28" label={t.xmin} value={xminS} onChange={setXmin} />
        <ExprField className="w-28" label={t.xmax} value={xmaxS} onChange={setXmax} />
        <Check label={t.autoY} v={autoY} set={setAutoY} />
        {!autoY && (
          <>
            <ExprField className="w-28" label={t.ymin} value={yminS} onChange={setYmin} />
            <ExprField className="w-28" label={t.ymax} value={ymaxS} onChange={setYmax} />
          </>
        )}
      </Controls>

      <Panel className="space-y-3">
        <Plot series={plot.series} yDomain={plot.yd} xDomain={[xmin, xmax]} markers={plot.markers} xLabel="x" yLabel="y" exportName="function-plot" height={420} />
      </Panel>

      <Controls>
        <div className="w-full sm:w-56">
          <Select label={t.analyze} value={selFn ? String(selFn.id) : ""} onChange={setSel} options={compiled.filter((cf) => cf.f).map((cf) => ({ value: String(cf.id), label: cf.src }))} />
        </div>
        <Check label={t.showD} v={showD} set={setShowD} />
        <Check label={t.showI} v={showI} set={setShowI} />
        <Check label={t.showT} v={showT} set={setShowT} />
        <Check label={t.showPts} v={showPts} set={setShowPts} />
        {showT && <ExprField className="w-28" label={t.x0} value={x0S} onChange={setX0} />}
        {showI && (
          <>
            <ExprField className="w-24" label="a" value={aS} onChange={setA} />
            <ExprField className="w-24" label="b" value={bS} onChange={setB} />
          </>
        )}
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {analysis && selFn && (
        <Panel className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{fmt(t.analysisOf, { f: selFn.src })}</h2>
            <CopyButton text={summary} c={c} />
          </div>
          {selFn.dText && (
            <p className="font-mono text-sm text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
              f&apos;(x) = {selFn.dText}
            </p>
          )}
          <Stats>
            {analysis.tangent && <Stat label={`f(${N(analysis.tangent.x0)})`} value={<span dir="ltr">{N(analysis.tangent.y0)}</span>} />}
            {analysis.tangent && <Stat label={`f'(${N(analysis.tangent.x0)})`} value={<span dir="ltr">{N(analysis.tangent.m)}</span>} hint={<span dir="ltr">{`y = ${N(analysis.tangent.m)}x ${analysis.tangent.y0 - analysis.tangent.m * analysis.tangent.x0 < 0 ? "-" : "+"} ${N(Math.abs(analysis.tangent.y0 - analysis.tangent.m * analysis.tangent.x0))}`}</span>} />}
            {analysis.integral !== null && showI && <Stat label={`∫ ${N(a!)} → ${N(b!)}`} value={<span dir="ltr">{N(analysis.integral)}</span>} />}
          </Stats>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="min-w-0 space-y-2">
              <h3 className="text-sm text-text-secondary">{fmt(t.rootsN, { n: analysis.roots.length })}</h3>
              <DataTable head={["x"]} rows={analysis.roots.map((x) => [N(x)])} maxHeight={220} />
            </div>
            <div className="min-w-0 space-y-2">
              <h3 className="text-sm text-text-secondary">{fmt(t.extremaN, { n: analysis.extrema.length })}</h3>
              <DataTable head={["", "x", "y"]} rows={analysis.extrema.map((e) => [e.kind === "max" ? t.max : t.min, N(e.x), N(e.y)])} maxHeight={220} />
            </div>
            <div className="min-w-0 space-y-2">
              <h3 className="text-sm text-text-secondary">{fmt(t.interN, { n: analysis.inter.length })}</h3>
              <DataTable head={[t.with, "x", "y"]} rows={analysis.inter.map((p) => [p.with, N(p.x), N(p.y)])} maxHeight={220} />
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.analysisHint}</p>
        </Panel>
      )}

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-sm font-medium text-text-primary">{t.valueTable}</h2>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-32">
              <NumberField label={t.rowsN} value={step} min={2} max={501} onChange={setStep} />
            </div>
            <CopyButton text={[tableData.head.join("\t"), ...tableData.rows.map((r) => r.join("\t"))].join("\n")} c={c} />
          </div>
        </div>
        <DataTable head={tableData.head} rows={tableData.rows} maxHeight={360} />
      </Panel>
    </div>
  );
}
