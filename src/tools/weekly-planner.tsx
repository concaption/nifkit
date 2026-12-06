"use client";
// Weekly planner: top 3 priorities, an hourly grid for the seven days, to-dos and notes. Each week is saved in this
// browser; print it or download an A4 landscape PDF or PNG (filled in, or blank to fill by hand).
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check, ChipGroup, MoreOptions, Segmented, copyText, download, fmt, type ToolProps } from "./kit";
import { DataBar } from "./_tk-productivity/BoardBar";
import { NotesEditor, PagePreview, PageExports, PlanSettingsEditor, PrioritiesEditor, Section, TodosEditor } from "./_tk-productivity/PlannerParts";
import { clockLabel, defaultSettings, emptyWeekly, parseSettings, parseTodos, slotKeys, todosMd, weekStartOf, weeklySvg, type PlanSettings, type WeeklyPlan } from "./_tk-productivity/planner";
import { addDays, str, todayIso, useLocalDoc } from "./_tk-productivity/store";

const KEY = "nifkit:tk-weekly";
type Doc = { v: 1; settings: PlanSettings; plans: Record<string, WeeklyPlan> };

function parsePlan(v: unknown): WeeklyPlan | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const cells: Record<string, string> = {};
  if (o.cells && typeof o.cells === "object") for (const [k, x] of Object.entries(o.cells as object)) if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(k) && typeof x === "string" && x) cells[k] = x.slice(0, 300);
  const pr = Array.isArray(o.priorities) ? o.priorities.map((x) => str(x, 200)) : [];
  return { priorities: [pr[0] ?? "", pr[1] ?? "", pr[2] ?? ""], cells, todos: parseTodos(o.todos), notes: str(o.notes, 5000) };
}
const isEmpty = (p: WeeklyPlan) => !p.priorities.some((x) => x.trim()) && !Object.values(p.cells).some((x) => x.trim()) && !p.todos.length && !p.notes.trim();

export default function WeeklyPlanner({ t, c }: ToolProps) {
  const { doc, setDoc, status, checkpoint } = useLocalDoc<Doc>(
    KEY,
    () => ({ v: 1, settings: { ...defaultSettings(), start: 8, end: 20 }, plans: {} }),
    (v) => {
      if (!v || typeof v !== "object") return null;
      const o = v as Record<string, unknown>;
      const plans: Record<string, WeeklyPlan> = {};
      if (o.plans && typeof o.plans === "object")
        for (const [k, p] of Object.entries(o.plans as object)) {
          const pp = /^\d{4}-\d{2}-\d{2}$/.test(k) ? parsePlan(p) : null;
          if (pp) plans[k] = pp;
        }
      return { v: 1, settings: parseSettings(o.settings, { ...defaultSettings(), start: 8, end: 20 }), plans };
    },
  );
  const set = doc.settings;
  const [anchor, setAnchor] = useState("");
  const [locale, setLocale] = useState("en");
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [blank, setBlank] = useState(false);
  const [dayFilter, setDayFilter] = useState<string>("all");
  useEffect(() => {
    setAnchor(todayIso());
    setLocale(intlLocale(document.documentElement.lang) || "en");
  }, []);
  const week = weekStartOf(anchor || "2000-01-03", set.weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const plan = doc.plans[week] ?? emptyWeekly();
  const keys = slotKeys({ ...set, half: false });

  const update = (p: Partial<WeeklyPlan>, history = true) =>
    setDoc((d) => {
      const next = { ...(d.plans[week] ?? emptyWeekly()), ...p };
      const plans = { ...d.plans };
      if (isEmpty(next)) delete plans[week];
      else plans[week] = next;
      return { ...d, plans };
    }, history);

  const dt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const shortDay = (iso: string) => dt(iso).toLocaleDateString(locale, { weekday: "short", day: "numeric" });
  const range = (start: string) => {
    const end = addDays(start, 6);
    const a = dt(start);
    const b = dt(end);
    try {
      return new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", year: "numeric" }).formatRange(a, b);
    } catch {
      return `${a.toLocaleDateString(locale)} - ${b.toLocaleDateString(locale)}`;
    }
  };
  const savedWeeks = useMemo(() => Object.keys(doc.plans).sort().reverse(), [doc.plans]);
  const shownDays = dayFilter === "all" ? days : days.filter((d) => d === dayFilter);

  const page = () =>
    weeklySvg(
      blank ? emptyWeekly() : plan,
      set,
      { title: t.pageTitle, schedule: t.schedule, priorities: t.priorities, todos: t.todos, notes: t.notes, dateLine: t.dateLine, heading: blank ? "" : range(week), days: days.map((d) => (blank ? dt(d).toLocaleDateString(locale, { weekday: "short" }) : shortDay(d))) },
      days,
    );
  const preview = useMemo(() => (view === "preview" && anchor ? page().svg : ""), [view, anchor, plan, set, blank, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  const md = () => {
    const out = [`# ${fmt(t.weekOf, { date: range(week) })}`, ""];
    const pr = plan.priorities.filter((x) => x.trim());
    if (pr.length) out.push(`## ${t.priorities}`, ...pr.map((x, i) => `${i + 1}. ${x}`), "");
    for (const d of days) {
      const items = keys.filter((k) => plan.cells[`${d} ${k}`]?.trim());
      if (!items.length) continue;
      out.push(`## ${dt(d).toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" })}`, ...items.map((k) => `- ${clockLabel(k, set.h12)}: ${plan.cells[`${d} ${k}`]}`), "");
    }
    if (plan.todos.length) out.push(`## ${t.todos}`, ...todosMd(plan.todos), "");
    if (plan.notes.trim()) out.push(`## ${t.notes}`, plan.notes.trim(), "");
    return out.join("\n");
  };
  const name = `weekly-plan-${blank ? "blank" : week}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label={t.prevWeek} variant="secondary" onClick={() => setAnchor(addDays(week, -7))}>
          <ChevronLeft className="rtl:rotate-180" />
        </IconButton>
        <DatePicker aria-label={t.date} value={anchor} onChange={(v) => v && setAnchor(v)} size="sm" className="w-44" />
        <IconButton label={t.nextWeek} variant="secondary" onClick={() => setAnchor(addDays(week, 7))}>
          <ChevronRight className="rtl:rotate-180" />
        </IconButton>
        <Button size="sm" variant="ghost" onClick={() => setAnchor(todayIso())}>
          {t.thisWeek}
        </Button>
        {savedWeeks.length > 0 && (
          <Select size="sm" aria-label={t.savedWeeks} placeholder={fmt(t.savedWeeksN, { n: savedWeeks.length })} value="" onChange={(v) => setAnchor(v)} options={savedWeeks.map((d) => ({ value: d, label: range(d) }))} containerClassName="w-56" />
        )}
        <div className="ms-auto">
          <Segmented
            value={view}
            onChange={setView}
            label={t.view}
            size="sm"
            options={[
              { value: "edit", label: t.edit },
              { value: "preview", label: t.preview },
            ]}
          />
        </div>
      </div>
      {anchor && <h2 className="text-[20px] font-semibold text-text-primary">{range(week)}</h2>}

      {view === "preview" ? (
        preview && <PagePreview svg={preview} alt={t.previewAlt} />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <PrioritiesEditor t={t} value={plan.priorities} onChange={(v) => update({ priorities: v }, false)} onFocus={checkpoint} />
            <TodosEditor t={t} c={c} value={plan.todos} onChange={(v, h) => update({ todos: v }, h)} onFocus={checkpoint} />
            <NotesEditor t={t} value={plan.notes} onChange={(v) => update({ notes: v }, false)} onFocus={checkpoint} />
          </div>
          <Section title={t.schedule}>
            <ChipGroup<string>
              label={t.dayLabel}
              size="sm"
              value={dayFilter}
              onChange={setDayFilter}
              options={[{ value: "all", label: t.allDays }, ...days.map((d) => ({ value: d, label: anchor ? shortDay(d) : d }))]}
              className="mb-3"
            />
            <div className="overflow-x-auto">
              <table className={cn("w-full border-collapse text-[13px]", dayFilter === "all" && "min-w-[52rem]")}>
                <thead>
                  <tr>
                    <th className="w-16" />
                    {shownDays.map((d) => (
                      <th key={d} scope="col" className={cn("px-1 pb-2 text-start text-[12.5px] font-semibold", d === todayIso() ? "text-brand-primary-ink dark:text-brand-primary" : "text-text-secondary")}>
                        {anchor ? shortDay(d) : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k} className="border-t border-border">
                      <th scope="row" dir="ltr" className="py-0.5 pe-2 text-start text-[12px] font-semibold tabular-nums text-text-tertiary">
                        {clockLabel(k, set.h12)}
                      </th>
                      {shownDays.map((d) => {
                        const ck = `${d} ${k}`;
                        return (
                          <td key={d} className="border-s border-border p-0">
                            <input
                              value={plan.cells[ck] ?? ""}
                              onFocus={checkpoint}
                              onChange={(e) => update({ cells: { ...plan.cells, [ck]: e.target.value.slice(0, 300) } }, false)}
                              aria-label={fmt(t.cellAt, { day: anchor ? shortDay(d) : d, time: clockLabel(k, set.h12) })}
                              dir="auto"
                              className="h-8 w-full min-w-0 bg-transparent px-1.5 text-[13px] text-text-primary outline-none hover:bg-surface-section focus:bg-brand-primary/5 focus:shadow-[inset_0_0_0_1.5px_var(--color-brand-primary)]"
                            />
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </>
      )}

      <div className="space-y-3 rounded-2xl border border-border bg-surface-card p-3 shadow-xs sm:p-4">
        <PageExports t={t} page={page} name={name} landscape />
        <Check label={t.blank} v={blank} set={setBlank} />
        <MoreOptions c={c}>
          <PlanSettingsEditor t={t} value={set} onChange={(s) => setDoc((d) => ({ ...d, settings: s }))} weekly />
        </MoreOptions>
      </div>

      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt) => {
          const raw = JSON.parse(txt) as { plans?: Record<string, unknown> };
          if (!raw || typeof raw !== "object" || !raw.plans) return t.importBad;
          const plans: Record<string, WeeklyPlan> = {};
          for (const [k, p] of Object.entries(raw.plans)) {
            const pp = /^\d{4}-\d{2}-\d{2}$/.test(k) ? parsePlan(p) : null;
            if (pp && !isEmpty(pp)) plans[k] = pp;
          }
          if (!Object.keys(plans).length) return t.importBad;
          setDoc((d) => ({ ...d, plans: { ...d.plans, ...plans } }));
          return null;
        }}
        exports={[
          { label: t.exportMd, run: () => download(md(), `${name}.md`, "text/markdown;charset=utf-8") },
          { label: t.copyMd, run: () => copyText(md()).then(() => undefined) },
          { label: t.exportJson, run: () => download(JSON.stringify({ app: "nifkit-weekly-planner", ...doc }, null, 2), "weekly-plans.json", "application/json") },
        ]}
      />
    </div>
  );
}
