"use client";
// Tibetan calendar (Phugpa): today's Tibetan date with the year's element and animal, a month grid with the
// lunar days, the auspicious days (8th, 10th, 15th, 25th, 30th) and the great festivals (duchen), Losar for
// the coming years, and a converter both ways. Calculated on the device from the Phugpa arithmetic.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { CalendarGrid, type DotTone, type GridDay } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, monthYear, num, pageLang, weekdayName } from "./_faith/format";
import { isLeapMonth, losar, tibDay, tibYearInfo, tibetanDate, type TibDate } from "./_buddhist/tibetan";
import { tibet, type BHoliday } from "./_buddhist/holidays";

/** Monthly practice days and who they honour (keys for translation). */
const AUSPICIOUS: Record<number, string> = { 8: "a8", 10: "a10", 15: "a15", 25: "a25", 30: "a30" };
type Settings = { showAuspicious: boolean; months: number };
const DEFAULTS: Settings = { showAuspicious: true, months: 3 };

export default function TibetanCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("tibetan-calendar", DEFAULTS);
  const [today, setToday] = useState(0);
  const [view, setView] = useState({ y: 2026, m: 1 });
  const [sel, setSel] = useState(0);
  const [g, setG] = useState("");
  const [ty, setTy] = useState<number | null>(2026);
  const [tm, setTm] = useState(1);
  const [tLeap, setTLeap] = useState(false);
  const [td, setTd] = useState<number | null>(1);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setSel(d);
    setG(isoDay(d));
    const { y, m } = ymdFromDay(d);
    setView({ y, m });
    const tt = tibetanDate(d);
    setTy(tt.year);
    setTm(tt.month);
    setTd(tt.d);
  }, []);

  const monthStart = dayFromYmd(view.y, view.m, 1);
  const monthEnd = dayFromYmd(view.m === 12 ? view.y + 1 : view.y, view.m === 12 ? 1 : view.m + 1, 1) - DAY;
  const fest = useMemo(() => {
    const m = new Map<number, BHoliday[]>();
    for (const y of [view.y - 1, view.y, view.y + 1]) for (const h of tibet(y)) m.set(h.day, [...(m.get(h.day) ?? []), h]);
    return m;
  }, [view.y]);
  const upcoming = useMemo(() => {
    if (!today) return [];
    const out: { day: number; label: string; kind: "fest" | "aus" }[] = [];
    const end = today + s.months * 31 * DAY;
    const fm = new Map<number, BHoliday[]>();
    for (let y = ymdFromDay(today).y; y <= ymdFromDay(end).y; y++) for (const h of tibet(y)) fm.set(h.day, [...(fm.get(h.day) ?? []), h]);
    for (let d = today; d <= end; d += DAY) {
      const tt = tibetanDate(d);
      for (const h of fm.get(d) ?? []) out.push({ day: d, label: t[`h_${h.id}`], kind: "fest" });
      if (s.showAuspicious && AUSPICIOUS[tt.d] && !tt.repeated) out.push({ day: d, label: t[AUSPICIOUS[tt.d]], kind: "aus" });
    }
    return out;
  }, [today, s.months, s.showAuspicious, t]);

  if (!today) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const info = (y: number) => tibYearInfo(y);
  const yearName = (y: number) => {
    const i = info(y);
    return fmt(t.yearName, { element: t[`el_${i.element}`], gender: i.male ? t.male : t.female, animal: t[`an_${i.animal}`] });
  };
  const dateText = (x: TibDate) => fmt(x.leapMonth ? t.dateLeap : t.date, { d: num(x.d, lang), m: num(x.month, lang), y: num(x.year, lang) });
  const now = tibetanDate(today);
  const selT = tibetanDate(sel);

  const days: GridDay[] = [];
  for (let d = monthStart; d <= monthEnd; d += DAY) {
    const x = tibetanDate(d);
    const f = fest.get(d);
    const aus = s.showAuspicious && AUSPICIOUS[x.d] && !x.repeated;
    const dots: DotTone[] = [...(f ? ["brand" as const] : []), ...(aus ? ["success" as const] : [])];
    days.push({ day: d, label: num(ymdFromDay(d).d, lang), sub: `${x.d}${x.repeated ? "*" : ""}`, dots, title: [...(f ?? []).map((h) => t[`h_${h.id}`]), aus ? t[AUSPICIOUS[x.d]] : ""].filter(Boolean).join(", "), accent: !!f });
  }
  const step = (n: number) => {
    let m = view.m + n;
    let y = view.y;
    if (m < 1) (m = 12), y--;
    if (m > 12) (m = 1), y++;
    setView({ y, m });
  };
  const gDay = parseIsoDay(g);
  const g2t = gDay === null ? null : tibetanDate(gDay);
  const tyv = ty ?? 2026;
  const leapOk = isLeapMonth(tyv, tm);
  const t2g = td && td >= 1 && td <= 30 && tyv > 1027 && tyv < 3000 ? tibDay(tyv, tm, td, leapOk && tLeap) : null;
  const t2gBack = t2g !== null ? tibetanDate(t2g) : null;

  const exportIcs = () =>
    download(
      toIcs(
        upcoming.map((u) => ({ title: u.label, start: u.day, description: dateText(tibetanDate(u.day)), uid: `tib-${u.kind}-${isoDay(u.day)}@nifkit.com` })),
        t.icsName,
      ),
      `tibetan-calendar-${isoDay(today)}.ics`,
      ICS_MIME,
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-1" aria-live="polite" aria-label={t.today}>
          <p className="text-sm text-text-secondary">
            {t.today} · {weekdayName(today, lang, "long")}, {dateLabel(today, lang, "long")}
          </p>
          <p className="text-3xl font-semibold text-text-primary">{dateText(now)}</p>
          <p className="text-sm text-text-secondary">
            {yearName(now.year)} · {fmt(t.rabjung, { n: num(info(now.year).rabjung, lang), k: num(info(now.year).inCycle, lang) })} · {fmt(t.royal, { n: num(info(now.year).royal, lang) })}
          </p>
          {AUSPICIOUS[now.d] && <p className="text-sm text-brand-primary">{t[AUSPICIOUS[now.d]]}</p>}
          {(fest.get(today) ?? []).map((h) => (
            <p key={h.id} className="text-sm font-semibold text-brand-primary">
              {t[`h_${h.id}`]}
            </p>
          ))}
        </section>

        <Stats className="lg:grid-cols-3">
          <Stat label={fmt(t.losarOf, { y: String(now.year + 1) })} value={dateLabel(losar(now.year + 1), lang, "medium")} hint={yearName(now.year + 1)} />
          <Stat label={t.leapMonths} value={[...Array(12)].map((_, i) => i + 1).filter((m) => isLeapMonth(now.year, m)).map((m) => num(m, lang)).join(", ") || t.none} hint={fmt(t.inYear, { y: String(now.year) })} />
          <Stat label={t.nextFest} value={upcoming.find((u) => u.kind === "fest")?.label ?? "-"} hint={upcoming.find((u) => u.kind === "fest") ? dateLabel(upcoming.find((u) => u.kind === "fest")!.day, lang, "medium") : undefined} />
        </Stats>

        <CalendarGrid
          title={monthYear(monthStart, lang)}
          subtitle={`${dateText(tibetanDate(monthStart))} - ${dateText(tibetanDate(monthEnd))}`}
          days={days}
          lang={lang}
          weekStart={weekStart(lang)}
          today={today}
          selected={sel}
          onSelect={setSel}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onToday={() => {
            const { y, m } = ymdFromDay(today);
            setView({ y, m });
            setSel(today);
          }}
          labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
        >
          <p className="text-sm text-text-primary">
            {dateLabel(sel, lang, "full")} · {dateText(selT)}
          </p>
          {selT.repeated && <p className="text-xs text-text-tertiary">{t.repeated}</p>}
          {selT.skippedBefore && <p className="text-xs text-text-tertiary">{fmt(t.skipped, { n: String(selT.d - 1) })}</p>}
          {(fest.get(sel) ?? []).map((h) => (
            <p key={h.id} className="text-sm font-semibold text-brand-primary">
              {t[`h_${h.id}`]} <span className="font-normal text-text-tertiary">· {t[`d_${h.id}`]}</span>
            </p>
          ))}
          {AUSPICIOUS[selT.d] && !selT.repeated && <p className="text-sm text-text-secondary">{t[AUSPICIOUS[selT.d]]}</p>}
        </CalendarGrid>

        <section className="panel space-y-3" aria-label={t.upcoming}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
              <Sparkles size={16} aria-hidden="true" />
              {fmt(t.upcomingN, { n: String(s.months) })}
            </h2>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs} disabled={!upcoming.length}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addCalendar}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {upcoming.map((u) => (
              <li key={`${u.kind}-${u.day}-${u.label}`} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
                <span className={u.kind === "fest" ? "font-semibold text-brand-primary" : "text-text-primary"}>{u.label}</span>
                <span className="text-xs tabular-nums text-text-secondary">
                  {weekdayName(u.day, lang, "short")}, {dateLabel(u.day, lang, "medium")} · {dateText(tibetanDate(u.day))}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel space-y-4" aria-label={t.converter}>
          <h2 className="text-sm font-semibold text-text-primary">{t.converter}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <DateInput label={t.gregorian} value={g} onChange={(v) => v && setG(v)} />
              {g2t && (
                <p className="text-lg font-semibold text-text-primary" aria-live="polite">
                  {dateText(g2t)}
                  <span className="block text-sm font-normal text-text-secondary">{yearName(g2t.year)}</span>
                </p>
              )}
            </div>
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-2">
                <NumberField label={t.tYear} value={ty} min={1028} max={2999} onChange={setTy} />
                <Select label={t.tMonth} value={String(tm)} onChange={(v) => setTm(+v)} options={[...Array(12)].map((_, i) => ({ value: String(i + 1), label: num(i + 1, lang), description: isLeapMonth(tyv, i + 1) ? t.hasLeap : undefined }))} searchable={false} />
                <NumberField label={t.tDay} value={td} min={1} max={30} onChange={setTd} />
              </div>
              {leapOk && <Toggle label={t.leapCopy} hint={t.leapCopyHint} v={tLeap} set={setTLeap} />}
              {t2g !== null && (
                <p className="text-lg font-semibold text-text-primary" aria-live="polite">
                  {weekdayName(t2g, lang, "long")}, {dateLabel(t2g, lang, "long")}
                  {t2gBack && t2gBack.d !== td && <span className="block text-sm font-normal text-text-secondary">{t.skippedDay}</span>}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="panel space-y-2" aria-label={t.losarList}>
          <h2 className="text-sm font-semibold text-text-primary">{t.losarList}</h2>
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {Array.from({ length: 10 }, (_, k) => now.year + k).map((y) => (
              <li key={y} className="flex items-baseline justify-between gap-3 border-b border-border py-1.5 text-sm">
                <span className="text-text-primary">{dateLabel(losar(y), lang, "medium")}</span>
                <span className="text-xs text-text-tertiary">{yearName(y)}</span>
              </li>
            ))}
          </ul>
        </section>
        <Note icon={<Sparkles size={15} />}>{t.note}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <Toggle label={t.showAuspicious} hint={t.showAuspiciousHint} v={s.showAuspicious} set={(v) => set({ showAuspicious: v })} />
          <Select label={t.listLength} value={String(s.months)} onChange={(v) => set({ months: +v })} options={[1, 3, 6, 12].map((n) => ({ value: String(n), label: fmt(t.monthsN, { n: String(n) }) }))} searchable={false} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
