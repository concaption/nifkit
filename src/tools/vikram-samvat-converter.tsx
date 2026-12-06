"use client";
// Vikram Samvat converter, both ways. Gregorian date to Vikram Samvat (Chaitradi, the North Indian year from
// Chaitra Shukla Pratipada, and Kartikadi, the Gujarati year from Kartika), Shaka Samvat, Kali Yuga, the lunar
// month, paksha and tithi, the samvatsara name and the Indian national (civil Saka) date. Lunar date to
// Gregorian: the day a tithi of a VS month falls on at a place.
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented, Stat, Stats, fmt, type ToolProps, ErrorText } from "./kit";
import { intlCalendar } from "./_faith/calendar-system";
import { dateLabel, num, weekdayName } from "./_faith/format";
import { isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { MASA_EN, MASA_HI, samvatsaraNorth, samvatsaraSouth, tithiName } from "./_hindu/names";
import { dayPanchang } from "./_hindu/panchang";
import { lunarToDay } from "./_hindu/convert";
import { MethodNote, MethodSettings, PlaceDate, masaLabel, tithiLabel, timeAt, useDateState, useHindu } from "./_hindu/ui";

const INDIAN = intlCalendar("indian");

export default function VikramSamvatConverter({ t }: ToolProps) {
  const h = useHindu("vikram-samvat-converter");
  const { astro, place, spot, s, opts, lang, hi } = h;
  const [dir, setDir] = useState<"toVs" | "toGreg">("toVs");
  const [date, setDate] = useDateState(place?.tz);
  const [vs, setVs] = useState<number | null>(null);
  const [month, setMonth] = useState("0");
  const [adhika, setAdhika] = useState(false);
  const [paksha, setPaksha] = useState<"shukla" | "krishna">("shukla");
  const [tnum, setTnum] = useState("1");
  const day = place && date ? (parseIsoDay(date) ?? todayIn(place.tz)) : null;

  const p = useMemo(() => (astro && spot && day !== null ? dayPanchang(astro, day, spot, opts) : null), [astro, spot?.lat, spot?.lng, spot?.tz, day, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps
  const vsYear = vs ?? p?.years.vs ?? 2083;
  const tithiIdx = (paksha === "krishna" ? 15 : 0) + Number(tnum) - 1;
  const rev = useMemo(() => (astro && spot && dir === "toGreg" ? lunarToDay(astro, { vs: vsYear, month: Number(month), adhika, tithi: tithiIdx, system: s.months }, spot, opts) : null), [astro, spot?.lat, spot?.lng, spot?.tz, dir, vsYear, month, adhika, tithiIdx, s.months, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || day === null || !p) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const tz = spot.tz;
  const masas = hi ? MASA_HI : MASA_EN;
  const ti = p.tithis[0].index;
  const indian = INDIAN.supported ? INDIAN.format(day, lang === "hi" ? "hi-IN" : `${lang}-IN`) : t.notSupported;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <Segmented
          label={t.direction}
          value={dir}
          onChange={setDir}
          options={[
            { value: "toVs", label: t.toVs },
            { value: "toGreg", label: t.toGreg },
          ]}
        />
        {dir === "toVs" ? (
          <>
            <PlaceDate t={t} h={h} date={date} setDate={setDate} label={t.gregDate} />
            <section className="panel text-center" aria-live="polite">
              <p className="text-sm text-text-secondary">
                {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
              </p>
              <p className="text-2xl font-semibold text-text-primary">
                {fmt(t.vsLine, { month: masaLabel(p.masa, s.months, t, hi), tithi: tithiLabel(ti, t, hi), year: num(p.years.vs, lang, 0) })}
              </p>
              <p className="text-sm text-text-tertiary">{t.atSunriseNote}</p>
            </section>
            <Stats className="lg:grid-cols-3">
              <Stat label={t.vikramSamvat} value={num(p.years.vs, lang, 0)} hint={t.vikramHint} />
              <Stat label={t.gujaratiSamvat} value={num(p.years.vsKartikadi, lang, 0)} hint={t.kartikadiHint} />
              <Stat label={t.shakaSamvat} value={num(p.years.shaka, lang, 0)} hint={t.shakaHint} />
              <Stat label={t.kaliYuga} value={num(p.years.kali, lang, 0)} />
              <Stat label={t.samvatsara} value={samvatsaraNorth(p.years.vs)} hint={fmt(t.samvatsaraSouthHint, { name: samvatsaraSouth(p.years.shaka) })} />
              <Stat label={t.indianNational} value={indian} hint={t.indianHint} />
            </Stats>
            <p className="text-sm text-text-secondary">
              {fmt(t.tithiEnds, { tithi: tithiLabel(ti, t, hi), time: timeAt(p.tithis[0].end, tz, s.clock, lang, day) })} {p.masa.kshaya >= 0 ? fmt(t.kshayaNote, { m: masas[p.masa.kshaya] }) : ""}
            </p>
          </>
        ) : (
          <>
            <div className="panel grid gap-3 sm:grid-cols-2">
              <NumberField label={t.vsYear} value={vsYear} min={1958} max={2156} step={1} onChange={(v) => v !== null && v >= 1958 && v <= 2156 && setVs(Math.round(v))} />
              <Select label={fmt(t.monthIn, { sys: s.months === "amanta" ? t.amanta : t.purnimanta })} value={month} onChange={setMonth} searchable={false} options={masas.map((m, i) => ({ value: String(i), label: m }))} />
              <Segmented
                label={t.paksha}
                value={paksha}
                onChange={setPaksha}
                options={[
                  { value: "shukla", label: t.shuklaPaksha },
                  { value: "krishna", label: t.krishnaPaksha },
                ]}
              />
              <Select label={t.tithi} value={tnum} onChange={setTnum} searchable={false} options={Array.from({ length: 15 }, (_, i) => ({ value: String(i + 1), label: `${i + 1}. ${i === 14 ? tithiName(paksha === "shukla" ? 14 : 29, hi) : tithiName(i, hi)}` }))} />
              <Segmented
                label={t.monthKind}
                value={adhika ? "adhika" : "nija"}
                onChange={(v) => setAdhika(v === "adhika")}
                options={[
                  { value: "nija", label: t.nija },
                  { value: "adhika", label: t.adhika },
                ]}
              />
            </div>
            <section className="panel text-center" aria-live="polite">
              {rev && "day" in rev ? (
                <>
                  <p className="text-sm text-text-secondary">{fmt(t.lunarLine, { tithi: tithiLabel(tithiIdx, t, hi), month: adhika ? fmt(t.adhikaMonth, { m: masas[Number(month)] }) : masas[Number(month)], year: num(vsYear, lang, 0) })}</p>
                  <p className="text-2xl font-semibold text-text-primary">
                    {weekdayName(rev.day, lang, "long")}, {dateLabel(rev.day, lang, "long")}
                  </p>
                  <p className="text-sm text-text-tertiary">{fmt(t.tithiSpan, { from: timeAt(rev.span.start, tz, s.clock, lang, rev.day), to: timeAt(rev.span.end, tz, s.clock, lang, rev.day) })}</p>
                  {rev.skipped && <p className="text-sm text-text-secondary">{t.skippedNote}</p>}
                  <button type="button" className="rounded-sm mt-2 text-sm text-brand-primary underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => (setDate(isoDay(rev.day)), setDir("toVs"))}>
                    {t.openDay}
                  </button>
                </>
              ) : (
                <ErrorText msg={rev ? t[`err_${rev.error}`] : ""} className="mt-0" />
              )}
            </section>
            <p className="text-sm text-text-secondary">{fmt(t.placeUsed, { place: place.name })}</p>
          </>
        )}
        <MethodNote t={t} s={s} extra={t.vsNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} />
    </div>
  );
}
