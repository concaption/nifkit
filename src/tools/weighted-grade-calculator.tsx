"use client";
// Weighted grade: categories (homework, quizzes, exams...) with a weight and a score (a percentage or points like
// 42/50). Weights that do not add up to 100 are normalised over what is graded so far, and the result shows the
// letter grade and each category's contribution. For "what do I need on the final", final-grade-calculator.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { CopyButton, DataTable, ErrorText, ResultHero, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { bandOf, nice } from "./_tk-study/convert";

type Row = { id: number; name: string; w: string; s: string };
let uid = 0;
const mk = (name: string, w: string, s: string): Row => ({ id: ++uid, name, w, s });
const SAMPLE = () => [mk("Homework", "20", "92"), mk("Quizzes", "15", "41/50"), mk("Midterm", "25", "78"), mk("Project", "15", "88"), mk("Final exam", "25", "")];

/** A score as a percentage: "87", "87%", "42/50" or "42 / 50". */
function scorePct(s: string): number | null {
  const v = s.trim().replace(/%$/, "").replace(",", ".");
  if (!v) return null;
  const m = v.match(/^(-?[\d.]+)\s*\/\s*([\d.]+)$/);
  if (m) {
    const a = Number(m[1]),
      b = Number(m[2]);
    return Number.isFinite(a) && b > 0 && a >= 0 ? (a / b) * 100 : NaN;
  }
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

export default function WeightedGradeCalculator({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>(SAMPLE);
  const patch = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  const res = useMemo(() => {
    let wSum = 0,
      wGraded = 0,
      acc = 0,
      bad = false;
    const parts: { id: number; name: string; w: number; pct: number | null }[] = [];
    for (const r of rows) {
      const w = Number(r.w);
      if (r.w.trim() === "" && r.s.trim() === "") continue;
      if (!Number.isFinite(w) || w < 0) {
        bad = true;
        continue;
      }
      const p = scorePct(r.s);
      if (p !== null && Number.isNaN(p)) bad = true;
      wSum += w;
      if (p !== null && !Number.isNaN(p)) {
        wGraded += w;
        acc += w * p;
        parts.push({ id: r.id, name: r.name, w, pct: p });
      } else parts.push({ id: r.id, name: r.name, w, pct: null });
    }
    if (!wGraded) return { bad, grade: null as number | null, wSum, wGraded, parts };
    return { bad, grade: acc / wGraded, wSum, wGraded, parts };
  }, [rows]);

  const g = res.grade;
  return (
    <div className="space-y-4">
      {g !== null && (
        <ResultHero
          live
          label={t.grade}
          value={`${nice(g)}%`}
          sub={fmt(t.gradeSub, { letter: bandOf(g).g, graded: nice(res.wGraded, 1) })}
          action={<CopyButton text={`${nice(g)}%`} c={c} />}
        />
      )}
      <section className="panel space-y-3">
        <div className="hidden grid-cols-[minmax(0,1fr)_6rem_7rem_2.25rem] gap-2 text-xs font-medium text-text-tertiary sm:grid">
          <span>{t.category}</span>
          <span>{t.weight}</span>
          <span>{t.score}</span>
          <span />
        </div>
        <ul className="space-y-3 sm:space-y-2">
          {rows.map((r, i) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_6rem_2.25rem] gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_7rem_2.25rem]">
              <input className="field col-span-3 sm:col-span-1" dir="auto" aria-label={fmt(t.categoryN, { n: i + 1 })} placeholder={fmt(t.categoryN, { n: i + 1 })} value={r.name} onChange={(e) => patch(r.id, { name: e.target.value })} />
              <Num ariaLabel={t.weight} placeholder={t.weight} value={r.w} onChange={(v) => patch(r.id, { w: v })} suffix="%" />
              <Num ariaLabel={t.score} placeholder={t.scoreHint} value={r.s} onChange={(v) => patch(r.id, { s: v })} />
              <IconButton label={c.remove} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((rs) => [...rs, mk("", "", "")])}>
            <Plus size={15} aria-hidden="true" />
            {t.addCategory}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRows(SAMPLE())}>
            {c.trySample}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setRows([mk("", "", ""), mk("", "", ""), mk("", "", "")])}>
            {c.clear}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.scoreNote}</p>
      </section>
      {res.bad && <ErrorText msg={t.bad} />}
      {g !== null && (
        <>
          <Stats>
            <Stat label={t.weightsTotal} value={`${nice(res.wSum, 1)}%`} />
            <Stat label={t.gradedWeight} value={`${nice(res.wGraded, 1)}%`} />
            <Stat label={t.earned} value={`${nice((g * res.wGraded) / 100, 2)} / ${nice(res.wGraded, 1)}`} />
          </Stats>
          {Math.abs(res.wSum - 100) > 1e-9 && <p className="text-sm text-text-secondary">{fmt(t.normalised, { sum: nice(res.wSum, 1) })}</p>}
          {res.wGraded < res.wSum && <p className="text-sm text-text-secondary">{fmt(t.ungraded, { left: nice(res.wSum - res.wGraded, 1) })}</p>}
          <DataTable
            title={t.breakdown}
            dense
            rows={res.parts}
            rowKey={(r) => r.id}
            columns={[
              { header: t.category, render: (r) => r.name || "-" },
              { header: t.weight, mono: true, align: "end", render: (r) => `${nice(r.w, 1)}%` },
              { header: t.score, mono: true, align: "end", render: (r) => (r.pct === null ? t.notYet : `${nice(r.pct, 1)}%`) },
              { header: t.contribution, mono: true, align: "end", render: (r) => (r.pct === null ? "-" : nice((r.w * r.pct) / res.wGraded, 2)) },
            ]}
          />
        </>
      )}
    </div>
  );
}
