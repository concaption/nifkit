"use client";
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Plus, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { dayOf, saveFile } from "@/lib/focus/idb";
import { cn } from "@/lib/utils";
import { buildPlan, toCsv, toIcs, type PlanInput, type Subject } from "./_focus/planner";
import { CopyButton, ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { intlLocale } from "@/lib/i18n";

// Study planner: exam date + subjects (weighted by difficulty) -> a backwards schedule of study sessions with
// review days before the exam. Export to calendar (.ics), CSV or text. Inputs saved in "nifkit:study-planner".
const KEY = "nifkit:study-planner";
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return dayOf(d);
};
const sid = () => Math.random().toString(36).slice(2, 9);
const DEF = (): PlanInput => ({ start: dayOf(), exam: inDays(21), subjects: [], hours: 2, session: 50, brk: 10, at: "17:00", off: [], review: 2 });

function clean(v: unknown, d: PlanInput): PlanInput {
  const r = (v ?? {}) as Partial<PlanInput>;
  const day = (x: unknown, f: string) => (typeof x === "string" && /^\d{4}-\d\d-\d\d$/.test(x) ? x : f);
  return {
    start: d.start > day(r.start, d.start) ? d.start : day(r.start, d.start),
    exam: day(r.exam, d.exam),
    subjects: Array.isArray(r.subjects) ? r.subjects.filter((s) => s && typeof s.name === "string").slice(0, 30).map((s) => ({ id: String(s.id || sid()), name: s.name.slice(0, 60), weight: Math.max(1, Math.min(5, Math.round(Number(s.weight) || 3))) })) : d.subjects,
    hours: Number.isFinite(r.hours) ? Math.max(0.5, Math.min(14, Number(r.hours))) : d.hours,
    session: [25, 30, 45, 50, 60, 90].includes(Number(r.session)) ? Number(r.session) : d.session,
    brk: [0, 5, 10, 15, 20].includes(Number(r.brk)) ? Number(r.brk) : d.brk,
    at: typeof r.at === "string" && /^\d\d:\d\d$/.test(r.at) ? r.at : d.at,
    off: Array.isArray(r.off) ? r.off.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6) : d.off,
    review: Number.isFinite(r.review) ? Math.max(0, Math.min(14, Math.round(Number(r.review)))) : d.review,
  };
}

export default function StudyPlanner({ t, c }: ToolProps) {
  const [inp, setInp] = useState<PlanInput>(DEF);
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("");
  const [weight, setWeight] = useState("3");
  useEffect(() => {
    try {
      setInp(clean(JSON.parse(localStorage.getItem(KEY) || "null"), DEF()));
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(inp));
    } catch {}
  }, [inp, ready]);
  const set = (p: Partial<PlanInput>) => setInp((x) => ({ ...x, ...p }));
  const plan = useMemo(() => buildPlan(inp), [inp]);
  const locale = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || "en" : "en";
  const wd = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const dfmt = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" });
  const parse = (k: string) => {
    const [y, m, d] = k.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const weekdays = [1, 2, 3, 4, 5, 6, 0];
  const labels = { study: t.study, review: t.review, exam: t.examEvent };
  const today = dayOf();
  const hours = (min: number) => fmt(t.hoursN, { n: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(min / 60) });
  const asText = plan.days.map((d) => `${dfmt.format(parse(d.date))}\n${d.sessions.map((s) => `  ${s.start}-${s.end}  ${s.kind === "review" ? t.review + ": " : ""}${s.subject}`).join("\n")}`).join("\n\n") + `\n\n${dfmt.format(parse(inp.exam))}  ${t.examEvent}\n`;
  const add = () => {
    if (!name.trim() || inp.subjects.length >= 30) return;
    set({ subjects: [...inp.subjects, { id: sid(), name: name.trim().slice(0, 60), weight: Number(weight) }] });
    setName("");
  };
  const weightOpts = [1, 2, 3, 4, 5].map((w) => ({ value: String(w), label: t[`w${w}`] }));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel space-y-3" aria-labelledby="sp-when">
          <h2 id="sp-when" className="text-[14px] font-semibold text-text-primary">
            {t.when}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePicker label={t.startDate} value={inp.start} onChange={(v) => v && set({ start: v })} min={today} />
            <DatePicker label={t.examDate} value={inp.exam} onChange={(v) => v && set({ exam: v })} min={inp.start} />
            <NumberField label={t.hoursPerDay} value={inp.hours} onChange={(v) => v && set({ hours: v })} min={0.5} max={14} step={0.5} suffix="h" />
            <TimePicker label={t.startTime} value={inp.at} onChange={(v) => v && set({ at: v })} step={15} />
            <Select size="sm" label={t.sessionLen} value={String(inp.session)} onChange={(v) => set({ session: Number(v) })} options={[25, 30, 45, 50, 60, 90].map((m) => ({ value: String(m), label: fmt(t.minN, { n: m }) }))} />
            <Select size="sm" label={t.breakLen} value={String(inp.brk)} onChange={(v) => set({ brk: Number(v) })} options={[0, 5, 10, 15, 20].map((m) => ({ value: String(m), label: fmt(t.minN, { n: m }) }))} />
            <NumberField label={t.reviewDays} value={inp.review} onChange={(v) => v != null && set({ review: v })} min={0} max={14} hint={t.reviewHint} />
          </div>
          <fieldset>
            <legend className="label mb-1.5">{t.daysOff}</legend>
            <div className="flex flex-wrap gap-1.5">
              {weekdays.map((d) => {
                const on = inp.off.includes(d);
                const date = new Date(2024, 0, 7 + d); // 2024-01-07 is a Sunday
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set({ off: on ? inp.off.filter((x) => x !== d) : [...inp.off, d] })}
                    className={cn(
                      "h-9 min-w-11 rounded-xl border px-2 text-[12.5px] font-medium focus-visible:shadow-focus focus-visible:outline-none touch:h-11",
                      on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                    )}
                  >
                    {wd.format(date)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </section>
        <section className="panel space-y-3" aria-labelledby="sp-subjects">
          <h2 id="sp-subjects" className="text-[14px] font-semibold text-text-primary">
            {t.subjects}
          </h2>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.subjectPh} aria-label={t.subject} maxLength={60} dir="auto" className="field h-9 min-w-0 flex-[2_1_10rem]" />
            <Select size="sm" aria-label={t.weight} value={weight} onChange={setWeight} options={weightOpts} containerClassName="w-36" />
            <Button type="submit" size="sm" variant="primary" className="gap-1.5" disabled={!name.trim()}>
              <Plus size={14} aria-hidden="true" />
              {t.add}
            </Button>
          </form>
          {!inp.subjects.length ? (
            <p className="text-[13px] text-text-tertiary">{t.noSubjects}</p>
          ) : (
            <ul className="space-y-1.5">
              {inp.subjects.map((s: Subject) => (
                <li key={s.id} className="flex items-center gap-2 rounded-xl border border-border bg-surface-card px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-[13.5px] text-text-primary" dir="auto">
                    {s.name}
                  </span>
                  <Select size="sm" aria-label={fmt(t.weightOf, { name: s.name })} value={String(s.weight)} onChange={(v) => set({ subjects: inp.subjects.map((x) => (x.id === s.id ? { ...x, weight: Number(v) } : x)) })} options={weightOpts} containerClassName="w-36" />
                  <IconButton label={fmt(t.removeSubject, { name: s.name })} size="sm" variant="danger" onClick={() => set({ subjects: inp.subjects.filter((x) => x.id !== s.id) })}>
                    <X aria-hidden="true" />
                  </IconButton>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[12.5px] leading-5 text-text-tertiary">{t.weightHint}</p>
        </section>
      </div>

      {plan.error ? (
        plan.error === "noSubjects" ? null : <ErrorText msg={t[`err_${plan.error}`]} />
      ) : (
        <section className="panel space-y-4" aria-labelledby="sp-plan">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="sp-plan" className="text-[14px] font-semibold text-text-primary">
              {t.plan}
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" className="gap-1.5" onClick={() => saveFile(toIcs(plan, inp.exam, labels), "study-plan.ics", "text/calendar;charset=utf-8")}>
                <CalendarPlus size={14} aria-hidden="true" />
                {t.ics}
              </Button>
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => saveFile(toCsv(plan, labels), "study-plan.csv", "text/csv;charset=utf-8")}>
                <Download size={14} aria-hidden="true" />
                CSV
              </Button>
              <CopyButton text={asText} c={c} />
            </div>
          </div>
          <Stats>
            <Stat label={t.statDays} value={plan.days.length} />
            <Stat label={t.statSessions} value={plan.days.reduce((a, d) => a + d.sessions.length, 0)} />
            <Stat label={t.statHours} value={hours(plan.totalMin)} />
          </Stats>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(plan.perSubject).map(([n, min]) => (
              <span key={n} className="rounded-full bg-surface-section px-2.5 py-1 text-[12.5px] text-text-secondary" dir="auto">
                {n} · {hours(min)}
              </span>
            ))}
          </div>
          <ol className="space-y-2">
            {plan.days.map((d) => (
              <li key={d.date} className={cn("rounded-xl border p-3", d.date === today ? "border-brand-primary/50" : "border-border", d.sessions[0]?.kind === "review" && "bg-surface-section")}>
                <p className="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-text-primary">
                  {dfmt.format(parse(d.date))}
                  {d.date === today && <span className="rounded-full bg-brand-primary-light px-1.5 text-[11px] font-medium text-brand-primary">{t.today}</span>}
                  {d.sessions[0]?.kind === "review" && <span className="rounded-full bg-semantic-warning/15 px-1.5 text-[11px] font-medium text-text-primary">{t.review}</span>}
                </p>
                <ul className="flex flex-wrap gap-1.5">
                  {d.sessions.map((s, i) => (
                    <li key={i} className="rounded-lg border border-border bg-surface-card px-2 py-1 text-[12.5px]">
                      <span className="tabular-nums text-text-tertiary" dir="ltr">
                        {s.start}
                      </span>{" "}
                      <span className="text-text-primary" dir="auto">
                        {s.subject}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
            <li className="rounded-xl border-2 border-semantic-error/40 p-3 text-[13px] font-semibold text-text-primary">
              {dfmt.format(parse(inp.exam))} · {t.examEvent}
            </li>
          </ol>
        </section>
      )}
    </div>
  );
}
