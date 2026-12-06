"use client";
// Days from today: what date is N days (or weeks, or business days) from today or ago, plus the reverse, how many
// days from today to a date. For adding years and months to any start date, add-days.
import { useEffect, useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Check, ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, Segmented, Stat, Stats, fmt, useUrlState, type ToolProps } from "./kit";
import { Num } from "./_utilities/ui";
import { addBusinessDays, businessDaysBetween, epochDay, fromEpochDay } from "./_tk-dates/calc";
import { pageLang } from "./_faith/format";

type Unit = "days" | "weeks";
type Dir = "after" | "before";
const PRESETS = [7, 10, 14, 30, 45, 60, 90, 100, 120, 180, 365];

export default function DaysFromToday({ t, c }: ToolProps) {
  const [n, setN] = useState("90");
  const [unit, setUnit] = useState<Unit>("days");
  const [dir, setDir] = useState<Dir>("after");
  const [business, setBusiness] = useState(false);
  const [target, setTarget] = useState("");
  const [today, setToday] = useState<number | null>(null);
  const lang = pageLang();
  useEffect(() => {
    const d = new Date();
    setToday(epochDay(d.getFullYear(), d.getMonth() + 1, d.getDate()));
  }, []);
  useUrlState({
    n: { value: n.trim(), set: setN, default: "90" },
    u: { value: unit, set: (v: string) => (v === "days" || v === "weeks") && setUnit(v), default: "days" as Unit },
    dir: { value: dir, set: (v: string) => (v === "after" || v === "before") && setDir(v), default: "after" as Dir },
    bd: { value: business ? "1" : "", set: (v: string) => setBusiness(v === "1"), default: "" },
  });

  const long = (z: number) => {
    const { y, m, d } = fromEpochDay(z);
    const dt = new Date(0);
    dt.setUTCFullYear(y, m - 1, d);
    return new Intl.DateTimeFormat(lang, { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(dt);
  };
  const iso = (z: number) => {
    const { y, m, d } = fromEpochDay(z);
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };

  const N = Number(n);
  const bad = n.trim() === "" || !Number.isInteger(N) || N < 0 || N > 1_000_000;
  const sign = dir === "after" ? 1 : -1;
  const days = unit === "weeks" ? N * 7 : N;
  const res = today === null || bad ? null : business && unit === "days" ? addBusinessDays(today, sign * N) : today + sign * days;

  const tz = target ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(target) : null;
  const tDay = tz ? epochDay(Number(tz[1]), Number(tz[2]), Number(tz[3])) : null;
  const delta = tDay !== null && today !== null ? tDay - today : null;

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <Num className="w-32" label={unit === "weeks" ? t.weeks : business ? t.businessDays : t.days} value={n} onChange={setN} />
          <Field label={t.unit}>
            <Segmented<Unit>
              size="field"
              value={unit}
              onChange={setUnit}
              options={[
                { value: "days", label: t.days },
                { value: "weeks", label: t.weeks },
              ]}
            />
          </Field>
          <Field label={t.direction}>
            <Segmented<Dir>
              size="field"
              value={dir}
              onChange={setDir}
              options={[
                { value: "after", label: t.fromToday },
                { value: "before", label: t.ago },
              ]}
            />
          </Field>
        </div>
        <ChipGroup label={t.quick} showLabel="inline" size="sm" value={unit === "days" ? N : -1} onChange={(v: number) => (setN(String(v)), setUnit("days"))} options={PRESETS.map((p) => ({ value: p, label: String(p) }))} />
        {unit === "days" && <Check label={t.business} v={business} set={setBusiness} />}
      </div>
      {bad ? (
        <ErrorText msg={t.bad} />
      ) : (
        res !== null &&
        today !== null && (
          <>
            <ResultHero
              live
              label={fmt(dir === "after" ? t.resultAfter : t.resultBefore, { n: N.toLocaleString(lang), unit: unit === "weeks" ? t.weeks : business ? t.businessDays : t.days })}
              value={long(res)}
              sub={<span dir="ltr">{iso(res)}</span>}
              action={<CopyButton text={iso(res)} c={c} />}
            />
            <Stats>
              <Stat label={t.calendarDays} value={Math.abs(res - today).toLocaleString(lang)} />
              <Stat label={t.weeksDays} value={fmt(t.wd, { w: Math.floor(Math.abs(res - today) / 7), d: Math.abs(res - today) % 7 })} />
              <Stat label={t.businessCount} value={Math.abs(businessDaysBetween(today, res)).toLocaleString(lang)} />
            </Stats>
            <DataTable
              title={dir === "after" ? t.tableAfter : t.tableBefore}
              dense
              rows={PRESETS.map((n) => ({ n }))}
              rowKey={(r) => r.n}
              columns={[
                { header: t.days, mono: true, render: (r) => `${sign > 0 ? "+" : "-"}${r.n}` },
                { header: t.date, render: (r) => long(today + sign * r.n) },
              ]}
            />
          </>
        )
      )}
      <section className="panel space-y-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.reverse}</h2>
        <Field label={t.pickDate} htmlFor="dft-date" className="w-56">
          <DatePicker id="dft-date" value={target} onChange={setTarget} />
        </Field>
        {delta !== null && tDay !== null && today !== null && (
          <p className="text-sm text-text-primary" aria-live="polite">
            {delta === 0 ? t.isToday : fmt(delta > 0 ? t.untilDate : t.sinceDate, { n: Math.abs(delta).toLocaleString(lang), b: Math.abs(businessDaysBetween(today, tDay)).toLocaleString(lang), w: Math.floor(Math.abs(delta) / 7), d: Math.abs(delta) % 7 })}
          </p>
        )}
      </section>
    </div>
  );
}
