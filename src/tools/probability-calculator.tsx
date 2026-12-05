"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { nf, parseNum } from "./_converters-2/num";
import { Headline, KV, ModeSwitch, Num, Steps } from "./_converters-2/ui";

/** "0.25", "25%", "1/4" -> 0.25. NaN when outside 0..1. */
function pp(raw: string): number {
  const s = raw.trim();
  let x: number;
  if (s.endsWith("%")) x = parseNum(s.slice(0, -1)) / 100;
  else if (/^\d+\s*\/\s*\d+$/.test(s)) {
    const [a, b] = s.split("/").map(Number);
    x = b ? a / b : NaN;
  } else x = parseNum(s);
  return x >= 0 && x <= 1 ? x : NaN;
}
const P = (x: number) => (Number.isFinite(x) ? `${nf(x, 8)}  (${nf(x * 100, 6)}%)` : "-");
const q = (x: number) => String(Number(x.toPrecision(6)));

// ln Γ(x), Lanczos approximation (g = 7).
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lgamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = LG[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LG[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
function binomPmf(n: number, k: number, p: number) {
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1) + k * Math.log(p) + (n - k) * Math.log(1 - p));
}

function TwoEvents({ t }: { t: Record<string, string> }) {
  const [a, setA] = useState("0.5");
  const [b, setB] = useState("0.4");
  const [rel, setRel] = useState("indep");
  const [ab, setAb] = useState("0.1");
  const A = pp(a),
    B = pp(b);
  let I = rel === "indep" ? A * B : rel === "excl" ? 0 : pp(ab);
  let err: string | null = null;
  if ([a, b].some((s) => s.trim()) && (!Number.isFinite(A) || !Number.isFinite(B))) err = t.badP;
  else if (rel === "excl" && A + B > 1 + 1e-12) err = t.exclTooBig;
  else if (rel === "given" && (!Number.isFinite(I) || I > Math.min(A, B) + 1e-12 || I < A + B - 1 - 1e-12)) err = t.badIntersection;
  if (err) I = NaN;
  const U = A + B - I;
  const ok = !err && Number.isFinite(U);
  // Venn
  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Num label="P(A)" value={a} onChange={setA} hint={t.pHint} />
        <Num label="P(B)" value={b} onChange={setB} />
        <Select
          className="py-2.5 text-sm"
          label={t.relation}
          value={rel}
          onChange={setRel}
          options={[
            { value: "indep", label: t.indep },
            { value: "excl", label: t.excl },
            { value: "given", label: t.givenAB },
          ]}
        />
        {rel === "given" && <Num label="P(A ∩ B)" value={ab} onChange={setAb} />}
      </div>
      <ErrorText msg={err} />
      {ok && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="panel p-2" dir="ltr">
            <svg viewBox="0 0 300 200" className="block h-auto w-full" role="img" aria-label={t.venn}>
              <rect x={4} y={4} width={292} height={192} rx={10} className="fill-surface-section stroke-border" />
              <circle cx={rel === "excl" ? 85 : 115} cy={100} r={70} className="fill-brand-primary/20 stroke-brand-primary" strokeWidth={2} />
              <circle cx={rel === "excl" ? 215 : 185} cy={100} r={70} className="fill-semantic-warning/20 stroke-semantic-warning" strokeWidth={2} />
              <text x={85} y={30} textAnchor="middle" className="fill-text-primary text-[13px] font-semibold">A</text>
              <text x={215} y={30} textAnchor="middle" className="fill-text-primary text-[13px] font-semibold">B</text>
              <text x={rel === "excl" ? 85 : 80} y={104} textAnchor="middle" className="fill-text-primary text-[12px]">{q(A - I)}</text>
              {rel !== "excl" && <text x={150} y={104} textAnchor="middle" className="fill-text-primary text-[12px] font-semibold">{q(I)}</text>}
              <text x={rel === "excl" ? 215 : 220} y={104} textAnchor="middle" className="fill-text-primary text-[12px]">{q(B - I)}</text>
              <text x={280} y={188} textAnchor="end" className="fill-text-secondary text-[11px]">{`${t.neither}: ${q(1 - U)}`}</text>
            </svg>
          </div>
          <KV
            rows={[
              [`P(A ∩ B) ${t.andLabel}`, P(I)],
              [`P(A ∪ B) ${t.orLabel}`, P(U)],
              [`P(A ⊕ B) ${t.xorLabel}`, P(U - I)],
              [`P(A′ ∩ B′) ${t.neitherLabel}`, P(1 - U)],
              ["P(A′)", P(1 - A)],
              ["P(B′)", P(1 - B)],
              [`P(A ∩ B′) ${t.onlyA}`, P(A - I)],
              [`P(B ∩ A′) ${t.onlyB}`, P(B - I)],
              ["P(A | B)", B > 0 ? P(I / B) : "-"],
              ["P(B | A)", A > 0 ? P(I / A) : "-"],
            ]}
          />
        </div>
      )}
      {ok && (
        <Steps
          title={t.formulas}
          steps={[
            { label: t.andLabel, math: rel === "indep" ? `P(A ∩ B) = P(A)·P(B) = ${q(A)} × ${q(B)} = ${q(I)}` : rel === "excl" ? "P(A ∩ B) = 0" : `P(A ∩ B) = ${q(I)}` },
            { label: t.orLabel, math: `P(A ∪ B) = P(A) + P(B) − P(A ∩ B) = ${q(A)} + ${q(B)} − ${q(I)} = ${q(U)}` },
            { label: t.neitherLabel, math: `1 − P(A ∪ B) = ${q(1 - U)}` },
          ]}
        />
      )}
    </div>
  );
}

function Bayes({ t }: { t: Record<string, string> }) {
  const [a, setA] = useState("1%");
  const [ba, setBa] = useState("95%");
  const [bna, setBna] = useState("5%");
  const A = pp(a),
    BA = pp(ba),
    BNA = pp(bna);
  const ok = [A, BA, BNA].every(Number.isFinite);
  const B = A * BA + (1 - A) * BNA;
  const AB = B > 0 ? (A * BA) / B : NaN;
  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-3">
        <Num label={t.prior} value={a} onChange={setA} hint="P(A)" />
        <Num label={t.likelihood} value={ba} onChange={setBa} hint="P(B | A)" />
        <Num label={t.falsePos} value={bna} onChange={setBna} hint="P(B | A′)" />
      </div>
      <ErrorText msg={[a, ba, bna].some((s) => s.trim()) && !ok ? t.badP : null} />
      {ok && (
        <>
          <Headline label="P(A | B)" value={P(AB)} sub={t.bayesSub} />
          <KV
            rows={[
              ["P(B)", P(B)],
              ["P(A ∩ B)", P(A * BA)],
              ["P(A′ | B)", P(1 - AB)],
              ["P(A | B′)", 1 - B > 0 ? P((A * (1 - BA)) / (1 - B)) : "-"],
            ]}
          />
          <Steps
            title={t.formulas}
            steps={[
              { label: t.totalProb, math: `P(B) = P(B|A)·P(A) + P(B|A′)·P(A′) = ${q(BA)} × ${q(A)} + ${q(BNA)} × ${q(1 - A)} = ${q(B)}` },
              { label: t.bayesRule, math: `P(A|B) = P(B|A)·P(A) / P(B) = ${q(BA)} × ${q(A)} / ${q(B)} = ${q(AB)}` },
            ]}
          />
          <p className="text-xs text-text-tertiary">{t.bayesExample}</p>
        </>
      )}
    </div>
  );
}

function AtLeastOne({ t }: { t: Record<string, string> }) {
  const [p, setP] = useState("1/6");
  const [n, setN] = useState("4");
  const [target, setTarget] = useState("95%");
  const pr = pp(p),
    N = Number(n),
    tg = pp(target);
  const ok = Number.isFinite(pr) && Number.isInteger(N) && N >= 1 && N <= 1e9;
  const none = (1 - pr) ** N;
  const need = Number.isFinite(tg) && pr > 0 && pr < 1 && tg < 1 ? Math.ceil(Math.log(1 - tg) / Math.log(1 - pr)) : NaN;
  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-3">
        <Num label={t.pEach} value={p} onChange={setP} hint={t.pHint} />
        <Num label={t.trials} value={n} onChange={setN} />
        <Num label={t.target} value={target} onChange={setTarget} />
      </div>
      <ErrorText msg={(p.trim() || n.trim()) && !ok ? t.badTrials : null} />
      {ok && (
        <>
          <Headline label={fmt(t.atLeastOneIn, { n: N })} value={P(1 - none)} />
          <KV
            rows={[
              [t.noneHappen, P(none)],
              [t.allHappen, P(pr ** N)],
              [t.expected, nf(N * pr, 6)],
              [fmt(t.trialsNeeded, { p: nf(tg * 100, 4) }), Number.isFinite(need) ? String(need) : "-"],
            ]}
          />
          <Steps
            title={t.formulas}
            steps={[
              { label: t.complement, math: `P(none) = (1 − p)ⁿ = (1 − ${q(pr)})^${N} = ${q(none)}` },
              { label: t.atLeastOne, math: `P(≥ 1) = 1 − (1 − p)ⁿ = ${q(1 - none)}` },
              ...(Number.isFinite(need) ? [{ label: t.solveN, math: `n ≥ ln(1 − ${q(tg)}) / ln(1 − ${q(pr)})  →  n = ${need}` }] : []),
            ]}
          />
        </>
      )}
    </div>
  );
}

function Binomial({ t }: { t: Record<string, string> }) {
  const [n, setN] = useState("10");
  const [p, setP] = useState("0.5");
  const [k, setK] = useState("6");
  const N = Number(n),
    K = Number(k),
    pr = pp(p);
  const ok = Number.isInteger(N) && N >= 1 && N <= 100000 && Number.isFinite(pr) && Number.isInteger(K) && K >= 0 && K <= N;
  let pmf: number[] = [];
  if (ok) pmf = Array.from({ length: N + 1 }, (_, i) => binomPmf(N, i, pr));
  const sum = (a: number, b: number) => pmf.slice(a, b + 1).reduce((s, x) => s + x, 0);
  const mean = N * pr,
    v = N * pr * (1 - pr);
  // Chart window around the mean for large n.
  const lo = ok ? Math.max(0, Math.floor(mean - 4.5 * Math.sqrt(v) - 2)) : 0;
  const hi = ok ? Math.min(N, Math.ceil(mean + 4.5 * Math.sqrt(v) + 2)) : 0;
  const bars = pmf.slice(lo, hi + 1);
  const mx = Math.max(...bars, 1e-300);
  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-3">
        <Num label={t.n} value={n} onChange={setN} />
        <Num label={t.p} value={p} onChange={setP} hint={t.pHint} />
        <Num label={t.k} value={k} onChange={setK} />
      </div>
      <ErrorText msg={(n.trim() || k.trim()) && !ok ? t.badBinom : null} />
      {ok && (
        <>
          <Headline label={`P(X = ${K})`} value={P(pmf[K])} />
          <div className="grid gap-4 lg:grid-cols-2">
            <KV
              rows={[
                [`P(X < ${K})`, P(K > 0 ? sum(0, K - 1) : 0)],
                [`P(X ≤ ${K})`, P(sum(0, K))],
                [`P(X > ${K})`, P(K < N ? sum(K + 1, N) : 0)],
                [`P(X ≥ ${K})`, P(sum(K, N))],
              ]}
            />
            <KV
              rows={[
                [t.mean, nf(mean, 8)],
                [t.variance, nf(v, 8)],
                [t.sd, nf(Math.sqrt(v), 8)],
                [t.mode, String(Math.min(N, Math.floor((N + 1) * pr)))],
              ]}
            />
          </div>
          <div className="panel" dir="ltr">
            <svg viewBox="0 0 600 180" preserveAspectRatio="none" className="block h-44 w-full" role="img" aria-label={t.chart}>
              {bars.map((x, i) => {
                const w = 600 / bars.length;
                const h = (x / mx) * 170;
                return (
                  <rect key={i} x={i * w + w * 0.1} y={180 - h} width={Math.max(w * 0.8, 0.5)} height={h} className={cn(lo + i === K ? "fill-brand-primary" : "fill-brand-primary-light")}>
                    <title>{`k = ${lo + i}: ${nf(x, 8)}`}</title>
                  </rect>
                );
              })}
            </svg>
            <div className="mt-1 flex justify-between text-[11px] text-text-tertiary">
              <span>{lo}</span>
              <span>{hi}</span>
            </div>
          </div>
          <Steps
            title={t.formulas}
            steps={[
              { label: t.binomFormula, math: "P(X = k) = C(n, k) · pᵏ · (1 − p)ⁿ⁻ᵏ" },
              { label: t.substitute, math: `P(X = ${K}) = C(${N}, ${K}) · ${q(pr)}^${K} · ${q(1 - pr)}^${N - K} = ${q(pmf[K])}` },
              { label: t.meanVar, math: `μ = np = ${q(mean)},  σ² = np(1 − p) = ${q(v)}` },
            ]}
          />
        </>
      )}
    </div>
  );
}

export default function ProbabilityCalculator({ t }: ToolProps) {
  const [tab, setTab] = useState<"two" | "bayes" | "atleast" | "binom">("two");
  return (
    <div className="space-y-4">
      <ModeSwitch
        value={tab}
        onChange={setTab}
        label={t.mode}
        options={[
          { value: "two", label: t.tabTwo },
          { value: "bayes", label: t.tabBayes },
          { value: "atleast", label: t.tabAtLeast },
          { value: "binom", label: t.tabBinom },
        ]}
      />
      {tab === "two" ? <TwoEvents t={t} /> : tab === "bayes" ? <Bayes t={t} /> : tab === "atleast" ? <AtLeastOne t={t} /> : <Binomial t={t} />}
    </div>
  );
}
