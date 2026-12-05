"use client";
import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { ErrorText, Panel, Stat, Stats, type ToolProps } from "./kit";
import { gcdBig, nf, num } from "./_utilities-2/num";

function Solver({ t }: { t: Record<string, string> }) {
  const [v, setV] = useState(["3", "4", "9", ""]);
  const nums = v.map((s) => (s.trim() ? num(s) : NaN));
  const blanks = v.map((s, i) => (s.trim() ? -1 : i)).filter((i) => i >= 0);
  let err: string | null = null;
  let solved: number | null = null;
  let idx = -1;
  if (blanks.length === 1) {
    idx = blanks[0];
    const [a, b, c, d] = nums;
    const others = nums.filter((_, i) => i !== idx);
    if (others.some((x) => !isFinite(x))) err = t.invalid;
    else {
      // a/b = c/d
      solved = idx === 0 ? (b * c) / d : idx === 1 ? (a * d) / c : idx === 2 ? (a * d) / b : (b * c) / a;
      if (!isFinite(solved)) err = t.zero;
    }
  } else if (blanks.length === 0) {
    const [a, b, c, d] = nums;
    if (nums.every(isFinite)) err = Math.abs(a * d - b * c) < 1e-12 * Math.max(1, Math.abs(a * d)) ? t.trueProp : t.falseProp;
  } else err = t.leaveOne;
  const names = ["a", "b", "c", "x"];
  const show = (i: number) => (i === idx && solved !== null && isFinite(solved) ? nf(solved, 8) : "");
  const box = (i: number) => (
    <div className="min-w-0 flex-1 sm:w-28 sm:flex-none">
      <Input
        aria-label={names[i]}
        value={v[i]}
        placeholder={show(i) || "?"}
        onChange={(e) => setV((o) => o.map((x, j) => (j === i ? e.target.value : x)))}
        inputMode="decimal"
        dir="ltr"
        className={i === idx ? "border-brand-primary font-mono placeholder:text-brand-primary" : "font-mono"}
      />
    </div>
  );
  return (
    <Panel className="space-y-4">
      <p className="text-sm font-medium text-text-primary">{t.solveTitle}</p>
      <div className="flex items-center gap-1.5 sm:gap-2" dir="ltr">
        {box(0)}
        <span className="font-mono text-text-tertiary">:</span>
        {box(1)}
        <span className="font-mono text-text-tertiary">=</span>
        {box(2)}
        <span className="font-mono text-text-tertiary">:</span>
        {box(3)}
      </div>
      <p className="text-sm text-text-tertiary">{t.solveHint}</p>
      {solved !== null && isFinite(solved) && (
        <p className="text-lg text-text-primary">
          <span className="font-mono" dir="ltr">
            {names[idx] === "x" ? "x" : names[idx]} = {nf(solved, 10)}
          </span>
        </p>
      )}
      <ErrorText msg={err} />
    </Panel>
  );
}

const parts = (s: string) => s.split(/[:,;/\s]+/).map((x) => x.trim()).filter(Boolean);

function Simplify({ t }: { t: Record<string, string> }) {
  const [ratio, setRatio] = useState("16:24:40");
  const [total, setTotal] = useState("1000");
  const p = parts(ratio).map(num);
  const valid = p.length >= 2 && p.every((x) => isFinite(x) && x >= 0);
  let simp = "";
  if (valid) {
    // Scale decimals to integers, then divide by the GCD.
    const dp = Math.min(10, Math.max(...parts(ratio).map((s) => (s.split(".")[1] ?? "").length)));
    const ints = p.map((x) => BigInt(Math.round(x * 10 ** dp)));
    const g = ints.reduce((a, b) => gcdBig(a, b), 0n) || 1n;
    simp = ints.map((x) => String(x / g)).join(" : ");
  }
  const sum = valid ? p.reduce((a, b) => a + b, 0) : 0;
  const tot = num(total);
  return (
    <Panel className="space-y-4">
      <p className="text-sm font-medium text-text-primary">{t.simplifyTitle}</p>
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full sm:w-64">
          <Input label={t.ratio} value={ratio} onChange={(e) => setRatio(e.target.value)} dir="ltr" className="font-mono" />
        </div>
        <div className="w-full sm:w-44">
          <Input label={t.total} value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" dir="ltr" />
        </div>
      </div>
      {!valid && ratio.trim() && <ErrorText msg={t.invalidRatio} />}
      {valid && (
        <Stats>
          <Stat label={t.simplified} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{simp}</span>} />
          <Stat label={t.asOne} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">1 : {p.slice(1).map((x) => nf(x / p[0], 4)).join(" : ")}</span>} />
          {isFinite(tot) && sum > 0 && <Stat label={t.split} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{p.map((x) => nf((tot * x) / sum, 2)).join(" / ")}</span>} />}
          <Stat label={t.percentages} value={<span dir="ltr" className="font-mono [word-break:normal] [overflow-wrap:anywhere]">{p.map((x) => nf((100 * x) / (sum || 1), 1) + "%").join(" / ")}</span>} />
        </Stats>
      )}
    </Panel>
  );
}

export default function ProportionCalculator({ t }: ToolProps) {
  return (
    <div className="space-y-4">
      <Solver t={t} />
      <Simplify t={t} />
    </div>
  );
}
