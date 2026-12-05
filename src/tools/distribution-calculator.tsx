"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Scales, type Series, sample } from "./eng-plot";
import { fmtNum } from "./_eng-math/field";
import * as st from "./_eng-math/stats";
import { DataTable, DecimalsField, ExprField, StepBlock, evalConst } from "./_eng-math/ui";

type Dist = "normal" | "t" | "chi2" | "f" | "binom" | "pois";
type Mode = "left" | "right" | "between" | "outside" | "equal" | "lt" | "gt" | "invLeft" | "invRight" | "invCentral";
const DISCRETE: Dist[] = ["binom", "pois"];
const PARAMS: Record<Dist, { key: string; label: string; def: string }[]> = {
  normal: [{ key: "mu", label: "μ", def: "0" }, { key: "sigma", label: "σ", def: "1" }],
  t: [{ key: "df", label: "ν", def: "10" }],
  chi2: [{ key: "df", label: "k", def: "5" }],
  f: [{ key: "d1", label: "d₁", def: "5" }, { key: "d2", label: "d₂", def: "10" }],
  binom: [{ key: "n", label: "n", def: "20" }, { key: "p", label: "p", def: "0.3" }],
  pois: [{ key: "lambda", label: "λ", def: "4" }],
};
const DEFAULT_X: Record<Dist, [string, string]> = { normal: ["1.96", "-1.96"], t: ["2.228", "-2.228"], chi2: ["11.07", "2"], f: ["3.33", "0.5"], binom: ["8", "4"], pois: ["6", "2"] };

type Model = { pdf: (x: number) => number; cdf: (x: number) => number; sf: (x: number) => number; inv: (p: number) => number; mean: number; variance: number; range: [number, number]; symmetric: boolean; discrete: boolean };

function model(d: Dist, p: Record<string, number>): Model | string {
  switch (d) {
    case "normal": {
      const { mu, sigma } = p;
      if (!(sigma > 0)) return "e_sigma";
      return { pdf: (x) => st.normPdf((x - mu) / sigma) / sigma, cdf: (x) => st.normCdf((x - mu) / sigma), sf: (x) => st.normCdf((mu - x) / sigma), inv: (q) => mu + sigma * st.normInv(q), mean: mu, variance: sigma * sigma, range: [mu - 4 * sigma, mu + 4 * sigma], symmetric: true, discrete: false };
    }
    case "t": {
      const v = p.df;
      if (!(v > 0)) return "e_df";
      const r = Math.max(4, Math.min(st.tInv(0.995, v), 30));
      return { pdf: (x) => st.tPdf(x, v), cdf: (x) => st.tCdf(x, v), sf: (x) => st.tCdf(-x, v), inv: (q) => st.tInv(q, v), mean: v > 1 ? 0 : NaN, variance: v > 2 ? v / (v - 2) : v > 1 ? Infinity : NaN, range: [-r, r], symmetric: true, discrete: false };
    }
    case "chi2": {
      const k = p.df;
      if (!(k > 0)) return "e_df";
      return { pdf: (x) => st.chi2Pdf(x, k), cdf: (x) => st.chi2Cdf(x, k), sf: (x) => st.chi2Sf(x, k), inv: (q) => st.chi2Inv(q, k), mean: k, variance: 2 * k, range: [0, st.chi2Inv(0.999, k)], symmetric: false, discrete: false };
    }
    case "f": {
      const { d1, d2 } = p;
      if (!(d1 > 0) || !(d2 > 0)) return "e_df";
      return {
        pdf: (x) => st.fPdf(x, d1, d2),
        cdf: (x) => st.fCdf(x, d1, d2),
        sf: (x) => st.fSf(x, d1, d2),
        inv: (q) => st.fInv(q, d1, d2),
        mean: d2 > 2 ? d2 / (d2 - 2) : NaN,
        variance: d2 > 4 ? (2 * d2 * d2 * (d1 + d2 - 2)) / (d1 * (d2 - 2) ** 2 * (d2 - 4)) : NaN,
        range: [0, Math.min(st.fInv(0.995, d1, d2), 50)],
        symmetric: false,
        discrete: false,
      };
    }
    case "binom": {
      const { n, p: pr } = p;
      if (!(n >= 0) || !Number.isInteger(n) || n > 1e7) return "e_n";
      if (!(pr >= 0 && pr <= 1)) return "e_p";
      const m = n * pr, sd = Math.sqrt(n * pr * (1 - pr));
      return {
        pdf: (k) => st.binomPmf(k, n, pr),
        cdf: (k) => st.binomCdf(k, n, pr),
        sf: (k) => 1 - st.binomCdf(k - 1, n, pr),
        inv: (q) => discreteInv((k) => st.binomCdf(k, n, pr), q, n),
        mean: m,
        variance: sd * sd,
        range: [Math.max(0, Math.floor(m - 5 * sd - 1)), Math.min(n, Math.ceil(m + 5 * sd + 1))],
        symmetric: false,
        discrete: true,
      };
    }
    case "pois": {
      const l = p.lambda;
      if (!(l > 0)) return "e_lambda";
      return {
        pdf: (k) => st.poisPmf(k, l),
        cdf: (k) => st.poisCdf(k, l),
        sf: (k) => (k <= 0 ? 1 : 1 - st.poisCdf(k - 1, l)),
        inv: (q) => discreteInv((k) => st.poisCdf(k, l), q, Math.ceil(l + 40 * Math.sqrt(l) + 50)),
        mean: l,
        variance: l,
        range: [Math.max(0, Math.floor(l - 5 * Math.sqrt(l) - 1)), Math.ceil(l + 5 * Math.sqrt(l) + 3)],
        symmetric: false,
        discrete: true,
      };
    }
  }
}
function discreteInv(cdf: (k: number) => number, q: number, hi: number) {
  let lo = 0;
  while (lo < hi) {
    const m = Math.floor((lo + hi) / 2);
    if (cdf(m) >= q) hi = m;
    else lo = m + 1;
  }
  return lo;
}

export default function DistributionCalculator({ t, c }: ToolProps) {
  const [dist, setDist] = useState<Dist>("normal");
  const [params, setParams] = useState<Record<string, string>>({ mu: "0", sigma: "1" });
  const [mode, setMode] = useState<Mode>("left");
  const [xS, setX] = useState("1.96");
  const [aS, setA] = useState("-1.96");
  const [pS, setP] = useState("0.95");
  const [dec, setDec] = useState(6);

  const discrete = DISCRETE.includes(dist);
  const changeDist = (d: Dist) => {
    setDist(d);
    setParams(Object.fromEntries(PARAMS[d].map((p) => [p.key, p.def])));
    setX(DEFAULT_X[d][0]);
    setA(DEFAULT_X[d][1]);
    if (DISCRETE.includes(d) && mode === "invCentral") setMode("invLeft");
    if (!DISCRETE.includes(d) && (mode === "equal" || mode === "lt" || mode === "gt")) setMode("left");
  };

  const pv = Object.fromEntries(PARAMS[dist].map((p) => [p.key, evalConst(params[p.key] ?? p.def) ?? NaN]));
  const pvKey = JSON.stringify(pv);
  const m = useMemo(() => {
    const parsed = JSON.parse(pvKey) as Record<string, number | null>;
    return Object.values(parsed).some((v) => v === null) ? "e_num" : model(dist, parsed as Record<string, number>);
  }, [dist, pvKey]);
  const x = evalConst(xS), a = evalConst(aS), p = evalConst(pS);

  const res = useMemo(() => {
    if (typeof m === "string") return { error: t[m] };
    const inv = mode.startsWith("inv");
    if (inv && (p === null || p <= 0 || p >= 1)) return { error: t.e_prob };
    if (!inv && x === null) return { error: t.e_num };
    if ((mode === "between" || mode === "outside") && a === null) return { error: t.e_num };
    const lo = Math.min(a ?? 0, x ?? 0), hi = Math.max(a ?? 0, x ?? 0);
    const X = discrete && x !== null ? Math.floor(x) : (x ?? 0);
    let prob = NaN, region: [number, number][] = [], qx: number[] = [], label = "";
    const L = m.range[0] - (m.range[1] - m.range[0]), H = m.range[1] + (m.range[1] - m.range[0]);
    switch (mode) {
      case "left":
        prob = m.cdf(X);
        region = [[L, X]];
        label = `P(X ≤ ${fmtNum(X, dec)})`;
        break;
      case "lt":
        prob = m.cdf(X - 1);
        region = [[L, X - 1]];
        label = `P(X < ${X})`;
        break;
      case "right":
        prob = m.sf(X);
        region = [[X, H]];
        label = `P(X ≥ ${fmtNum(X, dec)})`;
        break;
      case "gt":
        prob = m.sf(X + 1);
        region = [[X + 1, H]];
        label = `P(X > ${X})`;
        break;
      case "equal":
        prob = m.pdf(X);
        region = [[X, X]];
        label = `P(X = ${X})`;
        break;
      case "between": {
        const l = discrete ? Math.ceil(lo) : lo, h = discrete ? Math.floor(hi) : hi;
        prob = Math.max(0, m.cdf(h) - (discrete ? m.cdf(l - 1) : m.cdf(l)));
        region = [[l, h]];
        label = `P(${fmtNum(l, dec)} ≤ X ≤ ${fmtNum(h, dec)})`;
        break;
      }
      case "outside": {
        const l = discrete ? Math.ceil(lo) : lo, h = discrete ? Math.floor(hi) : hi;
        prob = (discrete ? m.cdf(l - 1) : m.cdf(l)) + (discrete ? m.sf(h + 1) : m.sf(h));
        region = discrete ? [[L, l - 1], [h + 1, H]] : [[L, l], [h, H]];
        label = discrete ? `P(X < ${l} or X > ${h})` : `P(X ≤ ${fmtNum(l, dec)} or X ≥ ${fmtNum(h, dec)})`;
        break;
      }
      case "invLeft": {
        const q = m.inv(p!);
        qx = [q];
        prob = m.cdf(q);
        region = [[L, q]];
        label = discrete ? fmt(t.invDisc, { p: fmtNum(p!, dec) }) : `P(X ≤ x) = ${fmtNum(p!, dec)}`;
        break;
      }
      case "invRight": {
        const q = discrete ? m.inv(1 - p!) + 1 : m.inv(1 - p!);
        qx = [q];
        prob = m.sf(q);
        region = [[q, H]];
        label = discrete ? fmt(t.invDiscRight, { p: fmtNum(p!, dec) }) : `P(X ≥ x) = ${fmtNum(p!, dec)}`;
        break;
      }
      case "invCentral": {
        const ql = m.inv((1 - p!) / 2), qh = m.inv((1 + p!) / 2);
        qx = [ql, qh];
        prob = m.cdf(qh) - m.cdf(ql);
        region = [[ql, qh]];
        label = fmt(t.invCentralLabel, { p: fmtNum(p!, dec) });
        break;
      }
    }
    return { prob, region, qx, label, inv };
  }, [m, mode, x, a, p, discrete, dec, t]);

  const r = res as { error?: string; prob: number; region: [number, number][]; qx: number[]; label: string; inv: boolean };
  const M = typeof m === "string" ? null : m;

  const plot = useMemo(() => {
    if (!M || r.error) return null;
    let [lo, hi] = M.range;
    for (const v of [...r.qx, ...(r.inv ? [] : [x ?? lo, ...(mode === "between" || mode === "outside" ? [a ?? lo] : [])])]) {
      if (Number.isFinite(v)) {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
    }
    if (M.discrete) {
      lo = Math.floor(lo);
      hi = Math.ceil(hi);
      const ks = Array.from({ length: Math.min(hi - lo + 1, 400) }, (_, i) => lo + i);
      const ymax = Math.max(...ks.map((k) => M.pdf(k))) * 1.12 || 1;
      const inR = (k: number) => r.region.some(([s, e]) => k >= s - 1e-9 && k <= e + 1e-9);
      return {
        series: [] as Series[],
        xd: [lo - 0.8, hi + 0.8] as [number, number],
        yd: [0, ymax] as [number, number],
        overlay: (s: Scales) =>
          ks.map((k) => {
            const w = Math.max(1, (s.x(k + 0.4) - s.x(k - 0.4)) * 0.9);
            const y0 = s.y(0), y1 = s.y(M.pdf(k));
            return <rect key={k} x={s.x(k) - w / 2} y={y1} width={w} height={Math.max(0, y0 - y1)} fill={inR(k) ? "var(--color-brand-primary)" : "var(--color-border)"} opacity={inR(k) ? 0.85 : 1} />;
          }),
      };
    }
    const pad = (hi - lo) * 0.04;
    const series: Series[] = [{ points: sample(M.pdf, lo - pad, hi + pad, 500), color: "var(--color-text-secondary)", width: 1.6 }];
    r.region.forEach(([s, e]) => {
      const s2 = Math.max(s, lo - pad), e2 = Math.min(e, hi + pad);
      if (e2 > s2) series.push({ points: sample(M.pdf, s2, e2, 200), area: true, color: "var(--color-brand-primary)", width: 1.6 });
    });
    const ys = series[0].points.map((q) => q[1]).filter(Number.isFinite);
    const top = Math.min(Math.max(...ys), (ys.sort((u, v) => u - v)[Math.floor(ys.length * 0.97)] ?? 1) * 1.6) * 1.1;
    return { series, xd: [lo - pad, hi + pad] as [number, number], yd: [0, top || 1] as [number, number], overlay: undefined };
  }, [M, r, x, a, mode]);

  const steps = useMemo(() => {
    if (!M || r.error) return null;
    const out: { title: string; lines?: string[]; table?: string[][] }[] = [];
    const D = (v: number) => fmtNum(v, dec);
    if (dist === "normal" && !r.inv && x !== null) {
      const z = (v: number) => (v - pv.mu) / pv.sigma;
      out.push({ title: t.s_z, lines: [`z = (x - μ)/σ = (${D(x)} - ${D(pv.mu)})/${D(pv.sigma)} = ${D(z(x))}`, ...(mode === "between" || mode === "outside" ? [`z = (${D(a ?? 0)} - ${D(pv.mu)})/${D(pv.sigma)} = ${D(z(a ?? 0))}`] : []), `Φ(${D(z(x))}) = ${D(st.normCdf(z(x)))}`] });
    }
    if (dist === "normal" && r.inv) out.push({ title: t.s_zinv, lines: r.qx.map((q) => `x = μ + zσ = ${D(pv.mu)} + (${D((q - pv.mu) / pv.sigma)})(${D(pv.sigma)}) = ${D(q)}`) });
    if (M.discrete && !r.inv) {
      const ks: number[] = [];
      for (const [s, e] of r.region) for (let k = Math.max(Math.ceil(s), 0); k <= Math.min(Math.floor(e), dist === "binom" ? pv.n : 1e9) && ks.length < 61; k++) ks.push(k);
      if (ks.length && ks.length <= 60) {
        const formula = dist === "binom" ? "P(X = k) = C(n, k)·pᵏ·(1 - p)ⁿ⁻ᵏ" : "P(X = k) = e^(-λ)·λᵏ/k!";
        out.push({ title: formula, table: ks.map((k) => [String(k), D(M.pdf(k))]) });
        out.push({ title: t.s_sum, lines: [`${r.label} = ${D(r.prob)}`] });
      } else out.push({ title: t.s_complement, lines: [`${r.label} = ${D(r.prob)}`] });
    }
    return out;
  }, [M, r, dist, pv.mu, pv.sigma, pv.n, x, a, mode, dec, t]);

  const modes: Mode[] = discrete ? ["left", "lt", "right", "gt", "equal", "between", "outside", "invLeft", "invRight"] : ["left", "right", "between", "outside", "invLeft", "invRight", "invCentral"];
  const resultText = r.error ? "" : r.inv ? `${r.label}: x = ${r.qx.map((q) => fmtNum(q, dec)).join(", ")}` : `${r.label} = ${fmtNum(r.prob, dec)}`;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-56">
          <Select label={t.distribution} value={dist} onChange={(v) => changeDist(v as Dist)} options={(["normal", "t", "chi2", "f", "binom", "pois"] as Dist[]).map((d) => ({ value: d, label: t[`d_${d}`] }))} />
        </div>
        {PARAMS[dist].map((pp) => (
          <ExprField key={dist + pp.key} className="w-28" label={pp.label} value={params[pp.key] ?? pp.def} onChange={(v) => setParams((o) => ({ ...o, [pp.key]: v }))} error={Number.isNaN(pv[pp.key]) ? t.e_num : null} />
        ))}
      </Controls>
      <Controls>
        <div className="w-full sm:w-64">
          <Select label={t.find} value={mode} onChange={(v) => setMode(v as Mode)} options={modes.map((md) => ({ value: md, label: t[`q_${md}`] }))} />
        </div>
        {mode.startsWith("inv") ? (
          <ExprField className="w-32" label={t.probability} value={pS} onChange={setP} />
        ) : (
          <>
            {(mode === "between" || mode === "outside") && <ExprField className="w-32" label="a" value={aS} onChange={setA} />}
            <ExprField className="w-32" label={mode === "between" || mode === "outside" ? "b" : discrete ? "k" : "x"} value={xS} onChange={setX} />
          </>
        )}
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {r.error ? (
        <Panel>
          <ErrorText msg={r.error} />
        </Panel>
      ) : (
        M && (
          <>
            <Stats>
              {r.inv ? (
                <Stat live label={r.label} value={<span dir="ltr">{r.qx.map((q) => fmtNum(q, dec)).join(" , ")}</span>} hint={M.discrete ? fmt(t.achieved, { p: fmtNum(r.prob, dec) }) : undefined} />
              ) : (
                <Stat live label={r.label} value={<span dir="ltr">{fmtNum(r.prob, dec)}</span>} hint={fmt(t.complementHint, { p: fmtNum(1 - r.prob, dec) })} />
              )}
              <Stat label={t.mean} value={<span dir="ltr">{fmtNum(M.mean, dec)}</span>} />
              <Stat label={t.variance} value={<span dir="ltr">{fmtNum(M.variance, dec)}</span>} />
              <Stat label={t.sd} value={<span dir="ltr">{fmtNum(Math.sqrt(M.variance), dec)}</span>} />
            </Stats>
            {plot && (
              <Panel className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-medium text-text-primary">{M.discrete ? t.pmfPlot : t.pdfPlot}</h2>
                  <CopyButton text={resultText} c={c} />
                </div>
                <Plot series={plot.series} xDomain={plot.xd} yDomain={plot.yd} overlay={plot.overlay} vLines={r.qx.map((q) => ({ value: q, label: fmtNum(q, 4) }))} xLabel={M.discrete ? "k" : "x"} yLabel={M.discrete ? "P(X = k)" : "f(x)"} legend={false} exportName={`${dist}-distribution`} />
              </Panel>
            )}
            {steps && steps.length > 0 && (
              <Panel className="space-y-4">
                <h2 className="text-sm font-medium text-text-primary">{t.steps}</h2>
                {steps.map((s, i) => (
                  <StepBlock key={i} title={s.title}>
                    {s.lines?.map((l, j) => (
                      <p key={j} className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                        {l}
                      </p>
                    ))}
                    {s.table && <DataTable head={["k", "P(X = k)"]} rows={s.table} maxHeight={260} />}
                  </StepBlock>
                ))}
              </Panel>
            )}
          </>
        )
      )}
    </div>
  );
}
