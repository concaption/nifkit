"use client";
// Divine Mercy Chaplet: pray the chaplet on ordinary rosary beads step by step, with the countdown to the
// 3 o'clock hour in your time zone and the dates of the Divine Mercy novena (from Good Friday) and Divine
// Mercy Sunday (the Sunday after Easter). Prayers are the short chaplet prayers in English, Spanish or
// Polish; the longer optional prayers from the Diary are not included.
import { useEffect, useState } from "react";
import { Clock, Info } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { fmt, type ToolProps } from "./kit";
import { easterWestern } from "./_faith/computus";
import { dateLabel, pageLang } from "./_faith/format";
import { DAY, todayIn, ymdFromDay } from "./_faith/zone";
import { PrayerStepper, stepperTx, type Step } from "./_christian/PrayerStepper";
import { PRAYER_LANGS, defaultPrayerLang, type PrayerLang } from "./_christian/prayers";
import { CalendarButtons, Note, useStored } from "./_christian/ui";

const LANGS: PrayerLang[] = ["en", "es", "pl"];

function buildSteps(t: Record<string, string>): { steps: Step[]; groups: { label: string; first: number }[] } {
  const st: Step[] = [
    { prayer: "sign", group: -1, heading: t.opening },
    { prayer: "ourFather", group: -1, heading: t.opening },
    { prayer: "hailMary", group: -1, heading: t.opening },
    { prayer: "creed", group: -1, heading: t.opening },
  ];
  const groups = [{ label: t.opening, first: 0 }];
  for (let d = 0; d < 5; d++) {
    const heading = fmt(t.decade, { n: d + 1 });
    groups.push({ label: heading, first: st.length });
    st.push({ prayer: "eternalFather", group: d, heading, sub: t.onBig, big: true });
    for (let i = 0; i < 10; i++) st.push({ prayer: "sorrowfulPassion", group: d, i: i + 1, n: 10, heading, sub: t.onSmall });
  }
  groups.push({ label: t.closing, first: st.length });
  for (let i = 0; i < 3; i++) st.push({ prayer: "holyGod", group: 99, i: i + 1, n: 3, heading: t.closing, sub: t.threeTimes });
  st.push({ prayer: "sign", group: 99, heading: t.closing });
  return { steps: st, groups };
}

export default function DivineMercyChaplet({ t }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const [o, setO] = useStored<{ plang: PrayerLang | ""; pos: number }>("nifkit:christian:chaplet", { plang: "", pos: 0 });
  const plang = o.plang || defaultPrayerLang(lang, LANGS);
  const { steps, groups } = buildSteps(t);

  // The next 3 pm in the viewer's own clock.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const d = new Date(now);
  const three = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 15, 0, 0).getTime();
  const inHour = now >= three && now < three + 3600000;
  const next = now < three ? three : three + DAY;
  const left = Math.max(0, Math.round((next - now) / 1000));
  const hh = Math.floor(left / 3600);
  const mm = Math.floor((left % 3600) / 60);
  const ss = left % 60;

  // Divine Mercy Sunday of this year (or next year once it has passed), and its novena from Good Friday.
  let y = ymdFromDay(today).y;
  if (easterWestern(y) + 7 * DAY < today) y++;
  const dms = easterWestern(y) + 7 * DAY;
  const goodFriday = easterWestern(y) - 2 * DAY;
  const daysTo = Math.round((dms - today) / DAY);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-2">
        <div aria-live="polite">
          <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
            <Clock size={13} aria-hidden="true" />
            {t.hourTitle}
          </p>
          <p className="mt-1 text-2xl font-semibold text-text-primary">{inHour ? t.hourNow : fmt(t.hourIn, { h: hh, m: String(mm).padStart(2, "0"), s: String(ss).padStart(2, "0") })}</p>
          <p className="text-xs text-text-tertiary">{t.hourLocal}</p>
        </div>
        <div>
          <p className="text-xs text-text-tertiary">{t.sunday}</p>
          <p className="mt-1 text-lg font-semibold text-text-primary">{dateLabel(dms, lang, "long")}</p>
          <p className="text-sm text-text-secondary">
            {daysTo === 0 ? t.isToday : fmt(t.inDays, { n: daysTo })} · {fmt(t.novena, { date: dateLabel(goodFriday, lang, "long") })}
          </p>
          <div className="mt-2">
            <CalendarButtons
              events={Array.from({ length: 9 }, (_, i) => ({ title: fmt(t.novenaDay, { n: i + 1 }), start: goodFriday + i * DAY })).concat([{ title: t.sunday, start: dms }])}
              filename={`divine-mercy-${y}.ics`}
              calName={t.sunday}
              icsLabel={t.ics}
            />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Select label={t.prayerLang} value={plang} onChange={(v) => setO({ ...o, plang: v as PrayerLang })} searchable={false} options={PRAYER_LANGS.filter((l) => LANGS.includes(l.id)).map((l) => ({ value: l.id, label: l.name }))} containerClassName="min-w-40" />
      </div>

      <PrayerStepper steps={steps} pos={o.pos} setPos={(pos) => setO({ ...o, pos })} plang={plang} lang={lang} tx={stepperTx(t)} groups={groups} />

      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
