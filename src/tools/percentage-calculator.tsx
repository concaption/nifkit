"use client";
import { useState } from "react";
import { CopyButton, type Common, type ToolProps } from "./kit";
import { nf, parseNum, plain } from "./_utilities/num";
import { Num } from "./_utilities/ui";

// Each question string is "before|between|after" so translations can reorder the words around the two inputs.
function Row({ parts, a, b, setA, setB, result, copy, c }: { parts: string[]; a: string; b: string; setA: (s: string) => void; setB: (s: string) => void; result: string; copy: string; c: Common }) {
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
  const p = parseNum;
  const r1 = (p(a1) / 100) * p(b1);
  const r2 = (p(a2) / p(b2)) * 100;
  const r3 = ((p(b3) - p(a3)) / Math.abs(p(a3))) * 100;
  const fin = Number.isFinite;
  return (
    <div className="space-y-4">
      <Row parts={t.q1.split("|")} a={a1} b={b1} setA={sa1} setB={sb1} result={nf(r1)} copy={plain(r1)} c={c} />
      <Row parts={t.q2.split("|")} a={a2} b={b2} setA={sa2} setB={sb2} result={fin(r2) ? `${nf(r2)}%` : "-"} copy={plain(r2)} c={c} />
      <Row parts={t.q3.split("|")} a={a3} b={b3} setA={sa3} setB={sb3} result={fin(r3) ? `${r3 >= 0 ? "+" : ""}${nf(r3)}%` : "-"} copy={plain(r3)} c={c} />
    </div>
  );
}
