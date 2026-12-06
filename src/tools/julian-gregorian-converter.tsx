"use client";
// Julian / Gregorian converter: turn an Old Style (Julian) date into New Style (Gregorian) or back, with the
// Revised Julian date, weekday, Julian Day Number, the day gap, dual dating for years that began on
// 25 March (1731/32), and a table of when each country switched, marking which calendar it used that day.
import { useState } from "react";
import { ArrowLeftRight, History } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { gregMonthName } from "./_faith/calendar-system";
import { dayFromJdn, gregorianToJdn, jdnToGregorian, jdnToJulian, jdnToRevisedJulian, julianToJdn, monthLength, type YMD } from "./_faith/computus";
import { num, pageLang, weekdayName } from "./_faith/format";

type Dir = "j2g" | "g2j";
/** [string key, last Julian day, first Gregorian day]. */
const ADOPTION: [string, YMD, YMD][] = [
  ["adoptCatholic", { y: 1582, m: 10, d: 4 }, { y: 1582, m: 10, d: 15 }],
  ["adoptFrance", { y: 1582, m: 12, d: 9 }, { y: 1582, m: 12, d: 20 }],
  ["adoptHungary", { y: 1587, m: 10, d: 21 }, { y: 1587, m: 11, d: 1 }],
  ["adoptPrussia", { y: 1610, m: 8, d: 22 }, { y: 1610, m: 9, d: 2 }],
  ["adoptDenmark", { y: 1700, m: 2, d: 18 }, { y: 1700, m: 3, d: 1 }],
  ["adoptBritain", { y: 1752, m: 9, d: 2 }, { y: 1752, m: 9, d: 14 }],
  ["adoptSweden", { y: 1753, m: 2, d: 17 }, { y: 1753, m: 3, d: 1 }],
  ["adoptBulgaria", { y: 1916, m: 3, d: 31 }, { y: 1916, m: 4, d: 14 }],
  ["adoptRussia", { y: 1918, m: 1, d: 31 }, { y: 1918, m: 2, d: 14 }],
  ["adoptSerbia", { y: 1919, m: 1, d: 15 }, { y: 1919, m: 1, d: 28 }],
  ["adoptRomania", { y: 1919, m: 3, d: 31 }, { y: 1919, m: 4, d: 14 }],
  ["adoptGreece", { y: 1923, m: 2, d: 15 }, { y: 1923, m: 3, d: 1 }],
];

export default function JulianGregorianConverter({ t, c }: ToolProps) {
  const lang = pageLang();
  const [dir, setDir] = useState<Dir>("j2g");
  const [y, setY] = useState<number | null>(1752);
  const [m, setM] = useState(9);
  const [d, setD] = useState<number | null>(2);
  const srcCal = dir === "j2g" ? "julian" : "gregorian";
  const valid = y !== null && Number.isInteger(y) && y >= -4700 && y <= 9999 && d !== null && Number.isInteger(d) && d >= 1 && d <= monthLength(y, m, srcCal);
  const jdn = valid ? (dir === "j2g" ? julianToJdn(y!, m, d!) : gregorianToJdn(y!, m, d!)) : null;

  const label = (p: YMD) => fmt(t.dateFmt, { d: num(p.d, lang), month: gregMonthName(p.m, lang), y: yearText(p.y, t, lang) });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="panel space-y-3" aria-label={t.input}>
        <Segmented
          label={t.direction}
          value={dir}
          onChange={(v) => {
            if (jdn !== null) {
              const p = v === "j2g" ? jdnToJulian(jdn) : jdnToGregorian(jdn);
              setY(p.y);
              setM(p.m);
              setD(p.d);
            }
            setDir(v);
          }}
          options={[
            { value: "j2g", label: t.j2g },
            { value: "g2j", label: t.g2j },
          ]}
        />
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem] gap-2">
          <NumberField label={t.day} value={d} min={1} max={31} step={1} onChange={(v) => setD(v === null ? null : Math.round(v))} />
          <Select label={t.month} value={String(m)} onChange={(v) => setM(+v)} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: gregMonthName(i + 1, lang) }))} searchable={false} />
          <NumberField label={t.year} value={y} step={1} onChange={(v) => setY(v === null ? null : Math.round(v))} />
        </div>
        <p className="text-xs text-text-tertiary">{dir === "j2g" ? t.inputJulian : t.inputGregorian}</p>
      </section>

      {jdn === null ? (
        <p className="panel text-sm text-semantic-error">{t.badDate}</p>
      ) : (
        <Result t={t} c={c} lang={lang} jdn={jdn} dir={dir} label={label} />
      )}

      <Adoption t={t} lang={lang} jdn={jdn} label={label} />
      <Note icon={<History size={15} />}>{t.note}</Note>
    </div>
  );
}

function yearText(y: number, t: Record<string, string>, lang: string) {
  return y > 0 ? num(y, lang) : fmt(t.bce, { y: num(1 - y, lang) });
}

function Result({ t, c, lang, jdn, dir, label }: { t: Record<string, string>; c: Record<string, string>; lang: string; jdn: number; dir: Dir; label: (p: YMD) => string }) {
  const g = jdnToGregorian(jdn);
  const j = jdnToJulian(jdn);
  const rj = jdnToRevisedJulian(jdn);
  const out = dir === "j2g" ? g : j;
  // Days the Julian calendar runs behind the Gregorian on this day (11 in 1752, 13 from 1900 to 2099).
  const behind = jdn - gregorianToJdn(j.y, j.m, j.d);
  const wd = weekdayName(dayFromJdn(jdn), lang, "long");
  // Dual dating: before 1752 England (and others) began the year on 25 March, so 1 Jan to 24 Mar of Julian
  // year Y was written Y-1/Y.
  const dual = j.m < 3 || (j.m === 3 && j.d < 25) ? `${j.y - 1}/${String(j.y).slice(-2).padStart(2, "0")}` : "";
  const main = label(out);
  return (
    <section className="panel space-y-3" aria-label={t.result}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs text-text-tertiary">
            <ArrowLeftRight size={13} aria-hidden="true" />
            {dir === "j2g" ? t.gregorian : t.julian}
          </p>
          <p className="text-2xl font-semibold text-text-primary" aria-live="polite">
            {wd}, {main}
          </p>
          <p className="text-sm text-text-secondary">
            {dir === "j2g" ? t.os : t.ns}: {label(dir === "j2g" ? j : g)}
          </p>
        </div>
        <CopyButton text={`${wd}, ${main}`} c={c} />
      </div>
      <Stats className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t.gap} value={fmt(t.daysN, { n: num(behind, lang) })} hint={behind >= 0 ? t.gapHint : t.gapNeg} />
        <Stat label={t.jdn} value={<span dir="ltr">{jdn}</span>} />
        <Stat label={t.revisedJulian} value={label(rj)} hint={t.revisedJulianHint} />
        <Stat label={t.dualDate} value={dual ? <span dir="ltr">{dual}</span> : "-"} hint={t.dualDateHint} />
      </Stats>
    </section>
  );
}

function Adoption({ t, lang, jdn, label }: { t: Record<string, string>; lang: string; jdn: number | null; label: (p: YMD) => string }) {
  return (
    <section className="panel space-y-3" aria-label={t.adoption}>
      <h2 className="text-sm font-semibold text-text-primary">{t.adoption}</h2>
      <p className="text-xs text-text-tertiary">{t.adoptionHint}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-text-tertiary">
              <th scope="col" className="px-2 py-2 text-start font-medium">{t.region}</th>
              <th scope="col" className="px-2 py-2 text-start font-medium">{t.lastJulian}</th>
              <th scope="col" className="px-2 py-2 text-start font-medium">{t.firstGregorian}</th>
              {jdn !== null && <th scope="col" className="px-2 py-2 text-start font-medium">{t.onThisDay}</th>}
            </tr>
          </thead>
          <tbody>
            {ADOPTION.map(([k, a, b]) => {
              const greg = jdn !== null && jdn >= gregorianToJdn(b.y, b.m, b.d);
              return (
                <tr key={k} className="border-b border-border last:border-0">
                  <td className="px-2 py-1.5 text-text-primary">{t[k]}</td>
                  <td className="px-2 py-1.5 tabular-nums text-text-secondary">{label(a)}</td>
                  <td className="px-2 py-1.5 tabular-nums text-text-secondary">{label(b)}</td>
                  {jdn !== null && <td className={cn("px-2 py-1.5", greg ? "text-brand-primary" : "text-text-secondary")}>{greg ? t.gregorian : t.julian}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-tertiary">{fmt(t.orthodoxNote, { n: num(13, lang) })}</p>
    </section>
  );
}
