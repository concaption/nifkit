"use client";
// Moon phase calendar: today's phase with illumination and age, the next new, first quarter, full and
// last quarter moons, a month grid with the phase of every day, and every new and full moon of a year
// with .ics and CSV export. Dates and times are shown in a chosen time zone. Runs on the device.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Moon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { MoonGlyph } from "./_faith/MoonGlyph";
import { useAstro } from "./_faith/useAstro";
import { phaseName, type Astro, type Quarter } from "./_faith/astro";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, dayFromYmd, dayOf, localMidnight, localZone, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, dateTime, num, pageLang, toCsv, type ClockMode } from "./_faith/format";

type Settings = { tz: string; south: boolean; clock: ClockMode };
const QKEY = ["newMoon", "firstQuarter", "fullMoon", "lastQuarter"] as const;
const QANGLE = [0, 90, 180, 270];

export default function MoonPhaseCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const [s, set, reset, changed] = useStoredSettings<Settings>("moon-phase-calendar", { tz: "", south: false, clock: "auto" });
  const [now, setNow] = useState(0);
  const [view, setView] = useState<"month" | "year">("month");
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const tz = s.tz || (now ? localZone() : "UTC");
  if (!astro || !now) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const south = s.south;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <Today t={t} lang={lang} astro={astro} now={now} tz={tz} south={south} mode={s.clock} />
        <Segmented
          label={t.view}
          value={view}
          onChange={setView}
          options={[
            { value: "month", label: t.viewMonth },
            { value: "year", label: t.viewYear },
          ]}
        />
        {view === "month" ? <Month t={t} lang={lang} astro={astro} tz={tz} south={south} mode={s.clock} /> : <Year t={t} lang={lang} astro={astro} tz={tz} mode={s.clock} />}
        <Note icon={<Moon size={15} />}>{t.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <ZoneSelect label={t.timeZone} search={t.searchZone} value={tz} onChange={(v) => set({ tz: v })} />
          <Select
            label={t.hemisphere}
            value={south ? "s" : "n"}
            onChange={(v) => set({ south: v === "s" })}
            options={[
              { value: "n", label: t.north },
              { value: "s", label: t.south },
            ]}
            searchable={false}
          />
          <Select
            label={t.clock}
            value={s.clock}
            onChange={(v) => set({ clock: v as ClockMode })}
            options={[
              { value: "auto", label: t.clockAuto },
              { value: "12", label: t.clock12 },
              { value: "24", label: t.clock24 },
            ]}
            searchable={false}
          />
        </Group>
      </SettingsPanel>
    </div>
  );
}

type P = { t: Record<string, string>; lang: string; astro: Astro; tz: string; mode: ClockMode };

function Today({ t, lang, astro, now, tz, south, mode }: P & { now: number; south: boolean }) {
  const ph = astro.moonPhaseAt(now);
  const next = useMemo(() => astro.moonQuarters(now, now + 32 * DAY).slice(0, 4), [astro, Math.floor(now / 3600000)]); // eslint-disable-line react-hooks/exhaustive-deps
  const rel = (ms: number) => {
    const d = Math.round((dayOf(ms, tz) - todayIn(tz)) / DAY);
    try {
      return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(d, "day");
    } catch {
      return "";
    }
  };
  return (
    <section className="panel grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center" aria-label={t.now}>
      <div className="flex justify-center">
        <MoonGlyph angle={ph.angle} size={136} south={south} label={t[ph.phase]} />
      </div>
      <div className="min-w-0 space-y-3">
        <div aria-live="polite">
          <p className="text-sm text-text-secondary">{fmt(t.nowAt, { time: dateTime(now, tz, lang, mode) })}</p>
          <p className="text-3xl font-semibold text-text-primary">{t[ph.phase]}</p>
        </div>
        <Stats className="lg:grid-cols-3">
          <Stat label={t.illumination} value={`${num(ph.illum * 100, lang, 1)}%`} />
          <Stat label={t.age} value={fmt(t.days, { n: num(ph.age, lang, 1) })} />
          <Stat label={t.waxWane} value={ph.angle < 180 ? t.waxing : t.waning} />
        </Stats>
      </div>
      <ul className="grid gap-2 sm:col-span-2 sm:grid-cols-2 lg:grid-cols-4">
        {next.map((q) => (
          <li key={q.ms} className="flex items-center gap-3 rounded-xl border border-border p-3">
            <MoonGlyph angle={QANGLE[q.quarter]} size={32} south={south} />
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-primary">{t[QKEY[q.quarter]]}</p>
              <p className="text-xs text-text-secondary">{dateTime(q.ms, tz, lang, mode)}</p>
              <p className="text-xs text-text-tertiary">{rel(q.ms)}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Month({ t, lang, astro, tz, south, mode }: P & { south: boolean }) {
  const today = todayIn(tz);
  const [ym, setYm] = useState(() => ({ y: ymdFromDay(today).y, m: ymdFromDay(today).m }));
  const [sel, setSel] = useState(today);
  const data = useMemo(() => {
    const first = dayFromYmd(ym.y, ym.m, 1);
    const days: number[] = [];
    for (let d = first; ymdFromDay(d).m === ym.m; d += DAY) days.push(d);
    const from = localMidnight(first, tz);
    const to = localMidnight(days[days.length - 1] + DAY, tz);
    const qs = astro.moonQuarters(from, to);
    const byDay = new Map<number, Quarter>();
    for (const q of qs) byDay.set(dayOf(q.ms, tz), q);
    // Phase at local noon for each day.
    const phase = new Map(days.map((d) => [d, astro.moonPhaseAt(localMidnight(d, tz) + 12 * 3600000)]));
    return { days, byDay, phase, qs };
  }, [astro, ym, tz]);
  const step = (n: number) => setYm((v) => {
    const i = v.y * 12 + v.m - 1 + n;
    return { y: Math.floor(i / 12), m: (i % 12) + 1 };
  });
  const cells: GridDay[] = data.days.map((d) => {
    const q = data.byDay.get(d);
    const ph = data.phase.get(d)!;
    return {
      day: d,
      label: num(ymdFromDay(d).d, lang),
      sub: q ? clock(q.ms, tz, mode, lang) : `${num(Math.round(ph.illum * 100), lang)}%`,
      mark: <MoonGlyph angle={q ? QANGLE[q.quarter] : ph.angle} size={14} south={south} />,
      dots: q ? [q.quarter === 2 ? "warning" : "brand"] : [],
      title: q ? t[QKEY[q.quarter]] : t[ph.phase],
    };
  });
  const sp = data.phase.get(sel);
  const sq = data.byDay.get(sel);
  const title = new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(dayFromYmd(ym.y, ym.m, 1));
  return (
    <CalendarGrid
      title={title}
      days={cells}
      lang={lang}
      weekStart={weekStart(lang)}
      today={today}
      selected={sel}
      onSelect={setSel}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      onToday={() => (setYm({ y: ymdFromDay(today).y, m: ymdFromDay(today).m }), setSel(today))}
      labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
    >
      {sp && data.days.includes(sel) ? (
        <div className="flex items-center gap-3">
          <MoonGlyph angle={sq ? QANGLE[sq.quarter] : sp.angle} size={44} south={south} />
          <div className="min-w-0">
            <p className="font-medium text-text-primary">{dateLabel(sel, lang, "full")}</p>
            <p className="text-text-secondary">
              {sq ? `${t[QKEY[sq.quarter]]} · ${clock(sq.ms, tz, mode, lang)}` : t[phaseName(sp.angle)]} · {fmt(t.illumAt, { pct: num(sp.illum * 100, lang, 0) })} · {fmt(t.ageAt, { n: num(sp.age, lang, 1) })}
            </p>
          </div>
        </div>
      ) : (
        <p className="text-text-tertiary">{t.pickDay}</p>
      )}
    </CalendarGrid>
  );
}

function Year({ t, lang, astro, tz, mode }: P) {
  const thisYear = ymdFromDay(todayIn(tz)).y;
  const [year, setYear] = useState(thisYear);
  const [which, setWhich] = useState<"all" | "full" | "new">("all");
  const list = useMemo(() => {
    const from = localMidnight(dayFromYmd(year, 1, 1), tz);
    const to = localMidnight(dayFromYmd(year + 1, 1, 1), tz);
    return astro.moonQuarters(from, to).filter((q) => (which === "all" ? true : which === "full" ? q.quarter === 2 : q.quarter === 0));
  }, [astro, year, tz, which]);
  const label = (q: Quarter) => t[QKEY[q.quarter]];
  const ics = () =>
    toIcs(
      list.map((q) => ({ title: label(q), start: dayOf(q.ms, tz), description: `${dateTime(q.ms, tz, "en", "24")} (${tz})`, uid: `moon-${q.quarter}-${q.ms}@nifkit.com` })),
      fmt(t.icsName, { year }),
    );
  const csv = () => toCsv([["phase", "date", "time", "utc", "time_zone"], ...list.map((q) => [QKEY[q.quarter], isoOf(dayOf(q.ms, tz)), clock(q.ms, tz, "24", "en-GB"), new Date(q.ms).toISOString().slice(0, 16).replace("T", " "), tz])]);
  const years = Array.from({ length: 21 }, (_, i) => thisYear - 5 + i);
  return (
    <section className="panel space-y-3" aria-label={t.viewYear}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-32">
          <Select label={t.year} value={String(year)} onChange={(v) => setYear(+v)} options={years.map((y) => ({ value: String(y), label: num(y, lang) }))} searchable={false} />
        </div>
        <div className="w-44">
          <Select
            label={t.show}
            value={which}
            onChange={(v) => setWhich(v as typeof which)}
            options={[
              { value: "all", label: t.showAll },
              { value: "full", label: t.showFull },
              { value: "new", label: t.showNew },
            ]}
            searchable={false}
          />
        </div>
        <div className="ms-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `moon-phases-${year}.ics`, ICS_MIME)}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.addToCalendar}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `moon-phases-${year}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>
      <ul className="divide-y divide-border">
        {list.map((q) => (
          <li key={q.ms} className={cn("flex items-center gap-3 py-2", q.quarter === 2 && "font-medium")}>
            <MoonGlyph angle={QANGLE[q.quarter]} size={22} />
            <span className="w-32 shrink-0 text-sm text-text-primary">{label(q)}</span>
            <span className="text-sm text-text-secondary">{dateTime(q.ms, tz, lang, mode)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const isoOf = (day: number) => new Date(day).toISOString().slice(0, 10);
