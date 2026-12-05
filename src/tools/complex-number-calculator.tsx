"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { parseNum } from "./_utilities/num";
import { abs, add, arg, conj, div, mul, parseC, pow, r6, roots, show, sub, type C } from "./_math-science/complex";

type Op = "add" | "sub" | "mul" | "div" | "pow" | "root";
type Ang = "deg" | "rad";
const SYM: Record<Op, string> = { add: "+", sub: "-", mul: "x", div: "÷", pow: "^", root: "√" };

export default function ComplexNumberCalculator({ t, c }: ToolProps) {
  const [a, setA] = useState("3 + 4i");
  const [b, setB] = useState("1 - 2i");
  const [op, setOp] = useState<Op>("mul");
  const [n, setN] = useState("3");
  const [ang, setAng] = useState<Ang>("deg");
  const z1 = parseC(a), z2 = parseC(b);
  const N = parseNum(n);
  const needsB = op === "add" || op === "sub" || op === "mul" || op === "div";
  const nInt = Number.isInteger(N) && N >= 1 && N <= 64;
  let results: C[] = [];
  let err: string | null = null;
  if (!z1) err = a.trim() ? fmt(t.bad, { x: "z₁" }) : null;
  else if (needsB && !z2) err = b.trim() ? fmt(t.bad, { x: "z₂" }) : null;
  else if (op === "div" && z2 && z2.re === 0 && z2.im === 0) err = t.divZero;
  else if (op === "root" && !nInt) err = t.badRoot;
  else if (op === "pow" && !Number.isFinite(N)) err = t.badPow;
  else {
    results =
      op === "add" ? [add(z1, z2!)] : op === "sub" ? [sub(z1, z2!)] : op === "mul" ? [mul(z1, z2!)] : op === "div" ? [div(z1, z2!)] : op === "pow" ? [pow(z1, N)] : roots(z1, N);
  }
  const angle = (z: C) => (ang === "deg" ? `${r6((arg(z) * 180) / Math.PI, 4)}°` : `${r6(arg(z), 6)} rad`);
  const polar = (z: C) => `${r6(abs(z), 6)} ∠ ${angle(z)}`;
  const expo = (z: C) => `${r6(abs(z), 6)} e^(${r6(arg(z), 6)}i)`;
  const expr = op === "root" ? `${n}√(${a})` : op === "pow" ? `(${a})^${n}` : `(${a}) ${SYM[op]} (${b})`;
  const props = (label: string, z: C) => [
    [`|${label}|`, String(r6(abs(z)))],
    [`arg ${label}`, angle(z)],
    [`${label}̄`, show(conj(z))],
    [t.polar, polar(z)],
    [t.exponential, expo(z)],
  ];
  const plot = [...(z1 ? [{ z: z1, k: "z₁" }] : []), ...(needsB && z2 ? [{ z: z2, k: "z₂" }] : []), ...results.map((z, i) => ({ z, k: results.length > 1 ? `w${i}` : "w" }))];
  const R = Math.max(1, ...plot.map((p) => Math.max(Math.abs(p.z.re), Math.abs(p.z.im)))) * 1.2;
  const S = 120;
  const px = (x: number) => S + (x / R) * (S - 10), py = (y: number) => S - (y / R) * (S - 10);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-52">
          <Input label="z₁" value={a} onChange={(e) => setA(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
        </div>
        <Select label={t.operation} value={op} onChange={(v) => setOp(v as Op)} options={(["add", "sub", "mul", "div", "pow", "root"] as Op[]).map((o) => ({ value: o, label: t[`op_${o}`] }))} containerClassName="w-full sm:w-48" />
        {needsB ? (
          <div className="w-full sm:w-52">
            <Input label="z₂" value={b} onChange={(e) => setB(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
          </div>
        ) : (
          <Num label={op === "root" ? t.rootN : t.exponent} value={n} onChange={setN} className="w-full sm:w-32" />
        )}
        <Field label={t.angle}>
          <Segmented
            value={ang}
            onChange={setAng}
            label={t.angle}
            options={[
              { value: "deg", label: t.degrees },
              { value: "rad", label: t.radians },
            ]}
          />
        </Field>
      </Controls>
      <p className="text-xs text-text-tertiary">{t.syntax}</p>
      <ErrorText msg={err} />
      {results.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
          <div className="space-y-4">
            <div className="panel space-y-2" aria-live="polite">
              <p className="font-mono text-sm text-text-secondary" dir="ltr">
                {expr} =
              </p>
              {results.map((z, i) => (
                <div key={i} className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-mono text-2xl font-semibold text-text-primary" dir="ltr">
                    {results.length > 1 ? `w${i} = ` : ""}
                    {show(z)}
                  </p>
                  <CopyButton text={show(z)} c={c} />
                </div>
              ))}
              {results.length === 1 && (
                <p className="font-mono text-sm text-text-secondary" dir="ltr">
                  {polar(results[0])} · {expo(results[0])}
                </p>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[...(z1 ? [["z₁", z1] as const] : []), ...(needsB && z2 ? [["z₂", z2] as const] : [])].map(([k, z]) => (
                <div key={k} className="panel p-0">
                  <p className="border-b border-border px-4 py-2 font-mono text-sm text-text-primary" dir="ltr">
                    {k} = {show(z)}
                  </p>
                  <table className="w-full text-sm">
                    <tbody>
                      {props(k, z).map(([l, v]) => (
                        <tr key={l} className="border-t border-border first:border-0">
                          <td className="px-4 py-1.5 text-text-secondary" dir="ltr">
                            {l}
                          </td>
                          <td className="px-4 py-1.5 text-end font-mono text-text-primary" dir="ltr">
                            {v}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </div>
          <div className="panel">
            <p className="mb-2 text-sm font-medium text-text-primary">{t.argand}</p>
            <svg viewBox={`0 0 ${2 * S} ${2 * S}`} className="w-full" role="img" aria-label={t.argand} direction="ltr">
              <line x1={0} y1={S} x2={2 * S} y2={S} className="stroke-border" />
              <line x1={S} y1={0} x2={S} y2={2 * S} className="stroke-border" />
              <text x={2 * S - 4} y={S - 4} textAnchor="end" className="fill-text-tertiary text-[9px]">
                Re
              </text>
              <text x={S + 4} y={10} className="fill-text-tertiary text-[9px]">
                Im
              </text>
              {plot.map((p, i) => (
                <g key={i}>
                  <line x1={S} y1={S} x2={px(p.z.re)} y2={py(p.z.im)} className={p.k.startsWith("w") ? "stroke-brand-primary" : "stroke-text-tertiary"} strokeWidth={1.5} />
                  <circle cx={px(p.z.re)} cy={py(p.z.im)} r={3.5} className={p.k.startsWith("w") ? "fill-brand-primary" : "fill-text-tertiary"} />
                  <text x={px(p.z.re) + 5} y={py(p.z.im) - 5} className="fill-text-primary text-[10px]">
                    {p.k}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
