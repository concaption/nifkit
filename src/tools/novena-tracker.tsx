"use client";
// Novena Tracker: plan and keep a novena (nine days of prayer). Pick a traditional novena and its dates are
// worked out for the coming year (Divine Mercy from Good Friday, Holy Spirit from the day after Ascension,
// Christmas, Immaculate Conception, Saint Joseph and others), or start your own on any date. Note an
// intention, tick off each day, and add daily reminders to your calendar. No prayer texts are included:
// use the prayers of your parish or prayer book.
import { useMemo } from "react";
import { CalendarCheck, Flame } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { download, fmt, type ToolProps } from "./kit";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, localMidnight, localZone, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { DEFAULT_OPTIONS, movable } from "./_christian/roman";
import { Note, useStored } from "./_christian/ui";

/** Each preset gives the day the novena ends (it starts 8 days earlier) for a given year, and the feast it prepares for. */
const PRESETS: { id: string; end: (y: number) => number; feast: (y: number) => number }[] = [
  { id: "divineMercy", end: (y) => movable(y, DEFAULT_OPTIONS).goodFriday + 8 * DAY, feast: (y) => movable(y, DEFAULT_OPTIONS).divineMercy },
  { id: "holySpirit", end: (y) => movable(y, DEFAULT_OPTIONS).pentecost - DAY, feast: (y) => movable(y, DEFAULT_OPTIONS).pentecost },
  { id: "sacredHeart", end: (y) => movable(y, DEFAULT_OPTIONS).sacredHeart - DAY, feast: (y) => movable(y, DEFAULT_OPTIONS).sacredHeart },
  { id: "christmas", end: (y) => dayFromYmd(y, 12, 24), feast: (y) => dayFromYmd(y, 12, 25) },
  { id: "immaculate", end: (y) => dayFromYmd(y, 12, 7), feast: (y) => dayFromYmd(y, 12, 8) },
  { id: "guadalupe", end: (y) => dayFromYmd(y, 12, 11), feast: (y) => dayFromYmd(y, 12, 12) },
  { id: "joseph", end: (y) => dayFromYmd(y, 3, 18), feast: (y) => dayFromYmd(y, 3, 19) },
  { id: "annunciation", end: (y) => dayFromYmd(y, 3, 24), feast: (y) => dayFromYmd(y, 3, 25) },
  { id: "assumption", end: (y) => dayFromYmd(y, 8, 14), feast: (y) => dayFromYmd(y, 8, 15) },
  { id: "jude", end: (y) => dayFromYmd(y, 10, 27), feast: (y) => dayFromYmd(y, 10, 28) },
  { id: "therese", end: (y) => dayFromYmd(y, 9, 30), feast: (y) => dayFromYmd(y, 10, 1) },
  { id: "allSouls", end: (y) => dayFromYmd(y, 11, 1), feast: (y) => dayFromYmd(y, 11, 2) },
];

type State = { preset: string; customStart: string; title: string; intention: string; done: number[]; hour: number; startKey: string };

export default function NovenaTracker({ t }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [s, setS] = useStored<State>("nifkit:christian:novena", { preset: "divineMercy", customStart: isoDay(today), title: "", intention: "", done: [], hour: 20, startKey: "" });

  const { start, feast } = useMemo(() => {
    const p = PRESETS.find((x) => x.id === s.preset);
    if (!p) return { start: parseIsoDay(s.customStart) ?? today, feast: null as number | null };
    // The next novena that has not finished yet.
    let y = ymdFromDay(today).y;
    if (p.end(y) < today) y++;
    return { start: p.end(y) - 8 * DAY, feast: p.feast(y) };
  }, [s.preset, s.customStart, today]);

  const startKey = `${s.preset}:${isoDay(start)}`;
  // Ticks belong to one particular novena; a new one starts with none.
  const done = new Set(s.startKey === startKey ? s.done : []);
  const set = (p: Partial<State>) => setS({ ...s, startKey, done: [...done], ...p });
  const toggle = (i: number) => {
    const n = new Set(done);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    set({ done: [...n].sort() });
  };
  const days = Array.from({ length: 9 }, (_, i) => start + i * DAY);
  const curIdx = days.indexOf(today);
  const name = s.preset === "custom" ? s.title || t.customName : t["p_" + s.preset];

  const exportIcs = () => {
    const tz = localZone();
    const ev = days.map((d, i) => ({
      title: fmt(t.icsTitle, { name, n: i + 1 }),
      start: localMidnight(d, tz) + s.hour * 3600000,
      timed: true,
      minutes: 15,
      alarm: 0,
      description: s.intention ? fmt(t.icsIntention, { x: s.intention }) : undefined,
    }));
    download(toIcs(ev, name), `novena-${isoDay(start)}.ics`, ICS_MIME);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t.novena}
            value={s.preset}
            onChange={(v) => set({ preset: v })}
            options={[...PRESETS.map((p) => ({ value: p.id, label: t["p_" + p.id] })), { value: "custom", label: t.custom }]}
            containerClassName="min-w-64"
          />
          {s.preset === "custom" && <DatePicker label={t.startDate} value={s.customStart} onChange={(v) => set({ customStart: v || isoDay(today) })} />}
        </div>
        {s.preset === "custom" && (
          <div className="max-w-md">
            <Input label={t.customTitle} value={s.title} onChange={(e) => set({ title: e.target.value })} placeholder={t.customTitlePh} maxLength={80} />
          </div>
        )}
        <Textarea label={t.intention} value={s.intention} onChange={(e) => set({ intention: e.target.value })} placeholder={t.intentionPh} rows={2} maxLength={500} />
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </div>

      <section className="panel space-y-3" aria-live="polite">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-text-tertiary">{fmt(t.range, { from: dateLabel(days[0], lang, "long"), to: dateLabel(days[8], lang, "long") })}</p>
            <h2 className="text-xl font-semibold text-text-primary">{name}</h2>
            {feast !== null && <p className="text-sm text-text-secondary">{fmt(t.feastOn, { date: dateLabel(feast, lang, "full") })}</p>}
            <p className="mt-1 text-sm text-text-primary">
              {curIdx >= 0 ? fmt(t.todayDay, { n: num(curIdx + 1, lang) }) : today < start ? fmt(t.startsIn, { n: num(Math.round((start - today) / DAY), lang) }) : t.ended}
            </p>
          </div>
          <p className="text-2xl font-semibold text-text-primary">{fmt(t.doneOf, { n: num(done.size, lang) })}</p>
        </div>
        <ol className="grid grid-cols-1 gap-1 sm:grid-cols-3">
          {days.map((d, i) => (
            <li key={d} className={"flex items-center gap-2 rounded-lg px-2 py-1.5 " + (d === today ? "bg-brand-primary/10" : "")}>
              <Checkbox checked={done.has(i)} onChange={() => toggle(i)} aria-label={fmt(t.markDay, { n: i + 1 })} />
              <span className="text-sm text-text-primary">{fmt(t.dayN, { n: num(i + 1, lang) })}</span>
              <span className="ms-auto text-xs text-text-tertiary">{dateLabel(d, lang, "medium")}</span>
            </li>
          ))}
        </ol>
        {done.size === 9 && (
          <p className="flex items-center gap-2 text-sm text-text-primary">
            <Flame size={15} aria-hidden="true" className="text-brand-primary" />
            {t.complete}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <Select label={t.reminderAt} value={String(s.hour)} onChange={(v) => set({ hour: +v })} searchable={false} options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: `${String(h).padStart(2, "0")}:00` }))} containerClassName="w-32" />
          <Button type="button" variant="secondary" onClick={exportIcs}>
            <CalendarCheck size={15} aria-hidden="true" />
            {t.ics}
          </Button>
        </div>
      </section>
      <Note>{s.preset === "custom" ? t.noteCustom : t.note}</Note>
    </div>
  );
}
