"use client";
// Days from today: one box that takes a number (what date is N days, weeks or business days from today or ago) or a
// date (how many days until it, or since). For adding years and months to any start date, add-days.
import { useEffect, useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Check, ChipGroup, CopyButton, DataTable, ErrorText, Field, ResultHero, Segmented, Stat, Stats, fmt, fmtCount, useUrlState, type ToolProps } from "./kit";
import { addBusinessDays, businessDaysBetween, fromEpochDay } from "./_tk-dates/calc";
import { dayFirst, isNegative, isoDay, localDay, readDayInput, withSign } from "./_tk-dates/day-input";
import { pageLang } from "./_faith/format";

type Unit = "days" | "weeks";
type Dir = "after" | "before";
const PRESETS = [7, 10, 14, 20, 30, 45, 60, 90, 100, 120, 180, 365];

export default function DaysFromToday({ t, c }: ToolProps) {
  const [text, setText] = useState("30");
  const [unit, setUnit] = useState<Unit>("days");
  const [business, setBusiness] = useState(false);
  const [today, setToday] = useState<number | null>(null);
  const [dmy, setDmy] = useState(false);
  const lang = pageLang();
  useEffect(() => {
    // Read again when the visitor comes back: the page may have stayed open past midnight.
    const sync = () => setToday(localDay(new Date()));
    sync();
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  useEffect(() => {
    // The visitor's own variant of the page language decides 1/3/2027 (en-GB and en-US differ).
    const own = navigator.language ?? "";
    setDmy(dayFirst(own.split("-")[0] === lang.split("-")[0] ? own : lang));
  }, [lang]);
  useEffect(() => {
    // Older links left the count out when it was 90.
    const q = new URLSearchParams(window.location.search);
    if (!q.has("n") && ["u", "dir", "bd"].some((k) => q.has(k))) setText("90");
  }, []);

  const input = readDayInput(text, dmy);
  const neg = input.kind !== "date" && isNegative(text);
  const sign = neg ? -1 : 1;

  useUrlState({
    n: {
      value: input.kind === "date" ? isoDay(input.day) : input.kind === "days" ? withSign(String(input.n), input.neg) : "",
      set: (v: string) => setText(v),
      default: unit === "days" && !business ? "30" : undefined,
    },
    u: { value: unit, set: (v: string) => (v === "days" || v === "weeks") && setUnit(v), default: "days" as Unit },
    // Read only, for older links: the minus in `n` says it now.
    dir: { value: "", set: (v: string) => v === "before" && setText((s) => withSign(s, true)) },
    bd: { value: business ? "1" : "", set: (v: string) => setBusiness(v === "1"), default: "" },
  });

  const long = (z: number) => {
    const { y, m, d } = fromEpochDay(z);
    const dt = new Date(0);
    dt.setUTCFullYear(y, m - 1, d);
    return new Intl.DateTimeFormat(lang, { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC", ...(y < 1 ? { era: "short" } : {}) }).format(dt);
  };
  /** "8 weeks, 2 days" in the page language. */
  const span = (days: number) => {
    const part = (n: number, u: "week" | "day") => new Intl.NumberFormat(lang, { style: "unit", unit: u, unitDisplay: "long" }).format(n);
    const w = Math.floor(days / 7);
    const d = days % 7;
    const parts = [...(w ? [part(w, "week")] : []), ...(d || !w ? [part(d, "day")] : [])];
    return new Intl.ListFormat(lang, { type: "unit", style: "long" }).format(parts);
  };

  const inBusiness = business && unit === "days";
  let res: number | null = null;
  if (today !== null) {
    if (input.kind === "date") res = input.day;
    else if (input.kind === "days") res = inBusiness ? addBusinessDays(today, sign * input.n) : today + sign * input.n * (unit === "weeks" ? 7 : 1);
  }
  const delta = res !== null && today !== null ? res - today : 0;
  const away = Math.abs(delta);

  return (
    <div className="space-y-4">
      <div id="dft-answer">
        {input.kind === "bad" ? (
          <ErrorText variant="panel" className="min-h-32" msg={input.why === "number" ? t.bad : input.why === "date" ? t.noDate : fmt(t.badText, { date: isoDay((today ?? 0) + 100) })} />
        ) : input.kind === "empty" ? (
          <p className="panel min-h-32 text-sm text-text-secondary">{t.empty}</p>
        ) : res === null ? (
          <div className="panel min-h-32" />
        ) : input.kind === "date" ? (
          <ResultHero
            live
            className="min-h-32"
            valueDir="auto"
            label={long(res)}
            value={delta === 0 ? t.isToday : fmtCount(t, delta > 0 ? "daysLeft" : "daysAgo", away, { n: away.toLocaleString(lang) })}
            sub={away >= 7 ? span(away) : undefined}
            action={<CopyButton text={String(away)} c={c} />}
          />
        ) : (
          <ResultHero
            live
            className="min-h-32"
            valueDir="auto"
            label={fmt(neg ? t.resultBefore : t.resultAfter, { n: input.n.toLocaleString(lang), unit: unit === "weeks" ? t.weeks : business ? t.businessDays : t.days })}
            value={long(res)}
            sub={<span dir="ltr">{isoDay(res)}</span>}
            action={<CopyButton text={isoDay(res)} c={c} />}
          />
        )}
      </div>
      <div className="panel space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <Field label={unit === "weeks" ? t.entryWeeks : t.entry} htmlFor="dft-in" className="w-full sm:w-64">
            <Input
              id="dft-in"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
              value={text}
              aria-invalid={input.kind === "bad"}
              aria-describedby="dft-note"
              onChange={(e) => setText(e.target.value)}
              // The first click selects the old entry, so typing replaces it.
              onFocus={(e) => {
                const el = e.currentTarget;
                requestAnimationFrame(() => el.select());
              }}
            />
          </Field>
          <Field label={t.reverse} htmlFor="dft-date" className="w-full sm:w-56">
            <DatePicker id="dft-date" aria-label={t.reverse} value={input.kind === "date" ? isoDay(input.day) : ""} onChange={setText} />
          </Field>
        </div>
        <ChipGroup
          label={t.quick}
          showLabel="inline"
          size="sm"
          value={unit === "days" && input.kind === "days" ? input.n : -1}
          onChange={(v: number) => (setText(withSign(String(v), neg)), setUnit("days"))}
          options={PRESETS.map((p) => ({ value: p, label: String(p) }))}
        />
        {input.kind !== "date" && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <Field label={t.unit}>
                <Segmented<Unit>
                  size="field"
                  label={t.unit}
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
                  label={t.direction}
                  value={neg ? "before" : "after"}
                  onChange={(v) => setText(withSign(text, v === "before"))}
                  options={[
                    { value: "after", label: t.fromToday },
                    { value: "before", label: t.ago },
                  ]}
                />
              </Field>
            </div>
            {unit === "days" && <Check label={t.business} v={business} set={setBusiness} />}
          </>
        )}
        <p id="dft-note" className="text-xs text-text-tertiary">
          {today !== null && fmt(t.note, { date: long(today) })}
        </p>
      </div>
      {res !== null && today !== null && (
        <Stats>
          <Stat label={t.calendarDays} value={away.toLocaleString(lang)} />
          <Stat label={t.weeksDays} value={span(away)} />
          <Stat label={t.businessCount} value={Math.abs(businessDaysBetween(today, res)).toLocaleString(lang)} />
        </Stats>
      )}
      {today !== null && (
        <DataTable
          title={neg ? t.tableBefore : t.tableAfter}
          dense
          rows={PRESETS.map((n) => ({ n }))}
          rowKey={(r) => r.n}
          columns={[
            { header: t.days, mono: true, render: (r) => `${neg ? "-" : "+"}${r.n}` },
            { header: t.date, render: (r) => long(today + sign * r.n) },
          ]}
        />
      )}
    </div>
  );
}
