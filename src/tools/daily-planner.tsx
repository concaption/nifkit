"use client";
// Daily planner: top 3 priorities, an hourly schedule, to-dos and notes for any date. Each day is saved in this
// browser; print it, or download an A4 PDF or PNG (filled in, or a blank template to print and fill by hand).
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check, MoreOptions, Segmented, copyText, download, fmt, type ToolProps } from "./kit";
import { DataBar } from "./_tk-productivity/BoardBar";
import { NotesEditor, PagePreview, PageExports, PlanSettingsEditor, PrioritiesEditor, Section, TodosEditor, lineInput } from "./_tk-productivity/PlannerParts";
import { clockLabel, dailySvg, defaultSettings, emptyDaily, parseSettings, parseTodos, slotKeys, todosMd, type DailyPlan, type PlanSettings } from "./_tk-productivity/planner";
import { addDays, str, todayIso, useLocalDoc } from "./_tk-productivity/store";

const KEY = "nifkit:tk-daily";
type Doc = { v: 1; settings: PlanSettings; plans: Record<string, DailyPlan> };

function parsePlan(v: unknown): DailyPlan | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const slots: Record<string, string> = {};
  if (o.slots && typeof o.slots === "object") for (const [k, x] of Object.entries(o.slots as object)) if (/^\d{2}:\d{2}$/.test(k) && typeof x === "string" && x) slots[k] = x.slice(0, 300);
  const pr = Array.isArray(o.priorities) ? o.priorities.map((x) => str(x, 200)) : [];
  return { priorities: [pr[0] ?? "", pr[1] ?? "", pr[2] ?? ""], slots, todos: parseTodos(o.todos), notes: str(o.notes, 5000) };
}
const isEmpty = (p: DailyPlan) => !p.priorities.some((x) => x.trim()) && !Object.values(p.slots).some((x) => x.trim()) && !p.todos.length && !p.notes.trim();

export default function DailyPlanner({ t, c }: ToolProps) {
  const { doc, setDoc, status, checkpoint } = useLocalDoc<Doc>(
    KEY,
    () => ({ v: 1, settings: defaultSettings(), plans: {} }),
    (v) => {
      if (!v || typeof v !== "object") return null;
      const o = v as Record<string, unknown>;
      const plans: Record<string, DailyPlan> = {};
      if (o.plans && typeof o.plans === "object") for (const [k, p] of Object.entries(o.plans as object)) if (/^\d{4}-\d{2}-\d{2}$/.test(k)) { const pp = parsePlan(p); if (pp) plans[k] = pp; }
      return { v: 1, settings: parseSettings(o.settings, defaultSettings()), plans };
    },
  );
  const [date, setDate] = useState("");
  const [locale, setLocale] = useState("en");
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [blank, setBlank] = useState(false);
  useEffect(() => {
    setDate(todayIso());
    setLocale(intlLocale(document.documentElement.lang) || "en");
  }, []);
  const day = date || "2000-01-01";
  const plan = doc.plans[day] ?? emptyDaily();
  const set = doc.settings;
  const keys = slotKeys(set);

  const update = (p: Partial<DailyPlan>, history = true) =>
    setDoc((d) => {
      const next = { ...(d.plans[day] ?? emptyDaily()), ...p };
      const plans = { ...d.plans };
      if (isEmpty(next)) delete plans[day];
      else plans[day] = next;
      return { ...d, plans };
    }, history);

  const longDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale, { weekday: "long", year: "numeric", month: "long", day: "numeric" });
  };
  const savedDays = useMemo(() => Object.keys(doc.plans).sort().reverse(), [doc.plans]);

  const page = () =>
    dailySvg(blank ? emptyDaily() : plan, set, { title: t.pageTitle, schedule: t.schedule, priorities: t.priorities, todos: t.todos, notes: t.notes, dateLine: t.dateLine, heading: blank ? "" : longDate(day) });
  const preview = useMemo(() => (view === "preview" && date ? page().svg : ""), [view, date, plan, set, blank, locale]); // eslint-disable-line react-hooks/exhaustive-deps

  const md = () => {
    const out = [`# ${longDate(day)}`, ""];
    const pr = plan.priorities.filter((x) => x.trim());
    if (pr.length) out.push(`## ${t.priorities}`, ...pr.map((x, i) => `${i + 1}. ${x}`), "");
    const sl = keys.filter((k) => plan.slots[k]?.trim());
    if (sl.length) out.push(`## ${t.schedule}`, ...sl.map((k) => `- ${clockLabel(k, set.h12)}: ${plan.slots[k]}`), "");
    if (plan.todos.length) out.push(`## ${t.todos}`, ...todosMd(plan.todos), "");
    if (plan.notes.trim()) out.push(`## ${t.notes}`, plan.notes.trim(), "");
    return out.join("\n");
  };
  const name = `daily-plan-${blank ? "blank" : day}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton label={t.prevDay} variant="secondary" onClick={() => setDate(addDays(day, -1))}>
          <ChevronLeft className="rtl:rotate-180" />
        </IconButton>
        <DatePicker aria-label={t.date} value={date} onChange={(v) => v && setDate(v)} size="sm" className="w-44" />
        <IconButton label={t.nextDay} variant="secondary" onClick={() => setDate(addDays(day, 1))}>
          <ChevronRight className="rtl:rotate-180" />
        </IconButton>
        <Button size="sm" variant="ghost" onClick={() => setDate(todayIso())}>
          {t.today}
        </Button>
        {savedDays.length > 0 && (
          <Select size="sm" aria-label={t.savedDays} placeholder={fmt(t.savedDaysN, { n: savedDays.length })} value="" onChange={(v) => setDate(v)} options={savedDays.map((d) => ({ value: d, label: longDate(d) }))} containerClassName="w-52" />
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
      {date && <h2 className="text-[20px] font-semibold text-text-primary">{longDate(day)}</h2>}

      {view === "preview" ? (
        preview && <PagePreview svg={preview} alt={t.previewAlt} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <Section title={t.schedule}>
            <ul className="divide-y divide-border">
              {keys.map((k) => (
                <li key={k} className="flex items-center gap-2 py-0.5">
                  <span dir="ltr" className={cn("w-16 shrink-0 text-[12.5px] tabular-nums", k.endsWith(":30") ? "text-text-tertiary" : "font-semibold text-text-secondary")}>
                    {clockLabel(k, set.h12)}
                  </span>
                  <input
                    value={plan.slots[k] ?? ""}
                    onFocus={checkpoint}
                    onChange={(e) => update({ slots: { ...plan.slots, [k]: e.target.value.slice(0, 300) } }, false)}
                    aria-label={fmt(t.slotAt, { time: clockLabel(k, set.h12) })}
                    dir="auto"
                    className={lineInput}
                  />
                </li>
              ))}
            </ul>
          </Section>
          <div className="space-y-4">
            <PrioritiesEditor t={t} value={plan.priorities} onChange={(v) => update({ priorities: v }, false)} onFocus={checkpoint} />
            <TodosEditor t={t} c={c} value={plan.todos} onChange={(v, h) => update({ todos: v }, h)} onFocus={checkpoint} />
            <NotesEditor t={t} value={plan.notes} onChange={(v) => update({ notes: v }, false)} onFocus={checkpoint} />
          </div>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-border bg-surface-card p-3 shadow-xs sm:p-4">
        <PageExports t={t} page={page} name={name} landscape={false} />
        <Check label={t.blank} v={blank} set={setBlank} />
        <MoreOptions c={c}>
          <PlanSettingsEditor t={t} value={set} onChange={(s) => setDoc((d) => ({ ...d, settings: s }))} />
        </MoreOptions>
      </div>

      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt) => {
          const raw = JSON.parse(txt) as { plans?: Record<string, unknown> };
          if (!raw || typeof raw !== "object" || !raw.plans) return t.importBad;
          let n = 0;
          const plans: Record<string, DailyPlan> = {};
          for (const [k, p] of Object.entries(raw.plans)) {
            const pp = /^\d{4}-\d{2}-\d{2}$/.test(k) ? parsePlan(p) : null;
            if (pp && !isEmpty(pp)) {
              plans[k] = pp;
              n++;
            }
          }
          if (!n) return t.importBad;
          setDoc((d) => ({ ...d, plans: { ...d.plans, ...plans } }));
          return null;
        }}
        exports={[
          { label: t.exportMd, run: () => download(md(), `${name}.md`, "text/markdown;charset=utf-8") },
          { label: t.copyMd, run: () => copyText(md()).then(() => undefined) },
          { label: t.exportJson, run: () => download(JSON.stringify({ app: "nifkit-daily-planner", ...doc }, null, 2), "daily-plans.json", "application/json") },
        ]}
      />
    </div>
  );
}
