"use client";
// The full lunar calendar tool shared by chinese-lunar-calendar, vietnamese-lunar-calendar and
// korean-lunar-converter: today's lunar date with its stem-branch parts, a month grid, a two-way converter,
// and a year view (months with leap month and lengths, festivals, .ics and CSV). Each tool passes its
// calendar engine, scripts, festivals and any extra marks (Korean 손 없는 날, for example).
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeftRight, CalendarPlus, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Stat, Stats, download, fmt, type ToolProps } from "../kit";
import { useStoredSettings } from "../_pdf-3/settings";
import { Group, Note, SettingsPanel } from "../_pdf-3/ui";
import { ganzhiDay, type LunarDate } from "../_faith/lunisolar";
import { ICS_MIME, toIcs } from "../_faith/events";
import { DAY, dayOf, isoDay, parseIsoDay, todayIn, ymdFromDay } from "../_faith/zone";
import { dateLabel, num, pageLang, toCsv } from "../_faith/format";
import { SOLAR_TERM_KEYS } from "../_faith/astro";
import { ANIMALS } from "../_faith/lunisolar";
import { CJK_FONT, TERMS, cycleIndex, cycleText, dayLabel, lunarMonthCycle, monthLabel, nativeDate, scriptLang, stemElement, yearCycle, type Script } from "./cycle";
import { CAL_ZONE, YEAR_MAX, YEAR_MIN, inRange, useEngines, type CalId, type Engines } from "./engines";
import { festivalsOfYear, type Festival, type FestivalHit } from "./festivals";
import { LunarBadge, LunarDateInput, LunarMonth, type DayDecor } from "./LunarViews";
import { solarMonth, yearTerms } from "./terms";

export type LunarToolConfig = {
  slug: string;
  cal: CalId;
  /** Scripts offered for native labels; the first is the default. */
  scripts: Script[];
  festivals: Festival[];
  /** "lunar": month stem-branch by month number (Vietnamese, Korean); "solar": by solar-term month (Chinese almanacs). */
  monthCycle: "lunar" | "solar";
  /** Native animal names for the 12 branches (Vietnamese uses cat and buffalo), else t.a_<animal>. */
  animalKey?: (branch: number) => string;
  /** Extra day marks shown in the grid and in the day details. */
  extra?: (day: number, p: LunarDate) => { dot?: DayDecor["dots"]; chips: string[] } | null;
  /** Extra stats on the today card. */
  todayExtra?: (day: number, p: LunarDate) => ReactNode;
  note: ReactNode;
};

type Settings = { script: string };

export function LunarCalendarTool({ t, c, cfg }: ToolProps & { cfg: LunarToolConfig }) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [s, set, reset, changed] = useStoredSettings<Settings>(cfg.slug, { script: cfg.scripts[0] });
  const [today, setToday] = useState<number | null>(null);
  const [view, setView] = useState<"month" | "convert" | "year">("month");
  useEffect(() => setToday(todayIn()), []);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E || today === null) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const script = (cfg.scripts.includes(s.script as Script) ? s.script : cfg.scripts[0]) as Script;
  const ctx: Ctx = { t, c, E, cfg, script, lang, today };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <TodayCard {...ctx} />
        <Segmented
          label={t.view}
          value={view}
          onChange={setView}
          options={[
            { value: "month", label: t.viewMonth },
            { value: "convert", label: t.viewConvert },
            { value: "year", label: t.viewYear },
          ]}
        />
        {view === "month" ? <MonthView {...ctx} /> : view === "convert" ? <Convert {...ctx} /> : <YearView {...ctx} />}
        <Note icon={<Info size={15} />}>{cfg.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          {cfg.scripts.length > 1 && (
            <Select label={t.script} value={script} onChange={(v) => set({ script: v })} options={cfg.scripts.map((x) => ({ value: x, label: t[`script_${x}`] ?? x }))} searchable={false} />
          )}
          <p className="text-xs text-text-tertiary">{t.zoneNote}</p>
        </Group>
      </SettingsPanel>
    </div>
  );
}

type Ctx = { t: Record<string, string>; c: Record<string, string>; E: Engines; cfg: LunarToolConfig; script: Script; lang: string; today: number };

const termScript = (s: Script) => (s === "zht" || s === "vi" || s === "ko" || s === "ja" ? s : "zh");
const termName = (t: Record<string, string>, script: Script, i: number) => {
  const native = TERMS[termScript(script)][i];
  const en = t[`term_${SOLAR_TERM_KEYS[i]}`];
  return en ? `${native} (${en})` : native;
};
const animalName = (ctx: Ctx, branch: number) => (ctx.cfg.animalKey ? ctx.cfg.animalKey(branch) : ctx.t[`a_${ANIMALS[branch]}`]);
const festName = (t: Record<string, string>, f: Festival) => (t[`f_${f.id}`] ? `${t[`f_${f.id}`]} · ${f.native}` : f.native);

/** Stem-branch parts of a day in the tool's convention. */
function parts(ctx: Ctx, day: number, p: LunarDate) {
  const y = yearCycle(p.year);
  let m: number;
  if (ctx.cfg.monthCycle === "lunar") m = lunarMonthCycle(p.year, p.month);
  else {
    // Solar-term month at local noon: month branch 寅 (2) from Lichun; stem from the solar year's stem.
    const sm = solarMonth(ctx.E.astro, day + 4 * 3600000);
    const ys = (((sm.solarYear - 4) % 10) + 10) % 10;
    m = cycleIndex((((ys % 5) * 2 + 2 + sm.month) % 10 + 10) % 10, (sm.month + 2) % 12);
  }
  const g = ganzhiDay(day);
  const d = cycleIndex(g.stem, g.branch);
  const sc: "zh" | "vi" | "ko" = ctx.script === "vi" ? "vi" : ctx.script === "ko" ? "ko" : "zh";
  return { y, m, d, txt: (i: number) => cycleText(i, sc) };
}

function festivalMap(ctx: Ctx, years: number[]) {
  const L = ctx.E.cal(ctx.cfg.cal);
  const map = new Map<number, FestivalHit[]>();
  for (const y of years)
    for (const h of festivalsOfYear(ctx.E.astro, L, CAL_ZONE[ctx.cfg.cal], ctx.cfg.festivals, y))
      for (let d = h.first; d <= h.last; d += DAY) map.set(d, [...(map.get(d) ?? []), h]);
  return map;
}

function TodayCard(ctx: Ctx) {
  const { t, E, cfg, script, lang, today } = ctx;
  const L = E.cal(cfg.cal);
  const p = L.fromDay(today);
  const pp = parts(ctx, today, p);
  const nextTerm = useMemo(() => {
    const y = ymdFromDay(today).y;
    const all = [...yearTerms(E.astro, y), ...yearTerms(E.astro, y + 1)];
    return all.find((x) => x.ms > today + DAY) ?? null;
  }, [E, today]);
  const nextFest = useMemo(() => {
    const hits = [...festivalsOfYear(E.astro, L, CAL_ZONE[cfg.cal], cfg.festivals, p.year), ...festivalsOfYear(E.astro, L, CAL_ZONE[cfg.cal], cfg.festivals, p.year + 1)];
    return hits.find((h) => h.f.tags.includes("major") && h.day >= today) ?? null;
  }, [E, L, cfg, p.year, today]);
  const inDays = (d: number) => {
    const n = Math.round((d - today) / DAY);
    return n === 0 ? t.todayWord : fmt(t.inDays, { n: num(n, lang) });
  };
  const ys = Math.floor(pp.y % 10);
  return (
    <section className="panel space-y-4" aria-label={t.todayTitle}>
      <LunarBadge
        native={nativeDate(script, p)}
        nativeLang={scriptLang(script)}
        line={`${dateLabel(today, lang, "full")}`}
        sub={fmt(t.yearOf, { animal: animalName(ctx, pp.y % 12), element: t[`e_${stemElement(ys)}`], year: num(p.year, lang, 0) })}
      />
      <Stats className="lg:grid-cols-4">
        <Stat label={t.yearPillar} value={<span lang={scriptLang(script)}>{pp.txt(pp.y)}</span>} />
        <Stat label={t.monthPillar} value={<span lang={scriptLang(script)}>{pp.txt(pp.m)}</span>} hint={cfg.monthCycle === "solar" ? t.bySolarTerms : t.byLunarMonth} />
        <Stat label={t.dayPillar} value={<span lang={scriptLang(script)}>{pp.txt(pp.d)}</span>} />
        <Stat label={t.monthLength} value={fmt(t.nDays, { n: num(p.monthDays, lang) })} hint={p.monthDays === 30 ? t.bigMonth : t.smallMonth} />
      </Stats>
      <ul className="grid gap-2 sm:grid-cols-2">
        {nextTerm && (
          <li className="rounded-xl border border-border p-3">
            <p className="text-xs text-text-tertiary">{t.nextTerm}</p>
            <p className="text-sm font-medium text-text-primary" style={{ fontFamily: CJK_FONT }}>
              {termName(t, script, nextTerm.index)}
            </p>
            <p className="text-xs text-text-secondary">{dateLabel(dayOf(nextTerm.ms, CAL_ZONE[cfg.cal]), lang, "medium")} · {inDays(dayOf(nextTerm.ms, CAL_ZONE[cfg.cal]))}</p>
          </li>
        )}
        {nextFest && (
          <li className="rounded-xl border border-border p-3">
            <p className="text-xs text-text-tertiary">{t.nextFestival}</p>
            <p className="text-sm font-medium text-text-primary" style={{ fontFamily: CJK_FONT }}>
              {festName(t, nextFest.f)}
            </p>
            <p className="text-xs text-text-secondary">{dateLabel(nextFest.day, lang, "medium")} · {inDays(nextFest.day)}</p>
          </li>
        )}
      </ul>
      {cfg.todayExtra?.(today, p)}
    </section>
  );
}


function MonthView(ctx: Ctx) {
  const { t, E, cfg, script, lang, today } = ctx;
  const y = ymdFromDay(today).y;
  const fest = useMemo(() => festivalMap(ctx, [y - 2, y - 1, y, y + 1, y + 2]), [E, cfg, y]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <LunarMonth
      E={E}
      cal={cfg.cal}
      script={script}
      lang={lang}
      today={today}
      labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
      termNames={TERMS[termScript(script)]}
      decorate={(d, p) => {
        const f = fest.get(d);
        const x = cfg.extra?.(d, p);
        const dots: NonNullable<DayDecor["dots"]> = [];
        if (f?.some((h) => h.f.tags.includes("major"))) dots.push("error");
        else if (f) dots.push("warning");
        if (x?.dot) dots.push(...x.dot);
        return { dots: dots.length ? dots : undefined, title: [...(f ?? []).map((h) => festName(t, h.f)), ...(x?.chips ?? [])].join(" · ") || undefined };
      }}
      details={(d, p, term) => {
        const pp = parts(ctx, d, p);
        const f = fest.get(d) ?? [];
        const x = cfg.extra?.(d, p);
        return (
          <div className="space-y-1">
            <p className="font-medium text-text-primary">{dateLabel(d, lang, "full")}</p>
            <p lang={scriptLang(script)} className="text-text-primary" style={{ fontFamily: CJK_FONT }}>
              {nativeDate(script, p)} · {pp.txt(pp.d)}
            </p>
            {term !== null && <p className="text-text-secondary">{fmt(t.termStarts, { term: termName(t, script, term) })}</p>}
            {f.map((h) => (
              <p key={h.f.id} className="text-text-secondary" style={{ fontFamily: CJK_FONT }}>
                {festName(t, h.f)}
              </p>
            ))}
            {x?.chips.map((s) => (
              <p key={s} className="text-text-secondary">
                {s}
              </p>
            ))}
          </div>
        );
      }}
    />
  );
}

function Convert(ctx: Ctx) {
  const { t, c, E, cfg, script, lang, today } = ctx;
  const L = E.cal(cfg.cal);
  const [dir, setDir] = useState<"s2l" | "l2s">("s2l");
  const [iso, setIso] = useState(isoDay(today));
  const p0 = L.fromDay(today);
  const [lv, setLv] = useState({ year: p0.year, month: p0.month, leap: p0.leap, day: p0.day });
  const solarDay = parseIsoDay(iso);
  const okSolar = solarDay !== null && inRange(solarDay);
  const lunarOut = okSolar ? L.fromDay(solarDay!) : null;
  const solarOut = dir === "l2s" ? L.toDay(lv) : null;
  const outLine = (d: number, p: LunarDate) => {
    const pp = parts(ctx, d, p);
    return `${dateLabel(d, "en", "long")} = ${nativeDate(script, p)} (${pp.txt(pp.y)} ${pp.txt(pp.m)} ${pp.txt(pp.d)})`;
  };
  return (
    <section className="panel space-y-4" aria-label={t.viewConvert}>
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={t.direction}
          value={dir}
          onChange={setDir}
          options={[
            { value: "s2l", label: t.solarToLunar },
            { value: "l2s", label: t.lunarToSolar },
          ]}
        />
        <ArrowLeftRight size={16} className="text-text-tertiary" aria-hidden="true" />
      </div>
      {dir === "s2l" ? (
        <>
          <div className="max-w-xs">
            <DatePicker label={t.gregorianDate} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
          </div>
          {lunarOut && okSolar ? (
            <ConvertResult ctx={ctx} day={solarDay!} p={lunarOut} copy={outLine(solarDay!, lunarOut)} c={c} />
          ) : (
            <p className="text-sm text-semantic-error">{fmt(t.rangeError, { min: YEAR_MIN, max: YEAR_MAX })}</p>
          )}
        </>
      ) : (
        <>
          <LunarDateInput L={L} script={script} value={lv} onChange={setLv} labels={{ year: t.lunarYear, month: t.lunarMonth, day: t.lunarDay, leapMonth: t.leapMonth }} />
          {solarOut !== null ? <ConvertResult ctx={ctx} day={solarOut} p={L.fromDay(solarOut)} copy={outLine(solarOut, L.fromDay(solarOut))} c={c} /> : <p className="text-sm text-semantic-error">{t.noSuchDate}</p>}
          <p className="text-xs text-text-tertiary">{fmt(t.leapHint, { n: L.leapMonth(lv.year) ? num(L.leapMonth(lv.year), lang) : "-" })}</p>
        </>
      )}
    </section>
  );
}

function ConvertResult({ ctx, day, p, copy, c }: { ctx: Ctx; day: number; p: LunarDate; copy: string; c: Record<string, string> }) {
  const { t, script, lang } = ctx;
  const pp = parts(ctx, day, p);
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-surface-section p-4">
      <LunarBadge native={nativeDate(script, p)} nativeLang={scriptLang(script)} line={dateLabel(day, lang, "full")} sub={`${t.yearPillar} ${pp.txt(pp.y)} · ${t.monthPillar} ${pp.txt(pp.m)} · ${t.dayPillar} ${pp.txt(pp.d)} · ${animalName(ctx, pp.y % 12)}`} />
      <CopyButton text={copy} c={c} />
    </div>
  );
}

function YearView(ctx: Ctx) {
  const { t, E, cfg, script, lang, today } = ctx;
  const L = E.cal(cfg.cal);
  const [year, setYear] = useState(L.fromDay(today).year);
  const months = useMemo(() => L.yearMonths(year), [L, year]);
  const fests = useMemo(() => festivalsOfYear(E.astro, L, CAL_ZONE[cfg.cal], cfg.festivals, year), [E, L, cfg, year]);
  const yc = yearCycle(year);
  const sc: "zh" | "vi" | "ko" = script === "vi" ? "vi" : script === "ko" ? "ko" : "zh";
  const csv = () =>
    toCsv([
      ["lunar_year", "month", "leap", "native", "first_day", "days"],
      ...months.map((m) => [year, m.month, m.leap ? "yes" : "", monthLabel(script, m.month, m.leap), isoDay(m.start), m.days]),
    ]);
  const ics = () =>
    toIcs(
      fests.map((h) => ({ title: festName(t, h.f), start: h.first, days: (h.last - h.first) / DAY + 1, uid: `${cfg.slug}-${h.f.id}-${isoDay(h.day)}@nifkit.com` })),
      fmt(t.icsName, { year }),
    );
  return (
    <section className="panel space-y-4" aria-label={t.viewYear}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-36">
          <NumberField label={t.lunarYear} value={year} min={YEAR_MIN} max={YEAR_MAX - 1} onChange={(v) => v !== null && v >= YEAR_MIN && v < YEAR_MAX && setYear(Math.round(v))} />
        </div>
        <p className="pb-2 text-sm text-text-secondary" lang={scriptLang(script)} style={{ fontFamily: CJK_FONT }}>
          {cycleText(yc, sc)} · {animalName(ctx, yc % 12)} · {L.leapMonth(year) ? fmt(t.hasLeap, { n: monthLabel(script, L.leapMonth(year), true) }) : t.noLeap}
        </p>
        <div className="ms-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `${cfg.slug}-${year}.ics`, ICS_MIME)}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.addToCalendar}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `${cfg.slug}-${year}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">{t.monthsOfYear}</caption>
          <thead>
            <tr className="border-b border-border text-start text-xs text-text-tertiary">
              <th className="py-2 pe-3 text-start font-medium">{t.lunarMonth}</th>
              <th className="py-2 pe-3 text-start font-medium">{t.firstDay}</th>
              <th className="py-2 text-start font-medium">{t.length}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.start} className={cn("border-b border-border last:border-0", m.leap && "bg-brand-primary-light")}>
                <td className="py-2 pe-3 text-text-primary">
                  <span lang={scriptLang(script)} style={{ fontFamily: CJK_FONT }}>
                    {monthLabel(script, m.month, m.leap)}
                  </span>
                  {m.leap && <span className="ms-2 text-xs text-brand-primary">{t.leapMonth}</span>}
                </td>
                <td className="py-2 pe-3 text-text-secondary">{dateLabel(m.start, lang, "medium")}</td>
                <td className="py-2 text-text-secondary">
                  {fmt(t.nDays, { n: num(m.days, lang) })} · {m.days === 30 ? t.bigMonth : t.smallMonth}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div>
        <h3 className="mb-2 text-sm font-semibold text-text-primary">{t.festivals}</h3>
        <ul className="divide-y divide-border">
          {fests.map((h) => {
            const p = L.fromDay(h.day);
            return (
              <li key={h.f.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                <span className="w-40 shrink-0 text-sm text-text-primary">{dateLabel(h.first, lang, "medium")}{h.last > h.first ? ` - ${dateLabel(h.last, lang, "medium")}` : ""}</span>
                <span className="min-w-0 flex-1 text-sm text-text-primary" style={{ fontFamily: CJK_FONT }}>
                  {festName(t, h.f)}
                </span>
                <span className="text-xs text-text-tertiary" lang={scriptLang(script)} style={{ fontFamily: CJK_FONT }}>
                  {monthLabel(script, p.month, p.leap)}
                  {dayLabel(script, p.day)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

