"use client";
// Bahá'í (Badí') calendar: today's Badí' date, a month grid with the Holy Days, the Holy Days of any Badí'
// year (Naw-Rúz by the Tehran equinox rule, the Twin Holy Birthdays by the eighth new moon after Naw-Rúz)
// with .ics export, and a two-way date converter. Dates and names only; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { AYYAM_I_HA, BADI_MONTHS, weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { useAstro } from "./_faith/useAstro";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { makeBahai, type HolyDay } from "./_faith-misc/bahai";

const monthLabel = (m: number) => (m === 19 ? AYYAM_I_HA : BADI_MONTHS[m === 20 ? 18 : m - 1]);

export default function BahaiCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { astro, error } = useAstro();
  const B = useMemo(() => (astro ? makeBahai(astro) : null), [astro]);
  const [today, setToday] = useState<number | null>(null);
  const [view, setView] = useState<{ y: number; m: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => setToday(todayIn()), []);
  useEffect(() => {
    if (B && today !== null && !view) {
      const p = B.cal.toParts(today);
      setView({ y: p.y, m: p.m });
      setYear(p.y);
      setSel(today);
    }
  }, [B, today, view]);
  const holy = useMemo(() => (B && year !== null ? B.holyDays(year) : []), [B, year]);
  const viewHoly = useMemo(() => (B && view ? B.holyDays(view.y) : []), [B, view]);

  if (error) return <p className="panel text-sm text-semantic-error">{error}</p>;
  if (!B || !view || today === null || year === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const name = (h: HolyDay) => t[`h_${h.key}`];
  const tp = B.cal.toParts(today);
  const tomorrow = B.cal.toParts(today + DAY);
  const mi = B.cal.months(view.y)[view.m - 1];
  const holyOn = (day: number) => viewHoly.filter((h) => day >= h.day && day < h.day + (h.days && h.key !== "fast" ? h.days : 1) * DAY);
  const days: GridDay[] = Array.from({ length: mi.days }, (_, i) => {
    const day = mi.start + i * DAY;
    const hs = holyOn(day);
    const g = ymdFromDay(day);
    return {
      day,
      label: num(i + 1, lang),
      sub: `${num(g.d, lang)} ${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short" }).format(day)}`,
      dots: hs.map((h) => (h.work ? "brand" : "muted")),
      title: hs.map(name).join(", ") || undefined,
      accent: hs.some((h) => h.work),
    };
  });
  const step = (n: number) => {
    let { y, m } = view;
    m += n;
    if (m < 1) (y -= 1), (m = 20);
    if (m > 20) (y += 1), (m = 1);
    setView({ y, m });
  };
  const fast = view.m === 19 ? null : view.m === 20 ? t.fastMonth : null;
  const ics = () =>
    toIcs(
      holy.map((h) => ({ title: `${name(h)} (${num(year, "en")} BE)`, start: h.day, days: h.key === "fast" || h.key === "ayyamiHa" ? h.days : 1, description: t.icsNote, uid: `bahai-${h.key}-${year}@nifkit.com` })),
      t.icsName,
    );
  const selParts = sel !== null ? B.cal.toParts(sel) : null;

  return (
    <div className="space-y-4">
      <section className="panel space-y-1" aria-label={t.todayTitle} aria-live="polite">
        <p className="text-sm text-text-secondary">
          {weekdayName(today, lang, "long")}, {dateLabel(today, lang, "long")}
        </p>
        <p className="text-2xl font-semibold text-text-primary">{fmt(t.badiDate, { d: num(tp.d, lang), m: monthLabel(tp.m), y: num(tp.y, lang) })}</p>
        <p className="text-xs text-text-tertiary">{fmt(t.afterSunset, { date: fmt(t.badiDate, { d: num(tomorrow.d, lang), m: monthLabel(tomorrow.m), y: num(tomorrow.y, lang) }) })}</p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <CalendarGrid
          title={`${monthLabel(view.m)} ${num(view.y, lang)} BE`}
          subtitle={`${view.m <= 18 ? fmt(t.monthN, { n: num(view.m, lang) }) : view.m === 19 ? fmt(t.intercalary, { n: num(mi.days, lang) }) : t.lastMonth} · ${dateLabel(mi.start, lang, "medium")} - ${dateLabel(mi.start + (mi.days - 1) * DAY, lang, "medium")}`}
          days={days}
          lang={lang}
          weekStart={weekStart(lang)}
          today={today}
          selected={sel}
          onSelect={setSel}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onToday={() => {
            setView({ y: tp.y, m: tp.m });
            setSel(today);
          }}
          labels={{ prev: t.prev, next: t.next, today: t.today }}
        >
          {sel !== null && selParts && (
            <div className="space-y-1">
              <p className="font-medium text-text-primary">
                {weekdayName(sel, lang, "long")}, {dateLabel(sel, lang, "long")}
              </p>
              <p className="text-text-secondary">{fmt(t.badiDate, { d: num(selParts.d, lang), m: monthLabel(selParts.m), y: num(selParts.y, lang) })}</p>
              <p className="text-xs text-text-tertiary">{fmt(t.startsEvening, { date: dateLabel(sel - DAY, lang, "medium") })}</p>
              {holyOn(sel).map((h) => (
                <p key={h.key} className="text-brand-primary">
                  {name(h)}
                </p>
              ))}
            </div>
          )}
          {fast && <p className="text-xs text-text-tertiary">{fast}</p>}
        </CalendarGrid>

        <section className="panel space-y-3" aria-label={t.holyDays}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="w-36">
              <NumberField label={t.badiYear} value={year} min={172} max={300} suffix="BE" onChange={(v) => v !== null && setYear(Math.round(v))} />
            </div>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `bahai-holy-days-${year}.ics`, ICS_MIME)}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addToCalendar}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {holy.map((h) => (
              <li key={h.key} className={cn("flex flex-wrap items-baseline justify-between gap-2 py-2", h.day + (h.days ?? 1) * DAY <= today && "opacity-60")}>
                <span className={cn("text-sm text-text-primary", h.work && "font-semibold")}>{name(h)}</span>
                <span className="text-sm tabular-nums text-text-secondary">
                  {weekdayName(h.day, lang)} {dateLabel(h.day, lang, "medium")}
                  {h.days && h.days > 1 ? ` - ${dateLabel(h.day + (h.days - 1) * DAY, lang, "medium")}` : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-tertiary">{t.workNote}</p>
        </section>
      </div>

      <Converter t={t} lang={lang} cal={B.cal} />
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function Converter({ t, lang, cal }: { t: Record<string, string>; lang: string; cal: ReturnType<typeof makeBahai>["cal"] }) {
  const [mode, setMode] = useState<"g2b" | "b2g">("g2b");
  const [g, setG] = useState("");
  const [b, setB] = useState<{ y: number; m: number; d: number } | null>(null);
  useEffect(() => {
    const d = todayIn();
    setG(isoDay(d));
    setB(cal.toParts(d));
  }, [cal]);
  if (!b) return null;
  const gd = parseIsoDay(g);
  const gp = gd !== null && gd >= Date.UTC(1844, 2, 21) && gd < Date.UTC(2200, 0, 1) ? cal.toParts(gd) : null;
  const bd = b.y >= 1 && b.y <= 356 ? cal.fromParts(b) : null;
  const len = b.y >= 1 && b.y <= 356 ? cal.months(b.y)[b.m - 1]?.days ?? 19 : 19;
  return (
    <section className="panel space-y-3" aria-label={t.convert}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.convert}</h2>
        <Segmented
          label={t.convert}
          value={mode}
          onChange={setMode}
          options={[
            { value: "g2b", label: t.g2b },
            { value: "b2g", label: t.b2g },
          ]}
        />
      </div>
      {mode === "g2b" ? (
        <div className="grid gap-3 sm:grid-cols-2 sm:items-end">
          <DatePicker label={t.gregorian} value={g} onChange={setG} />
          <p className="text-lg font-semibold text-text-primary" aria-live="polite">
            {gp ? fmt(t.badiDate, { d: num(gp.d, lang), m: monthLabel(gp.m), y: num(gp.y, lang) }) : t.outOfRange}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField label={t.badiYear} value={b.y} min={1} max={356} onChange={(v) => setB({ ...b, y: Math.round(v ?? 1) })} />
            <Select label={t.month} value={String(b.m)} onChange={(v) => setB({ ...b, m: +v, d: Math.min(b.d, +v === 19 ? 4 : 19) })} options={Array.from({ length: 20 }, (_, i) => ({ value: String(i + 1), label: `${i < 18 ? `${i + 1}. ` : i === 19 ? "19. " : ""}${monthLabel(i + 1)}` }))} />
            <NumberField label={t.day} value={b.d} min={1} max={len} onChange={(v) => setB({ ...b, d: Math.round(v ?? 1) })} />
          </div>
          <p className="text-lg font-semibold text-text-primary" aria-live="polite">
            {bd !== null ? `${weekdayName(bd, lang, "long")}, ${dateLabel(bd, lang, "long")}` : t.outOfRange}
          </p>
          {bd !== null && <p className="text-xs text-text-tertiary">{fmt(t.startsEvening, { date: dateLabel(bd - DAY, lang, "medium") })}</p>}
        </div>
      )}
    </section>
  );
}
