"use client";
// Habit tracker UI (Start page widget + habit-tracker tool). Data: lib/focus/habits.ts (IndexedDB, local only).
// Rows are habits, columns the 7 days of a Monday-first week; each cell is a toggle button.
import { intlLocale } from "@/lib/i18n";
import { useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Flame, Pencil, Plus, Trash2, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { addDays, dayOf, parseDay, saveFile, weekStart } from "@/lib/focus/idb";
import { HABIT_COLORS, MAX_HABITS, addHabit, deleteHabit, exportHabits, habitStats, importHabits, moveHabit, toggleCheck, updateHabit, useHabits, type Habit } from "@/lib/focus/habits";
import { cn } from "@/lib/utils";

type S = Record<string, string>;
const f = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

function AddForm({ s, count, habits, onDone }: { s: S; count: number; habits: Habit[]; onDone?: () => void }) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState<number | null>(7);
  if (count >= MAX_HABITS) return <p className="text-[12.5px] text-text-tertiary">{f(s.max, { n: MAX_HABITS })}</p>;
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        void addHabit(name, target ?? 7, habits);
        setName("");
        onDone?.();
      }}
    >
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={s.namePh} aria-label={s.name} maxLength={60} dir="auto" className="field h-9 min-w-0 flex-[2_1_10rem]" />
      <NumberField value={target} onChange={setTarget} min={1} max={7} suffix={s.perWeek} aria-label={s.target} className="w-36" />
      <Button type="submit" size="sm" variant="primary" className="gap-1.5" disabled={!name.trim()}>
        <Plus size={14} aria-hidden="true" />
        {s.add}
      </Button>
    </form>
  );
}

function EditRow({ s, h, done, list }: { s: S; h: Habit; done?: Set<string>; list: Habit[] }) {
  const [name, setName] = useState(h.name);
  const [confirm, setConfirm] = useState(false);
  const i = list.findIndex((x) => x.id === h.id);
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface-section p-2">
      <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== h.name && void updateHabit(h, { name })} aria-label={s.name} maxLength={60} dir="auto" className="field h-9 min-w-0 flex-[2_1_10rem]" />
      <NumberField value={h.target} onChange={(v) => v && void updateHabit(h, { target: v })} min={1} max={7} suffix={s.perWeek} aria-label={s.target} className="w-36" />
      <div className="flex gap-1" role="radiogroup" aria-label={s.color}>
        {HABIT_COLORS.map((c, k) => (
          <button key={c} type="button" role="radio" aria-checked={h.color === k} aria-label={`${s.color} ${k + 1}`} onClick={() => void updateHabit(h, { color: k })} className={cn("h-6 w-6 rounded-full border-2 focus-visible:shadow-focus focus-visible:outline-none", c, h.color === k ? "border-text-primary" : "border-transparent")} />
        ))}
      </div>
      <div className="ms-auto flex gap-1">
        <IconButton label={s.moveUp} size="sm" disabled={i <= 0} onClick={() => void moveHabit(list, h.id, -1)}>
          <ChevronUp aria-hidden="true" />
        </IconButton>
        <IconButton label={s.moveDown} size="sm" disabled={i >= list.length - 1} onClick={() => void moveHabit(list, h.id, 1)}>
          <ChevronDown aria-hidden="true" />
        </IconButton>
        {confirm ? (
          <Button size="sm" variant="danger" onClick={() => void deleteHabit(h.id, done ?? [])}>
            {s.confirmDelete}
          </Button>
        ) : (
          <IconButton label={f(s.delete, { name: h.name })} size="sm" variant="danger" onClick={() => setConfirm(true)}>
            <Trash2 aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </div>
  );
}

export default function Habits({ s, locale, full = false }: { s: S; locale: string; full?: boolean }) {
  const data = useHabits();
  const [week, setWeek] = useState(0);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const today = dayOf();
  const start = addDays(weekStart(today), week * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const wd = new Intl.DateTimeFormat(intlLocale(locale), { weekday: full ? "short" : "narrow" });
  const dm = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric" });
  const longDay = new Intl.DateTimeFormat(intlLocale(locale), { weekday: "long", month: "long", day: "numeric" });
  const range = new Intl.DateTimeFormat(intlLocale(locale), { month: "short", day: "numeric" });

  if (!data) return <div className="skeleton h-24 rounded-xl" aria-hidden="true" />;
  const { habits, done } = data;

  return (
    <div className="@container space-y-3">
      {(habits.length > 0 || full) && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <IconButton label={s.prevWeek} size="sm" onClick={() => setWeek((w) => w - 1)}>
              <ChevronLeft className="rtl:rotate-180" aria-hidden="true" />
            </IconButton>
            <IconButton label={s.nextWeek} size="sm" disabled={week >= 0} onClick={() => setWeek((w) => Math.min(0, w + 1))}>
              <ChevronRight className="rtl:rotate-180" aria-hidden="true" />
            </IconButton>
            <span className="ms-1 text-[12.5px] text-text-secondary">{week === 0 ? s.thisWeek : `${range.format(parseDay(days[0]))} - ${range.format(parseDay(days[6]))}`}</span>
          </div>
          {!adding && habits.length < MAX_HABITS && (
            <Button size="sm" variant="ghost" className="gap-1" onClick={() => setAdding(true)}>
              <Plus size={14} aria-hidden="true" />
              {s.add}
            </Button>
          )}
        </div>
      )}
      {(adding || !habits.length) && <AddForm s={s} count={habits.length} habits={habits} onDone={() => setAdding(false)} />}
      {!habits.length && <p className="text-[13px] text-text-tertiary">{s.empty}</p>}
      {habits.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-y-1">
            <thead>
              <tr>
                <th className="sr-only">{s.name}</th>
                {days.map((d) => (
                  <th key={d} scope="col" className={cn("px-0.5 text-center text-[11px] font-medium", d === today ? "text-brand-primary" : "text-text-tertiary")}>
                    <span className="block">{wd.format(parseDay(d))}</span>
                    {full && <span className="block tabular-nums">{dm.format(parseDay(d))}</span>}
                  </th>
                ))}
                <th className="sr-only">{s.progress}</th>
              </tr>
            </thead>
            <tbody>
              {habits.map((h) => {
                const set = done.get(h.id);
                const st = habitStats(h, set, today);
                const inWeek = days.filter((d) => set?.has(d)).length;
                return (
                  <tr key={h.id}>
                    <th scope="row" className="max-w-0 pe-2 text-start font-normal">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={cn("h-2 w-2 shrink-0 rounded-full", HABIT_COLORS[h.color])} aria-hidden="true" />
                        <span className="truncate text-[13.5px] text-text-primary" dir="auto">
                          {h.name}
                        </span>
                        {full && (
                          <IconButton label={f(s.edit, { name: h.name })} size="sm" active={editing === h.id} aria-expanded={editing === h.id} onClick={() => setEditing(editing === h.id ? null : h.id)} className="shrink-0">
                            <Pencil aria-hidden="true" />
                          </IconButton>
                        )}
                      </div>
                    </th>
                    {days.map((d) => {
                      const on = !!set?.has(d);
                      const future = d > today;
                      return (
                        <td key={d} className="px-0.5 text-center">
                          <button
                            type="button"
                            disabled={future}
                            aria-pressed={on}
                            aria-label={`${h.name}, ${longDay.format(parseDay(d))}`}
                            onClick={() => void toggleCheck(h.id, d, !on)}
                            className={cn(
                              "mx-auto grid h-8 w-8 place-items-center rounded-lg border transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10",
                              on ? cn(HABIT_COLORS[h.color], "border-transparent text-white") : "border-border bg-surface-card hover:border-border-hover",
                              future && "cursor-not-allowed opacity-35",
                              d === today && !on && "border-brand-primary/50",
                            )}
                          >
                            {on && (
                              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
                                <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="whitespace-nowrap ps-2 text-end text-[12px] tabular-nums">
                      <span className={cn(inWeek >= h.target ? "font-semibold text-semantic-success" : "text-text-secondary")}>
                        {inWeek}/{h.target}
                      </span>
                      {st.weekStreak > 0 && (
                        <span className="ms-1.5 inline-flex items-center gap-0.5 text-text-tertiary" title={f(s.weekStreak, { n: st.weekStreak })}>
                          <Flame size={12} aria-hidden="true" />
                          <span className="sr-only">{f(s.weekStreak, { n: st.weekStreak })}</span>
                          <span aria-hidden="true">{st.weekStreak}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {full && editing && habits.some((h) => h.id === editing) && <EditRow key={editing} s={s} h={habits.find((h) => h.id === editing)!} done={done.get(editing)} list={habits} />}
        </div>
      )}
      {full && habits.length > 0 && (
        <div className="grid gap-2 @xl:grid-cols-2">
          {habits.map((h) => {
            const st = habitStats(h, done.get(h.id), today);
            const set = done.get(h.id);
            const thisMon = weekStart(today);
            const weeks = Array.from({ length: 12 }, (_, i) => addDays(thisMon, (i - 11) * 7));
            return (
              <div key={h.id} className="rounded-xl border border-border bg-surface-card p-3">
                <p className="flex items-center gap-1.5 truncate text-[13.5px] font-medium text-text-primary" dir="auto">
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", HABIT_COLORS[h.color])} aria-hidden="true" />
                  {h.name}
                </p>
                <dl className="mt-2 grid grid-cols-4 gap-1 text-center">
                  {(
                    [
                      [s.statWeeks, st.weekStreak],
                      [s.statBest, st.bestWeekStreak],
                      [s.statDays, st.dayStreak],
                      [s.statTotal, st.total],
                    ] as const
                  ).map(([k, v]) => (
                    <div key={k}>
                      <dd className="text-[17px] font-semibold tabular-nums text-text-primary">{v}</dd>
                      <dt className="text-[11px] leading-4 text-text-tertiary">{k}</dt>
                    </div>
                  ))}
                </dl>
                <div className="mt-2 flex gap-0.5" role="img" aria-label={s.history}>
                  {weeks.map((w) => {
                    const n = Array.from({ length: 7 }, (_, i) => addDays(w, i)).filter((d) => set?.has(d)).length;
                    return <span key={w} title={`${range.format(parseDay(w))}: ${n}/${h.target}`} className={cn("h-2 flex-1 rounded-sm", n >= h.target ? HABIT_COLORS[h.color] : n > 0 ? cn(HABIT_COLORS[h.color], "opacity-40") : "bg-border")} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {full && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" className="gap-1.5" disabled={!habits.length} onClick={async () => saveFile(await exportHabits(), `nifkit-habits-${today}.json`)}>
            <Download size={14} aria-hidden="true" />
            {s.export}
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => file.current?.click()}>
            <Upload size={14} aria-hidden="true" />
            {s.import}
          </Button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const fl = e.target.files?.[0];
              e.target.value = "";
              if (!fl) return;
              const n = await importHabits(await fl.text(), habits);
              setMsg(n < 0 ? s.importBad : f(s.imported, { n }));
            }}
          />
          {msg && (
            <p className="text-[12.5px] text-text-secondary" role="status">
              {msg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
