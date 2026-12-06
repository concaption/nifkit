"use client";
import { useState } from "react";
import { CopyButton, type Common, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { Num } from "./_utilities/ui";

// Each question string is "before|between|after" so translations can reorder the words around the two inputs.
function Row({ parts, a, b, setA, setB, result, copy, c, how }: { parts: string[]; a: string; b: string; setA: (s: string) => void; setB: (s: string) => void; result: string; copy: string; c: Common; how?: string | null }) {
  return (
    <div className="panel flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-text-primary">
      {parts[0] && <span>{parts[0]}</span>}
      <Num value={a} onChange={setA} className="w-24 sm:w-32" ariaLabel={`${parts[0] ?? ""} ${parts[1] ?? ""}`.trim() || "A"} />
      {parts[1] && <span>{parts[1]}</span>}
      <Num value={b} onChange={setB} className="w-24 sm:w-32" ariaLabel={`${parts[1] ?? ""} ${parts[2] ?? ""}`.trim() || "B"} />
      {parts[2] && <span>{parts[2]}</span>}
      <div className="ms-auto flex items-center gap-2">
        <span className="rounded-lg bg-brand-primary-light px-3 py-1.5 font-mono text-base font-semibold tabular-nums text-brand-primary-ink" dir="ltr" aria-live="polite">
          {result}
        </span>
        <CopyButton text={copy} c={c} />
      </div>
      {how && (
        <p className="w-full text-xs tabular-nums text-text-tertiary" dir="ltr">
          {how}
        </p>
      )}
    </div>
  );
}

export default function PercentageCalculator({ t, c }: ToolProps) {
  const [a1, sa1] = useState("20"),
    [b1, sb1] = useState("150");
  const [a2, sa2] = useState("30"),
    [b2, sb2] = useState("120");
  const [a3, sa3] = useState("80"),
    [b3, sb3] = useState("100");
  const [a4, sa4] = useState("30"),
    [b4, sb4] = useState("20");
  const [a5, sa5] = useState("50"),
    [b5, sb5] = useState("15");
  const [a6, sa6] = useState("80"),
    [b6, sb6] = useState("25");
  const p = parseNum;
  const r1 = (p(a1) / 100) * p(b1);
  const r2 = (p(a2) / p(b2)) * 100;
  const r3 = ((p(b3) - p(a3)) / Math.abs(p(a3))) * 100;
  const r4 = p(a4) / (p(b4) / 100);
  const r5 = p(a5) * (1 + p(b5) / 100);
  const r6 = p(a6) * (1 - p(b6) / 100);
  const fin = Number.isFinite;
  // The working with the user's own numbers (numbers and symbols only, so it needs no translation).
  const ok = (...xs: number[]) => xs.every(fin);
  const n = (x: number) => nf(x);
  return (
    <div className="space-y-4">
      <Row parts={t.q1.split("|")} a={a1} b={b1} setA={sa1} setB={sb1} result={nf(r1)} copy={plain(r1)} c={c} how={ok(r1) ? `${n(p(a1))} ÷ 100 × ${n(p(b1))} = ${n(r1)}` : null} />
      <Row parts={t.q2.split("|")} a={a2} b={b2} setA={sa2} setB={sb2} result={fin(r2) ? `${nf(r2)}%` : "-"} copy={plain(r2)} c={c} how={ok(r2) ? `${n(p(a2))} ÷ ${n(p(b2))} × 100 = ${n(r2)}%` : null} />
      {t.q4 && <Row parts={t.q4.split("|")} a={a4} b={b4} setA={sa4} setB={sb4} result={fin(r4) ? nf(r4) : "-"} copy={plain(r4)} c={c} how={ok(r4) ? `${n(p(a4))} ÷ ${n(p(b4))} × 100 = ${n(r4)}` : null} />}
      <Row parts={t.q3.split("|")} a={a3} b={b3} setA={sa3} setB={sb3} result={fin(r3) ? `${r3 >= 0 ? "+" : ""}${nf(r3)}%` : "-"} copy={plain(r3)} c={c} how={ok(r3) ? `(${n(p(b3))} - ${n(p(a3))}) ÷ ${n(Math.abs(p(a3)))} × 100 = ${n(r3)}%` : null} />
      {t.q5 && <Row parts={t.q5.split("|")} a={a5} b={b5} setA={sa5} setB={sb5} result={fin(r5) ? nf(r5) : "-"} copy={plain(r5)} c={c} how={ok(r5) ? `${n(p(a5))} × (1 + ${n(p(b5))} ÷ 100) = ${n(r5)}` : null} />}
      {t.q6 && <Row parts={t.q6.split("|")} a={a6} b={b6} setA={sa6} setB={sb6} result={fin(r6) ? nf(r6) : "-"} copy={plain(r6)} c={c} how={ok(r6) ? `${n(p(a6))} × (1 - ${n(p(b6))} ÷ 100) = ${n(r6)}` : null} />}
    </div>
  );
}
