"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Textarea } from "@/components/ui/Textarea";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, sample } from "./eng-plot";
import { fmtNum } from "./_eng-math/field";
import { lstsq, polyEval, polyStr } from "./_eng-math/numerics";
import { DataTable, DecimalsField, ExprField, MatrixView, StepBlock, evalConst, parsePairs } from "./_eng-math/ui";

type Model = "linear" | "poly" | "exp" | "power" | "log";
const MODELS: Model[] = ["linear", "poly", "exp", "power", "log"];
const EXAMPLES = [
  { key: "lin", pts: "1, 2.1\n2, 3.9\n3, 6.2\n4, 7.8\n5, 10.1\n6, 12.2" },
  { key: "quad", pts: "0, 1.2\n1, 0.4\n2, 1.1\n3, 3.8\n4, 9.1\n5, 15.9\n6, 25.3" },
  { key: "decay", pts: "0, 100\n1, 61\n2, 37\n3, 22.5\n4, 13.4\n5, 8.3" },
  { key: "pow", pts: "1, 3\n2, 12.5\n3, 27\n4, 49\n5, 74\n6, 108" },
];

type Fit = { model: Model; coef: number[]; f: (x: number) => number; eq: string; r2: number; adj: number; rmse: number; sse: number; k: number };

function fitModel(model: Model, xs: number[], ys: number[], deg: number, d: number): Fit | { error: string } {
  const n = xs.length;
  let coef: number[] | null = null;
  let f: (x: number) => number;
  let eq: string;
  let k: number;
  if (model === "linear" || model === "poly") {
    const p = model === "linear" ? 1 : deg;
    if (n <= p) return { error: "e_fewPoly" };
    coef = lstsq(xs.map((x) => Array.from({ length: p + 1 }, (_, j) => x ** j)), ys);
    if (!coef) return { error: "e_singular" };
    const cc = coef;
    f = (x) => polyEval(cc, x);
    eq = `y = ${polyStr(cc, d)}`;
    k = p + 1;
  } else {
    if (n < 3) return { error: "e_few" };
    if ((model === "exp" || model === "power") && ys.some((y) => y <= 0)) return { error: "e_posY" };
    if ((model === "power" || model === "log") && xs.some((x) => x <= 0)) return { error: "e_posX" };
    const X = model === "exp" ? xs : xs.map(Math.log);
    const Y = model === "log" ? ys : ys.map(Math.log);
    const lin = lstsq(X.map((x) => [1, x]), Y);
    if (!lin) return { error: "e_singular" };
    const [A, Bc] = lin;
    if (model === "exp") {
      coef = [Math.exp(A), Bc];
      f = (x) => coef![0] * Math.exp(coef![1] * x);
      eq = `y = ${fmtNum(coef[0], d)}·e^(${fmtNum(coef[1], d)}x)`;
    } else if (model === "power") {
      coef = [Math.exp(A), Bc];
      f = (x) => coef![0] * x ** coef![1];
      eq = `y = ${fmtNum(coef[0], d)}·x^${fmtNum(coef[1], d)}`;
    } else {
      coef = [A, Bc];
      f = (x) => coef![0] + coef![1] * Math.log(x);
      eq = `y = ${fmtNum(A, d)} ${Bc < 0 ? "-" : "+"} ${fmtNum(Math.abs(Bc), d)}·ln(x)`;
    }
    k = 2;
  }
  const mean = ys.reduce((s, v) => s + v, 0) / n;
  const sse = ys.reduce((s, y, i) => s + (y - f(xs[i])) ** 2, 0);
  const sst = ys.reduce((s, y) => s + (y - mean) ** 2, 0);
  const r2 = sst > 0 ? 1 - sse / sst : 1;
  const adj = n - k > 0 ? 1 - ((1 - r2) * (n - 1)) / (n - k) : NaN;
  return { model, coef: coef!, f, eq, r2, adj, rmse: Math.sqrt(sse / n), sse, k };
}

export default function CurveFitting({ t, c }: ToolProps) {
  const [text, setText] = useState(EXAMPLES[0].pts);
  const [model, setModel] = useState<Model>("linear");
  const [deg, setDeg] = useState<number | null>(2);
  const [predS, setPred] = useState("7");
  const [dec, setDec] = useState(5);
  const data = useMemo(() => parsePairs(text), [text]);
  const D = deg ?? 2;

  const fit = useMemo(() => fitModel(model, data.xs, data.ys, D, dec), [model, data, D, dec]);
  const all = useMemo(() => MODELS.map((m) => fitModel(m, data.xs, data.ys, D, dec)), [data, D, dec]);
  const ok = !("error" in fit);
  const F = fit as Fit;
  const N = (v: number) => fmtNum(v, dec);
  const pred = evalConst(predS);

  const steps = useMemo(() => {
    if (!ok) return null;
    const xs = data.xs, ys = data.ys, n = xs.length;
    if (model === "linear" || model === "exp" || model === "power" || model === "log") {
      const X = model === "linear" || model === "exp" ? xs : xs.map(Math.log);
      const Y = model === "linear" || model === "log" ? ys : ys.map(Math.log);
      const sx = X.reduce((s, v) => s + v, 0), sy = Y.reduce((s, v) => s + v, 0);
      const sxx = X.reduce((s, v) => s + v * v, 0), sxy = X.reduce((s, v, i) => s + v * Y[i], 0);
      const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
      const a = sy / n - (b * sx) / n;
      return { kind: "lin" as const, X, Y, sx, sy, sxx, sxy, a, b, n };
    }
    const p = D;
    const V = xs.map((x) => Array.from({ length: p + 1 }, (_, j) => x ** j));
    const XtX = Array.from({ length: p + 1 }, (_, i) => Array.from({ length: p + 1 }, (_, j) => V.reduce((s, r) => s + r[i] * r[j], 0)));
    const Xty = Array.from({ length: p + 1 }, (_, i) => V.reduce((s, r, k) => s + r[i] * ys[k], 0));
    return { kind: "poly" as const, XtX, Xty };
  }, [ok, data, model, D]);

  const plots = useMemo(() => {
    if (!ok) return null;
    const lo = Math.min(...data.xs), hi = Math.max(...data.xs), pad = (hi - lo) * 0.08 || 1;
    const a = model === "power" || model === "log" ? Math.max(lo - pad, lo / 2) : lo - pad;
    return {
      fit: [{ points: sample(F.f, a, hi + pad, 300), label: t[`m_${model}`] }, { points: data.xs.map((x, i) => [x, data.ys[i]] as [number, number]), dots: true, color: "#0ea5e9", label: t.data }],
      resid: [{ points: data.xs.map((x, i) => [x, data.ys[i] - F.f(x)] as [number, number]), dots: true, color: "#ef4444" }],
    };
  }, [ok, data, F, model, t]);

  const resRows = ok ? data.xs.map((x, i) => [N(x), N(data.ys[i]), N(F.f(x)), N(data.ys[i] - F.f(x))]) : [];
  const copyText = ok ? [F.eq, `R² = ${fmtNum(F.r2, 6)}`, `RMSE = ${fmtNum(F.rmse, 6)}`, "", "x\ty\tŷ\tresidual", ...resRows.map((r) => r.join("\t"))].join("\n") : "";
  const modelLabel = (m: Model) => (m === "poly" ? fmt(t.m_polyN, { n: D }) : t[`m_${m}`]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <Textarea label={t.points} value={text} onChange={(e) => setText(e.target.value)} rows={8} dir="ltr" className="font-mono text-sm" spellCheck={false} />
          <p className="text-xs text-text-tertiary">{t.pointsHint}</p>
          {data.bad.length > 0 && <ErrorText msg={fmt(t.e_lines, { l: data.bad.join(", ") })} />}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{t.examples}</span>
            {EXAMPLES.map((e) => (
              <Button key={e.key} size="sm" variant="secondary" onClick={() => setText(e.pts)}>
                {t[`eg_${e.key}`]}
              </Button>
            ))}
          </div>
        </Panel>
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.compareTitle}</h2>
          <DataTable
            head={[t.model, t.equation, "R²"]}
            rows={all.map((r, i) => ("error" in r ? [modelLabel(MODELS[i]), t[r.error], "-"] : [modelLabel(r.model), r.eq, fmtNum(r.r2, 5)]))}
            highlight={(i) => MODELS[i] === model}
          />
          <p className="text-xs text-text-tertiary">{t.compareHint}</p>
        </Panel>
      </div>

      <Controls>
        <Segmented label={t.model} showLabel value={model} onChange={setModel} options={MODELS.map((m) => ({ value: m, label: t[`m_${m}`] }))} />
        {model === "poly" && (
          <div className="w-32">
            <NumberField label={t.degree} value={deg} min={2} max={8} onChange={setDeg} />
          </div>
        )}
        <ExprField className="w-32" label={t.predictAt} value={predS} onChange={setPred} />
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {!ok ? (
        <Panel>
          <ErrorText msg={t[(fit as { error: string }).error]} />
        </Panel>
      ) : (
        <>
          <Panel className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-text-primary">{t.bestFit}</h2>
              <CopyButton text={copyText} c={c} />
            </div>
            <p className="font-mono text-base text-text-primary [overflow-wrap:anywhere]" dir="ltr" aria-live="polite">
              {F.eq}
            </p>
          </Panel>
          <Stats>
            <Stat label="R²" value={<span dir="ltr">{fmtNum(F.r2, 6)}</span>} />
            <Stat label={t.adjR2} value={<span dir="ltr">{fmtNum(F.adj, 6)}</span>} />
            <Stat label="RMSE" value={<span dir="ltr">{N(F.rmse)}</span>} />
            <Stat label="SSE" value={<span dir="ltr">{N(F.sse)}</span>} />
            {pred !== null && <Stat label={fmt(t.yHat, { x: N(pred) })} value={<span dir="ltr">{N(F.f(pred))}</span>} />}
          </Stats>
          {plots && (
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel className="space-y-3">
                <h2 className="text-sm font-medium text-text-primary">{t.fitPlot}</h2>
                <Plot series={plots.fit} xLabel="x" yLabel="y" exportName="curve-fit" />
              </Panel>
              <Panel className="space-y-3">
                <h2 className="text-sm font-medium text-text-primary">{t.residPlot}</h2>
                <Plot series={plots.resid} hLines={[{ value: 0, dashed: false }]} xLabel="x" yLabel={t.residual} legend={false} exportName="residuals" />
                <p className="text-xs text-text-tertiary">{t.residHint}</p>
              </Panel>
            </div>
          )}
          {steps && (
            <Panel className="space-y-4">
              <h2 className="text-sm font-medium text-text-primary">{t.steps}</h2>
              {steps.kind === "lin" && (
                <>
                  {model !== "linear" && <StepBlock title={t[`s_tr_${model}`]} />}
                  <StepBlock title={t.s_sums}>
                    <DataTable
                      head={["X", "Y", "X²", "XY"]}
                      rows={[...steps.X.map((x, i) => [N(x), N(steps.Y[i]), N(x * x), N(x * steps.Y[i])]), [`Σ = ${N(steps.sx)}`, `Σ = ${N(steps.sy)}`, `Σ = ${N(steps.sxx)}`, `Σ = ${N(steps.sxy)}`]]}
                      highlight={(i) => i === steps.X.length}
                    />
                  </StepBlock>
                  <StepBlock title={t.s_slope}>
                    <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                      B = (nΣXY - ΣXΣY)/(nΣX² - (ΣX)²) = ({steps.n}·{N(steps.sxy)} - {N(steps.sx)}·{N(steps.sy)})/({steps.n}·{N(steps.sxx)} - {N(steps.sx)}²) = {N(steps.b)}
                    </p>
                    <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                      A = ΣY/n - B·ΣX/n = {N(steps.sy / steps.n)} - ({N(steps.b)})({N(steps.sx / steps.n)}) = {N(steps.a)}
                    </p>
                  </StepBlock>
                  {model !== "linear" && (
                    <StepBlock title={t.s_back}>
                      <p className="font-mono text-[13px] text-text-secondary" dir="ltr">
                        {model === "log" ? `a = A = ${N(steps.a)}, b = B = ${N(steps.b)}` : `a = e^A = e^${N(steps.a)} = ${N(Math.exp(steps.a))}, b = B = ${N(steps.b)}`}
                      </p>
                    </StepBlock>
                  )}
                </>
              )}
              {steps.kind === "poly" && (
                <>
                  <StepBlock title={t.s_normal} note={t.n_normal}>
                    <MatrixView m={steps.XtX.map((r, i) => [...r.map(N), N(steps.Xty[i])])} aug={steps.XtX.length} />
                  </StepBlock>
                  <StepBlock title={t.s_coef}>
                    {F.coef.map((cf, i) => (
                      <p key={i} className="font-mono text-[13px] text-text-secondary" dir="ltr">
                        c{i} = {N(cf)}
                      </p>
                    ))}
                  </StepBlock>
                </>
              )}
              <StepBlock title={t.s_r2}>
                <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                  R² = 1 - SSE/SST = 1 - {N(F.sse)}/{N(F.r2 < 1 ? F.sse / (1 - F.r2) : 0)} = {fmtNum(F.r2, 6)}
                </p>
              </StepBlock>
            </Panel>
          )}
          <Panel className="space-y-3">
            <h2 className="text-sm font-medium text-text-primary">{t.residTable}</h2>
            <DataTable head={["x", "y", "ŷ", t.residual]} rows={resRows} />
          </Panel>
        </>
      )}
    </div>
  );
}
