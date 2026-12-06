"use client";
// Three quantities tied by one formula (e.g. CTR = clicks / impressions): pick the one to solve,
// enter the other two.
import { useState, type ReactNode } from "react";
import { Controls, Field, Segmented, type Common } from "../kit";
import { nf, parseNum, plain } from "./num";
import { Headline, Num } from "./ui";

export type SolverVar = { key: string; label: string; suffix?: string; hint?: string; format: (x: number) => string };

export function Solver({
  c,
  vars,
  initial,
  solve,
  solveLabel,
  enterValues,
  extra,
}: {
  c: Common;
  vars: [SolverVar, SolverVar, SolverVar];
  initial: Record<string, string>;
  /** Return the value of `key` from the other values (NaN if impossible). */
  solve: (key: string, v: Record<string, number>) => number;
  solveLabel: string;
  enterValues: string;
  extra?: (v: Record<string, number>) => ReactNode;
}) {
  const [target, setTarget] = useState(vars[0].key);
  const [vals, setVals] = useState(initial);
  const nums: Record<string, number> = {};
  for (const v of vars) nums[v.key] = parseNum(vals[v.key]);
  const others = vars.filter((v) => v.key !== target);
  const ok = others.every((v) => Number.isFinite(nums[v.key]));
  const result = ok ? solve(target, nums) : NaN;
  const full = { ...nums, [target]: result };
  const tv = vars.find((v) => v.key === target)!;
  return (
    <div className="space-y-4">
      <Controls className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={solveLabel} className="col-span-full">
          <Segmented size="field" value={target} onChange={setTarget} label={solveLabel} options={vars.map((v) => ({ value: v.key, label: v.label }))} />
        </Field>
        {others.map((v) => (
          <Num key={v.key} label={v.label} value={vals[v.key] ?? ""} suffix={v.suffix} hint={v.hint} onChange={(s) => setVals((p) => ({ ...p, [v.key]: s }))} />
        ))}
      </Controls>
      {Number.isFinite(result) ? (
        <>
          <Headline label={tv.label} value={tv.format(result)} copy={plain(result)} c={c} />
          {extra?.(full)}
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{enterValues}</p>
      )}
    </div>
  );
}

export const fmtInt = (x: number) => nf(Math.round(x), 0);
