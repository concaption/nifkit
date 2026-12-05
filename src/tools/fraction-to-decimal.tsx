"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { bestApprox, convergents, fracStr, fracToNumber, mixedStr, parseDecimal, parseFraction, reduce, toDecimal, type Frac } from "./_converters-2/frac";
import { nf } from "./_converters-2/num";
import { KV, ModeSwitch, Num, Steps, ValueGrid } from "./_converters-2/ui";

function FracToDec({ t, c }: ToolProps) {
  const [raw, setRaw] = useState("5/12");
  let f: Frac | null = null;
  let err: string | null = null;
  try {
    f = parseFraction(raw);
    if (raw.trim() && !f) err = t.badFraction;
  } catch {
    err = t.zeroDen;
  }
  const d = f ? toDecimal(f) : null;
  const sign = d?.neg ? "-" : "";
  const paren = d ? `${sign}${d.int}${d.fixed || d.rep ? "." : ""}${d.fixed}${d.rep ? `(${d.rep})` : ""}` : "";
  const long = d ? `${sign}${d.int}.${(d.fixed + (d.rep ? d.rep.repeat(Math.ceil(24 / d.rep.length)) : d.truncatedDigits)).slice(0, 24) || "0"}` : "";
  const pct = f ? reduce(f.n * 100n, f.d) : null;
  const pctD = pct ? toDecimal(pct) : null;
  const pctStr = pctD ? `${pctD.neg ? "-" : ""}${pctD.int}${pctD.fixed || pctD.rep ? "." : ""}${pctD.fixed}${pctD.rep ? `(${pctD.rep})` : ""}%` : "";
  return (
    <div className="space-y-4">
      <div className="panel">
        <Input label={t.fraction} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="3/7, -1 1/3, 22/7" dir="ltr" spellCheck={false} autoComplete="off" />
        <p className="mt-1 text-xs text-text-tertiary">{t.fractionHint}</p>
      </div>
      <ErrorText msg={err} />
      {f && d && (
        <>
          <div className="panel border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
            <div className="text-sm text-text-secondary">{t.decimal}</div>
            <div className="mt-1 break-all font-mono text-[28px] font-semibold leading-10 text-text-primary" dir="ltr">
              {sign}
              {d.int}
              {(d.fixed || d.rep || d.truncated) && "."}
              {d.fixed}
              {d.rep && <span className="[text-decoration-line:overline] [text-decoration-thickness:2px]">{d.rep}</span>}
              {d.truncated && <>{d.truncatedDigits.slice(0, 60)}…</>}
            </div>
            <div className="mt-1 text-sm text-text-secondary">
              {d.rep ? fmt(t.repeating, { n: d.rep.length }) : d.truncated ? t.longCycle : t.terminating}
            </div>
          </div>
          <ValueGrid
            c={c}
            items={[
              { label: t.parenNotation, value: paren },
              { label: t.rounded, value: long },
              { label: t.simplified, value: fracStr(f) },
              { label: t.mixed, value: mixedStr(f) },
              { label: t.percent, value: pctStr },
              { label: t.scientific, value: fracToNumber(f).toExponential(10).replace(/\.?0+e/, "e") },
            ]}
          />
          {d.steps.length > 0 && (
            <Steps
              title={t.longDivision}
              steps={d.steps.map((s) => ({
                math: `${s.rem}0 ÷ ${f!.d} = ${s.digit}  r ${(s.rem * 10n) % f!.d}`,
              }))}
            />
          )}
        </>
      )}
    </div>
  );
}

function DecToFrac({ t, c }: ToolProps) {
  const [raw, setRaw] = useState("0.1(6)");
  const [maxD, setMaxD] = useState("100");
  let f: Frac | null = null;
  try {
    f = parseDecimal(raw);
  } catch {
    f = null;
  }
  const err = raw.trim() && !f ? t.badDecimal : null;
  const md = Number.isInteger(Number(maxD)) && Number(maxD) >= 1 ? BigInt(maxD) : null;
  const approx = f && md ? bestApprox(f, md) : null;
  const convs = f ? convergents(f).slice(0, 12) : [];
  const exact = f ? fracToNumber(f) : NaN;
  // Working for the repeating case.
  const m = /^-?(\d*)(?:\.(\d*)(?:\((\d+)\))?)?$/.exec(raw.trim().replace(/[\s,_]/g, ""));
  const steps: { label?: string; math: string }[] = [];
  if (f && m && m[3]) {
    const k = (m[2] ?? "").length,
      r = m[3].length;
    steps.push({ label: t.stepLet, math: `x = ${raw.trim()}` });
    steps.push({ label: fmt(t.stepShift, { a: k + r, b: k }), math: `10^${k + r}·x − 10^${k}·x = ${BigInt((m[1] || "0") + (m[2] ?? "") + m[3]) - BigInt((m[1] || "0") + (m[2] ?? ""))}` });
    steps.push({ label: t.stepSolve, math: `x = ${BigInt((m[1] || "0") + (m[2] ?? "") + m[3]) - BigInt((m[1] || "0") + (m[2] ?? ""))} / ${10n ** BigInt(k + r) - 10n ** BigInt(k)} = ${fracStr(f)}` });
  } else if (f && m && m[2]) {
    const k = m[2].length;
    steps.push({ label: t.stepPlace, math: `${raw.trim()} = ${raw.trim().startsWith("-") ? "-" : ""}${BigInt((m[1] || "0") + m[2])} / ${10n ** BigInt(k)}` });
    steps.push({ label: t.stepReduce, math: `= ${fracStr(f)}` });
  }
  return (
    <div className="space-y-4">
      <div className="panel grid items-end gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <Input label={t.decimal} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="0.375, 0.(3), 2.1666..." dir="ltr" spellCheck={false} autoComplete="off" />
          <p className="mt-1 text-xs text-text-tertiary">{t.decimalHint}</p>
        </div>
        <Num label={t.maxDen} value={maxD} onChange={setMaxD} hint={t.maxDenHint} />
      </div>
      <ErrorText msg={err} />
      {f && (
        <>
          <div className="panel border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
            <div className="text-sm text-text-secondary">{t.exactFraction}</div>
            <div className="mt-1 break-all font-mono text-[28px] font-semibold leading-10 text-text-primary" dir="ltr">
              {fracStr(f)}
            </div>
            {f.d !== 1n && <div className="mt-1 font-mono text-sm text-text-secondary" dir="ltr">{mixedStr(f)}</div>}
          </div>
          <ValueGrid
            c={c}
            items={[
              { label: t.mixed, value: mixedStr(f) },
              { label: fmt(t.closest, { n: maxD }), value: approx ? `${fracStr(approx)}` : "-" },
              { label: t.approxError, value: approx ? nf(Math.abs(fracToNumber(approx) - exact), 12) : "-" },
            ]}
          />
          <Steps title={t.working} steps={steps} />
          {convs.length > 1 && (
            <KV rows={convs.map((x, i) => [fmt(t.convergent, { n: i + 1 }), `${fracStr(x)} ≈ ${nf(fracToNumber(x), 10)}`])} />
          )}
        </>
      )}
    </div>
  );
}

export default function FractionToDecimal(props: ToolProps) {
  const { t } = props;
  const [mode, setMode] = useState<"f2d" | "d2f">("f2d");
  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={setMode}
        label={t.mode}
        options={[
          { value: "f2d", label: t.f2d },
          { value: "d2f", label: t.d2f },
        ]}
      />
      {mode === "f2d" ? <FracToDec {...props} /> : <DecToFrac {...props} />}
    </div>
  );
}
