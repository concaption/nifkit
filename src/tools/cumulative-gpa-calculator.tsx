"use client";
// Cumulative GPA: combine a current GPA and credits with new terms (each a GPA and credits), credit-weighted,
// and plan ahead: the term GPA needed next to reach a target cumulative GPA.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { ChipGroup, CopyButton, Field, ResultHero, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";

type Term = { id: number; name: string; gpa: string; cr: string };
let uid = 0;
const mk = (name: string, gpa: string, cr: string): Term => ({ id: ++uid, name, gpa, cr });

export default function CumulativeGpaCalculator({ t, c }: ToolProps) {
  const [scale, setScale] = useState(4);
  const [prior, setPrior] = useState("3.2");
  const [priorCr, setPriorCr] = useState("45");
  const [terms, setTerms] = useState<Term[]>(() => [mk("", "3.6", "15"), mk("", "", "15")]);
  const [target, setTarget] = useState("3.4");
  const [nextCr, setNextCr] = useState("15");
  useUrlState({
    s: { value: scale, set: (v: number) => [4, 4.3, 5, 10].includes(v) && setScale(v), default: 4 },
    g: { value: prior.trim(), set: setPrior, default: "3.2" },
    cr: { value: priorCr.trim(), set: setPriorCr, default: "45" },
  });

  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  const res = useMemo(() => {
    let qp = 0,
      cr = 0;
    const pg = num(prior),
      pc = num(priorCr);
    if (pg !== null && pc !== null && pg >= 0 && pg <= scale && pc > 0) {
      qp += pg * pc;
      cr += pc;
    }
    const priorQp = qp,
      priorC = cr;
    let termCr = 0,
      termQp = 0;
    for (const tm of terms) {
      const g = num(tm.gpa),
        k = num(tm.cr);
      if (g === null || k === null || !(g >= 0 && g <= scale) || !(k > 0)) continue;
      termQp += g * k;
      termCr += k;
    }
    qp += termQp;
    cr += termCr;
    if (!cr) return null;
    const cum = qp / cr;
    const tg = num(target),
      nc = num(nextCr);
    let need: number | null = null;
    if (tg !== null && nc !== null && nc > 0) need = (tg * (cr + nc) - qp) / nc;
    return { cum, cr, qp, termGpa: termCr ? termQp / termCr : null, termCr, change: priorC && termCr ? cum - priorQp / priorC : null, need };
  }, [prior, priorCr, terms, target, nextCr, scale]);

  const patch = (id: number, p: Partial<Term>) => setTerms((ts) => ts.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const f = (x: number) => x.toFixed(scale === 10 ? 2 : 2);

  return (
    <div className="space-y-4">
      <Field label={t.scale}>
        <ChipGroup label={t.scale} value={scale} onChange={setScale} options={[4, 4.3, 5, 10].map((s) => ({ value: s, label: s.toFixed(1) }))} />
      </Field>
      <section className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.sofar}</h2>
        <div className="flex flex-wrap gap-3">
          <Num className="w-36" label={t.currentGpa} value={prior} onChange={setPrior} />
          <Num className="w-36" label={t.creditsDone} value={priorCr} onChange={setPriorCr} />
        </div>
        <p className="text-xs text-text-tertiary">{t.sofarHint}</p>
      </section>
      <section className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.newTerms}</h2>
        <ul className="space-y-2">
          {terms.map((tm, i) => (
            <li key={tm.id} className="flex flex-wrap items-end gap-2">
              <input className="field min-w-0 flex-1 basis-40" dir="auto" aria-label={fmt(t.termN, { n: i + 1 })} placeholder={fmt(t.termN, { n: i + 1 })} value={tm.name} onChange={(e) => patch(tm.id, { name: e.target.value })} />
              <Num className="w-24" ariaLabel={t.termGpa} placeholder={t.termGpa} value={tm.gpa} onChange={(v) => patch(tm.id, { gpa: v })} />
              <Num className="w-24" ariaLabel={t.credits} placeholder={t.credits} value={tm.cr} onChange={(v) => patch(tm.id, { cr: v })} />
              <IconButton label={c.remove} onClick={() => setTerms((ts) => ts.filter((x) => x.id !== tm.id))}>
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setTerms((ts) => [...ts, mk("", "", "15")])}>
          <Plus size={15} aria-hidden="true" />
          {t.addTerm}
        </Button>
      </section>
      {res && (
        <div aria-live="polite" className="space-y-4">
          <ResultHero label={t.cumulative} value={f(res.cum)} sub={fmt(t.cumSub, { cr: res.cr, qp: +res.qp.toFixed(2) })} action={<CopyButton text={f(res.cum)} c={c} />} />
          <Stats>
            {res.termGpa !== null && <Stat label={t.newTermsGpa} value={f(res.termGpa)} />}
            {res.change !== null && <Stat label={t.change} value={`${res.change >= 0 ? "+" : ""}${res.change.toFixed(2)}`} />}
            <Stat label={t.totalCredits} value={res.cr} />
          </Stats>
        </div>
      )}
      <section className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.plan}</h2>
        <div className="flex flex-wrap gap-3">
          <Num className="w-36" label={t.target} value={target} onChange={setTarget} />
          <Num className="w-36" label={t.nextCredits} value={nextCr} onChange={setNextCr} />
        </div>
        {res && res.need !== null && (
          <p className="text-sm text-text-primary" aria-live="polite">
            {res.need > scale ? fmt(t.impossible, { need: f(res.need), max: scale }) : res.need <= 0 ? t.already : fmt(t.need, { need: f(res.need), cr: nextCr })}
          </p>
        )}
      </section>
    </div>
  );
}
