"use client";
// Bible Reading Plan: make a plan to read the Bible (Protestant 66 books or Catholic 73), the books in an
// approximate historical order, the New Testament, the Gospels, the Psalms or any range of books over the
// days you choose, with chapters balanced by length. Tick off each day (saved on this device), see today's
// reading and whether you are ahead or behind, and export the plan to a calendar or a printable list.
import { useMemo } from "react";
import { CalendarCheck, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { ICS_MIME } from "./_faith/events";
import { dateLabel, num, pageLang, printTable } from "./_faith/format";
import { makePlan, planToIcs } from "./_faith/reading-plan";
import { isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { BOOK, orderFor, type Book } from "./_christian/books";
import { displayBook, useBibleIndex } from "./_christian/bible";
import { useStored } from "./_christian/ui";

const PLANS = ["bible", "catholic", "chrono", "nt", "gospels", "psalms", "custom"] as const;
type PlanId = (typeof PLANS)[number];
const DEFAULT_DAYS: Record<PlanId, number> = { bible: 365, catholic: 365, chrono: 365, nt: 90, gospels: 30, psalms: 30, custom: 60 };

/** Approximate historical order of the 66 books (by events described, then by the time of writing for letters). */
const CHRONO = "gen job exo lev num deu jos jdg rut 1sa 2sa 1ch psa 1ki pro sng ecc 2ki 2ch jol jon amo hos isa mic nam zep hab jer lam oba ezk dan ezr hag zec est neh mal mat mrk luk jhn act jas gal 1th 2th 1co 2co rom eph php col phm 1ti tit 1pe 2ti 2pe heb jud 1jn 2jn 3jn rev".split(" ");

const chCount = (b: Book, catholic: boolean) => (catholic && b.catholicCh ? b.catholicCh : b.ch);

function booksFor(p: PlanId, from: string, to: string): { books: Book[]; catholic: boolean } {
  const prot = orderFor("P");
  if (p === "catholic") return { books: orderFor("C"), catholic: true };
  if (p === "chrono") return { books: CHRONO.map((id) => BOOK[id]), catholic: false };
  if (p === "nt") return { books: prot.filter((b) => b.t === "NT"), catholic: false };
  if (p === "gospels") return { books: prot.filter((b) => b.section === "gospels"), catholic: false };
  if (p === "psalms") return { books: [BOOK.psa], catholic: false };
  if (p === "custom") {
    const i = prot.findIndex((b) => b.id === from);
    const j = prot.findIndex((b) => b.id === to);
    return { books: prot.slice(Math.min(i, j), Math.max(i, j) + 1), catholic: false };
  }
  return { books: prot, catholic: false };
}

type State = { plan: PlanId; start: string; days: number; sundays: boolean; from: string; to: string; done: number[] };

export default function BibleReadingPlan({ t }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [s, setS] = useStored<State>("nifkit:christian:reading-plan", { plan: "bible", start: isoDay(today), days: 365, sundays: false, from: "gen", to: "deu", done: [] });
  const set = (p: Partial<State>) => setS({ ...s, ...p });
  // Chapter lengths from the World English Bible index (it has every book), used only to balance days.
  const { data: idx } = useBibleIndex("web");
  const start = parseIsoDay(s.start) ?? today;

  const { plan, units } = useMemo(() => {
    const { books, catholic } = booksFor(s.plan, s.from, s.to);
    const units: string[] = [];
    const weights: number[] = [];
    for (const b of books) {
      const ib = idx?.books.find((x) => x.id === b.id);
      for (let c = 1; c <= chCount(b, catholic); c++) {
        units.push(`${b.id} ${c}`);
        weights.push(ib?.v[c - 1] ?? 25);
      }
    }
    return { plan: makePlan({ units, start, days: Math.max(1, s.days), skipWeekdays: s.sundays ? [0] : [], weights }), units };
  }, [s.plan, s.from, s.to, s.days, s.sundays, start, idx]);

  const label = (labels: string[]) => {
    const parts: { id: string; a: string; b: string }[] = [];
    for (const l of labels) {
      const [id, c] = l.split(" ");
      const last = parts[parts.length - 1];
      if (last && last.id === id) last.b = c;
      else parts.push({ id, a: c, b: c });
    }
    return parts.map((p) => `${displayBook(p.id, lang)} ${num(+p.a, lang)}${p.a !== p.b ? `-${num(+p.b, lang)}` : ""}`).join("; ");
  };

  const done = new Set(s.done);
  const toggle = (i: number) => {
    const n = new Set(done);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    set({ done: [...n].sort((a, b) => a - b) });
  };
  const todayIdx = plan.days.findIndex((d) => d.day === today);
  const dueBefore = plan.days.filter((d) => d.day < today).length;
  const doneBefore = plan.days.filter((d, i) => d.day < today && done.has(i)).length;
  const behind = dueBefore - doneBefore;
  const chaptersDone = plan.days.reduce((a, d, i) => a + (done.has(i) ? d.to - d.from + 1 : 0), 0);
  const end = plan.days.length ? plan.days[plan.days.length - 1].day : start;
  const prot = orderFor("P");
  const title = t["plan_" + s.plan];

  const changePlan = (plan: PlanId) => set({ plan, days: DEFAULT_DAYS[plan], done: [] });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Select label={t.plan} value={s.plan} onChange={(v) => changePlan(v as PlanId)} searchable={false} options={PLANS.map((p) => ({ value: p, label: t["plan_" + p] }))} containerClassName="min-w-64" />
          <DatePicker label={t.start} value={s.start} onChange={(v) => set({ start: v || isoDay(today), done: [] })} />
          <div className="w-36">
            <NumberField label={t.days} value={s.days} onChange={(v) => set({ days: Math.min(2000, Math.max(1, v ?? 1)), done: [] })} min={1} max={2000} />
          </div>
        </div>
        {s.plan === "custom" && (
          <div className="flex flex-wrap items-end gap-3">
            <Select label={t.fromBook} value={s.from} onChange={(v) => set({ from: v, done: [] })} options={prot.map((b) => ({ value: b.id, label: displayBook(b.id, lang) }))} containerClassName="min-w-48" />
            <Select label={t.toBook} value={s.to} onChange={(v) => set({ to: v, done: [] })} options={prot.map((b) => ({ value: b.id, label: displayBook(b.id, lang) }))} containerClassName="min-w-48" />
          </div>
        )}
        <Check label={t.skipSundays} v={s.sundays} set={(v) => set({ sundays: v, done: [] })} />
        <p className="text-xs text-text-tertiary">{fmt(t.summary, { chapters: num(units.length, lang), days: num(plan.days.length, lang), per: num(Math.round(plan.perDay * 10) / 10, lang), end: dateLabel(end, lang, "long") })}</p>
        {s.plan === "chrono" && <p className="text-xs text-text-tertiary">{t.chronoNote}</p>}
      </div>

      <section className="panel space-y-3" aria-live="polite">
        <p className="text-xs text-text-tertiary">{fmt(t.todayIs, { date: dateLabel(today, lang, "full") })}</p>
        {todayIdx >= 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <Checkbox checked={done.has(todayIdx)} onChange={() => toggle(todayIdx)} aria-label={t.markRead} />
            <p className="text-xl font-semibold text-text-primary">{label(plan.days[todayIdx].labels)}</p>
          </div>
        ) : (
          <p className="text-base text-text-secondary">{today < start ? fmt(t.startsOn, { date: dateLabel(start, lang, "long") }) : today > end ? t.finished : t.restDay}</p>
        )}
        <Stats>
          <Stat label={t.progress} value={`${Math.round((chaptersDone / Math.max(1, units.length)) * 100)}%`} hint={fmt(t.chaptersRead, { n: num(chaptersDone, lang), total: num(units.length, lang) })} />
          <Stat label={t.status} value={behind > 0 ? fmt(t.behind, { n: behind }) : t.onTrack} />
          <Stat label={t.daysDone} value={`${num(done.size, lang)} / ${num(plan.days.length, lang)}`} />
        </Stats>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={() => download(planToIcs(plan, (d) => label(d.labels), title), `bible-reading-plan.ics`, ICS_MIME)}>
            <CalendarCheck size={15} aria-hidden="true" />
            {t.ics}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => printTable(title, `${dateLabel(start, lang, "long")} - ${dateLabel(end, lang, "long")}`, ["", t.colDate, t.colReading], plan.days.map((d, i) => [done.has(i) ? "✓" : "☐", dateLabel(d.day, lang, "medium"), label(d.labels)]), lang.startsWith("ar") || lang.startsWith("ur") ? "rtl" : "ltr")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
          {done.size > 0 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => set({ done: [] })}>
              {t.clearTicks}
            </Button>
          )}
        </div>
      </section>

      <section className="panel" aria-label={t.schedule}>
        <h2 className="mb-2 text-sm font-semibold text-text-primary">{t.schedule}</h2>
        <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto">
          {plan.days.map((d, i) => (
            <li key={d.day} className={"flex items-center gap-3 py-1.5 " + (d.day === today ? "rounded-lg bg-brand-primary/10 px-2" : "")}>
              <Checkbox checked={done.has(i)} onChange={() => toggle(i)} aria-label={fmt(t.markDay, { date: dateLabel(d.day, lang, "medium") })} />
              <span className="w-28 shrink-0 text-xs text-text-tertiary">{dateLabel(d.day, lang, "medium")}</span>
              <span className={"min-w-0 text-sm " + (done.has(i) ? "text-text-tertiary line-through" : "text-text-primary")}>{label(d.labels)}</span>
            </li>
          ))}
        </ul>
      </section>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}

