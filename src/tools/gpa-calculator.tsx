"use client";
// GPA / CGPA calculator with country presets (US 4.0 with Honors/AP weighting, India 10-point,
// Pakistan HEC, Bangladesh UGC and SSC/HSC with the 4th subject, Nigeria 5.0, Philippines GWA) or a
// custom scale. Semesters of courses by letter or by marks, cumulative CGPA (with a previous CGPA),
// a planner for the GPA needed next term, and CGPA to percentage. Saved on this device.
import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { SCALES, defaultScale, gradeByLetter, gradeFromMarks, letterFor, scaleOf, type Grade, type Scale } from "./_gpa/scales";

type Course = { id: number; name: string; credits: string; grade: string; marks: string; level: "std" | "honors" | "ap"; fourth: boolean };
type Term = { id: number; name: string; courses: Course[] };
type Data = { terms: Term[]; priorGpa: string; priorCredits: string; target: string; nextCredits: string };
const DKEY = "nifkit:gpa:data";
let uid = Date.now();
const newCourse = (scale: Scale): Course => ({ id: ++uid, name: "", credits: scale.ssc ? "1" : "3", grade: "", marks: "", level: "std", fourth: false });
const newTerm = (scale: Scale, n: number): Term => ({ id: ++uid, name: "", courses: Array.from({ length: n }, () => newCourse(scale)) });
const num = (s: string) => {
  const v = parseFloat(s.replace(",", "."));
  return Number.isFinite(v) ? v : NaN;
};

type TermResult = { gpa: number | null; credits: number; qp: number; failed: boolean };

/** Points for one course, or null if it is not filled in. */
function points(c: Course, s: Scale, mode: "grade" | "marks", weighted: boolean): number | null {
  let g: Grade | undefined;
  if (mode === "marks") {
    const m = num(c.marks);
    if (!Number.isFinite(m)) return null;
    g = gradeFromMarks(s, m);
  } else g = gradeByLetter(s, c.grade);
  if (!g) return null;
  let p = g.p;
  if (weighted && s.weighted && p > 0) p += c.level === "ap" ? 1 : c.level === "honors" ? 0.5 : 0;
  return p;
}

function termResult(t: Term, s: Scale, mode: "grade" | "marks", weighted: boolean): TermResult {
  if (s.ssc) {
    // Bangladesh SSC/HSC: average of the main subjects, the 4th subject adds its points above 2,
    // capped at 5. Failing any main subject makes the GPA 0.
    let sum = 0,
      n = 0,
      bonus = 0,
      failed = false;
    for (const c of t.courses) {
      const p = points(c, s, mode, false);
      if (p === null) continue;
      if (c.fourth) bonus = Math.max(bonus, Math.max(0, p - 2));
      else {
        sum += p;
        n++;
        if (p === 0) failed = true;
      }
    }
    if (!n) return { gpa: null, credits: 0, qp: 0, failed };
    return { gpa: failed ? 0 : Math.min(s.max, (sum + bonus) / n), credits: n, qp: sum + bonus, failed };
  }
  let qp = 0,
    cr = 0;
  for (const c of t.courses) {
    const p = points(c, s, mode, weighted);
    const k = num(c.credits);
    if (p === null || !(k > 0)) continue;
    qp += p * k;
    cr += k;
  }
  return { gpa: cr ? qp / cr : null, credits: cr, qp, failed: false };
}

export default function GpaCalculator({ t, c }: ToolProps) {
  const [s, set, reset, changed] = useStoredSettings("gpa-calculator", {
    scale: "auto",
    mode: "grade" as "grade" | "marks",
    weighted: false,
    decimals: "2",
    custom: "",
  });
  const [cc, setCc] = useState("");
  useEffect(() => {
    const loc = navigator.language || "";
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    const byTz: Record<string, string> = { "Asia/Karachi": "PK", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Dhaka": "BD", "Africa/Lagos": "NG", "Asia/Manila": "PH" };
    setCc(byTz[tz] ?? loc.split("-")[1]?.toUpperCase() ?? "US");
  }, []);
  const custom = useMemo<Scale | undefined>(() => {
    try {
      return s.custom ? (JSON.parse(s.custom) as Scale) : undefined;
    } catch {
      return undefined;
    }
  }, [s.custom]);
  const scaleId = s.scale === "auto" ? defaultScale(cc) : s.scale;
  const scale = useMemo(() => {
    const sc = scaleOf(scaleId, custom);
    // Marks look up the first grade whose minimum they reach, so keep a custom scale sorted.
    return sc === custom ? { ...sc, grades: [...sc.grades].filter((g) => g.g).sort((a, b) => b.min - a.min) } : sc;
  }, [scaleId, custom]);
  const dec = +s.decimals;
  const f = (v: number) => v.toFixed(dec);

  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DKEY);
      if (raw) return setData(JSON.parse(raw) as Data);
    } catch {}
    setData(null);
  }, []);
  // First visit (or after clearing): one term with five empty courses.
  useEffect(() => {
    if (data === null && cc) setData({ terms: [newTerm(scale, 5)], priorGpa: "", priorCredits: "", target: "", nextCredits: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, cc]);
  useEffect(() => {
    if (!data) return;
    try {
      localStorage.setItem(DKEY, JSON.stringify(data));
    } catch {}
  }, [data]);

  const update = (fn: (d: Data) => Data) => setData((d) => (d ? fn(d) : d));
  const setCourse = (tid: number, cid: number, patch: Partial<Course>) => update((d) => ({ ...d, terms: d.terms.map((tm) => (tm.id !== tid ? tm : { ...tm, courses: tm.courses.map((x) => (x.id === cid ? { ...x, ...patch } : x)) })) }));

  const results = useMemo(() => (data ? data.terms.map((tm) => termResult(tm, scale, s.mode, s.weighted)) : []), [data, scale, s.mode, s.weighted]);
  const prior = data ? { gpa: num(data.priorGpa), cr: num(data.priorCredits) } : { gpa: NaN, cr: NaN };
  const hasPrior = Number.isFinite(prior.gpa) && prior.cr > 0;
  const totQp = results.reduce((a, r) => a + r.qp, 0) + (hasPrior ? prior.gpa * prior.cr : 0);
  const totCr = results.reduce((a, r) => a + r.credits, 0) + (hasPrior ? prior.cr : 0);
  const cgpa = !scale.ssc && totCr ? totQp / totCr : null;
  const lastGpa = [...results].reverse().find((r) => r.gpa !== null)?.gpa ?? null;
  const shown = scale.ssc ? lastGpa : cgpa;
  const maxP = scale.weighted && s.weighted ? scale.max + 1 : scale.max;
  const best = scale.lowerBetter ? Math.min(...scale.grades.map((g) => g.p)) : maxP;
  const worst = scale.lowerBetter ? Math.max(...scale.grades.map((g) => g.p)) : 0;

  // Planner: GPA needed next term for a target CGPA.
  const target = data ? num(data.target) : NaN;
  const next = data ? num(data.nextCredits) : NaN;
  const need = Number.isFinite(target) && next > 0 ? (target * (totCr + next) - totQp) / next : null;
  const reachable = need !== null && (scale.lowerBetter ? need >= best - 1e-9 : need <= best + 1e-9);
  const already = need !== null && (scale.lowerBetter ? need >= worst : need <= worst);

  const scaleName = (id: string) => t[`scale_${id}`] ?? id;
  const summary = shown !== null ? fmt(scale.ssc ? t.shareSsc : t.share, { gpa: f(shown), scale: scaleName(scaleId), credits: totCr }) : "";

  if (!data) return <div className="panel h-72 skeleton" aria-busy="true" />;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {/* Summary */}
        <section aria-label={t.summary} className="panel space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
            <div>
              <div className="text-sm text-text-secondary">{scale.ssc ? t.gpa : scale.lowerBetter ? t.gwa : t.cgpa}</div>
              <div className="text-5xl font-bold tabular-nums text-brand-primary">
                {shown !== null ? f(shown) : "-"}
                {!scale.lowerBetter && <span className="ms-1.5 text-xl font-semibold text-text-tertiary">/ {f(maxP)}</span>}
              </div>
              {scale.lowerBetter && <div className="text-xs text-text-tertiary">{t.lowerBetter}</div>}
            </div>
            {shown !== null && (
              <div className="pb-1.5 text-sm text-text-secondary">
                {fmt(t.about, { g: letterFor(scale, shown) })}
                {!scale.ssc && <span className="ms-3">{fmt(t.creditsTotal, { n: +totCr.toFixed(2) })}</span>}
              </div>
            )}
            {summary && <CopyButton text={summary} c={c} className="ms-auto self-center" />}
          </div>
          {results.length > 1 && (
            <div className="flex items-end gap-1.5" aria-hidden="true">
              {results.map((r, i) => (
                <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <div className="text-[11px] tabular-nums text-text-secondary">{r.gpa !== null ? f(r.gpa) : "-"}</div>
                  <div className="h-14 w-full overflow-hidden rounded-md bg-surface-section">
                    <div className="mt-auto h-full w-full origin-bottom rounded-md bg-brand-primary/80" style={{ transform: `scaleY(${r.gpa !== null ? (scale.lowerBetter ? (worst - r.gpa) / (worst - best) : r.gpa / maxP) : 0})` }} />
                  </div>
                  <div className="truncate text-[11px] text-text-tertiary">{data.terms[i].name || fmt(t.termN, { n: i + 1 })}</div>
                </div>
              ))}
            </div>
          )}
          {scaleId === "in10" && cgpa !== null && (
            <Stats className="lg:grid-cols-2">
              <Stat label={t.pctCbse} value={`${(cgpa * 9.5).toFixed(2)}%`} hint={t.pctCbseHint} />
              <Stat label={t.pctAicte} value={`${Math.max(0, (cgpa - 0.75) * 10).toFixed(2)}%`} hint={t.pctAicteHint} />
            </Stats>
          )}
        </section>

        {/* Terms */}
        {data.terms.map((tm, ti) => {
          const r = results[ti];
          return (
            <section key={tm.id} aria-label={tm.name || fmt(t.termN, { n: ti + 1 })} className="panel space-y-3">
              <div className="flex items-center gap-2">
                <input
                  value={tm.name}
                  placeholder={fmt(scale.ssc ? t.examN : t.termN, { n: ti + 1 })}
                  onChange={(e) => update((d) => ({ ...d, terms: d.terms.map((x) => (x.id === tm.id ? { ...x, name: e.target.value } : x)) }))}
                  aria-label={t.termName}
                  className="min-w-0 flex-1 rounded-lg bg-transparent px-1 text-base font-semibold text-text-primary outline-none placeholder:text-text-primary focus:bg-surface-section"
                />
                <span className="text-sm tabular-nums text-text-secondary">
                  {scale.ssc ? t.gpa : scale.lowerBetter ? t.gwa : t.termGpa} <b className="text-lg text-text-primary">{r.gpa !== null ? f(r.gpa) : "-"}</b>
                </span>
                {data.terms.length > 1 && (
                  <IconButton label={t.removeTerm} size="sm" onClick={() => update((d) => ({ ...d, terms: d.terms.filter((x) => x.id !== tm.id) }))}>
                    <Trash2 size={15} />
                  </IconButton>
                )}
              </div>
              {r.failed && <p className="text-sm text-semantic-error">{t.sscFail}</p>}
              <div className="space-y-2">
                <div className="hidden grid-cols-[minmax(0,1fr)_5.5rem_8rem_2rem] gap-2 px-1 text-xs text-text-tertiary sm:grid">
                  <span>{scale.ssc ? t.subject : t.course}</span>
                  <span>{scale.ssc ? "" : t.credits}</span>
                  <span>{s.mode === "marks" ? t.marks : t.grade}</span>
                  <span />
                </div>
                {tm.courses.map((co, ci) => {
                  const p = points(co, scale, s.mode, s.weighted);
                  const markGrade = s.mode === "marks" && Number.isFinite(num(co.marks)) ? gradeFromMarks(scale, num(co.marks)).g : null;
                  return (
                    <div key={co.id} className="grid grid-cols-[minmax(0,1fr)_5.5rem_8rem_2rem] items-center gap-2 max-sm:grid-cols-[minmax(0,1fr)_4.5rem_6.5rem_2rem]">
                      <input
                        value={co.name}
                        placeholder={fmt(scale.ssc ? t.subjectN : t.courseN, { n: ci + 1 })}
                        onChange={(e) => setCourse(tm.id, co.id, { name: e.target.value })}
                        aria-label={t.course}
                        className="h-10 min-w-0 rounded-lg border border-border bg-surface-card px-3 text-sm text-text-primary outline-none focus:border-brand-primary"
                      />
                      {scale.ssc ? (
                        <label className="flex h-10 items-center justify-center gap-1 text-xs text-text-secondary" title={t.fourthHint}>
                          <input type="checkbox" className="accent-[var(--color-brand-primary)]" checked={co.fourth} onChange={(e) => setCourse(tm.id, co.id, { fourth: e.target.checked })} />
                          {t.fourth}
                        </label>
                      ) : (
                        <input
                          inputMode="decimal"
                          value={co.credits}
                          onChange={(e) => setCourse(tm.id, co.id, { credits: e.target.value })}
                          aria-label={t.credits}
                          className="h-10 min-w-0 rounded-lg border border-border bg-surface-card px-3 text-center text-sm tabular-nums text-text-primary outline-none focus:border-brand-primary"
                        />
                      )}
                      {s.mode === "marks" ? (
                        <div className="relative">
                          <input
                            inputMode="decimal"
                            value={co.marks}
                            placeholder="%"
                            onChange={(e) => setCourse(tm.id, co.id, { marks: e.target.value })}
                            aria-label={t.marks}
                            className="h-10 w-full rounded-lg border border-border bg-surface-card ps-3 pe-12 text-sm tabular-nums text-text-primary outline-none focus:border-brand-primary"
                          />
                          {markGrade && <span className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded bg-surface-section px-1.5 text-xs font-semibold text-text-secondary">{markGrade}</span>}
                        </div>
                      ) : (
                        <Select size="sm" aria-label={t.grade} value={co.grade} placeholder={t.pick} onChange={(v) => setCourse(tm.id, co.id, { grade: v })} options={scale.grades.map((g) => ({ value: g.g, label: g.g, description: String(g.p) }))} panelMinWidth={150} />
                      )}
                      <IconButton label={t.removeCourse} size="sm" onClick={() => update((d) => ({ ...d, terms: d.terms.map((x) => (x.id === tm.id ? { ...x, courses: x.courses.filter((y) => y.id !== co.id) } : x)) }))}>
                        <Trash2 size={14} />
                      </IconButton>
                      {scale.weighted && s.weighted && (
                        <div className="col-span-4 -mt-1 flex items-center gap-2 ps-1">
                          <Segmented
                            label={t.level}
                            value={co.level}
                            onChange={(v) => setCourse(tm.id, co.id, { level: v })}
                            options={[
                              { value: "std", label: t.levelStd },
                              { value: "honors", label: t.levelHonors },
                              { value: "ap", label: t.levelAp },
                            ]}
                          />
                          {p !== null && <span className="text-xs tabular-nums text-text-tertiary">{fmt(t.pointsN, { n: p.toFixed(1) })}</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => update((d) => ({ ...d, terms: d.terms.map((x) => (x.id === tm.id ? { ...x, courses: [...x.courses, newCourse(scale)] } : x)) }))}>
                <Plus size={15} aria-hidden="true" />
                {scale.ssc ? t.addSubject : t.addCourse}
              </Button>
            </section>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => update((d) => ({ ...d, terms: [...d.terms, newTerm(scale, 4)] }))}>
            <Plus size={16} aria-hidden="true" />
            {scale.ssc ? t.addExam : t.addTerm}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              try {
                localStorage.removeItem(DKEY);
              } catch {}
              setData({ terms: [newTerm(scale, 5)], priorGpa: "", priorCredits: "", target: "", nextCredits: "" });
            }}
          >
            {t.clearAll}
          </Button>
        </div>

        {!scale.ssc && (
          <div className="grid gap-4 md:grid-cols-2">
            <section aria-label={t.previous} className="panel space-y-3">
              <h2 className="text-sm font-semibold text-text-primary">{t.previous}</h2>
              <p className="text-xs text-text-tertiary">{t.previousHint}</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label={scale.lowerBetter ? t.gwa : t.cgpa} value={data.priorGpa} onChange={(v) => update((d) => ({ ...d, priorGpa: v }))} />
                <Field label={t.creditsDone} value={data.priorCredits} onChange={(v) => update((d) => ({ ...d, priorCredits: v }))} />
              </div>
            </section>
            <section aria-label={t.planner} className="panel space-y-3">
              <h2 className="text-sm font-semibold text-text-primary">{t.planner}</h2>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t.targetCgpa} value={data.target} onChange={(v) => update((d) => ({ ...d, target: v }))} />
                <Field label={t.nextCredits} value={data.nextCredits} onChange={(v) => update((d) => ({ ...d, nextCredits: v }))} />
              </div>
              {need !== null && (
                <p className={cn("rounded-lg px-3 py-2 text-sm", already ? "bg-semantic-success-muted text-semantic-success-muted-foreground" : reachable ? "bg-surface-section text-text-primary" : "bg-semantic-error-muted text-semantic-error-muted-foreground")} aria-live="polite">
                  {already ? t.planAlready : reachable ? fmt(t.planNeed, { gpa: f(need), credits: next }) : fmt(t.planImpossible, { gpa: f(need), max: f(best) })}
                </p>
              )}
            </section>
          </div>
        )}

        <details className="panel text-sm">
          <summary className="cursor-pointer font-semibold text-text-primary">{fmt(t.scaleTable, { scale: scaleName(scaleId) })}</summary>
          <table className="mt-3 w-full tabular-nums">
            <thead>
              <tr className="text-xs text-text-tertiary">
                <th className="py-1 text-start font-medium">{t.grade}</th>
                <th className="py-1 text-start font-medium">{t.pointsCol}</th>
                <th className="py-1 text-start font-medium">{t.marksCol}</th>
              </tr>
            </thead>
            <tbody>
              {scale.grades.map((g, i) => (
                <tr key={g.g} className="border-t border-border">
                  <td className="py-1.5 font-semibold text-text-primary">{g.g}</td>
                  <td className="py-1.5 text-text-secondary">{g.p}</td>
                  <td className="py-1.5 text-text-secondary">{i === 0 ? `${g.min}+` : `${g.min} - ${scale.grades[i - 1].min - 1}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-text-tertiary">{t.scaleNote}</p>
        </details>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.scaleGroup}>
          <Select
            label={t.scaleLabel}
            value={s.scale}
            onChange={(v) => set({ scale: v })}
            options={[{ value: "auto", label: fmt(t.scaleAuto, { scale: scaleName(defaultScale(cc)) }) }, ...SCALES.map((x) => ({ value: x.id, label: scaleName(x.id), description: t[`scaleHint_${x.id}`] })), ...(custom ? [{ value: "custom", label: t.scale_custom }] : [])]}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              const base = { ...scaleOf(scaleId === "custom" ? "us" : scaleId), id: "custom" };
              set({ custom: JSON.stringify(base), scale: "custom" });
            }}
          >
            {t.makeCustom}
          </Button>
          {scaleId === "custom" && custom && <CustomEditor scale={custom} t={t} onChange={(sc) => set({ custom: JSON.stringify(sc) })} />}
        </Group>
        <Group title={t.inputGroup}>
          <div className="space-y-1.5">
            <span className="label">{t.enterBy}</span>
            <Segmented
              label={t.enterBy}
              value={s.mode}
              onChange={(v) => set({ mode: v })}
              options={[
                { value: "grade", label: t.byGrade },
                { value: "marks", label: t.byMarks },
              ]}
            />
          </div>
          {scale.weighted && <Toggle label={t.weighted} hint={t.weightedHint} v={s.weighted} set={(v) => set({ weighted: v })} />}
          <div className="space-y-1.5">
            <span className="label">{t.decimals}</span>
            <Segmented label={t.decimals} value={s.decimals} onChange={(v) => set({ decimals: v })} options={["1", "2", "3"].map((v) => ({ value: v, label: v }))} />
          </div>
        </Group>
      </SettingsPanel>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="space-y-1">
      <span className="label">{label}</span>
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 w-full rounded-lg border border-border bg-surface-card px-3 text-sm tabular-nums text-text-primary outline-none focus:border-brand-primary" />
    </label>
  );
}

/** Edit a custom scale: grade label, points and lowest mark, one row each. */
function CustomEditor({ scale, t, onChange }: { scale: Scale; t: Record<string, string>; onChange: (s: Scale) => void }) {
  const setRow = (i: number, patch: Partial<Grade>) => onChange({ ...scale, grades: scale.grades.map((g, k) => (k === i ? { ...g, ...patch } : g)) });
  const cell = "h-8 w-full min-w-0 rounded-md border border-border bg-surface-card px-2 text-xs tabular-nums text-text-primary outline-none focus:border-brand-primary";
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[1fr_1fr_1fr_1.5rem] gap-1.5 text-[11px] text-text-tertiary">
        <span>{t.grade}</span>
        <span>{t.pointsCol}</span>
        <span>{t.minMark}</span>
        <span />
      </div>
      {scale.grades.map((g, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_1fr_1.5rem] items-center gap-1.5">
          <input className={cell} value={g.g} aria-label={t.grade} onChange={(e) => setRow(i, { g: e.target.value })} />
          <input className={cell} inputMode="decimal" value={g.p} aria-label={t.pointsCol} onChange={(e) => setRow(i, { p: num(e.target.value) || 0 })} />
          <input className={cell} inputMode="decimal" value={g.min} aria-label={t.minMark} onChange={(e) => setRow(i, { min: num(e.target.value) || 0 })} />
          <button type="button" aria-label={t.removeCourse} className="text-text-tertiary hover:text-semantic-error" onClick={() => onChange({ ...scale, grades: scale.grades.filter((_, k) => k !== i) })}>
            ×
          </button>
        </div>
      ))}
      <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...scale, grades: [...scale.grades, { g: "", p: 0, min: 0 }] })}>
        {t.addRow}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-[11px] text-text-tertiary">{t.maxPoints}</span>
          <input className={cell} inputMode="decimal" value={scale.max} onChange={(e) => onChange({ ...scale, max: num(e.target.value) || 4 })} />
        </label>
        <label className="flex items-end gap-1.5 pb-1.5 text-[11px] text-text-secondary">
          <input type="checkbox" className="accent-[var(--color-brand-primary)]" checked={!!scale.lowerBetter} onChange={(e) => onChange({ ...scale, lowerBetter: e.target.checked })} />
          {t.lowerBetter}
        </label>
      </div>
    </div>
  );
}
