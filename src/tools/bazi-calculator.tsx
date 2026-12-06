"use client";
// Bazi (四柱八字, Four Pillars) calculator: the year, month, day and hour pillars of a birth moment, with
// months by the solar terms, the year from Lichun, an optional true solar time correction for the birth
// place (longitude plus the equation of time), the zi-hour day rule, hidden stems and a count of the five
// elements. A traditional structure only: no readings, predictions or personality claims.
import { useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ANIMALS } from "./_faith/lunisolar";
import { PlacePicker, placeTx, usePlace } from "./_faith/place";
import { localMidnight, parseIsoDay, ymdFromDay } from "./_faith/zone";
import { clock, pageLang } from "./_faith/format";
import { BRANCHES, BRANCH_ELEMENT, CJK_FONT, ELEMENTS, ELEMENT_ZH, HIDDEN_STEMS, STEMS, cycleBranch, cycleStem, cycleText, stemElement, stemPolarity } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { pillarsOf, trueSolarClock } from "./_east-asian/pillars";

const ROWS = ["hour", "day", "month", "year"] as const;

export default function BaziCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const { place, setCity, setPoint } = usePlace({ fallback: "Beijing|CN" });
  const [iso, setIso] = useState("1990-06-15");
  const [time, setTime] = useState("08:30");
  const [solar, setSolar] = useState(false);
  const [zi, setZi] = useState(true);
  const day = parseIsoDay(iso);
  const res = useMemo(() => {
    if (!E || !place || day === null) return null;
    const { y, m, d } = ymdFromDay(day);
    if (y < YEAR_MIN || y > YEAR_MAX) return null;
    const [h0, mi0] = time.split(":").map((x) => parseInt(x, 10) || 0);
    const instant = localMidnight(day, place.tz) + (h0 * 60 + mi0) * 60000;
    let civil = { y, m, d, h: h0, mi: mi0 };
    let solarMs: number | null = null;
    if (solar) {
      solarMs = trueSolarClock(instant, place.lng);
      const s = new Date(solarMs);
      civil = { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1, d: s.getUTCDate(), h: s.getUTCHours(), mi: s.getUTCMinutes() };
    }
    const p = pillarsOf(E.astro, E.cal("zh"), instant, civil, { yearRule: "lichun", ziChangesDay: zi });
    return { p, solarMs, civil };
  }, [E, place, day, time, solar, zi]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E || !place) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const counts = ELEMENTS.map(() => 0);
  const hidden = ELEMENTS.map(() => 0);
  if (res) {
    for (const k of ROWS) {
      const i = res.p[k];
      counts[ELEMENTS.indexOf(stemElement(cycleStem(i)))]++;
      counts[ELEMENTS.indexOf(BRANCH_ELEMENT[cycleBranch(i)])]++;
      for (const s of HIDDEN_STEMS[cycleBranch(i)]) hidden[ELEMENTS.indexOf(stemElement(s))]++;
    }
  }
  const dm = res ? cycleStem(res.p.day) : 0;
  const text = res ? ROWS.slice().reverse().map((k) => `${t[k]}: ${cycleText(res.p[k])} (${cycleText(res.p[k], "pinyin")})`).join("\n") : "";

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.input}>
        <div className="grid gap-3 sm:grid-cols-2">
          <DatePicker label={t.birthDate} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
          <TimePicker label={t.birthTime} value={time} onChange={setTime} />
        </div>
        <div>
          <p className="mb-1 text-sm font-medium text-text-primary">{t.birthPlace}</p>
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
          <p className="mt-1 text-xs text-text-tertiary">{fmt(t.placeLine, { tz: place.tz, lng: place.lng.toFixed(2) })}</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <Check label={t.trueSolar} v={solar} set={setSolar} />
          <Check label={t.ziRule} v={zi} set={setZi} />
        </div>
        {res?.solarMs != null && (
          <p className="text-xs text-text-secondary">
            {fmt(t.solarTimeIs, { time: clock(res.solarMs, "UTC", "24", lang) })}
          </p>
        )}
      </section>
      {res && (
        <>
          <section className="panel space-y-3" aria-live="polite" aria-label={t.pillars}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-text-primary">{t.pillars}</h3>
              <CopyButton text={text} c={c} />
            </div>
            <div className="grid grid-cols-4 gap-2" dir="ltr">
              {ROWS.map((k) => {
                const i = res.p[k];
                const s = cycleStem(i);
                const b = cycleBranch(i);
                return (
                  <div key={k} className={cn("rounded-xl border p-2 text-center", k === "day" ? "border-brand-primary" : "border-border")}>
                    <p className="text-xs text-text-tertiary">{t[k]}</p>
                    <p lang="zh-Hant" className="text-3xl font-semibold text-text-primary sm:text-4xl" style={{ fontFamily: CJK_FONT }}>
                      {STEMS[s]}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {t[`e_${stemElement(s)}`]} · {stemPolarity(s) ? t.yin : t.yang}
                    </p>
                    <p lang="zh-Hant" className="mt-1 text-3xl font-semibold text-text-primary sm:text-4xl" style={{ fontFamily: CJK_FONT }}>
                      {BRANCHES[b]}
                    </p>
                    <p className="text-xs text-text-secondary">
                      {t[`a_${ANIMALS[b]}`]} · {t[`e_${BRANCH_ELEMENT[b]}`]}
                    </p>
                    <p className="mt-1 text-xs text-text-tertiary">{cycleText(i, "pinyin")}</p>
                    <p lang="zh-Hant" className="mt-1 text-xs text-text-tertiary" style={{ fontFamily: CJK_FONT }} title={t.hiddenStems}>
                      {HIDDEN_STEMS[b].map((h) => STEMS[h]).join(" ")}
                    </p>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-text-tertiary">{t.layoutNote}</p>
            <p className="text-sm text-text-secondary">
              {fmt(t.dayMaster, { stem: STEMS[dm], el: t[`e_${stemElement(dm)}`], pol: stemPolarity(dm) ? t.yin : t.yang })}
            </p>
          </section>
          <section className="panel space-y-2" aria-label={t.elements}>
            <h3 className="text-sm font-semibold text-text-primary">{t.elements}</h3>
            <div className="grid grid-cols-5 gap-2 text-center">
              {ELEMENTS.map((e, k) => (
                <div key={e} className="rounded-lg bg-surface-section p-2">
                  <p lang="zh-Hant" className="text-xl text-text-primary" style={{ fontFamily: CJK_FONT }}>
                    {ELEMENT_ZH[k]}
                  </p>
                  <p className="text-xs text-text-secondary">{t[`e_${e}`]}</p>
                  <p className="text-lg font-semibold text-text-primary">{counts[k]}</p>
                  <p className="text-xs text-text-tertiary">{fmt(t.plusHidden, { n: hidden[k] })}</p>
                </div>
              ))}
            </div>
            <p className="text-xs text-text-tertiary">{t.countNote}</p>
          </section>
        </>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
