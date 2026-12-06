"use client";
// Nakshatra and rashi finder: from a birth date, time and place, the sidereal moon position gives the janma
// nakshatra and its pada, the moon sign (rashi), the traditional first syllable for a name (Avakahada chakra),
// plus the sun's sidereal sign, tithi, yoga and karana at that moment. Shows traditional values only; it makes
// no predictions.
import { useMemo, useState } from "react";
import { TimePicker } from "@/components/ui/DatePicker";
import { Stat, Stats, fmt, type ToolProps } from "./kit";
import { DateInput } from "./_utilities-2/ui";
import { dateLabel, num } from "./_faith/format";
import { isoDay, localMidnight, parseIsoDay, todayIn, zoneOffsetMin } from "./_faith/zone";
import { NAKSHATRA_EN, NAKSHATRA_HI, NAKSHATRA_LORD, NAME_SYLLABLES, RASHI_EN, RASHI_HI, RASHI_WEST, YOGA_EN, karanaName } from "./_hindu/names";
import { indexAt } from "./_hindu/panchang";
import { MethodNote, MethodSettings, Script, tithiLabel, useHindu } from "./_hindu/ui";
import { PlacePicker, placeTx } from "./_faith/place";

const NAK = 360 / 27;
const dms = (deg: number) => {
  const d = Math.floor(deg);
  const m = Math.floor((deg - d) * 60);
  const s = Math.round(((deg - d) * 60 - m) * 60);
  return `${d}° ${String(m).padStart(2, "0")}′ ${String(s === 60 ? 59 : s).padStart(2, "0")}″`;
};

export default function NakshatraRashiFinder({ t }: ToolProps) {
  const h = useHindu("nakshatra-rashi-finder");
  const { astro, place, spot, s, opts, lang, hi } = h;
  const [date, setDate] = useState("");
  const [time, setTime] = useState("06:00");

  const day = place ? (parseIsoDay(date) ?? todayIn(place.tz)) : null;
  const instant = useMemo(() => {
    if (!spot || day === null) return null;
    const m = /^(\d{1,2}):(\d{2})/.exec(time);
    if (!m) return null;
    const mid = localMidnight(day, spot.tz);
    let ms = mid + (Number(m[1]) * 60 + Number(m[2])) * 60000;
    ms -= (zoneOffsetMin(ms, spot.tz) - zoneOffsetMin(mid, spot.tz)) * 60000;
    return ms;
  }, [spot?.tz, day, time]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = useMemo(() => {
    if (!astro || instant === null) return null;
    const moon = astro.siderealMoonLon(instant, opts.ayanamsa);
    const sun = astro.siderealSunLon(instant, opts.ayanamsa);
    const nak = Math.floor(moon / NAK);
    const pada = Math.floor((moon - nak * NAK) / (NAK / 4));
    return {
      moon,
      sun,
      nak,
      pada,
      rashi: Math.floor(moon / 30),
      sunRashi: Math.floor(sun / 30),
      tithi: indexAt(astro, "tithi", instant, opts.ayanamsa),
      yoga: indexAt(astro, "yoga", instant, opts.ayanamsa),
      karana: indexAt(astro, "karana", instant, opts.ayanamsa),
    };
  }, [astro, instant, opts.ayanamsa]);

  if (!astro || !place || !spot || day === null) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const syl = r ? NAME_SYLLABLES[r.nak][r.pada] : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel grid gap-3 md:grid-cols-2">
          <DateInput label={t.birthDate} value={date || isoDay(day)} onChange={(v) => v && setDate(v)} />
          <TimePicker label={t.birthTime} value={time} onChange={setTime} />
          <div className="md:col-span-2">
            <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={lang} />
          </div>
        </div>
        {r && syl ? (
          <>
            <section className="panel space-y-1 text-center" aria-live="polite">
              <p className="text-sm text-text-tertiary">{fmt(t.bornAt, { date: dateLabel(day, lang, "long"), time, place: place.name })}</p>
              <p className="text-3xl font-semibold text-text-primary">
                {hi ? <Script>{NAKSHATRA_HI[r.nak]}</Script> : NAKSHATRA_EN[r.nak]} · {fmt(t.padaN, { n: num(r.pada + 1, lang, 0) })}
              </p>
              <p className="text-lg text-text-secondary">
                {fmt(t.rashiLine, { rashi: hi ? RASHI_HI[r.rashi] : RASHI_EN[r.rashi], west: t[`sign_${RASHI_WEST[r.rashi].toLowerCase()}`] })}
              </p>
            </section>
            <Stats className="lg:grid-cols-3">
              <Stat label={t.nameSyllable} value={<span>{syl[0]} <Script>{syl[1]}</Script></span>} hint={t.nameSyllableHint} />
              <Stat label={t.nakLord} value={t[`planet_${NAKSHATRA_LORD[r.nak % 9].toLowerCase()}`]} />
              <Stat label={t.moonLong} value={dms(r.moon % 30)} hint={fmt(t.inSign, { sign: RASHI_EN[r.rashi] })} />
              <Stat label={t.sunSign} value={hi ? RASHI_HI[r.sunRashi] : RASHI_EN[r.sunRashi]} hint={t[`sign_${RASHI_WEST[r.sunRashi].toLowerCase()}`]} />
              <Stat label={t.tithi} value={tithiLabel(r.tithi, t, hi)} />
              <Stat label={t.yogaKarana} value={`${YOGA_EN[r.yoga]} · ${karanaName(r.karana)}`} />
            </Stats>
            <p className="text-sm text-text-secondary">{fmt(t.padaRange, { from: dms(r.nak * NAK + r.pada * (NAK / 4)), to: dms(r.nak * NAK + (r.pada + 1) * (NAK / 4)) })}</p>
          </>
        ) : (
          <p className="panel text-sm text-semantic-error">{t.badTime}</p>
        )}
        <p className="rounded-md border border-border bg-surface-section px-3 py-2 text-sm text-text-secondary">{t.traditionalNote}</p>
        <MethodNote t={t} s={s} extra={t.finderNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} months={false} sunrise={false} />
    </div>
  );
}
