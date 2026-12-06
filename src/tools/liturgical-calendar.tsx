"use client";
// Catholic Liturgical Calendar (General Roman Calendar, Ordinary Form): for each day the season and week,
// the celebration kept and its rank, the liturgical colour, optional memorials, the Sunday (A/B/C) and
// weekday (I/II) lectionary cycles and the psalter week. A month grid with colour marks, a selected-day
// panel, region and transfer options (Epiphany, Ascension and Corpus Christi on Sunday), and year export.
import { useMemo, useState } from "react";
import { Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, download, fmt, type ToolProps } from "./kit";
import { CalendarGrid } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, monthYear, num, pageLang, toCsv } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { REGIONS, REGION_DEFAULTS, romanYearCached, type LitDay, type RomanOptions } from "./_christian/roman";
import { celBio, celName, gradeKey, type RomanData } from "./_christian/litnames";
import { ColorChip, LIT_COLOR, Note, useLocaleData, useStored } from "./_christian/ui";

export default function LiturgicalCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [opt, setOpt] = useStored<RomanOptions>("nifkit:christian:roman-options", { epiphanySunday: false, ascensionSunday: false, corpusSunday: false, region: "" });
  const { data } = useLocaleData<RomanData>("roman-calendar", lang);
  const [sel, setSel] = useState(today);
  const [ym, setYm] = useState(() => {
    const p = ymdFromDay(today);
    return { y: p.y, m: p.m };
  });
  const year = useMemo(() => romanYearCached(ym.y, opt), [ym.y, opt]);
  const selYear = useMemo(() => romanYearCached(ymdFromDay(sel).y, opt), [sel, opt]);
  const x = selYear.get(sel);

  const setRegion = (region: string) => setOpt({ ...opt, ...REGION_DEFAULTS[region], region });
  const step = (n: number) => {
    const m0 = ym.m - 1 + n;
    const y = ym.y + Math.floor(m0 / 12);
    const m = ((m0 % 12) + 12) % 12 + 1;
    setYm({ y, m });
    setSel(dayFromYmd(y, m, 1));
  };
  const first = dayFromYmd(ym.y, ym.m, 1);
  const last = dayFromYmd(ym.m === 12 ? ym.y + 1 : ym.y, ym.m === 12 ? 1 : ym.m + 1, 1) - DAY;
  const days: LitDay[] = [];
  for (let d = first; d <= last; d += DAY) days.push(year.get(d)!);

  const exportYear = (kind: "csv" | "ics") => {
    const all = [...year.values()];
    if (kind === "csv") {
      const rows = [[t.colDate, t.colCelebration, t.colRank, t.colColor, t.colSeason, t.colOptional]];
      for (const d of all) rows.push([isoDay(d.day), celName(d.principal, d, data, lang), t[gradeKey(d.principal, d)], t["color_" + d.color], t["season_" + d.season], d.optional.map((o) => celName(o, d, data, lang)).join("; ")]);
      download(toCsv(rows), `liturgical-calendar-${ym.y}.csv`, "text/csv;charset=utf-8");
    } else {
      const ev = all.filter((d) => ["S", "F"].includes(d.principal.grade) && d.principal.id !== "easter-octave").map((d) => ({ title: celName(d.principal, d, data, lang), start: d.day, description: `${t[gradeKey(d.principal, d)]} · ${t["color_" + d.color]}` }));
      download(toIcs(ev, fmt(t.calName, { y: ym.y })), `solemnities-feasts-${ym.y}.ics`, ICS_MIME);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t.region}
            value={opt.region}
            onChange={setRegion}
            searchable={false}
            options={REGIONS.map((r) => ({ value: r, label: t["region_" + (r || "general")] }))}
            containerClassName="min-w-56"
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => exportYear("csv")}>
            <Download size={15} aria-hidden="true" />
            {fmt(t.csvYear, { y: ym.y })}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => exportYear("ics")}>
            <Download size={15} aria-hidden="true" />
            {t.icsYear}
          </Button>
        </div>
        <MoreOptions more={t.transfers} fewer={t.transfers}>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <Check label={t.epiphanySunday} v={opt.epiphanySunday} set={(v) => setOpt({ ...opt, epiphanySunday: v })} />
            <Check label={t.ascensionSunday} v={opt.ascensionSunday} set={(v) => setOpt({ ...opt, ascensionSunday: v })} />
            <Check label={t.corpusSunday} v={opt.corpusSunday} set={(v) => setOpt({ ...opt, corpusSunday: v })} />
          </div>
        </MoreOptions>
      </div>

      {x && <DayCard t={t} x={x} data={data} lang={lang} isToday={sel === today} />}

      <CalendarGrid
        title={monthYear(first, lang)}
        lang={lang}
        weekStart={weekStart(lang)}
        today={today}
        selected={sel}
        onSelect={setSel}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        onToday={() => {
          const p = ymdFromDay(today);
          setYm({ y: p.y, m: p.m });
          setSel(today);
        }}
        labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today, grid: t.grid }}
        days={days.map((d) => ({
          day: d.day,
          label: num(ymdFromDay(d.day).d, lang),
          sub: d.principal.grade === "S" ? t.short_S : d.principal.grade === "F" ? t.short_F : d.principal.grade === "M" ? t.short_M : undefined,
          accent: d.principal.grade === "S" || ymdFromDay(d.day).wd === 0,
          title: celName(d.principal, d, data, lang),
          mark: <span className="block h-2.5 w-2.5 rounded-full border border-border" style={{ background: LIT_COLOR[d.color] }} />,
        }))}
      />

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-tertiary">
        {(["green", "violet", "white", "red", "rose"] as const).map((k) => (
          <ColorChip key={k} color={k} label={t["color_" + k]} className="text-xs" />
        ))}
      </div>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}

function DayCard({ t, x, data, lang, isToday }: { t: Record<string, string>; x: LitDay; data: RomanData | null; lang: string; isToday: boolean }) {
  const p = x.principal;
  const bio = celBio(p, data);
  return (
    <section className="panel space-y-3" aria-live="polite" aria-label={t.dayDetails}>
      <p className="text-xs text-text-tertiary">
        {isToday ? `${t.today} · ` : ""}
        {dateLabel(x.day, lang, "full")}
      </p>
      <div>
        <h2 className="text-xl font-semibold text-text-primary">{celName(p, x, data, lang)}</h2>
        {bio && p.grade !== "D" && <p className="mt-1 text-sm text-text-secondary">{bio}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="rounded-full bg-surface-section px-2.5 py-0.5 text-text-primary">{t[gradeKey(p, x)]}</span>
        <ColorChip color={x.color} label={x.color === "rose" ? t.color_roseOrViolet : t["color_" + x.color]} />
        {p.moved && <span className="text-text-tertiary">{t.transferred}</span>}
        {p.region && <span className="text-text-tertiary">{t["region_" + p.region]}</span>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-text-tertiary">{t.season}</dt>
          <dd className="text-text-primary">{x.week && x.season !== "triduum" && x.season !== "christmas" ? fmt(t.seasonWeek, { season: t["season_" + x.season], n: num(x.week, lang) }) : t["season_" + x.season]}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">{t.sundayCycle}</dt>
          <dd className="text-text-primary">{fmt(t.yearX, { x: x.sundayCycle })}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">{t.weekdayCycle}</dt>
          <dd className="text-text-primary">{fmt(t.yearX, { x: x.weekdayCycle })}</dd>
        </div>
        <div>
          <dt className="text-xs text-text-tertiary">{t.psalter}</dt>
          <dd className="text-text-primary">{x.psalter ? fmt(t.weekX, { x: ["I", "II", "III", "IV"][x.psalter - 1] }) : "-"}</dd>
        </div>
      </dl>
      {x.optional.length > 0 && (
        <div className="text-sm">
          <p className="text-xs text-text-tertiary">{t.optionalLabel}</p>
          <ul className="mt-1 space-y-1">
            {x.optional.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-2">
                <ColorChip color={o.color} label={celName(o, x, data, lang)} className="text-text-primary" />
                <span className="text-xs text-text-tertiary">{t[gradeKey(o, x)]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {x.omitted.length > 0 && (
        <p className="text-xs text-text-tertiary">
          {fmt(t.omitted, { list: x.omitted.map((o) => celName(o, x, data, lang)).join(", ") })}
        </p>
      )}
    </section>
  );
}
