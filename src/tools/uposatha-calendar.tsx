"use client";
// Uposatha (wan phra, Poya) calendar: the Buddhist observance days of the month by tradition, with the next
// one, a month grid and a list you can download as a calendar file. Thai Mahanikaya uses the arithmetic Thai
// lunar calendar; Astronomical follows the moon's phases in your time zone (as the Dhammayut order and many
// monasteries abroad do); Sri Lanka uses the Poya days; Mahayana keeps six or ten fast days on the Chinese
// lunar calendar. Everything runs on the device.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Moon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { useAstro } from "./_faith/useAstro";
import { CalendarGrid, type DotTone, type GridDay } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, dayFromYmd, isoDay, localZone, todayIn, ymdFromDay, zoneOffsetMin } from "./_faith/zone";
import { dateLabel, monthYear, num, pageLang, weekdayName } from "./_faith/format";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { THAI_FIRST, THAI_LAST, thaiLunar, uposathaThai, type UposathaKind } from "./_buddhist/thai";
import { POYA_PUBLISHED_RANGE, poyaDays, uposathaAstro, uposathaMahayana } from "./_buddhist/uposatha";
import { makeLunisolar, LUNISOLAR } from "./_faith/lunisolar";

type Tradition = "thai" | "astro" | "sriLanka" | "mahayana";
type Settings = { tradition: string; set: string; tz: string; months: number };
const DEFAULTS: Settings = { tradition: "thai", set: "six", tz: "", months: 3 };
type Obs = { day: number; kind?: UposathaKind; label: string; sub?: string; estimated?: boolean };
const TONE: Record<UposathaKind, DotTone> = { full: "brand", new: "muted", waxing8: "success", waning8: "success" };

export default function UposathaCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const [s, set, reset, changed] = useStoredSettings("uposatha-calendar", DEFAULTS);
  const [today, setToday] = useState(0);
  const [view, setView] = useState({ y: 2026, m: 1 });
  const [sel, setSel] = useState(0);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setSel(d);
    const { y, m } = ymdFromDay(d);
    setView({ y, m });
  }, []);
  const tr = (["thai", "astro", "sriLanka", "mahayana"].includes(s.tradition) ? s.tradition : "thai") as Tradition;
  const tz = s.tz || (today ? localZone() : "UTC");
  const kindLabel = (k: UposathaKind) => t[`k_${k}`];

  /** Observance days in [from, to] for the chosen tradition. */
  const obsIn = (from: number, to: number): Obs[] => {
    if (tr === "thai")
      return uposathaThai(from, to).map((x) => ({ day: x.day, kind: x.kind, label: kindLabel(x.kind), sub: fmt(t.thaiMonth, { m: x.second ? "8/8" : String(x.month) }) }));
    if (!astro) return [];
    if (tr === "astro") return uposathaAstro(astro, from, to, (ms) => zoneOffsetMin(ms, tz)).map((x) => ({ day: x.day, kind: x.kind, label: t[`q_${x.kind}`] }));
    if (tr === "sriLanka") return poyaDays(astro, from, to).map((p) => ({ day: p.day, kind: "full" as const, label: fmt(p.adhi ? t.adhiPoya : t.poya, { name: t[`poya_${p.month}`] ?? p.month }), estimated: p.estimated }));
    return uposathaMahayana(astro, from, to, s.set === "ten" ? "ten" : "six").map((x) => ({ day: x.day, kind: x.lunarDay === 15 ? "full" : x.lunarDay === 1 || x.lunarDay >= 29 ? "new" : undefined, label: fmt(t.lunarDay, { d: String(x.lunarDay) }), sub: fmt(t.lunarMonth, { m: `${x.leap ? t.leap + " " : ""}${x.month}` }) }));
  };

  const monthStart = dayFromYmd(view.y, view.m, 1);
  const monthEnd = dayFromYmd(view.m === 12 ? view.y + 1 : view.y, view.m === 12 ? 1 : view.m + 1, 1) - DAY;
  const monthObs = useMemo(() => (today ? obsIn(monthStart, monthEnd) : []), [today, monthStart, tr, s.set, tz, astro, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const upcoming = useMemo(() => (today ? obsIn(today, today + s.months * 31 * DAY) : []), [today, tr, s.set, s.months, tz, astro, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const cn = useMemo(() => (astro ? makeLunisolar(astro, LUNISOLAR.chinese) : null), [astro]);

  if (!today) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const byDay = new Map(monthObs.map((o) => [o.day, o]));
  const subOf = (d: number) => {
    if (tr === "thai") {
      const l = thaiLunar(d);
      return l ? `${l.waxing ? t.waxShort : t.waneShort}${l.n}` : "";
    }
    if (tr === "mahayana" && cn) return String(cn.fromDay(d).day);
    return "";
  };
  const days: GridDay[] = [];
  for (let d = monthStart; d <= monthEnd; d += DAY) {
    const o = byDay.get(d);
    days.push({ day: d, label: num(ymdFromDay(d).d, lang), sub: subOf(d), dots: o ? [o.kind ? TONE[o.kind] : "brand"] : [], title: o?.label, accent: !!o && o.kind === "full" });
  }
  const step = (n: number) => {
    let m = view.m + n;
    let y = view.y;
    if (m < 1) (m = 12), y--;
    if (m > 12) (m = 1), y++;
    setView({ y, m });
  };
  const next = upcoming[0];
  const selObs = byDay.get(sel);
  const trLabel = t[`tr_${tr}`];
  const outOfRange = tr === "thai" && (view.y < THAI_FIRST || view.y > THAI_LAST);
  const estimated = upcoming.some((o) => o.estimated) || monthObs.some((o) => o.estimated);

  const exportIcs = () =>
    download(
      toIcs(
        upcoming.map((o) => ({ title: `${t.icsPrefix}: ${o.label}`, start: o.day, description: [trLabel, o.sub].filter(Boolean).join(" · "), uid: `uposatha-${tr}-${isoDay(o.day)}@nifkit.com` })),
        fmt(t.icsName, { tr: trLabel }),
      ),
      `uposatha-${tr}-${isoDay(today)}.ics`,
      ICS_MIME,
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {next && (
          <section className="panel space-y-1" aria-live="polite" aria-label={t.next}>
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Moon size={16} className="text-brand-primary" aria-hidden="true" />
              {t.next} · {trLabel}
            </p>
            <p className="text-3xl font-semibold text-text-primary">
              {weekdayName(next.day, lang, "long")}, {dateLabel(next.day, lang, "long")}
            </p>
            <p className="text-sm text-text-secondary">
              {next.label}
              {next.sub ? ` · ${next.sub}` : ""}
              {next.estimated ? ` · ${t.estimated}` : ""}
            </p>
          </section>
        )}

        <Stats className="lg:grid-cols-3">
          <Stat label={t.daysUntil} value={next ? (next.day === today ? t.todayIs : num(Math.round((next.day - today) / DAY), lang)) : "-"} live />
          <Stat label={t.thisMonth} value={num(monthObs.length, lang)} hint={monthYear(monthStart, lang)} />
          <Stat label={t.tradition} value={trLabel} />
        </Stats>

        <CalendarGrid
          title={monthYear(monthStart, lang)}
          subtitle={trLabel}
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
          <p className="text-sm text-text-secondary">
            {dateLabel(sel, lang, "full")}
            {tr === "thai" && thaiLunar(sel) ? ` · ${fmt(t.thaiDate, { phase: thaiLunar(sel)!.waxing ? t.waxing : t.waning, n: String(thaiLunar(sel)!.n), m: thaiLunar(sel)!.second ? "8/8" : String(thaiLunar(sel)!.month) })}` : ""}
          </p>
          {selObs ? <p className="text-sm font-medium text-brand-primary">{selObs.label}{selObs.sub ? ` · ${selObs.sub}` : ""}</p> : <p className="text-sm text-text-tertiary">{t.noObservance}</p>}
        </CalendarGrid>
        {outOfRange && <p className="text-sm text-text-secondary">{fmt(t.thaiRange, { a: String(THAI_FIRST), b: String(THAI_LAST) })}</p>}

        <section className="panel space-y-3" aria-label={t.upcoming}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{fmt(t.upcomingN, { n: String(s.months) })}</h2>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs} disabled={!upcoming.length}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addCalendar}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {upcoming.map((o) => (
              <li key={o.day} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
                <span className="text-text-primary">
                  {weekdayName(o.day, lang, "short")}, {dateLabel(o.day, lang, "medium")}
                </span>
                <span className="text-xs text-text-secondary">
                  {o.label}
                  {o.sub ? ` · ${o.sub}` : ""}
                  {o.estimated ? ` · ${t.estimated}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
        {tr === "sriLanka" && estimated && <Note icon={<Moon size={15} />}>{fmt(t.poyaEstimate, { a: dateLabel(POYA_PUBLISHED_RANGE[0], lang, "medium"), b: dateLabel(POYA_PUBLISHED_RANGE[1], lang, "medium") })}</Note>}
        <Note icon={<Moon size={15} />}>{t[`note_${tr}`]}</Note>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.tradition}>
          <Select
            label={t.tradition}
            value={tr}
            onChange={(v) => set({ tradition: v })}
            options={(["thai", "astro", "sriLanka", "mahayana"] as Tradition[]).map((x) => ({ value: x, label: t[`tr_${x}`], description: t[`trHint_${x}`] }))}
            searchable={false}
          />
          {tr === "mahayana" && (
            <Select
              label={t.mahayanaSet}
              value={s.set}
              onChange={(v) => set({ set: v })}
              options={[
                { value: "six", label: t.six, description: t.sixHint },
                { value: "ten", label: t.ten, description: t.tenHint },
              ]}
              searchable={false}
            />
          )}
          {tr === "astro" && <ZoneSelect value={tz} onChange={(v) => set({ tz: v === localZone() ? "" : v })} label={t.timeZone} search={t.searchZone} />}
        </Group>
        <Group title={t.display}>
          <Select label={t.listLength} value={String(s.months)} onChange={(v) => set({ months: +v })} options={[1, 3, 6, 12].map((n) => ({ value: String(n), label: fmt(t.monthsN, { n: String(n) }) }))} searchable={false} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
