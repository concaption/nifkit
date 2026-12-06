"use client";
// Shared views for the lunar calendar tools:
//   <LunarMonth>      a Gregorian month grid with the lunar day under each date, solar terms and the
//                     tool's own marks (festivals, rokuyo, auspicious days); details of the chosen day below.
//   <LunarDateInput>  lunar year / month (leap months listed in place) / day selects, for lunar -> solar.
//   <LunarBadge>      a large native-script readout of a lunar date.
import { useMemo, useState, type ReactNode } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CalendarGrid, type GridDay } from "../_faith/CalendarGrid";
import { weekStart } from "../_faith/calendar-system";
import type { LunarDate, Lunisolar } from "../_faith/lunisolar";
import { DAY, dayFromYmd, ymdFromDay } from "../_faith/zone";
import { monthYear, num } from "../_faith/format";
import { CJK_FONT, cellLabel, monthLabel, type Script } from "./cycle";
import { CAL_ZONE, YEAR_MAX, YEAR_MIN, gregMonthDays, type CalId, type Engines } from "./engines";
import { termDays } from "./terms";

export type DayDecor = Partial<Pick<GridDay, "dots" | "title" | "accent" | "mark" | "sub">>;

export function LunarMonth({
  E,
  cal,
  script,
  lang,
  today,
  labels,
  termNames,
  decorate,
  details,
  className,
}: {
  E: Engines;
  cal: CalId;
  script: Script;
  lang: string;
  today: number;
  labels: { prev: string; next: string; today: string };
  /** Term names by index (0 = spring equinox) shown on the day a term starts. */
  termNames?: string[];
  decorate?: (day: number, p: LunarDate) => DayDecor;
  details: (day: number, p: LunarDate, term: number | null) => ReactNode;
  className?: string;
}) {
  const L = E.cal(cal);
  const [ym, setYm] = useState(() => ({ y: ymdFromDay(today).y, m: ymdFromDay(today).m }));
  const [sel, setSel] = useState(today);
  const data = useMemo(() => {
    const days = gregMonthDays(ym.y, ym.m);
    const terms = termDays(E.astro, ym.y, CAL_ZONE[cal]);
    return days.map((d) => ({ d, p: L.fromDay(d), term: terms.get(d)?.index ?? null }));
  }, [E, L, cal, ym]);
  const step = (n: number) =>
    setYm((v) => {
      const i = v.y * 12 + v.m - 1 + n;
      const y = Math.floor(i / 12);
      return y < YEAR_MIN || y > YEAR_MAX ? v : { y, m: (i % 12) + 1 };
    });
  const cells: GridDay[] = data.map(({ d, p, term }) => {
    const extra = decorate?.(d, p) ?? {};
    const tname = term !== null && termNames ? termNames[term] : "";
    return {
      day: d,
      label: num(ymdFromDay(d).d, lang),
      sub: extra.sub ?? (tname || cellLabel(script, p.month, p.leap, p.day)),
      dots: extra.dots ?? (term !== null ? ["muted"] : []),
      title: [extra.title, tname].filter(Boolean).join(" · ") || undefined,
      accent: extra.accent ?? p.day === 1,
      mark: extra.mark,
    };
  });
  const first = data[0].p;
  const last = data[data.length - 1].p;
  const span = first.month === last.month && first.leap === last.leap ? monthLabel(script, first.month, first.leap) : `${monthLabel(script, first.month, first.leap)} - ${monthLabel(script, last.month, last.leap)}`;
  const selRow = data.find((x) => x.d === sel);
  return (
    <CalendarGrid
      className={className}
      title={monthYear(dayFromYmd(ym.y, ym.m, 1), lang)}
      subtitle={
        <span lang={script === "zht" ? "zh-Hant" : script === "pinyin" ? "en" : script} style={{ fontFamily: CJK_FONT }}>
          {span}
        </span>
      }
      days={cells}
      lang={lang}
      weekStart={weekStart(lang)}
      today={today}
      selected={sel}
      onSelect={setSel}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      onToday={() => (setYm({ y: ymdFromDay(today).y, m: ymdFromDay(today).m }), setSel(today))}
      labels={labels}
    >
      {selRow ? details(selRow.d, selRow.p, selRow.term) : null}
    </CalendarGrid>
  );
}

/** Lunar year / month / day pickers. Calls onChange with a valid lunar date (leap flag included). */
export function LunarDateInput({
  L,
  script,
  value,
  onChange,
  labels,
}: {
  L: Lunisolar;
  script: Script;
  value: { year: number; month: number; leap: boolean; day: number };
  onChange: (v: { year: number; month: number; leap: boolean; day: number }) => void;
  labels: { year: string; month: string; day: string; leapMonth: string };
}) {
  const months = useMemo(() => L.yearMonths(value.year), [L, value.year]);
  const cur = months.find((m) => m.month === value.month && m.leap === value.leap) ?? months.find((m) => m.month === value.month) ?? months[0];
  const fix = (y: number, month: number, leap: boolean, day: number) => {
    const ms = L.yearMonths(y);
    const m = ms.find((x) => x.month === month && x.leap === leap) ?? ms.find((x) => x.month === month && !x.leap) ?? ms[0];
    onChange({ year: y, month: m.month, leap: m.leap, day: Math.min(day, m.days) });
  };
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <NumberField label={labels.year} value={value.year} min={YEAR_MIN} max={YEAR_MAX} step={1} onChange={(v) => v !== null && v >= YEAR_MIN && v <= YEAR_MAX && fix(Math.round(v), value.month, value.leap, value.day)} />
      <Select
        label={labels.month}
        value={`${cur.month}${cur.leap ? "L" : ""}`}
        onChange={(v) => fix(value.year, parseInt(v, 10), v.endsWith("L"), value.day)}
        options={months.map((m) => ({ value: `${m.month}${m.leap ? "L" : ""}`, label: `${m.month}${m.leap ? ` (${labels.leapMonth})` : ""} · ${monthLabel(script, m.month, m.leap)}` }))}
        searchable={false}
      />
      <Select label={labels.day} value={String(Math.min(value.day, cur.days))} onChange={(v) => fix(value.year, cur.month, cur.leap, +v)} options={Array.from({ length: cur.days }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))} searchable={false} />
    </div>
  );
}

/** Big readout of a lunar date: native script first, then the parts in the UI language. */
export function LunarBadge({ native, nativeLang, line, sub, className }: { native: ReactNode; nativeLang: string; line?: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0", className)} aria-live="polite">
      <p lang={nativeLang} className="text-2xl font-semibold text-text-primary sm:text-3xl" style={{ fontFamily: CJK_FONT }}>
        {native}
      </p>
      {line && <p className="mt-1 text-sm text-text-secondary">{line}</p>}
      {sub && <p className="mt-0.5 text-xs text-text-tertiary">{sub}</p>}
    </div>
  );
}

/** Previous lunar new year on or before `day` and the next one, as day numbers. */
export function newYearsAround(L: Lunisolar, day: number) {
  const p = L.fromDay(day);
  return { cur: L.newYear(p.year), next: L.newYear(p.year + 1) };
}

export const DAY_MS = DAY;
