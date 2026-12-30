"use client";
// Party planner: one plan per party with a checklist that knows the due dates, guests and answers, a budget, food
// amounts and an order of the day. Logic in _occasions/party.ts. Saved in this browser only.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CalendarDays, Plus, Print, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { Textarea } from "@/components/ui/Textarea";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check, ChipGroup, CopyButton, Disclosure, EmptyState, Panel, ProgressBar, InspectorSection, SettingsCard, Stat, Stats, download, fmt, fmtCount, type ToolProps } from "./kit";
import { currencyOptions } from "./_business/doc/model";
import { BoardBar, DataBar } from "./_tk-productivity/BoardBar";
import { addDays, dayDiff, escHtml, parseCollection, printHtml, slugify, todayIso, uid, useLocalDoc, type Collection } from "./_tk-productivity/store";
import {
  CATS, GROUPS, MAX, RSVPS, TYPES, csv, foodFor, groupOf, headcount, ics, newParty, parseNames, parseParty, respread, retime, slotOrder, splitBudget, suggest, suggestSlots, totals,
  type Cat, type Cost, type Food, type Guest, type Group, type Party, type PartyType, type Rsvp, type Slot, type Task,
} from "./_occasions/party";

const TABS = ["tasks", "guests", "budget", "food", "slots", "print"] as const;
type Tab = (typeof TABS)[number];
const SECTIONS = ["tasks", "guests", "budget", "food", "slots"] as const;
type Section = (typeof SECTIONS)[number];
const SHORT = 60;
const FOODS: (keyof Food)[] = ["drinks", "alcohol", "ice", "snacks", "mains", "pizzas", "cake", "cups"];

export default function PartyPlanner({ t, c }: ToolProps) {
  const { doc, setDoc, status, ready, undo, redo, canUndo, canRedo, checkpoint } = useLocalDoc<Collection<Party>>(
    "nifkit:party-planner",
    () => {
      const p = newParty("birthday", t);
      return { v: 1, current: p.id, items: [p] };
    },
    (v) => parseCollection(v, parseParty),
  );
  const [locale, setLocale] = useState("en");
  const [today, setToday] = useState("");
  const [tab, setTab] = useState<Tab>("tasks");
  const [newTask, setNewTask] = useState("");
  const [names, setNames] = useState("");
  const [filter, setFilter] = useState<Rsvp | "all">("all");
  const [everyone, setEveryone] = useState(false);
  const [parts, setParts] = useState<Section[]>([...SECTIONS]);
  useEffect(() => {
    setLocale(intlLocale(document.documentElement.lang) || "en");
    setToday(todayIso());
  }, []);

  const p = doc.items.find((x) => x.id === doc.current) ?? doc.items[0];
  const set = (v: Partial<Party>, history = true) => setDoc((d) => ({ ...d, items: d.items.map((x) => (x.id === p.id ? { ...x, ...v } : x)) }), history);
  /** Change one row of a list. */
  const row = <K extends "tasks" | "guests" | "costs" | "slots">(k: K, id: string, v: Partial<Party[K][number]>, history = true) =>
    set({ [k]: (p[k] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...v } : x)) } as Partial<Party>, history);
  const drop = (k: "tasks" | "guests" | "costs" | "slots", id: string) => set({ [k]: (p[k] as { id: string }[]).filter((x) => x.id !== id) } as Partial<Party>);

  const lead = p.date && today ? dayDiff(today, p.date) : null;
  const heads = useMemo(() => headcount(p.guests), [p.guests]);
  const sums = useMemo(() => totals(p.costs), [p.costs]);
  const currencies = useMemo(() => currencyOptions(), []);
  const n = (x: number) => x.toLocaleString(locale);
  const money = (x: number) => {
    const o = { style: "currency", currency: p.currency, currencyDisplay: "narrowSymbol" } as const;
    return new Intl.NumberFormat(locale, Number.isInteger(x) ? { ...o, maximumFractionDigits: 0 } : o).format(x);
  };
  const day = (iso: string, long = false) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d).toLocaleDateString(locale, long ? { weekday: "long", day: "numeric", month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short" });
  };
  const clockText = (hm: string) => new Date(2023, 0, 1, Number(hm.slice(0, 2)), Number(hm.slice(3))).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  const rel = (off: number) => (off === 0 ? t.onDay : fmtCount(t, off > 0 ? "before" : "after", Math.abs(off)));
  const title = p.name || t.untitled;

  const by = useMemo(() => {
    const m = Object.fromEntries(GROUPS.map((g) => [g, [] as Task[]])) as Record<Group, Task[]>;
    for (const x of p.tasks) m[today ? groupOf(x, p.date, today) : "later"].push(x);
    for (const g of GROUPS) m[g].sort((a, b) => b.off - a.off);
    return m;
  }, [p.tasks, p.date, today]);

  const people = p.food.people === "own" ? { adults: p.food.adults, kids: p.food.kids } : p.food.people === "all" ? { adults: heads.allAdults, kids: heads.allKids } : { adults: heads.adults, kids: heads.kids };
  const food = foodFor(people.adults, people.kids, p.hours, p.food.meal, p.food.alcohol);
  const amounts = FOODS.filter((k) => food[k] > 0).map((k) => [t[`f_${k}`], k === "ice" ? new Intl.NumberFormat(locale, { style: "unit", unit: "kilogram" }).format(food[k]) : n(food[k])] as const);
  const slots = useMemo(() => [...p.slots].sort((a, b) => slotOrder(a.time) - slotOrder(b.time)), [p.slots]);

  const setDate = (date: string) => set({ date, tasks: retime(p.tasks, date && today ? dayDiff(today, date) : null) });
  const setType = (type: PartyType) => set({ type, tasks: suggest(p.tasks, type, t, lead) });
  const addGuests = () => {
    const add = parseNames(names).slice(0, MAX.guests - p.guests.length);
    if (!add.length) return;
    set({ guests: [...p.guests, ...add.map((g): Guest => ({ id: uid(), rsvp: "none", kids: 0, diet: "", ...g }))] });
    setNames("");
    setFilter("all");
  };
  const addTask = () => {
    const text = newTask.trim();
    if (!text || p.tasks.length >= MAX.tasks) return;
    // Lands a week from now, or on the day when the party is sooner; the date next to it can be changed.
    const off = lead == null ? 7 : Math.max(0, lead - 7);
    set({ tasks: [...p.tasks, { id: uid(), text: text.slice(0, 200), off, done: false, pin: true }] });
    setNewTask("");
  };
  const example = () => {
    const date = addDays(today, 30);
    const answers: Rsvp[] = ["yes", "yes", "maybe", "none", "yes", "no"];
    const guests = parseNames(t.exampleGuests).map((g, i): Guest => ({ id: uid(), name: g.name, adults: g.adults, kids: i === 0 ? 1 : 0, rsvp: answers[i] ?? "none", diet: i === 4 ? t.exampleDiet : "" }));
    const tasks = retime(p.tasks, 30).map((x) => (x.key === "budget" || x.key === "guestList" ? { ...x, done: true } : x));
    const costs = splitBudget(600, p.type).map((x, i): Cost => ({ id: uid(), cat: x.cat, label: "", est: x.est, act: i === 0 ? x.est + 15 : 0, paid: i === 0 }));
    set({ name: t.exampleName, place: t.examplePlace, date, budget: 600, guests, tasks, costs, slots: suggestSlots(p.time, p.hours, p.type, t) });
  };
  const untouched = !p.name && !p.date && !p.guests.length && !p.costs.length && !p.slots.length;

  const base = slugify(title, "party");
  const print = () => {
    const td = (v: string, end = false) => `<td${end ? ' class="n"' : ""} dir="auto">${v}</td>`;
    const table = (head: string[], body: string[], ends: number[] = []) => `<table>${head.length ? `<thead><tr>${head.map((h, i) => `<th${ends.includes(i) ? ' class="n"' : ""}>${escHtml(h)}</th>`).join("")}</tr></thead>` : ""}<tbody>${body.map((b) => `<tr>${b}</tr>`).join("")}</tbody></table>`;
    const make: Record<Section, () => string> = {
      tasks: () => [...p.tasks].sort((a, b) => b.off - a.off).map((x) => `<li${x.done ? ' class="x"' : ""}><i>${x.done ? "&#10003;" : ""}</i><span dir="auto">${escHtml(x.text)}</span><small>${escHtml(p.date ? day(addDays(p.date, -x.off)) : rel(x.off))}</small></li>`).join(""),
      guests: () => (p.guests.length ? table([t.guestName, t.rsvp, t.adults, t.kids, t.diet], p.guests.map((g) => td(escHtml(g.name)) + td(escHtml(t[`rsvp_${g.rsvp}`])) + td(n(g.adults), true) + td(n(g.kids), true) + td(escHtml(g.diet))), [2, 3]) : ""),
      budget: () =>
        p.costs.length
          ? table([t.category, t.item, t.estimated, t.actual, t.paid], [...p.costs.map((x) => td(escHtml(t[`cat_${x.cat}`])) + td(escHtml(x.label)) + td(escHtml(money(x.est)), true) + td(x.act ? escHtml(money(x.act)) : "", true) + td(x.paid ? "&#10003;" : "")), `<th colspan="2">${escHtml(t.due)}: ${escHtml(money(sums.due))}</th><th class="n">${escHtml(money(sums.est))}</th><th class="n">${escHtml(money(sums.act))}</th><th></th>`], [2, 3])
          : "",
      food: () => (amounts.length ? table([], amounts.map(([a, b]) => td(escHtml(a)) + td(escHtml(b), true)), [1]) : ""),
      slots: () => (slots.length ? table([t.time, t.slotText], slots.map((s) => td(escHtml(clockText(s.time))) + td(escHtml(s.text)))) : ""),
    };
    const body = SECTIONS.filter((s) => parts.includes(s))
      .map((s) => [s, make[s]()] as const)
      .filter(([, h]) => h)
      .map(([s, h]) => `<section><h2>${escHtml(t[`tab_${s}`])}</h2>${s === "tasks" ? `<ul>${h}</ul>` : h}</section>`)
      .join("");
    const sub = [p.date && day(p.date, true), p.date && p.time && clockText(p.time), p.place].filter(Boolean).map((x) => `<bdi>${escHtml(x as string)}</bdi>`).join(", ");
    const root = document.documentElement;
    printHtml(
      `<!doctype html><html lang="${escHtml(root.lang)}" dir="${root.dir || "ltr"}"><meta charset="utf-8"><title>${escHtml(title)}</title><style>@page{margin:16mm}body{font:11pt/1.45 system-ui,"Noto Sans",Arial,sans-serif;color:#1a1a1a;margin:0}h1{font-size:22pt;line-height:1.2;margin:0 0 2mm}header p{margin:0;color:#555}h2{font-size:14pt;margin:9mm 0 3mm;break-after:avoid}ul{list-style:none;margin:0;padding:0}li{display:flex;gap:3mm;align-items:baseline;padding:1.4mm 0;border-bottom:.2mm solid #ddd;break-inside:avoid}li i{flex:none;width:3.6mm;height:3.6mm;border:.3mm solid #555;border-radius:.6mm;font:700 8pt/3.6mm sans-serif;text-align:center;align-self:center}li span{flex:1}li small{color:#555;white-space:nowrap}.x span{color:#777;text-decoration:line-through}table{width:100%;border-collapse:collapse}th,td{text-align:start;padding:1.6mm 2mm 1.6mm 0;border-bottom:.2mm solid #ddd;vertical-align:top}th{font-size:9.5pt;color:#555}tr{break-inside:avoid}.n{text-align:end;padding-inline-end:5mm}</style><body><header><h1 dir="auto">${escHtml(title)}</h1><p>${sub}</p></header>${body}</body></html>`,
    );
  };

  const taskRow = (x: Task) => (
    <li key={x.id} className="flex items-start gap-2 py-1.5">
      <span className="flex h-9 shrink-0 items-center">
        <Checkbox checked={x.done} onChange={(done) => row("tasks", x.id, { done })} aria-label={fmt(t.taskDone, { name: x.text })} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
        <Input dir="auto" maxLength={200} value={x.text} aria-label={t.taskText} onFocus={checkpoint} onChange={(e) => row("tasks", x.id, { text: e.target.value }, false)} className={cn("h-9 border-transparent bg-transparent px-2 hover:border-border focus:border-border", x.done && "text-text-tertiary line-through")} />
        {p.date ? (
          <DatePicker size="sm" className="w-full shrink-0 sm:w-44" aria-label={fmt(t.dueFor, { name: x.text })} value={addDays(p.date, -x.off)} onChange={(v) => v && row("tasks", x.id, { off: dayDiff(v, p.date), pin: true })} />
        ) : (
          <span className="shrink-0 px-2 text-[13px] text-text-secondary">{rel(x.off)}</span>
        )}
      </div>
      <IconButton label={`${c.remove}: ${x.text}`} size="sm" className="mt-0.5" onClick={() => drop("tasks", x.id)}>
        <X />
      </IconButton>
    </li>
  );

  const tasks = (
    <div className="space-y-5">
      {!p.date && <p className="text-sm text-text-secondary">{t.setDate}</p>}
      {by.overdue.length > 0 && lead != null && lead > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-section px-3 py-2.5 text-sm text-text-primary">
          {t.tooLate}
          <Button size="sm" variant="secondary" onClick={() => set({ tasks: respread(p.tasks, lead) })}>
            {t.fit}
          </Button>
        </div>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          addTask();
        }}
      >
        <Input dir="auto" maxLength={200} value={newTask} placeholder={t.addTask} aria-label={t.addTask} onChange={(e) => setNewTask(e.target.value)} />
        <Button type="submit" variant="secondary" className="shrink-0 gap-1.5" disabled={!newTask.trim()}>
          <Plus size={16} aria-hidden="true" />
          {t.add}
        </Button>
      </form>
      {!p.tasks.length && <EmptyState compact title={t.noTasks} />}
      {GROUPS.filter((g) => g !== "done" && by[g].length).map((g) => (
        <section key={g} aria-label={t[`group_${g}`]}>
          <h3 className={cn("mb-1 text-sm font-semibold", g === "overdue" ? "text-semantic-error" : "text-text-primary")}>
            {t[`group_${g}`]} <span className="font-normal text-text-tertiary">{n(by[g].length)}</span>
          </h3>
          <ul className="divide-y divide-border">{by[g].map(taskRow)}</ul>
        </section>
      ))}
      {by.done.length > 0 && (
        <Disclosure summary={`${t.group_done} (${n(by.done.length)})`}>
          <ul className="divide-y divide-border">{by.done.map(taskRow)}</ul>
        </Disclosure>
      )}
    </div>
  );

  const shown = p.guests.filter((g) => filter === "all" || g.rsvp === filter);
  const guests = (
    <div className="space-y-5">
      <div>
        <label className="label" htmlFor="pp-names">
          {t.addGuests}
        </label>
        <Textarea id="pp-names" rows={3} dir="auto" value={names} placeholder={t.guestsPlaceholder} onChange={(e) => setNames(e.target.value)} />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 basis-60 text-xs text-text-secondary">{t.guestsHint}</p>
          <Button size="sm" variant="secondary" className="gap-1.5" disabled={!names.trim()} onClick={addGuests}>
            <Plus size={15} aria-hidden="true" />
            {t.add}
          </Button>
        </div>
      </div>
      {!p.guests.length ? (
        <EmptyState compact title={t.noGuests}>
          {t.noGuestsHint}
        </EmptyState>
      ) : (
        <>
          <ChipGroup<Rsvp | "all"> size="sm" label={t.filter} value={filter} onChange={setFilter} options={[{ value: "all", label: `${t.all} ${n(p.guests.length)}` }, ...(["yes", "maybe", "none", "no"] as const).map((r) => ({ value: r, label: `${t[`rsvp_${r}`]} ${n(p.guests.filter((g) => g.rsvp === r).length)}` }))]} />
          {!shown.length && <p className="text-sm text-text-secondary">{t.noneHere}</p>}
          <ul className="divide-y divide-border">
            {(everyone ? shown : shown.slice(0, SHORT)).map((g) => (
              <li key={g.id} className="grid grid-cols-[4.5rem_4.5rem_minmax(0,1fr)_2.25rem] items-end gap-2 py-3 md:grid-cols-[minmax(0,1.2fr)_9.5rem_4.5rem_4.5rem_minmax(0,1fr)_2.25rem] md:py-2 md:[&:not(:first-child)_label:not(.check-row)]:sr-only">
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <Input label={t.guestName} dir="auto" maxLength={80} value={g.name} onFocus={checkpoint} onChange={(e) => row("guests", g.id, { name: e.target.value }, false)} />
                </div>
                <Select label={t.rsvp} value={g.rsvp} onChange={(v) => row("guests", g.id, { rsvp: v as Rsvp })} options={RSVPS.map((r) => ({ value: r, label: t[`rsvp_${r}`] }))} />
                <IconButton label={`${c.remove}: ${g.name}`} className="md:order-last" onClick={() => drop("guests", g.id)}>
                  <X />
                </IconButton>
                <NumberField className="min-w-0" label={t.adults} value={g.adults} min={0} max={99} onChange={(v) => v != null && row("guests", g.id, { adults: v })} />
                <NumberField className="min-w-0" label={t.kids} value={g.kids} min={0} max={99} onChange={(v) => v != null && row("guests", g.id, { kids: v })} />
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <Input label={t.diet} dir="auto" maxLength={120} value={g.diet} onFocus={checkpoint} onChange={(e) => row("guests", g.id, { diet: e.target.value }, false)} />
                </div>
              </li>
            ))}
          </ul>
          {!everyone && shown.length > SHORT && (
            <Button size="sm" variant="secondary" onClick={() => setEveryone(true)}>
              {fmt(t.showAll, { n: n(shown.length) })}
            </Button>
          )}
        </>
      )}
    </div>
  );

  const addCost = () => set({ costs: [...p.costs, { id: uid(), cat: "other" as Cat, label: "", est: 0, act: 0, paid: false }].slice(0, MAX.costs) });
  const budget = (
    <div className="space-y-5">
      {!p.costs.length ? (
        <EmptyState
          compact
          title={t.noCosts}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              {p.budget > 0 && (
                <Button size="sm" variant="primary" onClick={() => set({ costs: splitBudget(p.budget, p.type).map((x): Cost => ({ id: uid(), cat: x.cat, label: "", est: x.est, act: 0, paid: false })) })}>
                  {t.split}
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={addCost}>
                {t.addCost}
              </Button>
            </div>
          }
        >
          {p.budget > 0 ? t.splitHint : t.needBudget}
        </EmptyState>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            {[
              [t.planned, money(sums.est)],
              [t.spent, money(sums.act)],
              [t.due, money(sums.due)],
              [t.perGuest, heads.yes ? money(Math.round((sums.likely / heads.yes) * 100) / 100) : "-"],
            ].map(([a, b]) => (
              <div key={a}>
                <dt className="text-xs text-text-secondary">{a}</dt>
                <dd className="text-base font-semibold tabular-nums text-text-primary">{b}</dd>
              </div>
            ))}
          </dl>
          {p.budget > 0 && <ProgressBar ariaLabel={t.tab_budget} value={sums.likely} max={p.budget} limit />}
          {p.budget > 0 && sums.likely > p.budget && <p className="text-sm text-semantic-error">{fmt(t.overBy, { amount: money(Math.round((sums.likely - p.budget) * 100) / 100) })}</p>}
          <ul className="divide-y divide-border">
            {p.costs.map((x) => {
              const name = x.label || t[`cat_${x.cat}`];
              return (
                <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-end gap-2 py-3 md:grid-cols-[10.5rem_minmax(0,1fr)_7rem_7rem_auto_2.25rem] md:py-2 md:[&:not(:first-child)_label:not(.check-row)]:sr-only">
                  <Select label={t.category} value={x.cat} onChange={(v) => row("costs", x.id, { cat: v as Cat })} options={CATS.map((k) => ({ value: k, label: t[`cat_${k}`] }))} />
                  <Input label={t.item} dir="auto" maxLength={80} value={x.label} onFocus={checkpoint} onChange={(e) => row("costs", x.id, { label: e.target.value }, false)} />
                  <IconButton label={`${c.remove}: ${name}`} className="md:order-last" onClick={() => drop("costs", x.id)}>
                    <X />
                  </IconButton>
                  <NumberField label={t.estimated} value={x.est} min={0} step={0.01} onChange={(v) => v != null && row("costs", x.id, { est: v })} />
                  <NumberField label={t.actual} value={x.act || null} allowEmpty min={0} step={0.01} onChange={(v) => row("costs", x.id, { act: v ?? 0 })} />
                  <div className="col-span-3 md:col-span-1">
                    <Check label={t.paid} v={x.paid} set={(paid) => row("costs", x.id, { paid })} />
                  </div>
                </li>
              );
            })}
          </ul>
          <Button size="sm" variant="secondary" className="gap-1.5" disabled={p.costs.length >= MAX.costs} onClick={addCost}>
            <Plus size={15} aria-hidden="true" />
            {t.addCost}
          </Button>
        </>
      )}
    </div>
  );

  const setFood = (v: Partial<Party["food"]>) => set({ food: { ...p.food, ...v } });
  const hours = n(p.hours);
  const foodLine = fmt(t.foodFor, { adults: n(people.adults), kids: n(people.kids), hours });
  const foodTab = (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <ChipGroup<Party["food"]["people"]> size="sm" label={t.countWho} showLabel value={p.food.people} onChange={(v) => setFood({ people: v })} options={(["coming", "all", "own"] as const).map((v) => ({ value: v, label: t[`who_${v}`] }))} />
        {p.food.people === "own" && (
          <div className="grid w-52 grid-cols-2 gap-2">
            <NumberField label={t.adults} value={p.food.adults} min={0} max={5000} onChange={(v) => v != null && setFood({ adults: v })} />
            <NumberField label={t.kids} value={p.food.kids} min={0} max={5000} onChange={(v) => v != null && setFood({ kids: v })} />
          </div>
        )}
        <Check label={t.meal} v={p.food.meal} set={(meal) => setFood({ meal })} />
        <Check label={t.alcohol} v={p.food.alcohol} set={(alcohol) => setFood({ alcohol })} />
      </div>
      {!amounts.length ? (
        <EmptyState compact title={t.tab_food}>
          {t.foodEmpty}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-text-secondary">{foodLine}</p>
          <dl className="grid gap-x-8 sm:grid-cols-2">
            {amounts.map(([a, b]) => (
              <div key={a} className="flex items-baseline justify-between gap-3 border-b border-border py-2.5">
                <dt className="text-sm text-text-primary">{a}</dt>
                <dd className="text-lg font-semibold tabular-nums text-text-primary">{b}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-text-secondary">{t.foodNote}</p>
          <CopyButton c={c} label={t.copyList} text={`${title}\n${foodLine}\n\n${amounts.map(([a, b]) => `${a}: ${b}`).join("\n")}`} />
        </>
      )}
    </div>
  );

  const fill = () => set({ slots: suggestSlots(p.time, p.hours, p.type, t) });
  const slotTab = (
    <div className="space-y-4">
      {!slots.length ? (
        <EmptyState
          compact
          title={t.noSlots}
          action={
            <Button size="sm" variant="primary" onClick={fill}>
              {t.suggestSlots}
            </Button>
          }
        >
          {t.noSlotsHint}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border">
          {slots.map((s) => (
            <li key={s.id} className="flex items-center gap-2 py-2">
              <TimePicker className="w-32 shrink-0" step={5} aria-label={fmt(t.slotTime, { name: s.text })} value={s.time} onChange={(time) => time && row("slots", s.id, { time })} />
              <Input dir="auto" maxLength={160} value={s.text} aria-label={t.slotText} onFocus={checkpoint} onChange={(e) => row("slots", s.id, { text: e.target.value }, false)} />
              <IconButton label={`${c.remove}: ${s.text}`} size="sm" onClick={() => drop("slots", s.id)}>
                <X />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" className="gap-1.5" disabled={slots.length >= MAX.slots} onClick={() => set({ slots: [...slots, { id: uid(), time: slots.at(-1)?.time ?? (p.time || "18:00"), text: "" } satisfies Slot] })}>
          <Plus size={15} aria-hidden="true" />
          {t.addSlot}
        </Button>
        {slots.length > 0 && (
          <Button size="sm" variant="ghost" onClick={fill}>
            {t.replaceSlots}
          </Button>
        )}
      </div>
    </div>
  );

  const printTab = (
    <div className="space-y-6">
      <div className="space-y-3">
        <ChipGroup<Section> multi label={t.printWhat} showLabel value={parts} onChange={setParts} options={SECTIONS.map((s) => ({ value: s, label: t[`tab_${s}`] }))} />
        <Button variant="primary" className="gap-1.5" disabled={!parts.length} onClick={print}>
          <Print size={16} aria-hidden="true" />
          {t.print}
        </Button>
      </div>
      <div className="space-y-2 border-t border-border pt-5">
        <Button
          variant="secondary"
          className="gap-1.5"
          disabled={!p.date}
          onClick={() => download(ics(p, title, `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`), `${base}.ics`, "text/calendar;charset=utf-8")}
        >
          <CalendarDays size={16} aria-hidden="true" />
          {t.calendar}
        </Button>
        <p className="text-sm text-text-secondary">{p.date ? t.calendarHint : t.calendarNeeds}</p>
      </div>
    </div>
  );

  const views: Record<Tab, ReactNode> = { tasks, guests, budget, food: foodTab, slots: slotTab, print: printTab };
  const doneN = by.done.length;
  const left = p.budget - sums.likely;

  if (!ready) return <div className="panel min-h-[480px]" aria-busy="true" />;
  return (
    <div className="space-y-4">
      <BoardBar
        t={t}
        items={doc.items}
        current={p.id}
        onSelect={(current) => setDoc({ ...doc, current }, false)}
        onNew={() => {
          const x = newParty("birthday", t, p.currency);
          setDoc({ ...doc, current: x.id, items: [...doc.items, x] });
          setTab("tasks");
        }}
        onRename={(name) => set({ name })}
        onDelete={() => {
          const rest = doc.items.filter((x) => x.id !== p.id);
          const items = rest.length ? rest : [newParty("birthday", t, p.currency)];
          setDoc({ ...doc, current: items[0].id, items });
        }}
        undo={undo}
        redo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />
      <div className="grid items-start gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <SettingsCard title={t.details}>
          <InspectorSection label={t.basics}>
            <div className="space-y-3">
            {untouched && (
              <Button size="sm" variant="secondary" className="w-full" onClick={example}>
                {t.tryExample}
              </Button>
            )}
            <Select label={t.type} value={p.type} onChange={(v) => setType(v as PartyType)} options={TYPES.map((x) => ({ value: x, label: t[`type_${x}`] }))} />
            <Input label={t.name} dir="auto" maxLength={80} value={p.name} placeholder={t.untitled} onFocus={checkpoint} onChange={(e) => set({ name: e.target.value }, false)} />
            <DatePicker label={t.date} clearable value={p.date} onChange={setDate} />
            <div className="grid grid-cols-2 gap-3">
              <TimePicker label={t.time} step={5} value={p.time} onChange={(time) => set({ time })} />
              <NumberField label={t.hours} suffix={t.hoursUnit} value={p.hours} min={0.5} max={24} step={0.5} onChange={(v) => v && set({ hours: v })} />
            </div>
            <Input label={t.place} dir="auto" maxLength={200} value={p.place} placeholder={t.placeHint} onFocus={checkpoint} onChange={(e) => set({ place: e.target.value }, false)} />
            </div>
          </InspectorSection>
          <InspectorSection label={t.money}>
            <div className="space-y-3">
            <NumberField label={t.budget} value={p.budget || null} allowEmpty min={0} step={0.01} onChange={(v) => set({ budget: v ?? 0 })} />
            <Select label={t.currency} searchable value={p.currency} onChange={(currency) => set({ currency })} options={currencies} />
            </div>
          </InspectorSection>
        </SettingsCard>
        <div className="min-w-0 space-y-4">
          <Stats className="sm:grid-cols-2 xl:grid-cols-4">
            <Stat label={t.daysLeft} value={lead == null ? "-" : lead === 0 ? t.todayParty : n(Math.max(0, lead))} hint={lead == null ? t.noDate : lead < 0 ? t.partyOver : day(p.date)} />
            <Stat label={t.coming} value={n(heads.yes)} hint={heads.none ? fmt(t.waiting, { n: n(heads.none) }) : undefined} />
            <Stat label={left < 0 && p.budget ? t.budgetOver : t.budgetLeft} value={p.budget ? money(Math.round(Math.abs(left) * 100) / 100) : "-"} hint={p.budget ? fmt(t.ofBudget, { total: money(p.budget) }) : t.noBudget} />
            <Stat label={t.tasksDone} value={`${n(doneN)}/${n(p.tasks.length)}`} hint={by.overdue.length ? fmt(t.overdueN, { n: n(by.overdue.length) }) : undefined} />
          </Stats>
          <Panel className="space-y-5">
            <Tabs aria-label={t.sections} activeTab={tab} onChange={(x) => setTab(x as Tab)} tabs={TABS.map((x) => ({ id: x, label: t[`tab_${x}`] }))} />
            <div role="tabpanel" aria-label={t[`tab_${tab}`]}>
              {views[tab]}
            </div>
          </Panel>
        </div>
      </div>
      <DataBar
        t={t}
        c={c}
        status={status}
        onImport={(txt) => {
          const x = parseParty(JSON.parse(txt));
          if (!x) return t.importBad;
          // An imported party is added next to the others, never over them.
          const item = { ...x, id: uid() };
          setDoc({ ...doc, current: item.id, items: [...doc.items, item] });
          return null;
        }}
        exports={[
          { label: t.guestCsv, run: () => download(csv([[t.guestName, t.rsvp, t.adults, t.kids, t.diet], ...p.guests.map((g) => [g.name, t[`rsvp_${g.rsvp}`], g.adults, g.kids, g.diet])]), `${base}-guests.csv`, "text/csv;charset=utf-8") },
          { label: t.budgetCsv, run: () => download(csv([[t.category, t.item, t.estimated, t.actual, t.paid], ...p.costs.map((x) => [t[`cat_${x.cat}`], x.label, x.est, x.act, x.paid ? t.paid : ""])]), `${base}-budget.csv`, "text/csv;charset=utf-8") },
          { label: t.backup, run: () => download(JSON.stringify({ app: "nifkit-party-planner", ...p }, null, 2), `${base}.json`, "application/json") },
        ]}
      />
    </div>
  );
}
