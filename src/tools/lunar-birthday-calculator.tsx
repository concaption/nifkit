"use client";
// Lunar birthday calculator: find your lunar (음력 / 农历 / âm lịch) birthday from a Gregorian birth date, or
// enter it directly, and see which Gregorian day it falls on in each coming year. Leap-month births and
// day-30 births follow a chosen custom. Chinese, Korean or Vietnamese calendar; .ics export.
import { useMemo, useState } from "react";
import { CalendarPlus, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { CJK_FONT, nativeDate, scriptLang, type Script } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, lunarToDay, useEngines, type CalId } from "./_east-asian/engines";
import { LunarDateInput } from "./_east-asian/LunarViews";

const SCRIPT: Record<CalId, Script> = { zh: "zh", ko: "ko", vi: "vi", ja: "ja" };

export default function LunarBirthdayCalculator({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [cal, setCal] = useState<CalId>("zh");
  const [mode, setMode] = useState<"solar" | "lunar">("solar");
  const [iso, setIso] = useState("1990-06-15");
  const [lv, setLv] = useState({ year: 1990, month: 5, leap: false, day: 23 });
  const [leapRule, setLeapRule] = useState<"regular" | "leapWhenExists">("regular");
  const [shortRule, setShortRule] = useState<"prev" | "next">("prev");
  const [years, setYears] = useState(10);
  const birth = useMemo(() => {
    if (!E) return null;
    const L = E.cal(cal);
    if (mode === "solar") {
      const d = parseIsoDay(iso);
      if (d === null || ymdFromDay(d).y < YEAR_MIN || ymdFromDay(d).y > YEAR_MAX) return null;
      return { L, p: L.fromDay(d), solar: d };
    }
    const d = L.toDay(lv);
    return d === null ? null : { L, p: L.fromDay(d), solar: d };
  }, [E, cal, mode, iso, lv]);
  const list = useMemo(() => {
    if (!E || !birth) return [];
    const today = todayIn();
    const start = Math.max(birth.p.year + 1, birth.L.fromDay(today).year);
    const out: { ly: number; day: number; note: string }[] = [];
    for (let y = start; y < start + years && y < YEAR_MAX; y++) {
      const useLeap = birth.p.leap && leapRule === "leapWhenExists" && birth.L.leapMonth(y) === birth.p.month;
      const months = birth.L.yearMonths(y);
      const m = months.find((x) => x.month === birth.p.month && x.leap === useLeap)!;
      const d = lunarToDay(birth.L, y, birth.p.month, birth.p.day, { leap: useLeap, shortRule })!;
      const notes: string[] = [];
      if (useLeap) notes.push(t.inLeap);
      if (birth.p.day > m.days) notes.push(shortRule === "prev" ? t.moved29 : t.movedNext);
      out.push({ ly: y, day: d, note: notes.join(" · ") });
    }
    return out;
  }, [E, birth, years, leapRule, shortRule, t]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const script = SCRIPT[cal];
  const today = todayIn();
  const nextOne = list.find((r) => r.day >= today);
  const ics = () => toIcs(list.map((r) => ({ title: t.icsTitle, start: r.day, description: birth ? nativeDate(script, { ...birth.p, year: r.ly }) : "", uid: `lunar-bday-${isoDay(r.day)}@nifkit.com` })), t.icsTitle);

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.input}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-52">
            <Select
              label={t.calendar}
              value={cal}
              onChange={(v) => setCal(v as CalId)}
              options={[
                { value: "zh", label: t.cal_zh },
                { value: "ko", label: t.cal_ko },
                { value: "vi", label: t.cal_vi },
              ]}
              searchable={false}
            />
          </div>
          <Segmented
            label={t.enterAs}
            showLabel
            value={mode}
            onChange={setMode}
            options={[
              { value: "solar", label: t.bySolar },
              { value: "lunar", label: t.byLunar },
            ]}
          />
        </div>
        {mode === "solar" ? (
          <div className="max-w-xs">
            <DatePicker label={t.birthDate} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
          </div>
        ) : (
          <LunarDateInput L={E.cal(cal)} script={script} value={lv} onChange={setLv} labels={{ year: t.lunarYear, month: t.lunarMonth, day: t.lunarDay, leapMonth: t.leapMonth }} />
        )}
      </section>
      {birth ? (
        <section className="panel space-y-3" aria-live="polite">
          <p className="text-sm text-text-secondary">{t.yourLunarBirthday}</p>
          <p lang={scriptLang(script)} className="text-3xl font-semibold text-text-primary" style={{ fontFamily: CJK_FONT }}>
            {fmt(t.monthDay, { m: (birth.p.leap ? t.leapPrefix : "") + num(birth.p.month, lang), d: num(birth.p.day, lang) })}
          </p>
          <p lang={scriptLang(script)} className="text-sm text-text-secondary" style={{ fontFamily: CJK_FONT }}>
            {nativeDate(script, birth.p)} · {dateLabel(birth.solar, lang, "long")}
          </p>
          {nextOne && <p className="text-sm font-medium text-brand-primary">{fmt(t.nextIs, { date: dateLabel(nextOne.day, lang, "full"), n: num(Math.round((nextOne.day - today) / DAY), lang) })}</p>}
          {birth.p.leap && <p className="rounded-xl border border-semantic-warning p-3 text-sm text-text-primary">{t.leapBorn}</p>}
        </section>
      ) : (
        <p className="panel text-sm text-semantic-error">{t.noSuchDate}</p>
      )}
      {birth && (
        <section className="panel space-y-3" aria-label={t.upcoming}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-32">
              <NumberField label={t.howMany} value={years} min={1} max={60} onChange={(v) => v !== null && setYears(Math.max(1, Math.min(60, Math.round(v))))} />
            </div>
            {birth.p.leap && (
              <div className="w-64">
                <Select label={t.leapRule} value={leapRule} onChange={(v) => setLeapRule(v as typeof leapRule)} options={[{ value: "regular", label: t.leapRegular }, { value: "leapWhenExists", label: t.leapWhen }]} searchable={false} />
              </div>
            )}
            {birth.p.day === 30 && (
              <div className="w-64">
                <Select label={t.shortRule} value={shortRule} onChange={(v) => setShortRule(v as typeof shortRule)} options={[{ value: "prev", label: t.short29 }, { value: "next", label: t.shortNext }]} searchable={false} />
              </div>
            )}
            <Button type="button" size="sm" variant="secondary" className="ms-auto gap-1.5" onClick={() => download(ics(), "lunar-birthdays.ics", ICS_MIME)}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addToCalendar}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {list.map((r) => (
              <li key={r.ly} className={cn("flex flex-wrap items-baseline gap-x-3 py-2 text-sm", r.day < today && "opacity-60")}>
                <span className="w-14 text-text-tertiary" dir="ltr">
                  {r.ly}
                </span>
                <span className="font-medium text-text-primary">{dateLabel(r.day, lang, "long")}</span>
                <span className="text-text-secondary">{weekdayName(r.day, lang, "long")}</span>
                {r.note && <span className="text-xs text-semantic-warning">{r.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
