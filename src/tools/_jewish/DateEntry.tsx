"use client";
// Date of an event (a birth, a passing) entered either as a Gregorian date with an "after sunset" switch, or
// directly as a Hebrew date. Used by the yahrzeit and bar / bat mitzvah tools.
//
//   const e = useEventDate("2000-03-15");
//   <EventDateFields e={e} t={t} lang={lang} />      // e.hdate is the Hebrew date (or null when invalid)
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Segmented, fmt } from "../kit";
import { Toggle } from "../_pdf-3/ui";
import { DateInput } from "../_utilities-2/ui";
import { DAY, parseIsoDay } from "../_faith/zone";
import { num } from "../_faith/format";
import { hebrewDateEn, hebrewDateHe, monthLength, monthName, monthNameHe, monthOrder, toHebrew, type HDate } from "./hdate";
import { He } from "./ui";

export type EventDate = ReturnType<typeof useEventDate>;

export function useEventDate(initialIso: string) {
  const [mode, setMode] = useState<"g" | "h">("g");
  const [g, setG] = useState(initialIso);
  const [after, setAfter] = useState(false);
  const init = toHebrew(parseIsoDay(initialIso) ?? 0);
  const [hy, setHy] = useState<number | null>(init.y);
  const [hm, setHm] = useState(init.m);
  const [hd, setHd] = useState<number | null>(init.d);
  const hdate = useMemo<HDate | null>(() => {
    if (mode === "g") {
      const day = parseIsoDay(g);
      return day === null ? null : toHebrew(after ? day + DAY : day);
    }
    if (!hy || !hd || hy < 3762 || hy > 9000) return null;
    const m = monthOrder(hy).includes(hm) ? hm : monthOrder(hy).at(-1)!;
    return hd >= 1 && hd <= monthLength(hy, m) ? { y: hy, m, d: hd } : null;
  }, [mode, g, after, hy, hm, hd]);
  /** Set both inputs from a Gregorian day (used once on mount, so server and client render alike). */
  const seed = (iso: string) => {
    setG(iso);
    const h = toHebrew(parseIsoDay(iso) ?? 0);
    setHy(h.y);
    setHm(h.m);
    setHd(h.d);
  };
  return { mode, setMode, g, setG, after, setAfter, hy, setHy, hm, setHm, hd, setHd, hdate, seed };
}

export function EventDateFields({ e, t, lang, dateLabel }: { e: EventDate; t: Record<string, string>; lang: string; dateLabel: string }) {
  const y = e.hy ?? 5787;
  const months = monthOrder(y);
  const mm = months.includes(e.hm) ? e.hm : months[months.length - 1];
  return (
    <div className="space-y-3">
      <Segmented
        label={t.enterAs}
        value={e.mode}
        onChange={e.setMode}
        options={[
          { value: "g", label: t.enterGregorian },
          { value: "h", label: t.enterHebrew },
        ]}
      />
      {e.mode === "g" ? (
        <div className="grid gap-3 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-start">
          <DateInput label={dateLabel} value={e.g} onChange={(v) => v && e.setG(v)} />
          <Toggle label={t.afterSunset} hint={t.afterSunsetHint} v={e.after} set={e.setAfter} />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label={t.hebrewYear} value={e.hy} min={3762} max={9000} onChange={e.setHy} />
          <Select label={t.hebrewMonth} value={String(mm)} onChange={(v) => e.setHm(+v)} options={months.map((m) => ({ value: String(m), label: monthName(y, m, lang), description: monthNameHe(y, m) }))} searchable={false} />
          <NumberField label={t.hebrewDay} value={e.hd} min={1} max={30} onChange={e.setHd} />
        </div>
      )}
      <div aria-live="polite">
        {e.hdate ? (
          <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-text-secondary">
            <span>{fmt(t.hebrewDateIs, { date: hebrewDateEn(e.hdate, lang) })}</span>
            <He className="text-base text-text-primary">{hebrewDateHe(e.hdate)}</He>
          </p>
        ) : (
          <p className="text-sm text-semantic-error">{e.mode === "h" ? fmt(t.noSuchDay, { n: num(e.hd ?? 0, lang), month: monthName(y, mm, lang), len: num(monthLength(y, mm), lang) }) : t.badDate}</p>
        )}
      </div>
    </div>
  );
}

/** Strings the fields need: enterAs, enterGregorian, enterHebrew, afterSunset, afterSunsetHint, hebrewYear, hebrewMonth, hebrewDay, hebrewDateIs, noSuchDay, badDate. */
