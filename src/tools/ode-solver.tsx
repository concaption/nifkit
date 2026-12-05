"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Scales, type Series } from "./eng-plot";
import { fmtFixed, fmtNum } from "./_eng-math/field";
import { odeSolve, odeSystem, type OdeMethod } from "./_eng-math/numerics";
import { DataTable, DecimalsField, ExprField, evalConst, useExpr } from "./_eng-math/ui";

type Mode = "single" | "system";
const METHODS: OdeMethod[] = ["euler", "heun", "midpoint", "rk4"];
const MCOL: Record<OdeMethod, string> = { euler: "#ef4444", heun: "#f59e0b", midpoint: "#22c55e", rk4: "var(--color-brand-primary)" };
const EX1 = [
  { f: "y", x0: "0", y0: "1", h: "0.1", end: "1", exact: "e^x" },
  { f: "x + y", x0: "0", y0: "1", h: "0.1", end: "1", exact: "2e^x - x - 1" },
  { f: "-2x y", x0: "0", y0: "1", h: "0.1", end: "2", exact: "e^(-x^2)" },
  { f: "y(1 - y)", x0: "0", y0: "0.1", h: "0.25", end: "10", exact: "1/(1 + 9e^(-x))" },
  { f: "x^2 - y^2", x0: "0", y0: "0", h: "0.1", end: "3", exact: "" },
];
const EX2 = [
  { key: "osc", f: "y", g: "-x", t0: "0", x0: "1", y0: "0", h: "0.1", end: "20" },
  { key: "pend", f: "y", g: "-sin(x) - 0.2y", t0: "0", x0: "2.5", y0: "0", h: "0.05", end: "30" },
  { key: "lv", f: "x - 0.1x y", g: "-1.5y + 0.075x y", t0: "0", x0: "10", y0: "5", h: "0.05", end: "15" },
  { key: "vdp", f: "y", g: "(1 - x^2) y - x", t0: "0", x0: "0.5", y0: "0", h: "0.05", end: "20" },
];

function field(s: Scales, xd: [number, number], yd: [number, number], slope: (x: number, y: number) => [number, number], color = "var(--color-text-tertiary)") {
  const out = [];
  const nx = 22, ny = 15;
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const x = xd[0] + ((i + 0.5) / nx) * (xd[1] - xd[0]);
      const y = yd[0] + ((j + 0.5) / ny) * (yd[1] - yd[0]);
      const [dx, dy] = slope(x, y);
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
      const px = s.x(x + dx) - s.x(x), py = s.y(y + dy) - s.y(y);
      const len = Math.hypot(px, py);
      if (!len) continue;
      const L = 7;
      const ux = (px / len) * L, uy = (py / len) * L;
      out.push(<line key={`${i}-${j}`} x1={s.x(x) - ux} y1={s.y(y) - uy} x2={s.x(x) + ux} y2={s.y(y) + uy} stroke={color} strokeWidth={1} opacity={0.55} />);
    }
  return out;
}
function extentOf(vals: number[]): [number, number] {
  const f = vals.filter(Number.isFinite);
  if (!f.length) return [-1, 1];
  let lo = Math.min(...f), hi = Math.max(...f);
  if (hi - lo < 1e-9) {
    lo -= 1;
    hi += 1;
  }
  const p = (hi - lo) * 0.12;
  return [lo - p, hi + p];
}

export default function OdeSolver({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("single");
  const [method, setMethod] = useState<OdeMethod>("rk4");
  const [dec, setDec] = useState(6);
  // single
  const [fS, setF] = useState(EX1[1].f);
  const [x0S, setX0] = useState("0");
  const [y0S, setY0] = useState("1");
  const [hS, setH] = useState("0.1");
  const [endS, setEnd] = useState("1");
  const [exactS, setExact] = useState(EX1[1].exact);
  // system
  const [fx, setFx] = useState(EX2[0].f);
  const [gy, setGy] = useState(EX2[0].g);
  const [t0S, setT0] = useState("0");
  const [sx0, setSx0] = useState("1");
  const [sy0, setSy0] = useState("0");
  const [sh, setSh] = useState("0.1");
  const [send, setSend] = useState("20");

  const f1 = useExpr(fS, ["x", "y"], t);
  const ex1 = useExpr(exactS.trim() ? exactS : "0", ["x"], t);
  const hasExact = exactS.trim() !== "" && !!ex1.fn;
  const sf = useExpr(fx, ["t", "x", "y"], t);
  const sg = useExpr(gy, ["t", "x", "y"], t);

  const nums = mode === "single" ? [x0S, y0S, hS, endS].map(evalConst) : [t0S, sx0, sy0, sh, send].map(evalConst);
  const bad = nums.some((v) => v === null);
  const h = mode === "single" ? nums[2] : nums[3];
  const span = mode === "single" ? (nums[3] ?? 0) - (nums[0] ?? 0) : (nums[4] ?? 0) - (nums[0] ?? 0);
  const steps = h && !bad ? Math.round(span / h) : 0;
  const stepErr = bad ? t.e_num : !h || h <= 0 ? t.e_h : span <= 0 ? t.e_end : steps > 20000 ? t.e_many : Math.abs(steps * h - span) > 1e-9 * Math.max(1, Math.abs(span)) ? fmt(t.n_round, { n: steps }) : null;
  const blocking = bad || !h || h <= 0 || span <= 0 || steps > 20000;

  const single = useMemo(() => {
    if (mode !== "single" || blocking || !f1.fn) return null;
    const [x0, y0] = [nums[0]!, nums[1]!];
    const f = (x: number, y: number) => f1.fn!(x, y);
    const rows = odeSolve(f, x0, y0, h!, steps, method);
    const exact = hasExact ? (x: number) => ex1.fn!(x) : null;
    const last = rows.length ? rows[rows.length - 1] : null;
    const xEnd = x0 + steps * h!;
    const yEnd = last ? last.yNext : y0;
    // Step-size study and method comparison.
    const ref = exact ? exact(xEnd) : (() => {
      const r = odeSolve(f, x0, y0, h! / 16, steps * 16, "rk4");
      return r.length ? r[r.length - 1].yNext : y0;
    })();
    const halving = [1, 2, 4, 8].map((k) => {
      const r = odeSolve(f, x0, y0, h! / k, steps * k, method);
      const v = r.length ? r[r.length - 1].yNext : y0;
      return { h: h! / k, v, err: Math.abs(v - ref) };
    });
    const compare = METHODS.map((m) => {
      const r = odeSolve(f, x0, y0, h!, steps, m);
      const v = r.length ? r[r.length - 1].yNext : y0;
      return { m, v, err: Math.abs(v - ref), pts: [[x0, y0] as [number, number], ...r.map((row) => [row.x + h!, row.yNext] as [number, number])] };
    });
    return { rows, x0, y0, xEnd, yEnd, exact, ref, halving, compare };
  }, [mode, blocking, f1.fn, nums[0], nums[1], h, steps, method, hasExact, ex1.fn]); // eslint-disable-line react-hooks/exhaustive-deps

  const sys = useMemo(() => {
    if (mode !== "system" || blocking || !sf.fn || !sg.fn) return null;
    const rows = odeSystem((tt, x, y) => sf.fn!(tt, x, y), (tt, x, y) => sg.fn!(tt, x, y), nums[0]!, nums[1]!, nums[2]!, h!, steps, method);
    return { rows };
  }, [mode, blocking, sf.fn, sg.fn, nums[0], nums[1], nums[2], h, steps, method]); // eslint-disable-line react-hooks/exhaustive-deps

  const F = (v: number) => fmtFixed(v, dec);
  const kHead = method === "euler" ? ["k₁ = f(xₙ, yₙ)"] : method === "rk4" ? ["k₁", "k₂", "k₃", "k₄"] : ["k₁", "k₂"];
  const singleTable = single
    ? {
        head: ["n", "xₙ", "yₙ", ...kHead, "yₙ₊₁", ...(single.exact ? [t.exactCol, t.errCol] : [])],
        rows: single.rows.slice(0, 1000).map((r) => {
          const ex = single.exact ? single.exact(r.x + h!) : NaN;
          return [String(r.n), F(r.x), F(r.y), ...r.k.map(F), F(r.yNext), ...(single.exact ? [F(ex), fmtNum(Math.abs(r.yNext - ex), 3)] : [])];
        }),
      }
    : null;
  const sysTable = sys ? { head: ["n", "t", "x", "y"], rows: sys.rows.slice(0, 1000).map((r) => [String(r.n), F(r.t), F(r.x), F(r.y)]) } : null;
  const table = singleTable ?? sysTable;
  const tableText = table ? [table.head.join("\t"), ...table.rows.map((r) => r.join("\t"))].join("\n") : "";

  const singlePlot = useMemo(() => {
    if (!single || !f1.fn) return null;
    const pts = single.compare.find((cmp) => cmp.m === method)!.pts;
    const xd = extentOf([single.x0, single.xEnd]);
    const exactPts: [number, number][] = single.exact ? Array.from({ length: 201 }, (_, i) => {
      const x = single.x0 + ((single.xEnd - single.x0) * i) / 200;
      return [x, single.exact!(x)];
    }) : [];
    const yd = extentOf([...pts.map((p) => p[1]), ...exactPts.map((p) => p[1])]);
    const series: Series[] = [{ points: pts, label: t[`m_${method}`], color: MCOL[method] }];
    if (exactPts.length) series.push({ points: exactPts, label: t.exactCol, color: "var(--color-text-secondary)", dashed: true });
    const markers = pts.length <= 60 ? pts.map(([x, y]) => ({ x, y, color: MCOL[method] })) : [];
    const fn = f1.fn;
    return { series, markers, xd, yd, overlay: (s: Scales) => field(s, xd, yd, (x, y) => [1, fn(x, y)]) };
  }, [single, f1.fn, method, t]);

  const sysPlots = useMemo(() => {
    if (!sys || !sf.fn || !sg.fn) return null;
    const r = sys.rows;
    const time: Series[] = [
      { points: r.map((p) => [p.t, p.x]), label: "x(t)" },
      { points: r.map((p) => [p.t, p.y]), label: "y(t)", color: "#0ea5e9" },
    ];
    const xd = extentOf(r.map((p) => p.x)), yd = extentOf(r.map((p) => p.y));
    const t0 = r[0].t;
    const f = sf.fn, g = sg.fn;
    return {
      time,
      phase: [{ points: r.map((p) => [p.x, p.y] as [number, number]), label: t.trajectory }],
      xd,
      yd,
      start: { x: r[0].x, y: r[0].y, label: t.start },
      overlay: (s: Scales) => field(s, xd, yd, (x, y) => [f(t0, x, y), g(t0, x, y)]),
    };
  }, [sys, sf.fn, sg.fn, t]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "single", label: t.single },
            { value: "system", label: t.system },
          ]}
        />
        <Segmented label={t.method} showLabel value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: t[`m_${m}`] }))} />
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {mode === "single" ? (
        <Panel className="space-y-4">
          <ExprField label={t.eq} prefix="dy/dx =" value={fS} onChange={setF} error={f1.error} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <ExprField label="x₀" value={x0S} onChange={setX0} />
            <ExprField label="y₀ = y(x₀)" value={y0S} onChange={setY0} />
            <ExprField label={t.h} value={hS} onChange={setH} />
            <ExprField label={t.xEnd} value={endS} onChange={setEnd} />
          </div>
          <ExprField label={t.exactOpt} prefix="y(x) =" value={exactS} onChange={setExact} placeholder={t.exactPh} error={exactS.trim() ? ex1.error : null} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{t.examples}</span>
            {EX1.map((e) => (
              <Button
                key={e.f}
                size="sm"
                variant="secondary"
                onClick={() => {
                  setF(e.f);
                  setX0(e.x0);
                  setY0(e.y0);
                  setH(e.h);
                  setEnd(e.end);
                  setExact(e.exact);
                }}
              >
                <span dir="ltr" className="font-mono">
                  y&apos; = {e.f}
                </span>
              </Button>
            ))}
          </div>
        </Panel>
      ) : (
        <Panel className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <ExprField label={t.eqX} prefix="dx/dt =" value={fx} onChange={setFx} error={sf.error} />
            <ExprField label={t.eqY} prefix="dy/dt =" value={gy} onChange={setGy} error={sg.error} />
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <ExprField label="t₀" value={t0S} onChange={setT0} />
            <ExprField label="x(t₀)" value={sx0} onChange={setSx0} />
            <ExprField label="y(t₀)" value={sy0} onChange={setSy0} />
            <ExprField label={t.h} value={sh} onChange={setSh} />
            <ExprField label={t.tEnd} value={send} onChange={setSend} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{t.examples}</span>
            {EX2.map((e) => (
              <Button
                key={e.key}
                size="sm"
                variant="secondary"
                onClick={() => {
                  setFx(e.f);
                  setGy(e.g);
                  setT0(e.t0);
                  setSx0(e.x0);
                  setSy0(e.y0);
                  setSh(e.h);
                  setSend(e.end);
                }}
              >
                {t[`eg_${e.key}`]}
              </Button>
            ))}
          </div>
        </Panel>
      )}

      {stepErr && (
        <Panel>
          {blocking ? <ErrorText msg={stepErr} /> : <p className="text-sm text-semantic-warning">{stepErr}</p>}
        </Panel>
      )}

      {single && (
        <>
          <Stats>
            <Stat live label={fmt(t.yAt, { x: fmtNum(single.xEnd, dec) })} value={<span dir="ltr">{fmtNum(single.yEnd, dec)}</span>} hint={t[`m_${method}`]} />
            <Stat label={single.exact ? t.exactCol : t.refCol} value={<span dir="ltr">{fmtNum(single.ref, dec)}</span>} hint={single.exact ? undefined : t.refHint} />
            <Stat label={t.globalErr} value={<span dir="ltr">{fmtNum(Math.abs(single.yEnd - single.ref), 3)}</span>} />
            <Stat label={t.stepsCount} value={String(steps)} />
          </Stats>
          {singlePlot && (
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.solutionPlot}</h2>
              <Plot series={singlePlot.series} markers={singlePlot.markers} xDomain={singlePlot.xd} yDomain={singlePlot.yd} overlay={singlePlot.overlay} xLabel="x" yLabel="y" exportName="ode-solution" />
            </Panel>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.halving}</h2>
              <DataTable
                head={["h", fmt(t.yAt, { x: fmtNum(single.xEnd, 4) }), t.globalErr, t.ratio]}
                rows={single.halving.map((r, i) => [fmtNum(r.h, 6), fmtNum(r.v, dec), fmtNum(r.err, 3), i && r.err > 0 ? fmtNum(single.halving[i - 1].err / r.err, 3) : "-"])}
              />
              <p className="text-xs text-text-tertiary">{t.ratioHint}</p>
            </Panel>
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{fmt(t.compare, { h: fmtNum(h!, 6) })}</h2>
              <DataTable head={[t.method, fmt(t.yAt, { x: fmtNum(single.xEnd, 4) }), t.globalErr]} rows={single.compare.map((r) => [t[`m_${r.m}`], fmtNum(r.v, dec), fmtNum(r.err, 3)])} highlight={(i) => single.compare[i].m === method} />
              <Plot series={single.compare.map((r) => ({ points: r.pts, label: t[`m_${r.m}`], color: MCOL[r.m] }))} height={240} xLabel="x" yLabel="y" />
            </Panel>
          </div>
        </>
      )}

      {sysPlots && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel className="space-y-3">
            <h2 className="text-sm font-medium text-text-primary">{t.timePlot}</h2>
            <Plot series={sysPlots.time} xLabel="t" exportName="ode-system-time" />
          </Panel>
          <Panel className="space-y-3">
            <h2 className="text-sm font-medium text-text-primary">{t.phase}</h2>
            <Plot series={sysPlots.phase} xDomain={sysPlots.xd} yDomain={sysPlots.yd} markers={[sysPlots.start]} overlay={sysPlots.overlay} xLabel="x" yLabel="y" legend={false} exportName="phase-portrait" />
            <p className="text-xs text-text-tertiary">{t.phaseHint}</p>
          </Panel>
        </div>
      )}

      {table && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.stepTable}</h2>
            <CopyButton text={tableText} c={c} />
          </div>
          <p className="text-sm text-text-secondary">{t[`how_${method}`]}</p>
          <DataTable head={table.head} rows={table.rows} />
          {(single?.rows.length ?? sys?.rows.length ?? 0) > 1000 && <p className="text-xs text-text-tertiary">{t.truncated}</p>}
        </Panel>
      )}
    </div>
  );
}
