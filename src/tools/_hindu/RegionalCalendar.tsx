"use client";
// One month view for the regional Hindu calendars (Tamil, Malayalam, Bengali, Telugu, Kannada, Marathi, Gujarati).
// Each Gregorian day shows the regional date in its own script and digits: the solar month date for the solar
// calendars (Tamil, Malayalam, West Bengal), the fixed Bangla Academy date for Bangladesh, and the tithi in the
// amanta lunar month for the lunar ones. The selected day lists the full regional date, era year, tithi,
// nakshatra and sunrise. Wrapped by tamil-calendar, malayalam-calendar and the others.
import { useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented, Stat, Stats, download, fmt } from "../kit";
import { CalendarGrid, type GridDay } from "../_faith/CalendarGrid";
import { dateLabel, toCsv, weekdayName } from "../_faith/format";
import { DAY, dayFromYmd, isoDay, todayIn, ymdFromDay } from "../_faith/zone";
import { NAKSHATRA_EN, samvatsaraSouth, tithiNumber } from "./names";
import { dayBrief, monthStartInYear, muhurtas, riseSet } from "./panchang";
import { REGIONS, TAMIL_YEARS, nativeDigits, SCRIPT_LANG, type Region, type RegionId } from "./regions";
import { bangladeshDate, solarDate, solarMonthStart } from "./solar";
import { MethodNote, MethodSettings, Script, tithiLabel, timeAt, useHindu } from "./ui";
import { PlacePicker, placeTx } from "../_faith/place";

type T = Record<string, string>;

/** The regional date of one day. */
type Native = { month: number; adhika: boolean; date: number; tithi: number; paksha: "shukla" | "krishna" | null; year: number; yearName?: string; nakshatra: number; rise: number; rahu: [number, number] };

export function RegionalCalendar({ t, ids, storageKey }: { t: T; ids: RegionId[]; storageKey: string }) {
  const [rid, setRid] = useState<RegionId>(ids[0]);
  const region = REGIONS[rid];
  const h = useHindu(storageKey, { fallback: region.city, defaults: { months: "amanta" } });
  const { astro, place, spot, s, opts, lang } = h;
  const [ym, setYm] = useState<{ y: number; m: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [native, setNative] = useState(true);

  const today = place ? todayIn(place.tz) : null;
  const cur = ym ?? (today !== null ? { y: ymdFromDay(today).y, m: ymdFromDay(today).m } : null);
  const days = useMemo(() => {
    if (!cur) return [];
    const out: number[] = [];
    for (let d = dayFromYmd(cur.y, cur.m, 1); ymdFromDay(d).m === cur.m; d += DAY) out.push(d);
    return out;
  }, [cur?.y, cur?.m]); // eslint-disable-line react-hooks/exhaustive-deps
  const info = useMemo<Native[]>(() => (astro && spot ? days.map((d) => nativeDate(astro, d, spot, opts, region)) : []), [astro, days, spot?.lat, spot?.lng, spot?.tz, opts.ayanamsa, opts.sunrise, rid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || !cur || today === null || info.length !== days.length) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const sc = region.script;
  const dg = (n: number | string) => (native ? nativeDigits(n, sc) : String(n));
  const mName = (x: Native) => {
    const n = native ? region.months[x.month] : region.monthsEn[x.month];
    return x.adhika ? fmt(t.adhikaMonth, { m: n }) : n;
  };
  const lunar = region.kind === "lunar";
  const cells: GridDay[] = days.map((d, k) => {
    const x = info[k];
    const first = k === 0 || info[k - 1].month !== x.month || info[k - 1].adhika !== x.adhika;
    return {
      day: d,
      label: String(ymdFromDay(d).d),
      sub: lunar ? (x.tithi === 14 ? t.purnimaShort : x.tithi === 29 ? t.amavasyaShort : `${x.tithi < 15 ? t.shuklaShort : t.krishnaShort}${dg(tithiNumber(x.tithi))}`) : first ? `${dg(x.date)} ${mName(x)}` : dg(x.date),
      title: `${mName(x)} ${dg(x.date)} · ${tithiLabel(x.tithi, t)}`,
      dots: x.tithi === 14 ? ["warning"] : x.tithi === 29 ? ["muted"] : x.tithi === 10 || x.tithi === 25 ? ["success"] : [],
      accent: !lunar && x.date === 1,
    };
  });
  const step = (n: number) => {
    const { y, m } = cur;
    setYm({ y: m + n > 12 ? y + 1 : m + n < 1 ? y - 1 : y, m: ((m + n + 11) % 12) + 1 });
  };
  const selDay = sel !== null && days.includes(sel) ? sel : days.includes(today) ? today : days[0];
  const x = info[days.indexOf(selDay)];
  const wd = new Date(selDay).getUTCDay();
  const months = info.map((i) => mName(i)).filter((v, i, a) => a.indexOf(v) === i);
  const yearText = (n: Native) => `${t[`era_${region.era}`]} ${dg(n.year)}${n.yearName ? ` (${n.yearName})` : ""}`;
  const lunarDate = (n: Native) => `${mName(n)} ${n.paksha === "krishna" ? t.krishna : t.shukla} ${dg(tithiNumber(n.tithi))}`;

  const csv = () => {
    const rows: (string | number)[][] = [["date", "weekday", "regional_month", "regional_date", "tithi", "nakshatra", "era_year", "sunrise", "time_zone"]];
    days.forEach((d, k) => {
      const n = info[k];
      rows.push([isoDay(d), weekdayName(d, "en", "long"), (n.adhika ? "Adhika " : "") + region.monthsEn[n.month], n.date, tithiLabel(n.tithi, t), NAKSHATRA_EN[n.nakshatra], n.year, timeAt(n.rise, spot.tz, "24", "en-GB"), spot.tz]);
    });
    download(toCsv(rows), `${rid}-calendar-${cur.y}-${String(cur.m).padStart(2, "0")}.csv`, "text/csv;charset=utf-8");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {ids.length > 1 && (
          <Segmented
            label={t.region}
            value={rid}
            onChange={(v) => {
              setRid(v);
              h.setCity(REGIONS[v].city);
            }}
            options={ids.map((id) => ({ value: id, label: t[`region_${id}`] }))}
          />
        )}
        <div className="panel">
          <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={lang} />
        </div>
        <CalendarGrid
          title={new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(days[0])}
          subtitle={native ? <Script script={sc} lang={SCRIPT_LANG[sc]}>{months.join(" - ")}</Script> : months.join(" - ")}
          days={cells}
          lang={lang}
          weekStart={0}
          today={today}
          selected={selDay}
          onSelect={setSel}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onToday={() => (setYm(null), setSel(null))}
          labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
        >
          <div className="space-y-1">
            <p className="text-lg font-semibold text-text-primary">
              <Script script={sc} lang={SCRIPT_LANG[sc]}>
                {region.weekdays[wd]}, {lunar ? lunarDate(x) : `${dg(x.date)} ${mName(x)}`}, {yearText(x)}
              </Script>
            </p>
            <p className="text-sm text-text-secondary">
              {lunar ? `${region.monthsEn[x.month]}${x.adhika ? ` (${t.adhika})` : ""} ${x.paksha === "krishna" ? t.krishna : t.shukla} ${tithiNumber(x.tithi)}` : `${x.date} ${region.monthsEn[x.month]}`} · {weekdayName(selDay, lang, "long")}, {dateLabel(selDay, lang, "long")}
            </p>
          </div>
        </CalendarGrid>
        <Stats className="lg:grid-cols-5">
          <Stat label={t.tithi} value={tithiLabel(x.tithi, t)} />
          <Stat label={t.nakshatra} value={NAKSHATRA_EN[x.nakshatra]} />
          <Stat label={t.sunrise} value={timeAt(x.rise, spot.tz, s.clock, lang)} />
          <Stat label={t.rahu} value={`${timeAt(x.rahu[0], spot.tz, s.clock, lang)} - ${timeAt(x.rahu[1], spot.tz, s.clock, lang)}`} />
          <Stat label={t.eraYear} value={`${x.year}`} hint={t[`era_${region.era}Hint`]} />
        </Stats>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={csv}>
            <Download size={15} aria-hidden="true" />
            {t.downloadMonth}
          </Button>
          <span className="text-xs text-text-tertiary">{t.legend}</span>
        </div>
        <MethodNote t={t} s={s} extra={t[`note_${rid}`]} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} months={false}>
        <Segmented
          label={t.digits}
          value={native ? "native" : "latin"}
          onChange={(v) => setNative(v === "native")}
          options={[
            { value: "native", label: t.digitsNative },
            { value: "latin", label: t.digitsLatin },
          ]}
        />
      </MethodSettings>
    </div>
  );
}

type A = Parameters<typeof dayBrief>[0];
type Spot = Parameters<typeof dayBrief>[2];
type Opts = NonNullable<Parameters<typeof dayBrief>[3]>;

function nativeDate(A: A, day: number, spot: Spot, o: Opts, r: Region): Native {
  const b = dayBrief(A, day, spot, o);
  const r0 = riseSet(A, day, spot, o.sunrise);
  const rahu = muhurtas(r0.rise, r0.set, riseSet(A, day - DAY, spot, o.sunrise).set, riseSet(A, day + DAY, spot, o.sunrise).rise, ymdFromDay(day).wd).rahu;
  const base = { rahu, tithi: b.tithi.index, nakshatra: b.nakshatra, rise: b.rise, paksha: (b.tithi.index < 15 ? "shukla" : "krishna") as "shukla" | "krishna" };
  const gy = ymdFromDay(day).y;
  if (r.kind === "fixed") {
    const bd = bangladeshDate(day);
    return { ...base, month: bd.month, adhika: false, date: bd.date, year: bd.year };
  }
  if (r.kind === "solar") {
    const sd = solarDate(A, day, spot, r.solarRule!, o);
    const sinceStart = (rashi: number) => {
      const st = solarMonthStart(A, gy, rashi, spot, r.solarRule!, o);
      return Number.isFinite(st) && day >= st;
    };
    if (r.era === "kollam") return { ...base, month: sd.rashi, adhika: false, date: sd.date, year: sinceStart(4) ? gy - 824 : gy - 825 };
    if (r.era === "bangla") return { ...base, month: sd.rashi, adhika: false, date: sd.date, year: sinceStart(0) ? gy - 593 : gy - 594 };
    // Tamil: the 60-year cycle name changes at Chithirai 1 (Puthandu); the Thiruvalluvar year changes at Thai 1.
    const shakaLike = sinceStart(0) ? gy - 78 : gy - 79;
    return { ...base, month: sd.rashi, adhika: false, date: sd.date, year: sinceStart(9) ? gy + 31 : gy + 30, yearName: TAMIL_YEARS[(((shakaLike + 11) % 60) + 60) % 60] };
  }
  const m = b.masa;
  const years = { shaka: 0, vsKartikadi: 0 };
  // Era years from the Chaitra and Kartika new moons of this Gregorian year.
  const chaitra = monthStartInYear(A, gy, 0, o.ayanamsa);
  const kartika = monthStartInYear(A, gy, 7, o.ayanamsa);
  years.shaka = b.rise >= chaitra ? gy - 78 : gy - 79;
  years.vsKartikadi = b.rise >= kartika ? gy + 57 : gy + 56;
  const date = tithiNumber(b.tithi.index) + (b.tithi.index >= 15 ? 15 : 0);
  if (r.era === "vsKartikadi") return { ...base, month: m.amanta, adhika: m.adhika, date, year: years.vsKartikadi };
  return { ...base, month: m.amanta, adhika: m.adhika, date, year: years.shaka, yearName: samvatsaraSouth(years.shaka) };
}

