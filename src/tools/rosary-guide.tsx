"use client";
// Rosary Guide: pray the Rosary one bead at a time. The mysteries of the day follow the weekday (with the
// Luminous mysteries of 2002, or the older three-set schedule), each with its Gospel reference; prayers
// are the traditional public-domain wordings in English, Latin, Spanish, French or Polish; the Fatima
// prayer is optional. The place in the Rosary is remembered on this device.
import { useMemo } from "react";
import { Info } from "@/components/icons";
import { Select } from "@/components/ui/Select";
import { Check, Segmented, fmt, type ToolProps } from "./kit";
import { pageLang, weekdayName } from "./_faith/format";
import { todayIn, ymdFromDay } from "./_faith/zone";
import { PrayerStepper, stepperTx, type Step } from "./_christian/PrayerStepper";
import { PRAYER_LANGS, defaultPrayerLang, type PrayerLang } from "./_christian/prayers";
import { Note, useStored } from "./_christian/ui";

type Set = "joyful" | "luminous" | "sorrowful" | "glorious";
const SETS: Set[] = ["joyful", "luminous", "sorrowful", "glorious"];
/** Sunday..Saturday. */
const MODERN: Set[] = ["glorious", "joyful", "sorrowful", "glorious", "luminous", "sorrowful", "joyful"];
const TRADITIONAL: Set[] = ["glorious", "joyful", "sorrowful", "glorious", "joyful", "sorrowful", "glorious"];

type Opts = { luminous: boolean; fatima: boolean; plang: PrayerLang | ""; set: Set | "auto"; pos: number };

export default function RosaryGuide({ t }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const wd = ymdFromDay(today).wd;
  const [o, setO] = useStored<Opts>("nifkit:christian:rosary", { luminous: true, fatima: true, plang: "", set: "auto", pos: 0 });
  const plang = o.plang || defaultPrayerLang(lang);
  const daySet = (o.luminous ? MODERN : TRADITIONAL)[wd];
  const set: Set = o.set === "auto" || (!o.luminous && o.set === "luminous") ? daySet : o.set;

  const { steps, groups } = useMemo(() => {
    const st: Step[] = [];
    st.push({ prayer: "sign", group: -1, heading: t.opening });
    st.push({ prayer: "creed", group: -1, heading: t.opening, sub: t.onCrucifix });
    st.push({ prayer: "ourFather", group: -1, heading: t.opening, big: true });
    const virtues = [t.faith, t.hope, t.charity];
    for (let i = 0; i < 3; i++) st.push({ prayer: "hailMary", group: -1, i: i + 1, n: 3, heading: t.opening, sub: fmt(t.forVirtue, { virtue: virtues[i] }) });
    st.push({ prayer: "gloryBe", group: -1, heading: t.opening });
    const gs: { label: string; first: number }[] = [{ label: t.opening, first: 0 }];
    for (let d = 0; d < 5; d++) {
      const heading = fmt(t.mysteryHeading, { n: t["ord" + (d + 1)], name: t[`${set}${d + 1}`] });
      const sub = `${t[`${set}${d + 1}_ref`]} · ${fmt(t.fruit, { fruit: t[`${set}${d + 1}_fruit`] })}`;
      gs.push({ label: fmt(t.decade, { n: d + 1 }), first: st.length });
      st.push({ prayer: null, group: d, heading, sub: `${sub}. ${t.announce}` });
      st.push({ prayer: "ourFather", group: d, heading, sub, big: true });
      for (let i = 0; i < 10; i++) st.push({ prayer: "hailMary", group: d, i: i + 1, n: 10, heading, sub });
      st.push({ prayer: "gloryBe", group: d, heading, sub });
      if (o.fatima) st.push({ prayer: "fatima", group: d, heading, sub });
    }
    gs.push({ label: t.closing, first: st.length });
    st.push({ prayer: "hailHolyQueen", group: 99, heading: t.closing });
    st.push({ prayer: "rosaryPrayer", group: 99, heading: t.closing });
    st.push({ prayer: "sign", group: 99, heading: t.closing });
    return { steps: st, groups: gs };
  }, [t, set, o.fatima]);

  const setOpt = (p: Partial<Opts>) => setO({ ...o, ...p });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-3">
        <p className="text-sm text-text-secondary">
          {fmt(t.todayIs, { weekday: weekdayName(today, lang, "long"), set: t["set_" + daySet] })}
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t.mysteries}
            value={o.set}
            onChange={(v) => setOpt({ set: v as Opts["set"], pos: 0 })}
            searchable={false}
            options={[{ value: "auto", label: fmt(t.auto, { set: t["set_" + daySet] }) }, ...SETS.filter((s) => o.luminous || s !== "luminous").map((s) => ({ value: s, label: t["set_" + s] }))]}
            containerClassName="min-w-56"
          />
          <Select label={t.prayerLang} value={plang} onChange={(v) => setOpt({ plang: v as PrayerLang })} searchable={false} options={PRAYER_LANGS.map((l) => ({ value: l.id, label: l.name }))} containerClassName="min-w-40" />
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-1">
          <Check label={t.includeLuminous} v={o.luminous} set={(v) => setOpt({ luminous: v, pos: 0 })} />
          <Check label={t.includeFatima} v={o.fatima} set={(v) => setOpt({ fatima: v, pos: 0 })} />
        </div>
      </div>

      <PrayerStepper steps={steps} pos={o.pos} setPos={(pos) => setOpt({ pos })} plang={plang} lang={lang} tx={stepperTx(t)} groups={groups} />

      <section className="panel space-y-2" aria-label={t.schedule}>
        <h2 className="text-sm font-semibold text-text-primary">{t.schedule}</h2>
        <Segmented value={o.luminous ? "modern" : "trad"} onChange={(v) => setOpt({ luminous: v === "modern", pos: 0 })} options={[{ value: "modern", label: t.schedModern }, { value: "trad", label: t.schedTrad }]} />
        <ul className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">
          {[1, 2, 3, 4, 5, 6, 0].map((w) => (
            <li key={w} className={w === wd ? "font-medium text-text-primary" : "text-text-secondary"}>
              {weekdayName(today + (w - wd) * 86400000, lang, "long")}: {t["set_" + (o.luminous ? MODERN : TRADITIONAL)[w]]}
            </li>
          ))}
        </ul>
      </section>

      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
