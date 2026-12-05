"use client";
// Calculator for whole numbers written in base 2 or 16 (any size, BigInt). Used by hex-calculator and binary-calculator.
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, CopyButton, ErrorText, fmt, type Common } from "../kit";
import { addWorking, group, parseBase, run, toBase, type Op } from "./base";

const OPS: Op[] = ["add", "sub", "mul", "div", "mod", "pow", "and", "or", "xor", "shl", "shr"];
const SYM: Record<Op, string> = { add: "+", sub: "-", mul: "x", div: "÷", mod: "mod", pow: "^", and: "AND", or: "OR", xor: "XOR", shl: "<<", shr: ">>" };
const BASES = [
  { b: 16, k: "hex", g: 4 },
  { b: 10, k: "dec", g: 3 },
  { b: 8, k: "oct", g: 3 },
  { b: 2, k: "bin", g: 4 },
];

export default function BaseCalc({ t, c, base, a0, b0, op0 }: { t: Record<string, string>; c: Common; base: number; a0: string; b0: string; op0: Op }) {
  const [a, setA] = useState(a0);
  const [b, setB] = useState(b0);
  const [op, setOp] = useState<Op>(op0);
  // The second operand of shifts and powers is a count: typed in decimal.
  const bBase = op === "pow" || op === "shl" || op === "shr" ? 10 : base;
  const A = parseBase(a, base), B = parseBase(b, bBase);
  const res = A !== null && B !== null ? run(op, A, B) : null;
  const err = A === null && a.trim() ? fmt(t.badDigit, { x: "A" }) : B === null && b.trim() ? fmt(t.badDigit, { x: "B" }) : res?.error ? t[res.error] : null;
  const ok = res && !res.error;
  const main = ok ? toBase(res.value, base) : "";
  const work = ok && op === "add" && A! >= 0n && B! >= 0n ? addWorking(A!, B!, base) : null;
  const label = base === 16 ? t.hex : t.bin;

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-64">
          <Input label={fmt(t.operandA, { b: label })} value={a} onChange={(e) => setA(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
        </div>
        <Select label={t.operation} value={op} onChange={(v) => setOp(v as Op)} options={OPS.map((o) => ({ value: o, label: `${SYM[o]}  ${t[`op_${o}`]}` }))} containerClassName="w-full sm:w-52" />
        <div className="w-full sm:w-64">
          <Input label={bBase === 10 ? t.operandCount : fmt(t.operandB, { b: label })} value={b} onChange={(e) => setB(e.target.value)} dir="ltr" className="font-mono" spellCheck={false} autoComplete="off" />
        </div>
      </Controls>
      <p className="text-xs text-text-tertiary">{t.syntax}</p>
      <ErrorText msg={err} />
      {ok && (
        <>
          <div className="panel space-y-2" aria-live="polite">
            <p className="break-all font-mono text-sm text-text-secondary" dir="ltr">
              {toBase(A!, base)} {SYM[op]} {toBase(B!, bBase)} =
            </p>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 break-all font-mono text-2xl font-semibold text-text-primary" dir="ltr">
                {main}
                {res.rem !== undefined && <span className="ms-2 text-base font-normal text-text-secondary">{fmt(t.remainder, { r: toBase(res.rem, base) })}</span>}
              </p>
              <CopyButton text={main} c={c} />
            </div>
          </div>
          <div className="panel divide-y divide-border p-0">
            {BASES.map(({ b: bb, k, g }) => {
              const s = toBase(res.value, bb);
              return (
                <div key={k} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-xs text-text-secondary">{t[k]}</p>
                    <p className="break-all font-mono text-sm text-text-primary" dir="ltr">
                      {group(s, g)}
                    </p>
                  </div>
                  <CopyButton text={s} c={c} />
                </div>
              );
            })}
            {res.rem !== undefined && (
              <div className="px-4 py-2.5 text-sm text-text-secondary" dir="ltr">
                {t.remainderLabel}: {toBase(res.rem, base)} ({res.rem.toString()})
              </div>
            )}
          </div>
          <div className="panel space-y-1 text-sm">
            <p className="font-medium text-text-primary">{t.inDecimal}</p>
            <p className="break-all font-mono text-[12.5px] text-text-secondary" dir="ltr">
              {A!.toString()} {SYM[op]} {B!.toString()} = {res.value.toString()}
              {res.rem !== undefined ? ` r ${res.rem.toString()}` : ""}
            </p>
          </div>
          {work && work.a.length <= 80 && (
            <div className="panel space-y-1">
              <p className="text-sm font-medium text-text-primary">{t.longAddition}</p>
              <pre className="overflow-x-auto font-mono text-sm leading-6 text-text-primary" dir="ltr">
                <span className="text-text-tertiary">{work.carry}  {t.carry}</span>
                {"\n"}
                {work.a}
                {"\n"}
                {work.b.replace(/^ /, "+")}
                {"\n"}
                {"-".repeat(work.sum.length)}
                {"\n"}
                {work.sum}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
}
