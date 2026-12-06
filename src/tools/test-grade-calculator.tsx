"use client";
// Test grade: number of questions (or total points) and how many were wrong gives the score, percentage and letter
// grade, plus a grading table for every possible number wrong (the teacher's "easy grader" chart).
import { useMemo, useState } from "react";
import { Check, CopyButton, DataTable, ErrorText, Field, MoreOptions, ResultHero, Segmented, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { bandOf, nice } from "./_tk-study/convert";

type By = "wrong" | "right";

export default function TestGradeCalculator({ t, c }: ToolProps) {
  const [total, setTotal] = useState("25");
  const [count, setCount] = useState("4");
  const [by, setBy] = useState<By>("wrong");
  const [half, setHalf] = useState("0");
  const [pts, setPts] = useState("1");
  const [halfStep, setHalfStep] = useState(false);
  useUrlState({
    q: { value: total.trim(), set: setTotal, default: "25" },
    w: { value: count.trim(), set: setCount, default: "4" },
    by: { value: by, set: (v: string) => (v === "wrong" || v === "right") && setBy(v), default: "wrong" as By },
  });

  const Q = Number(total),
    n = Number(count),
    h = half.trim() === "" ? 0 : Number(half),
    p = Number(pts) || 1;
  const err =
    !Number.isInteger(Q) || Q < 1 || Q > 1000
      ? t.badTotal
      : count.trim() === "" || !Number.isFinite(n) || n < 0 || n > Q
        ? fmt(t.badCount, { q: Q })
        : !Number.isFinite(h) || h < 0 || h + (by === "wrong" ? n : Q - n) > Q
          ? t.badHalf
          : null;
  const wrong = by === "wrong" ? n : Q - n;
  const earned = err ? 0 : (Q - wrong - h) * p + h * p * 0.5;
  const max = Q * p;
  const pct = err ? 0 : (earned / max) * 100;

  const table = useMemo(() => {
    if (!Number.isInteger(Q) || Q < 1 || Q > 1000) return [];
    const step = halfStep ? 0.5 : 1;
    const out: { w: number; pct: number }[] = [];
    for (let w = 0; w <= Q + 1e-9; w += step) out.push({ w, pct: ((Q - w) / Q) * 100 });
    return out;
  }, [Q, halfStep]);

  const value = `${nice(pct, 1)}%`;
  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Num className="w-40" label={t.total} value={total} onChange={setTotal} />
          <Num className="w-40" label={by === "wrong" ? t.wrong : t.right} value={count} onChange={setCount} />
        </div>
        <Field label={t.enter}>
          <Segmented<By>
            size="field"
            value={by}
            onChange={setBy}
            options={[
              { value: "wrong", label: t.by_wrong },
              { value: "right", label: t.by_right },
            ]}
          />
        </Field>
        <MoreOptions c={c}>
          <div className="flex flex-wrap items-end gap-3">
            <Num className="w-40" label={t.half} hint={t.halfHint} value={half} onChange={setHalf} />
            <Num className="w-40" label={t.points} value={pts} onChange={setPts} />
          </div>
        </MoreOptions>
      </div>
      {err ? (
        <ErrorText msg={err} />
      ) : (
        <div className="space-y-4" aria-live="polite">
          <ResultHero label={t.score} value={value} sub={fmt(t.scoreSub, { letter: bandOf(pct).g, right: nice(Q - wrong - h, 1), q: Q })} action={<CopyButton text={value} c={c} />} />
          <Stats>
            <Stat label={t.pointsEarned} value={`${nice(earned, 2)} / ${nice(max, 2)}`} />
            <Stat label={t.letter} value={bandOf(pct).g} />
            <Stat label={t.perQuestion} value={`${nice(100 / Q, 2)}%`} />
          </Stats>
        </div>
      )}
      {table.length > 0 && (
        <>
          <Check label={t.halfSteps} v={halfStep} set={setHalfStep} />
          <DataTable
            title={fmt(t.table, { q: Q })}
            dense
            rows={table}
            rowKey={(r) => r.w}
            rowClassName={(r) => (!err && Math.abs(r.w - wrong - h / 2) < 1e-9 ? "bg-brand-primary-light/40" : undefined)}
            columns={[
              { header: t.wrongCol, mono: true, render: (r) => r.w },
              { header: t.rightCol, mono: true, render: (r) => nice(Q - r.w, 1) },
              { header: t.pctCol, mono: true, align: "end", render: (r) => `${nice(r.pct, 1)}%` },
              { header: t.letter, align: "end", render: (r) => bandOf(r.pct).g },
            ]}
          />
        </>
      )}
    </div>
  );
}
