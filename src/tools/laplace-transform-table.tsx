"use client";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CopyButton, ErrorText, Panel, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { type C, cabs, cconj, cmul, fmtC, num } from "./_eng-control-signals/complex";
import { fmtPoly, pdeg, ptrim, sup } from "./_eng-control-signals/poly";
import { invLaplaceAt, invLaplaceText, joinTerms, partialFractions, tfFromState, tfState, type TfState } from "./_eng-control-signals/tf";
import { DataTable, Frac, TfInput, attempt } from "./_eng-control-signals/ui";

const PAIRS: { k: string; f: string; F: string; ex?: string }[] = [
  { k: "delta", f: "δ(t)", F: "1" },
  { k: "step", f: "u(t)", F: "1/s", ex: "1/s" },
  { k: "ramp", f: "t", F: "1/s²", ex: "1/s^2" },
  { k: "power", f: "tⁿ/n!", F: "1/sⁿ⁺¹", ex: "1/s^4" },
  { k: "exp", f: "e^(-at)", F: "1/(s+a)", ex: "1/(s+2)" },
  { k: "texp", f: "t·e^(-at)", F: "1/(s+a)²", ex: "1/(s+2)^2" },
  { k: "tnexp", f: "tⁿ·e^(-at)/n!", F: "1/(s+a)ⁿ⁺¹", ex: "1/(s+1)^3" },
  { k: "sin", f: "sin(ωt)", F: "ω/(s²+ω²)", ex: "3/(s^2+9)" },
  { k: "cos", f: "cos(ωt)", F: "s/(s²+ω²)", ex: "s/(s^2+9)" },
  { k: "dsin", f: "e^(-at)·sin(ωt)", F: "ω/((s+a)²+ω²)", ex: "2/((s+1)^2+4)" },
  { k: "dcos", f: "e^(-at)·cos(ωt)", F: "(s+a)/((s+a)²+ω²)", ex: "(s+1)/((s+1)^2+4)" },
  { k: "sinh", f: "sinh(at)", F: "a/(s²-a²)", ex: "2/(s^2-4)" },
  { k: "cosh", f: "cosh(at)", F: "s/(s²-a²)", ex: "s/(s^2-4)" },
  { k: "charge", f: "1 - e^(-at)", F: "a/(s(s+a))", ex: "3/(s(s+3))" },
  { k: "twoexp", f: "(e^(-at) - e^(-bt))/(b-a)", F: "1/((s+a)(s+b))", ex: "1/((s+1)(s+3))" },
  { k: "tsin", f: "t·sin(ωt)", F: "2ωs/(s²+ω²)²", ex: "4s/(s^2+4)^2" },
  { k: "tcos", f: "t·cos(ωt)", F: "(s²-ω²)/(s²+ω²)²", ex: "(s^2-4)/(s^2+4)^2" },
  { k: "sinMinus", f: "sin(ωt) - ωt·cos(ωt)", F: "2ω³/(s²+ω²)²", ex: "16/(s^2+4)^2" },
  { k: "secondStep", f: "1 - e^(-ζωₙt)(cos(ωdt) + ζωₙ/ωd·sin(ωdt))", F: "ωₙ²/(s(s²+2ζωₙs+ωₙ²))", ex: "1/(s(s^2+s+1))" },
  { k: "shiftStep", f: "u(t-T)", F: "e^(-Ts)/s" },
  { k: "shiftDelta", f: "δ(t-T)", F: "e^(-Ts)" },
];

const PROPS: { k: string; f: string; F: string }[] = [
  { k: "linear", f: "a·f(t) + b·g(t)", F: "a·F(s) + b·G(s)" },
  { k: "tshift", f: "f(t-T)·u(t-T)", F: "e^(-sT)·F(s)" },
  { k: "sshift", f: "e^(at)·f(t)", F: "F(s-a)" },
  { k: "scale", f: "f(at), a > 0", F: "(1/a)·F(s/a)" },
  { k: "deriv", f: "f'(t)", F: "s·F(s) - f(0⁻)" },
  { k: "deriv2", f: "f''(t)", F: "s²·F(s) - s·f(0⁻) - f'(0⁻)" },
  { k: "integral", f: "∫₀ᵗ f(τ) dτ", F: "F(s)/s" },
  { k: "mult", f: "t·f(t)", F: "-dF(s)/ds" },
  { k: "div", f: "f(t)/t", F: "∫ₛ^∞ F(σ) dσ" },
  { k: "conv", f: "(f * g)(t)", F: "F(s)·G(s)" },
  { k: "ivt", f: "f(0⁺)", F: "lim s→∞ s·F(s)" },
  { k: "fvt", f: "f(∞)", F: "lim s→0 s·F(s)" },
  { k: "periodic", f: "f(t + T) = f(t)", F: "∫₀ᵀ e^(-st) f(t) dt / (1 - e^(-sT))" },
];

/** "(s + 2)", "(s - 1)", "s", "(s² + 2s + 5)" for a pole p (pair for complex). */
function factor(p: C): string {
  if (p.im === 0) return p.re === 0 ? "s" : `(s ${p.re < 0 ? "+" : "-"} ${num(Math.abs(p.re))})`;
  return `(${fmtPoly([1, -2 * p.re, p.re * p.re + p.im * p.im], "s", true)})`;
}

export default function LaplaceTransformTable({ t, c }: ToolProps) {
  const [st, setSt] = useState<TfState>(tfState("(s+3)/((s+1)(s+2)^2)"));
  const [q, setQ] = useState("");
  const top = useRef<HTMLDivElement>(null);

  const [tf, err] = useMemo(() => attempt(() => tfFromState(st), t), [st, t]);
  const res = useMemo(() => {
    if (!tf) return null;
    if (pdeg(tf.den) < 1) return { poly: true } as const;
    const pf = partialFractions(tf);
    const txt = invLaplaceText(pf);
    const ps = pf.terms.filter((x) => x.pole.im >= 0);
    const slow = Math.min(...pf.terms.map((x) => Math.abs(x.pole.re)).filter((v) => v > 1e-9), Infinity);
    const osc = Math.max(...pf.terms.map((x) => Math.abs(x.pole.im)), 0);
    const anyUnstable = pf.terms.some((x) => x.pole.re > 1e-9);
    let T = Number.isFinite(slow) ? 6 / slow : 10;
    if (osc > 0) T = Math.max(Math.min(T, 40 * (2 * Math.PI) / osc), 3 * (2 * Math.PI) / osc);
    if (anyUnstable) T = Math.min(T, 5);
    const pts: [number, number][] = Array.from({ length: 601 }, (_, i) => {
      const x = (T * i) / 600;
      return [x, invLaplaceAt(pf, x)];
    });
    // Initial and final value theorems.
    const dN = pdeg(tf.num), dD = pdeg(tf.den);
    const f0 = dD - dN === 1 ? ptrim(tf.num)[0] / tf.den[0] : dD - dN > 1 ? 0 : NaN;
    const poles = pf.terms.map((x) => x.pole);
    const atOrigin = pf.terms.find((x) => cabs(x.pole) < 1e-9);
    const fvtOk = poles.every((p) => p.re < -1e-9 || (cabs(p) < 1e-9 && (atOrigin?.mult ?? 0) <= 1));
    const fInf = fvtOk ? (atOrigin ? atOrigin.coefs[0].re : 0) : NaN;
    return { pf, txt, ps, pts, f0, fInf, fvtOk, poly: false } as const;
  }, [tf]);

  const pfText = (() => {
    if (!res || res.poly) return "";
    const parts: string[] = [];
    if (pdeg(res.pf.direct) >= 0 && !(res.pf.direct.length === 1 && res.pf.direct[0] === 0)) parts.push(fmtPoly(res.pf.direct));
    for (const term of res.pf.terms) {
      for (let k = 0; k < term.mult; k++) {
        const den = term.pole.im === 0 ? factor(term.pole) : `(s - (${fmtC(term.pole)}))`;
        parts.push(`(${fmtC(term.coefs[k])})/${den}${k > 0 ? `^${k + 1}` : ""}`);
      }
    }
    return parts.join(" + ");
  })();

  const fText = res && !res.poly ? joinTerms([...res.txt.impulses, ...res.txt.terms]) : "";
  const filt = (s: { k: string; f: string; F: string }, kind: string) => {
    if (!q.trim()) return true;
    const hay = `${t[kind + s.k] ?? ""} ${s.f} ${s.F}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  };

  return (
    <div className="space-y-4">
      <div ref={top} className="space-y-4">
        <h2 className="text-base font-semibold text-text-primary">{t.calc}</h2>
        <TfInput t={t} value={st} onChange={setSt} error={err} fn="F" />
      </div>
      {res && res.poly && <ErrorText msg={t.polyOnly} />}
      {tf && res && !res.poly && (
        <>
          <Panel className="space-y-4">
            <div>
              <h3 className="mb-2 text-sm font-medium text-text-primary">{t.step1}</h3>
              <Frac num={tf.num} den={tf.den} lhs="F(s)" />
              <p className="mt-2 font-mono text-sm text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                {t.denFactored}: {res.pf.poles.flatMap((p) => (p.r.im < 0 ? [] : [factor(p.r) + (p.m > 1 ? sup(p.m) : "")])).join(" ")}
              </p>
            </div>
            {pdeg(tf.num) >= pdeg(tf.den) && (
              <div>
                <h3 className="mb-1 text-sm font-medium text-text-primary">{t.step2}</h3>
                <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                  F(s) = {fmtPoly(res.pf.direct)} + ({fmtPoly(res.pf.remainder)}) / ({fmtPoly(res.pf.den)})
                </p>
              </div>
            )}
            <div>
              <h3 className="mb-2 text-sm font-medium text-text-primary">{t.step3}</h3>
              <p className="mb-2 text-xs text-text-tertiary">{t.residueRule}</p>
              <DataTable
                head={[t.pole, t.mult, t.term, t.coef]}
                rows={res.pf.terms.flatMap((term) =>
                  term.coefs.map((cf, k) => [
                    fmtC(term.pole),
                    String(term.mult),
                    `1/(s - p)${k > 0 ? sup(k + 1) : ""}`,
                    fmtC(cf),
                  ]),
                )}
              />
              {res.ps.some((x) => x.pole.im > 0 && x.mult === 1) && (
                <div className="mt-2 space-y-1 font-mono text-xs text-text-secondary" dir="ltr">
                  {res.ps
                    .filter((x) => x.pole.im > 0 && x.mult === 1)
                    .map((x, i) => {
                      const cc = x.coefs[0];
                      const A = 2 * cc.re, B = -2 * cmul(cc, cconj(x.pole)).re;
                      return (
                        <div key={i}>
                          {fmt(t.pairReal, { p: fmtC(x.pole) })} ({fmtPoly([A, B], "s")}) / {factor(x.pole)}
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
            <div>
              <h3 className="mb-1 text-sm font-medium text-text-primary">{t.step4}</h3>
              <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">F(s) = {pfText}</p>
            </div>
            <div>
              <h3 className="mb-1 text-sm font-medium text-text-primary">{t.step5}</h3>
              <p className="rounded-xl bg-surface-section px-3 py-2 font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                f(t) = {fText}
                <span className="text-text-tertiary">, t ≥ 0</span>
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <CopyButton text={`f(t) = ${fText}`} c={c} />
              </div>
            </div>
            <div className="grid gap-2 text-sm text-text-secondary sm:grid-cols-2" dir="ltr">
              <div>f(0⁺) = {Number.isFinite(res.f0) ? num(res.f0) : t.impulseAt0}</div>
              <div>f(∞) = {res.fvtOk ? num(res.fInf) : t.noFinal}</div>
            </div>
          </Panel>
          <Panel>
            <Plot height={280} xLabel={t.time} yLabel="f(t)" series={[{ points: res.pts }]} exportName="inverse-laplace" />
            {res.txt.impulses.length > 0 && <p className="mt-2 text-xs text-text-tertiary">{t.impulseNote}</p>}
          </Panel>
        </>
      )}

      <div className="space-y-3 pt-2">
        <h2 className="text-base font-semibold text-text-primary">{t.tables}</h2>
        <div className="max-w-md">
          <Input label={t.search} value={q} onChange={(e) => setQ(e.target.value)} dir="auto" placeholder={t.searchPh} />
        </div>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t.signal}</th>
                <th className="px-3 py-2 text-start font-medium">f(t)</th>
                <th className="px-3 py-2 text-start font-medium">F(s)</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {PAIRS.filter((p) => filt(p, "p_")).map((p) => (
                <tr key={p.k} className="border-t border-border">
                  <td className="px-3 py-2 text-text-secondary">{t["p_" + p.k]}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-text-primary" dir="ltr">{p.f}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-text-primary" dir="ltr">{p.F}</td>
                  <td className="px-3 py-1.5 text-end">
                    {p.ex && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setSt({ ...st, mode: "expr", expr: p.ex! });
                          top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                      >
                        {t.try}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="pt-2 text-sm font-semibold text-text-primary">{t.properties}</h3>
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface-section text-text-secondary">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t.property}</th>
                <th className="px-3 py-2 text-start font-medium">f(t)</th>
                <th className="px-3 py-2 text-start font-medium">F(s)</th>
              </tr>
            </thead>
            <tbody>
              {PROPS.filter((p) => filt(p, "pr_")).map((p) => (
                <tr key={p.k} className="border-t border-border">
                  <td className="px-3 py-2 text-text-secondary">{t["pr_" + p.k]}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-text-primary" dir="ltr">{p.f}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-text-primary" dir="ltr">{p.F}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-text-tertiary">{t.tableNote}</p>
      </div>
    </div>
  );
}
