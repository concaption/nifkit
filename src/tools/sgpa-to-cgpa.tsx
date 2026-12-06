"use client";
// SGPA to CGPA: each semester's SGPA and credits, credit-weighted (the usual university rule) or a simple
// average when credits are not known, then the CGPA as a percentage through the CGPA presets.
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Trash2 } from "@/components/icons";
import { ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, Segmented, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { CGPA_PRESETS, nice } from "./_tk-study/convert";

type Sem = { id: number; g: string; cr: string };
let uid = 0;
const mk = (g: string, cr: string): Sem => ({ id: ++uid, g, cr });
type Mode = "weighted" | "simple";

export default function SgpaToCgpa({ t, c }: ToolProps) {
  const [sems, setSems] = useState<Sem[]>(() => [mk("8.2", "22"), mk("7.9", "24"), mk("8.6", "23"), mk("", "")]);
  const [mode, setMode] = useState<Mode>("weighted");
  const [preset, setPreset] = useState("cbse");
  useUrlState({
    m: { value: mode, set: (v: string) => (v === "simple" || v === "weighted") && setMode(v), default: "weighted" as Mode },
    p: { value: preset, set: setPreset, default: "cbse", maxLen: 12 },
  });
  const P = CGPA_PRESETS.find((p) => p.id === preset && p.max === 10) ?? CGPA_PRESETS[0];

  const res = useMemo(() => {
    const ok = sems.map((s, i) => ({ i, g: Number(s.g), cr: Number(s.cr), hasG: s.g.trim() !== "", hasCr: s.cr.trim() !== "" })).filter((s) => s.hasG && Number.isFinite(s.g) && s.g >= 0 && s.g <= 10);
    if (!ok.length) return null;
    const missingCr = ok.some((s) => !s.hasCr || !(s.cr > 0));
    const useW = mode === "weighted" && !missingCr;
    const cr = ok.reduce((a, s) => a + (useW ? s.cr : 1), 0);
    const pts = ok.reduce((a, s) => a + s.g * (useW ? s.cr : 1), 0);
    return { cgpa: pts / cr, cr, pts, rows: ok, useW, fellBack: mode === "weighted" && missingCr };
  }, [sems, mode]);
  const bad = sems.some((s) => s.g.trim() !== "" && !(Number(s.g) >= 0 && Number(s.g) <= 10));
  const patch = (id: number, p: Partial<Sem>) => setSems((ss) => ss.map((x) => (x.id === id ? { ...x, ...p } : x)));

  return (
    <div className="space-y-4">
      <section className="panel space-y-3">
        <Field label={t.method}>
          <Segmented<Mode>
            size="field"
            value={mode}
            onChange={setMode}
            options={[
              { value: "weighted", label: t.m_weighted },
              { value: "simple", label: t.m_simple },
            ]}
          />
        </Field>
        <ul className="space-y-2">
          {sems.map((s, i) => (
            <li key={s.id} className="flex flex-wrap items-end gap-2">
              <span className="w-24 pb-2 text-sm text-text-secondary">{fmt(t.semN, { n: i + 1 })}</span>
              <Num className="w-28" ariaLabel={fmt(t.sgpaN, { n: i + 1 })} placeholder="SGPA" value={s.g} onChange={(v) => patch(s.id, { g: v })} />
              {mode === "weighted" && <Num className="w-28" ariaLabel={fmt(t.creditsN, { n: i + 1 })} placeholder={t.credits} value={s.cr} onChange={(v) => patch(s.id, { cr: v })} />}
              <IconButton label={c.remove} onClick={() => setSems((ss) => ss.filter((x) => x.id !== s.id))}>
                <Trash2 size={16} />
              </IconButton>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setSems((ss) => [...ss, mk("", "")])}>
            <Plus size={15} aria-hidden="true" />
            {t.addSem}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSems([mk("8.2", "22"), mk("7.9", "24"), mk("8.6", "23"), mk("7.4", "21")])}>
            {c.trySample}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSems([mk("", ""), mk("", "")])}>
            {c.clear}
          </Button>
        </div>
        {bad && <ErrorText msg={t.badSgpa} />}
      </section>
      {res && (
        <div className="space-y-4" aria-live="polite">
          <ResultHero
            label="CGPA"
            value={nice(res.cgpa)}
            sub={res.useW ? fmt(t.subW, { pts: nice(res.pts, 2), cr: res.cr }) : fmt(t.subS, { n: res.rows.length })}
            action={<CopyButton text={nice(res.cgpa)} c={c} />}
          />
          {res.fellBack && <p className="text-sm text-text-secondary">{t.fellBack}</p>}
          <Stats>
            <Stat label={t.percentage} value={`${nice(P.toPct(res.cgpa))}%`} />
            <Stat label={t.semesters} value={res.rows.length} />
            {res.useW && <Stat label={t.totalCredits} value={res.cr} />}
          </Stats>
          <Field label={t.pctFormula}>
            <ChipGroup label={t.pctFormula} value={preset} onChange={setPreset} options={CGPA_PRESETS.filter((p) => p.max === 10).map((p) => ({ value: p.id, label: t[`p_${p.id}`] }))} />
          </Field>
          <p className="text-xs text-text-tertiary" dir="ltr">
            {P.formula}
          </p>
          {res.useW && (
            <DataTable
              title={t.working}
              dense
              rows={res.rows}
              rowKey={(r) => r.i}
              columns={[
                { header: t.semester, render: (r) => fmt(t.semN, { n: r.i + 1 }) },
                { header: "SGPA", mono: true, align: "end", render: (r) => r.g },
                { header: t.credits, mono: true, align: "end", render: (r) => r.cr },
                { header: t.points, mono: true, align: "end", render: (r) => nice(r.g * r.cr) },
              ]}
            />
          )}
        </div>
      )}
    </div>
  );
}
