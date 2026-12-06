"use client";
// Ganzhi / eto calculator (干支): the year, month, day and hour stem-branch of a date and time, written in
// Chinese, pinyin, Japanese (eto readings such as ひのえうま), Korean and Vietnamese, with a choice of year
// boundary (Lichun, Lunar New Year, or 1 January as Japanese eto customs use), and the full 60-cycle table.
import { useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { ANIMALS } from "./_faith/lunisolar";
import { localMidnight, parseIsoDay, ymdFromDay } from "./_faith/zone";
import { pageLang } from "./_faith/format";
import { BRANCHES, CJK_FONT, STEMS, cycleBranch, cycleStem, cycleText, stemElement, yearCycle } from "./_east-asian/cycle";
import { YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { pillarsOf, type YearRule } from "./_east-asian/pillars";

export default function SexagenaryCycle({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [iso, setIso] = useState("2026-12-05");
  const [time, setTime] = useState("12:00");
  const [tz, setTz] = useState("Asia/Shanghai");
  const [rule, setRule] = useState<YearRule>("lichun");
  const [zi, setZi] = useState(false);
  const day = parseIsoDay(iso);
  const res = useMemo(() => {
    if (!E || day === null) return null;
    const { y, m, d } = ymdFromDay(day);
    if (y < YEAR_MIN || y > YEAR_MAX) return null;
    const [h, mi] = time.split(":").map((x) => parseInt(x, 10) || 0);
    const instant = localMidnight(day, tz) + (h * 60 + mi) * 60000;
    return pillarsOf(E.astro, E.cal("zh"), instant, { y, m, d, h, mi }, { yearRule: rule, ziChangesDay: zi });
  }, [E, day, time, tz, rule, zi]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const rows = res ? ([["year", res.year], ["month", res.month], ["day", res.day], ["hour", res.hour]] as const) : [];
  const thisYear = new Date().getFullYear();

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.input}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DatePicker label={t.date} value={iso} onChange={setIso} min={`${YEAR_MIN}-01-01`} max={`${YEAR_MAX}-12-31`} />
          <TimePicker label={t.time} value={time} onChange={setTime} />
          <ZoneSelect label={t.timeZone} search={t.searchZone} value={tz} onChange={setTz} />
          <Select
            label={t.yearRule}
            value={rule}
            onChange={(v) => setRule(v as YearRule)}
            options={[
              { value: "lichun", label: t.ruleLichun },
              { value: "lny", label: t.ruleLny },
              { value: "jan1", label: t.ruleJan1 },
            ]}
            searchable={false}
          />
        </div>
        <Check label={t.ziRule} v={zi} set={setZi} />
      </section>
      {res && (
        <section className="panel" aria-live="polite" aria-label={t.result}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {rows.map(([k, i]) => (
              <div key={k} className="rounded-xl border border-border p-3 text-center">
                <p className="text-xs text-text-tertiary">{t[k]}</p>
                <p lang="zh-Hant" className="my-1 text-4xl font-semibold text-text-primary" style={{ fontFamily: CJK_FONT }}>
                  {cycleText(i)}
                </p>
                <p className="text-sm text-text-secondary">{cycleText(i, "pinyin")}</p>
                <p lang="ja" className="text-xs text-text-tertiary" style={{ fontFamily: CJK_FONT }}>
                  {cycleText(i, "ja")}
                </p>
                <p className="text-xs text-text-tertiary">
                  <span lang="ko">{cycleText(i, "ko")}</span> · <span lang="vi">{cycleText(i, "vi")}</span>
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  {t[`e_${stemElement(cycleStem(i))}`]} {t[`a_${ANIMALS[cycleBranch(i)]}`]} · {fmt(t.cycleNo, { n: i + 1 })}
                </p>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-text-tertiary">{t.monthNote}</p>
        </section>
      )}
      <section className="panel space-y-2" aria-label={t.table}>
        <h3 className="text-sm font-semibold text-text-primary">{t.table}</h3>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 60 }, (_, i) => {
            const base = 1984 + i;
            const near = [base - 120, base - 60, base, base + 60].filter((y) => y >= 1900 && y <= thisYear + 60);
            const cur = res && (res.year === i);
            return (
              <div key={i} className={cn("rounded-lg border px-2 py-1.5 text-sm", cur ? "border-brand-primary bg-brand-primary-light" : "border-border")}>
                <span className="me-1 text-xs text-text-tertiary" dir="ltr">
                  {i + 1}.
                </span>
                <span lang="zh-Hant" className="font-medium text-text-primary" style={{ fontFamily: CJK_FONT }}>
                  {STEMS[i % 10]}
                  {BRANCHES[i % 12]}
                </span>
                <span className="ms-1 text-xs text-text-secondary">{cycleText(i, "pinyin")}</span>
                <span className="block text-xs text-text-tertiary" dir="ltr">
                  {near.join(", ")}
                </span>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-text-tertiary">{fmt(t.thisYearIs, { year: thisYear, gz: cycleText(yearCycle(thisYear)) })}</p>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
