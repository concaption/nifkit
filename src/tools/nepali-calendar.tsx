"use client";
// Nepali calendar (Bikram Sambat): a BS month grid with Nepali digits and the tithi at sunrise for a place
// (Kathmandu by default), plus AD to BS and BS to AD conversion. Month lengths come from the published BS table
// for 2000-2090 BS; years past the latest official calendar are projections.
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { DateInput } from "./_utilities-2/ui";
import { Check, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { dateLabel, weekdayName } from "./_faith/format";
import { DAY, isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { BS_FIRST, BS_LAST, NEPALI_MONTHS, NEPALI_MONTHS_EN, NEPALI_WEEKDAYS, bsMonthLength, bsToDay, dayToBs, nepaliDigits } from "./_hindu/nepali";
import { dayBrief } from "./_hindu/panchang";
import { MethodNote, MethodSettings, Script, tithiLabel, useHindu } from "./_hindu/ui";
import { PlacePicker, placeTx } from "./_faith/place";

/** Last BS year whose official calendar was checked against two independent tables. */
const OFFICIAL_TO = 2083;

export default function NepaliCalendar({ t }: ToolProps) {
  const h = useHindu("nepali-calendar", { fallback: "Kathmandu|NP", defaults: { months: "purnimanta" } });
  const { astro, place, spot, s, opts, lang } = h;
  const [nep, setNep] = useState(true);
  const [ym, setYm] = useState<{ y: number; m: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [mode, setMode] = useState<"adToBs" | "bsToAd">("adToBs");
  const [ad, setAd] = useState("");
  const [bs, setBs] = useState({ y: 2082, m: 1, d: 1 });

  const today = place ? todayIn(place.tz) : null;
  const cur = ym ?? (today !== null ? (dayToBs(today) ?? { y: 2082, m: 1 }) : null);
  const days = useMemo(() => {
    if (!cur) return [];
    const n = bsMonthLength(cur.y, cur.m);
    const first = bsToDay(cur.y, cur.m, 1);
    return first === null ? [] : Array.from({ length: n }, (_, i) => first + i * DAY);
  }, [cur?.y, cur?.m]); // eslint-disable-line react-hooks/exhaustive-deps
  const brief = useMemo(() => (astro && spot ? days.map((d) => dayBrief(astro, d, spot, opts)) : []), [astro, days, spot?.lat, spot?.lng, spot?.tz, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || !cur || today === null) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const dg = (n: number | string) => (nep ? nepaliDigits(n) : String(n));
  const mName = (m: number) => (nep ? NEPALI_MONTHS[m - 1] : NEPALI_MONTHS_EN[m - 1]);
  const step = (n: number) => {
    let { y, m } = cur;
    m += n;
    if (m > 12) (m = 1), y++;
    if (m < 1) (m = 12), y--;
    if (y >= BS_FIRST && y <= BS_LAST) setYm({ y, m });
  };
  const cells: GridDay[] = days.map((d, k) => {
    const b = brief[k];
    const i = b?.tithi.index ?? 0;
    return {
      day: d,
      label: dg(k + 1),
      sub: new Intl.DateTimeFormat(lang, { timeZone: "UTC", day: "numeric", month: k === 0 || new Date(d).getUTCDate() === 1 ? "short" : undefined }).format(d),
      title: b ? tithiLabel(i, t) : undefined,
      dots: i === 14 ? ["warning"] : i === 29 ? ["muted"] : i === 10 || i === 25 ? ["success"] : [],
      accent: new Date(d).getUTCDay() === 6,
    };
  });
  const selDay = sel !== null && days.includes(sel) ? sel : days.includes(today) ? today : days[0];
  const selBs = dayToBs(selDay);
  const selB = brief[days.indexOf(selDay)];
  const adDay = parseIsoDay(ad) ?? today;
  const adBs = dayToBs(adDay);
  const bsAd = bsToDay(bs.y, bs.m, bs.d);
  const bsLabel = (x: { y: number; m: number; d: number }) => `${dg(x.d)} ${mName(x.m)} ${dg(x.y)}`;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel">
          <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={lang} />
        </div>
        <CalendarGrid
          title={<Script>{`${mName(cur.m)} ${dg(cur.y)}`}</Script>}
          subtitle={`${dateLabel(days[0], lang, "medium")} - ${dateLabel(days[days.length - 1], lang, "medium")}`}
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
          {selBs && (
            <p className="text-sm text-text-secondary">
              <Script className="font-medium text-text-primary">
                {NEPALI_WEEKDAYS[new Date(selDay).getUTCDay()]}, {bsLabel(selBs)}
              </Script>{" "}
              · {weekdayName(selDay, lang, "long")}, {dateLabel(selDay, lang, "long")}
              {selB && ` · ${tithiLabel(selB.tithi.index, t)}`}
            </p>
          )}
        </CalendarGrid>
        {cur.y > OFFICIAL_TO && <p className="rounded-md border border-semantic-warning/40 bg-semantic-warning/10 px-3 py-2 text-sm text-text-primary">{fmt(t.projection, { y: OFFICIAL_TO })}</p>}
        <section className="panel space-y-3" aria-label={t.converter}>
          <Segmented
            label={t.converter}
            value={mode}
            onChange={setMode}
            options={[
              { value: "adToBs", label: t.adToBs },
              { value: "bsToAd", label: t.bsToAd },
            ]}
          />
          {mode === "adToBs" ? (
            <>
              <DateInput label={t.adDate} value={ad || isoDay(today)} onChange={(v) => v && setAd(v)} />
              <Stats className="lg:grid-cols-2">
                <Stat label={t.bsDate} value={adBs ? <Script>{bsLabel(adBs)}</Script> : t.outOfRange} hint={adBs ? `${adBs.y}-${String(adBs.m).padStart(2, "0")}-${String(adBs.d).padStart(2, "0")}` : fmt(t.rangeHint, { from: BS_FIRST, to: BS_LAST })} />
                <Stat label={t.weekday} value={<Script>{NEPALI_WEEKDAYS[new Date(adDay).getUTCDay()]}</Script>} hint={weekdayName(adDay, lang, "long")} />
              </Stats>
            </>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <NumberField label={t.bsYear} value={bs.y} min={BS_FIRST} max={BS_LAST} step={1} onChange={(v) => v !== null && v >= BS_FIRST && v <= BS_LAST && setBs({ ...bs, y: Math.round(v), d: Math.min(bs.d, bsMonthLength(Math.round(v), bs.m)) })} />
                <Select label={t.bsMonth} value={String(bs.m)} onChange={(v) => setBs({ ...bs, m: Number(v), d: Math.min(bs.d, bsMonthLength(bs.y, Number(v))) })} searchable={false} options={NEPALI_MONTHS_EN.map((m, i) => ({ value: String(i + 1), label: `${m} (${NEPALI_MONTHS[i]})` }))} />
                <Select label={t.bsDay} value={String(bs.d)} onChange={(v) => setBs({ ...bs, d: Number(v) })} searchable={false} options={Array.from({ length: bsMonthLength(bs.y, bs.m) }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} />
              </div>
              <Stats className="lg:grid-cols-2">
                <Stat label={t.adDate} value={bsAd !== null ? dateLabel(bsAd, lang, "long") : t.outOfRange} hint={bsAd !== null ? isoDay(bsAd) : undefined} />
                <Stat label={t.weekday} value={bsAd !== null ? weekdayName(bsAd, lang, "long") : "-"} />
              </Stats>
            </>
          )}
        </section>
        <MethodNote t={t} s={s} extra={t.nepaliNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed}>
        <Check label={t.nepaliDigits} v={nep} set={setNep} />
      </MethodSettings>
    </div>
  );
}
