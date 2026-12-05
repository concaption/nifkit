"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Controls, ErrorText, Panel, Stat, Stats, type ToolProps } from "./kit";
import { num } from "./_utilities-2/num";

type R = { trunc: string; floor: string; euclid: string; qt: string; qf: string; qe: string };

const isInt = (s: string) => /^[+-]?\d+$/.test(s.trim());

function big(a: bigint, n: bigint): R {
  const qt = a / n;
  const rt = a % n;
  const rf = rt !== 0n && rt < 0n !== n < 0n ? rt + n : rt;
  const qf = (a - rf) / n;
  const an = n < 0n ? -n : n;
  const re = ((a % an) + an) % an;
  const qe = (a - re) / n;
  return { trunc: String(rt), floor: String(rf), euclid: String(re), qt: String(qt), qf: String(qf), qe: String(qe) };
}

function dec(a: number, n: number): R {
  const f = (x: number) => String(Number(x.toPrecision(12)));
  const rt = a % n;
  const rf = a - n * Math.floor(a / n);
  const an = Math.abs(n);
  const re = a - an * Math.floor(a / an);
  return { trunc: f(rt), floor: f(rf), euclid: f(re), qt: f(Math.trunc(a / n)), qf: f(Math.floor(a / n)), qe: f((a - re) / n) };
}

export default function ModuloCalculator({ t }: ToolProps) {
  const [a, setA] = useState("-17");
  const [n, setN] = useState("5");
  let r: R | null = null;
  let err: string | null = null;
  if (a.trim() && n.trim()) {
    if (isInt(a) && isInt(n)) {
      if (BigInt(n) === 0n) err = t.zero;
      else r = big(BigInt(a), BigInt(n));
    } else {
      const x = num(a), y = num(n);
      if (!isFinite(x) || !isFinite(y)) err = t.invalid;
      else if (y === 0) err = t.zero;
      else r = dec(x, y);
    }
  }
  return (
    <div className="space-y-4">
      <Controls className="flex-nowrap">
        <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
          <Input label={t.dividend} value={a} onChange={(e) => setA(e.target.value)} inputMode="decimal" dir="ltr" className="font-mono" />
        </div>
        <span className="pb-3 font-mono text-text-tertiary">mod</span>
        <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
          <Input label={t.divisor} value={n} onChange={(e) => setN(e.target.value)} inputMode="decimal" dir="ltr" className="font-mono" />
        </div>
      </Controls>
      <ErrorText msg={err} />
      {r && (
        <>
          <Stats className="lg:grid-cols-3">
            <Stat label={t.floored} value={<span dir="ltr" className="break-all font-mono">{r.floor}</span>} hint={t.flooredHint} />
            <Stat label={t.truncated} value={<span dir="ltr" className="break-all font-mono">{r.trunc}</span>} hint={t.truncatedHint} />
            <Stat label={t.euclidean} value={<span dir="ltr" className="break-all font-mono">{r.euclid}</span>} hint={t.euclideanHint} />
          </Stats>
          <Panel className="overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-text-secondary">
                  <th className="py-1.5 pe-3 text-start font-medium">{t.method}</th>
                  <th className="py-1.5 pe-3 text-start font-medium">{t.quotient}</th>
                  <th className="py-1.5 pe-3 text-start font-medium">{t.remainder}</th>
                  <th className="py-1.5 pe-3 text-start font-medium">{t.check}</th>
                </tr>
              </thead>
              <tbody className="font-mono" dir="ltr">
                {(
                  [
                    [t.floored, r.qf, r.floor],
                    [t.truncated, r.qt, r.trunc],
                    [t.euclidean, r.qe, r.euclid],
                  ] as const
                ).map(([m, q, rem]) => (
                  <tr key={m} className="border-t border-border">
                    <td className="py-2 pe-3 font-sans" dir="auto">{m}</td>
                    <td className="py-2 pe-3">{q}</td>
                    <td className="py-2 pe-3">{rem}</td>
                    <td className="whitespace-nowrap py-2 text-text-tertiary">
                      {a.trim()} = {n.trim()} × {q} + {rem}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <p className="text-sm text-text-secondary">{t.note}</p>
        </>
      )}
    </div>
  );
}
