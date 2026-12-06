"use client";
// Significant figures: count them (each digit marked significant, not significant or ambiguous, with the rule),
// round a number to n significant figures (plain and scientific notation), and do arithmetic with the
// sig-fig rules (fewest decimal places for + and -, fewest significant figures for × and ÷), step by step.
import { useMemo, useState } from "react";
import { Check, CopyButton, ErrorText, KeyValue, ResultHero, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { formatSig, parseQ, sigInfo, toDecimal } from "./_tk-math/dec";
import { SigError, evalSig } from "./_tk-math/sigcalc";
import { Examples, Steps, stepsText } from "./_tk-math/ui";

type Tab = "count" | "round" | "calc";

function Digits({ info, t }: { info: NonNullable<ReturnType<typeof sigInfo>>; t: Record<string, string> }) {
  return (
    <div className="flex flex-wrap items-end gap-1" dir="ltr" aria-hidden="true">
      {info.digits.map((d, i) =>
        d.ch === "." ? (
          <span key={i} className="pb-1 text-2xl font-semibold text-text-tertiary">.</span>
        ) : (
          <span
            key={i}
            title={d.sig === "yes" ? t.sig : d.sig === "maybe" ? t.maybe : t.notSig}
            className={
              "flex h-11 w-9 items-center justify-center rounded-lg font-mono text-2xl font-semibold " +
              (d.sig === "yes" ? "bg-brand-primary text-white" : d.sig === "maybe" ? "border-2 border-dashed border-semantic-warning text-text-primary" : "bg-surface-section text-text-muted")
            }
          >
            {d.ch}
          </span>
        ),
      )}
    </div>
  );
}

export default function SignificantFiguresCalculator({ t, c }: ToolProps) {
  const [tab, setTab] = useState<Tab>("count");
  const [x, setX] = useState("0.004050");
  const [n, setN] = useState("3");
  const [r, setR] = useState("1234.5678");
  const [expr, setExpr] = useState("12.11 + 18.0 × 1.013");
  const [exactInt, setExactInt] = useState(false);
  useUrlState({
    tab: { value: tab, set: setTab, default: "count" as Tab, parse: (v) => (["count", "round", "calc"].includes(v) ? (v as Tab) : null) },
    x: { value: x.trim(), set: setX, default: "0.004050", maxLen: 80 },
    r: { value: r.trim(), set: setR, default: "1234.5678", maxLen: 80 },
    sf: { value: n.trim(), set: setN, default: "3" },
    e: { value: expr.trim(), set: setExpr, default: "12.11 + 18.0 × 1.013", maxLen: 300 },
  });

  const info = useMemo(() => (x.trim() ? sigInfo(x) : null), [x]);
  const rq = useMemo(() => (r.trim() ? parseQ(r) : null), [r]);
  const sf = Number(n);
  const sfOk = Number.isInteger(sf) && sf >= 1 && sf <= 60;
  const rounded = rq && sfOk ? formatSig(rq, sf) : null;
  const calc = useMemo(() => {
    if (!expr.trim()) return null;
    try {
      return evalSig(expr, exactInt);
    } catch (e) {
      return e instanceof SigError ? { error: e.message } : { error: "?" };
    }
  }, [expr, exactInt]);

  const ruleText = info ? t[`r_${info.reason}`] : "";
  const calcSteps =
    calc && "steps" in calc
      ? calc.steps.map((s) => ({
          title: s.kind === "add" ? fmt(t.ruleAdd, { place: placeName(s.lsd, t) }) : fmt(t.ruleMul, { n: Number.isFinite(s.sf) ? s.sf : "∞" }),
          math: `${s.expr} = ${s.raw} → ${s.rounded}`,
        }))
      : [];

  return (
    <div className="space-y-4">
      <Segmented label={t.mode} value={tab} onChange={setTab} options={[{ value: "count", label: t.tabCount }, { value: "round", label: t.tabRound }, { value: "calc", label: t.tabCalc }]} />

      {tab === "count" && (
        <>
          <div className="panel space-y-3">
            <Num label={t.number} value={x} onChange={setX} hint={t.numberHint} />
            <Examples label={t.examples} items={["0.004050", "1200", "1200.", "100.0", "6.022e23", "507"]} onPick={setX} />
          </div>
          {x.trim() && !info && <ErrorText msg={t.badNumber} />}
          {info && (
            <div className="space-y-4" aria-live="polite">
              <ResultHero
                label={t.count}
                value={info.max > info.min ? fmt(t.range, { min: info.min, max: info.max }) : String(info.count)}
                sub={ruleText}
                action={<CopyButton text={String(info.count)} c={c} />}
              >
                <Digits info={info} t={t} />
              </ResultHero>
              <KeyValue
                framed
                items={[
                  [t.legend, <span key="l" className="text-xs text-text-secondary">{t.legendText}</span>],
                  [t.decimals, Math.max(0, -info.lsd)],
                  [t.sci, <span key="s" dir="ltr" className="font-mono text-[13px]">{formatSig(parseQ(x)!, Math.max(1, info.count)).sci}</span>],
                ]}
              />
            </div>
          )}
        </>
      )}

      {tab === "round" && (
        <>
          <div className="panel space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              <Num className="min-w-0 flex-1 basis-48" label={t.number} value={r} onChange={setR} />
              <Num className="w-36" label={t.sigFigs} value={n} onChange={setN} />
            </div>
            <Examples label={t.examples} items={["1234.5678", "0.0045678", "999.7", "6.02214076e23", "1250"]} onPick={setR} />
          </div>
          {r.trim() && !rq && <ErrorText msg={t.badNumber} />}
          {!sfOk && <ErrorText msg={t.badSig} />}
          {rounded && (
            <div className="grid gap-4 lg:grid-cols-2" aria-live="polite">
              <ResultHero label={fmt(t.roundedTo, { n: sf })} value={rounded.plain} sub={rounded.ambiguous ? t.ambiguousNote : undefined} action={<CopyButton text={rounded.plain} c={c} />} />
              <ResultHero tone="neutral" label={t.sci} value={rounded.sci} action={<CopyButton text={rounded.sci} c={c} />} />
            </div>
          )}
        </>
      )}

      {tab === "calc" && (
        <>
          <div className="panel space-y-3">
            <label className="label" htmlFor="sf-expr">
              {t.expression}
            </label>
            <input id="sf-expr" className="field font-mono" dir="ltr" spellCheck={false} autoComplete="off" value={expr} onChange={(e) => setExpr(e.target.value)} />
            <p className="text-xs text-text-tertiary">{t.expressionHint}</p>
            <Examples label={t.examples} items={["12.11 + 18.0 + 1.013", "4.56 × 1.4", "(12.11 + 18.0) × 2.0", "100 ÷ 3.0", "10.0 - 9.95"]} onPick={setExpr} />
            <Check label={t.exactInt} v={exactInt} set={setExactInt} />
          </div>
          {calc && "error" in calc && <ErrorText msg={t.badExpr} />}
          {calc && "value" in calc && (
            <div className="space-y-4" aria-live="polite">
              <ResultHero
                label={t.answer}
                value={calc.value.text}
                sub={fmt(t.unrounded, { v: toDecimal(calc.value.v, 12).s })}
                action={<CopyButton text={calc.value.text} c={c} />}
              />
              <Steps title={t.steps} steps={calcSteps} copy={stepsText(calcSteps)} c={c} />
              <p className="text-xs text-text-tertiary">{t.calcNote}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function placeName(lsd: number, t: Record<string, string>) {
  if (!Number.isFinite(lsd)) return t.exactPlace;
  const names: Record<number, string> = { 3: t.pm3, 2: t.pm2, 1: t.pm1, 0: t.p0, [-1]: t.p1, [-2]: t.p2, [-3]: t.p3 };
  return names[lsd] ?? (lsd < 0 ? fmt(t.pN, { n: -lsd }) : fmt(t.pmN, { n: lsd }));
}
