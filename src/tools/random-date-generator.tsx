"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Calendar } from "@/components/icons";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { Check, Controls, ErrorText, Field, MoreOptions, Output, Segmented, fmt, type ToolProps } from "./kit";
import { randInt } from "./_random/rng";

type Days = "any" | "weekdays" | "weekends";
type Format = "iso" | "isoFull" | "long" | "short" | "us" | "eu" | "unix" | "unixMs" | "rfc" | "custom";

const DAY = 86_400_000;
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function isoDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Tokens: YYYY YY MMMM MMM MM M DD D dddd ddd HH H hh h mm ss A. Text in [brackets] is kept. */
function custom(d: Date, pat: string, utc: boolean, locale: string) {
  const g = {
    y: utc ? d.getUTCFullYear() : d.getFullYear(),
    mo: utc ? d.getUTCMonth() : d.getMonth(),
    da: utc ? d.getUTCDate() : d.getDate(),
    wd: utc ? d.getUTCDay() : d.getDay(),
    h: utc ? d.getUTCHours() : d.getHours(),
    mi: utc ? d.getUTCMinutes() : d.getMinutes(),
    s: utc ? d.getUTCSeconds() : d.getSeconds(),
  };
  const tz = utc ? "UTC" : undefined;
  const name = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: tz }).format(d);
  return pat.replace(/\[([^\]]*)\]|YYYY|YY|MMMM|MMM|MM|M|DD|D|dddd|ddd|HH|H|hh|h|mm|ss|A/g, (tok, lit) => {
    if (lit !== undefined) return lit;
    switch (tok) {
      case "YYYY": return String(g.y);
      case "YY": return pad(g.y % 100);
      case "MMMM": return name({ month: "long" });
      case "MMM": return name({ month: "short" });
      case "MM": return pad(g.mo + 1);
      case "M": return String(g.mo + 1);
      case "DD": return pad(g.da);
      case "D": return String(g.da);
      case "dddd": return name({ weekday: "long" });
      case "ddd": return name({ weekday: "short" });
      case "HH": return pad(g.h);
      case "H": return String(g.h);
      case "hh": return pad(g.h % 12 || 12);
      case "h": return String(g.h % 12 || 12);
      case "mm": return pad(g.mi);
      case "ss": return pad(g.s);
      case "A": return g.h < 12 ? "AM" : "PM";
    }
    return tok;
  });
}

export default function RandomDateGenerator({ t, c }: ToolProps) {
  const today = new Date();
  const [from, setFrom] = useState(`${today.getFullYear()}-01-01`);
  const [to, setTo] = useState(`${today.getFullYear()}-12-31`);
  const [withTime, setWithTime] = useState(false);
  const [timeFrom, setTimeFrom] = useState("09:00");
  const [timeTo, setTimeTo] = useState("17:00");
  const [count, setCount] = useState<number | null>(10);
  const [days, setDays] = useState<Days>("any");
  const [unique, setUnique] = useState(true);
  const [sort, setSort] = useState<"none" | "asc" | "desc">("none");
  const [format, setFormat] = useState<Format>("iso");
  const [pattern, setPattern] = useState("dddd, D MMMM YYYY [at] HH:mm");
  const [utc, setUtc] = useState(false);
  const [dates, setDates] = useState<Date[]>([]);
  const [err, setErr] = useState<string | null>(null);

  const locale = typeof navigator !== "undefined" ? navigator.language : "en";

  const render = (d: Date) => {
    const tz = utc ? "UTC" : undefined;
    switch (format) {
      case "iso":
        return withTime ? custom(d, "YYYY-MM-DD HH:mm:ss", utc, locale) : utc ? d.toISOString().slice(0, 10) : isoDate(d);
      case "isoFull":
        return d.toISOString();
      case "long":
        return new Intl.DateTimeFormat(locale, { dateStyle: "full", timeStyle: withTime ? "short" : undefined, timeZone: tz }).format(d);
      case "short":
        return new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: withTime ? "short" : undefined, timeZone: tz }).format(d);
      case "us":
        return custom(d, withTime ? "MM/DD/YYYY hh:mm A" : "MM/DD/YYYY", utc, locale);
      case "eu":
        return custom(d, withTime ? "DD/MM/YYYY HH:mm" : "DD/MM/YYYY", utc, locale);
      case "unix":
        return String(Math.floor(d.getTime() / 1000));
      case "unixMs":
        return String(d.getTime());
      case "rfc":
        return d.toUTCString();
      case "custom":
        return custom(d, pattern, utc, locale);
    }
  };

  const generate = () => {
    setErr(null);
    const [y1, m1, d1] = from.split("-").map(Number);
    const [y2, m2, d2] = to.split("-").map(Number);
    if (!y1 || !y2) return setErr(t.badRange);
    // Work in calendar days, then add a time of day; UTC math avoids DST gaps.
    const day0 = Math.round(Date.UTC(y1, m1 - 1, d1) / DAY);
    const day1 = Math.round(Date.UTC(y2, m2 - 1, d2) / DAY);
    if (day1 < day0) return setErr(t.badRange);
    const okDay = (dn: number) => {
      const wd = new Date(dn * DAY).getUTCDay();
      return days === "any" || (days === "weekdays" ? wd !== 0 && wd !== 6 : wd === 0 || wd === 6);
    };
    const valid: number[] | null = day1 - day0 <= 200_000 ? [] : null;
    if (valid) for (let dn = day0; dn <= day1; dn++) if (okDay(dn)) valid.push(dn);
    if (valid && !valid.length) return setErr(t.noDays);
    const toMin = (s: string) => {
      const [h, m] = s.split(":").map(Number);
      return (h || 0) * 60 + (m || 0);
    };
    const tA = withTime ? toMin(timeFrom) * 60 : 0;
    const tB = withTime ? toMin(timeTo) * 60 + 59 : 0;
    if (withTime && tB < tA) return setErr(t.badTime);
    const n = Math.max(1, Math.min(10000, count ?? 1));
    const space = (valid ? valid.length : day1 - day0 + 1) * (withTime ? tB - tA + 1 : 1);
    if (unique && n > space) return setErr(fmt(t.notEnough, { n: space.toLocaleString() }));
    const seen = new Set<number>();
    const res: Date[] = [];
    let guard = 0;
    while (res.length < n && guard++ < n * 200) {
      const dn = valid ? valid[randInt(valid.length)] : day0 + randInt(day1 - day0 + 1);
      if (!okDay(dn)) continue;
      const secs = withTime ? tA + randInt(tB - tA + 1) : 0;
      const base = new Date(dn * DAY);
      const y = base.getUTCFullYear(),
        mo = base.getUTCMonth(),
        da = base.getUTCDate();
      const h = Math.floor(secs / 3600),
        mi = Math.floor((secs % 3600) / 60),
        s = secs % 60;
      const d = utc ? new Date(Date.UTC(y, mo, da, h, mi, s)) : new Date(y, mo, da, h, mi, s);
      const key = d.getTime();
      if (unique && seen.has(key)) continue;
      seen.add(key);
      res.push(d);
    }
    if (sort !== "none") res.sort((a, b) => (sort === "asc" ? a.getTime() - b.getTime() : b.getTime() - a.getTime()));
    setDates(res);
  };

  const out = dates.map(render).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DatePicker label={t.from} value={from} onChange={setFrom} />
          <DatePicker label={t.to} value={to} onChange={setTo} />
          {withTime && (
            <>
              <TimePicker label={t.timeFrom} value={timeFrom} onChange={setTimeFrom} />
              <TimePicker label={t.timeTo} value={timeTo} onChange={setTimeTo} />
            </>
          )}
        </div>
        <div className="w-32">
          <NumberField label={t.count} value={count} onChange={setCount} min={1} max={10000} />
        </div>
        <Field label={t.days}>
          <Segmented size="field"
            value={days}
            onChange={setDays}
            label={t.days}
            options={[
              { value: "any", label: t.anyDay },
              { value: "weekdays", label: t.weekdays },
              { value: "weekends", label: t.weekends },
            ]}
          />
        </Field>
        <Check label={t.withTime} v={withTime} set={setWithTime} />
        <Check label={t.unique} v={unique} set={setUnique} />
        <Select
          label={t.format}
          containerClassName="w-full sm:w-64"
          value={format}
          onChange={(v) => setFormat(v as Format)}
          options={[
            { value: "iso", label: t.fIso },
            { value: "isoFull", label: t.fIsoFull },
            { value: "long", label: t.fLong },
            { value: "short", label: t.fShort },
            { value: "us", label: t.fUs },
            { value: "eu", label: t.fEu },
            { value: "unix", label: t.fUnix },
            { value: "unixMs", label: t.fUnixMs },
            { value: "rfc", label: t.fRfc },
            { value: "custom", label: t.fCustom },
          ]}
        />
        {format === "custom" && (
          <div className="w-full">
            <Input label={t.pattern} value={pattern} onChange={(e) => setPattern(e.target.value)} dir="ltr" className="font-mono" />
            <p className="mt-1 text-xs text-text-tertiary">{t.patternHint}</p>
          </div>
        )}
        <MoreOptions c={c} className="w-full">
          <Field label={t.sort}>
            <Segmented size="field"
              value={sort}
              onChange={setSort}
              label={t.sort}
              options={[
                { value: "none", label: t.sortNone },
                { value: "asc", label: t.sortAsc },
                { value: "desc", label: t.sortDesc },
              ]}
            />
          </Field>
          <Check label={t.utc} v={utc} set={setUtc} />
        </MoreOptions>
      </Controls>
      <Button variant="primary" size="lg" className="gap-2" onClick={generate}>
        <Calendar size={18} aria-hidden="true" />
        {t.generate}
      </Button>
      <ErrorText msg={err} />
      {out && <Output value={out} c={c} label={fmt(t.results, { n: dates.length })} filename="random-dates.txt" rows={12} />}
    </div>
  );
}
