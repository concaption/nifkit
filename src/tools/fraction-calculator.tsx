"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { add, decimal, div, lcm, mixed, mul, parseFrac, str, sub, type Frac } from "./_utilities-2/frac";

type Op = "+" | "-" | "×" | "÷";

function steps(a: Frac, b: Frac, op: Op, r: Frac): string[] {
  const out: string[] = [];
  if (op === "+" || op === "-") {
    const l = lcm(a.d, b.d);
    const an = a.n * (l / a.d), bn = b.n * (l / b.d);
    out.push(`${str(a)} ${op} ${str(b)}`);
    if (a.d !== b.d) out.push(`= ${an}/${l} ${op} ${bn}/${l}`);
    out.push(`= ${op === "+" ? an + bn : an - bn}/${l}`);
  } else if (op === "×") {
    out.push(`${str(a)} × ${str(b)}`, `= (${a.n} × ${b.n}) / (${a.d} × ${b.d})`, `= ${a.n * b.n}/${a.d * b.d}`);
  } else {
    out.push(`${str(a)} ÷ ${str(b)}`, `= ${str(a)} × ${b.d}/${b.n}`, `= ${a.n * b.d}/${a.d * b.n}`);
  }
  out.push(`= ${str(r)}`);
  return out;
}

export default function FractionCalculator({ t, c }: ToolProps) {
  const [sa, setA] = useState("1 1/2");
  const [sb, setB] = useState("3/4");
  const [op, setOp] = useState<Op>("+");
  const a = parseFrac(sa), b = parseFrac(sb);
  let r: Frac | null = null;
  let err: string | null = null;
  if (sa.trim() && !a) err = t.invalidA;
  else if (sb.trim() && !b) err = t.invalidB;
  else if (a && b) {
    if (op === "÷" && b.n === 0n) err = t.divZero;
    else r = op === "+" ? add(a, b) : op === "-" ? sub(a, b) : op === "×" ? mul(a, b) : div(a, b);
  }
  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-44">
          <Input label={t.first} value={sa} onChange={(e) => setA(e.target.value)} dir="ltr" className="font-mono" placeholder="1 1/2" />
        </div>
        <Field label={t.operation}>
          <Segmented size="field" value={op} onChange={setOp} label={t.operation} options={(["+", "-", "×", "÷"] as Op[]).map((v) => ({ value: v, label: v }))} />
        </Field>
        <div className="w-full sm:w-44">
          <Input label={t.second} value={sb} onChange={(e) => setB(e.target.value)} dir="ltr" className="font-mono" placeholder="3/4" />
        </div>
      </Controls>
      <p className="text-sm text-text-tertiary">{t.hint}</p>
      <ErrorText msg={err} />
      {r && a && b && (
        <>
          <Stats>
            <Stat label={t.simplified} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{str(r)}</span>} />
            <Stat label={t.mixed} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{mixed(r)}</span>} />
            <Stat label={t.decimal} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{decimal(r, 30)}</span>} />
            <Stat label={t.percent} value={<span dir="ltr" className="font-mono">{(Number((r.n * 1000000n) / r.d) / 10000).toLocaleString()}%</span>} />
          </Stats>
          <Panel className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-text-primary">{t.steps}</p>
              <CopyButton text={str(r)} c={c} />
            </div>
            <ol className="space-y-1 font-mono text-[13px] text-text-secondary" dir="ltr">
              {steps(a, b, op, r).map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </Panel>
        </>
      )}
    </div>
  );
}
