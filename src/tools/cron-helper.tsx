"use client";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CopyButton, ErrorText, Field, Presets, Segmented, fmt, usePresets, type ToolProps } from "./kit";
import { CronError, RANGES, nextRuns, parseCron, type Cron, type Field as CronField, type FieldKind } from "./_developer/cron";
import { Table, td } from "./_developer/ui";
import { intlLocale } from "@/lib/i18n";

const PRESETS: [string, string][] = [
  ["* * * * *", "prEveryMinute"],
  ["*/5 * * * *", "prEvery5"],
  ["*/15 * * * *", "prEvery15"],
  ["0 * * * *", "prHourly"],
  ["0 0 * * *", "prDaily"],
  ["0 9 * * 1-5", "prWeekdays9"],
  ["30 18 * * 5", "prFriday"],
  ["0 0 * * 0", "prWeekly"],
  ["0 0 1 * *", "prMonthly"],
  ["0 12 L * *", "prLastDay"],
  ["0 10 * * 1#1", "prFirstMonday"],
  ["0 0 1 1 *", "prYearly"],
];

const lang = () => (typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || undefined : undefined);
const monthName = (m: number) => new Intl.DateTimeFormat(lang(), { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, m - 1, 1)));
const dayName = (d: number) => new Intl.DateTimeFormat(lang(), { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 1, 1 + (d % 7)))); // 2026-02-01 is a Sunday
const list = (xs: string[]) => {
  try {
    return new Intl.ListFormat(lang(), { type: "conjunction" }).format(xs);
  } catch {
    return xs.join(", ");
  }
};
const pad = (n: number) => String(n).padStart(2, "0");

/** Plain-language phrase for one field, or "" when it adds nothing. */
function phrase(f: CronField, t: Record<string, string>): string {
  const name = (v: number) => (f.kind === "month" ? monthName(v) : f.kind === "dow" ? dayName(v) : String(v));
  if (f.any) return "";
  const parts = f.raw.split(",");
  const allSteps = parts.every((p) => p.includes("/"));
  const items = parts.map((p) => {
    if (f.kind === "dom" && p.toUpperCase() === "L") return t.lastDay;
    if (f.kind === "dow" && p.includes("#")) {
      const [d, k] = p.split("#");
      const v = /^\d+$/.test(d) ? Number(d) : ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].indexOf(d.toUpperCase());
      return fmt(t.nthWeekday, { n: t[`ord${k}`], day: dayName(v) });
    }
    if (f.kind === "dow" && /L$/i.test(p)) {
      const d = p.slice(0, -1);
      const v = /^\d+$/.test(d) ? Number(d) : ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].indexOf(d.toUpperCase());
      return fmt(t.lastWeekday, { day: dayName(v) });
    }
    const [range, step] = p.split("/");
    const vals = (s: string) => {
      const up = s.toUpperCase();
      const mi = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].indexOf(up);
      const di = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].indexOf(up);
      return name(f.kind === "month" && mi >= 0 ? mi + 1 : f.kind === "dow" && di >= 0 ? di : Number(s));
    };
    let base = range === "*" || range === "?" ? "" : range.includes("-") ? fmt(t.between, { a: vals(range.split("-")[0]), b: vals(range.split("-")[1]) }) : vals(range);
    if (step) {
      const every = fmt(t[`every_${f.kind}`], { n: step });
      if (range !== "*" && !range.includes("-")) base = fmt(t.startingAt, { a: base });
      return base ? `${every} ${base}` : every;
    }
    return base;
  });
  return allSteps ? list(items) : fmt(t[`in_${f.kind}`], { list: list(items) });
}

function describe(c: Cron, t: Record<string, string>) {
  const g = (k: FieldKind) => c.fields.find((f) => f.kind === k)!;
  const s = g("second"),
    m = g("minute"),
    h = g("hour");
  const single = (f: CronField) => !f.any && /^\d+$/.test(f.raw);
  const parts: string[] = [];
  const simpleSecond = single(s) && s.raw === "0";
  if (simpleSecond && single(m) && !h.any && /^[\d,]+$/.test(h.raw) && h.raw.split(",").length <= 6) {
    parts.push(fmt(t.atTime, { time: list(h.raw.split(",").map((x) => `${pad(Number(x))}:${pad(Number(m.raw))}`)) }));
  } else {
    if (!simpleSecond) parts.push(s.any ? t.everySecond : phrase(s, t));
    if (m.any && h.any) parts.push(simpleSecond ? t.everyMinute : t.everyMinuteLower);
    else {
      parts.push(m.any ? t.everyMinuteLower : phrase(m, t));
      if (!h.any) parts.push(phrase(h, t));
    }
  }
  const dom = phrase(g("dom"), t);
  const dow = phrase(g("dow"), t);
  if (dom && dow) parts.push(fmt(t.domOrDow, { a: dom, b: dow }));
  else if (dom) parts.push(dom);
  else if (dow) parts.push(dow);
  const mo = phrase(g("month"), t);
  if (mo) parts.push(mo);
  const out = parts.filter(Boolean).join(", ");
  return out.charAt(0).toUpperCase() + out.slice(1);
}

export default function CronHelper({ t, c }: ToolProps) {
  const [expr, setExpr] = useState("0 9 * * 1-5");
  const [utc, setUtc] = useState<"local" | "utc">("local");
  const [count, setCount] = useState("10");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const res = useMemo(() => {
    try {
      const cron = parseCron(expr);
      return { cron, error: null as string | null };
    } catch (e) {
      if (e instanceof CronError) return { cron: null, error: fmt(t[`err_${e.code}`] ?? t.err_badValue, { field: e.field ? t[`f_${e.field}`] : "", token: e.token ?? "" }) };
      return { cron: null, error: String(e) };
    }
  }, [expr, t]);

  const runs = useMemo(() => (res.cron ? nextRuns(res.cron, now, Number(count), utc === "utc") : []), [res.cron, now, count, utc]);
  const fmtRun = (d: Date) =>
    d.toLocaleString(lang(), { timeZone: utc === "utc" ? "UTC" : undefined, weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: res.cron?.hasSeconds ? "2-digit" : undefined });

  // The most used schedules as one-click chips (?preset=every-5-minutes); the Select below keeps the full list.
  const presets = usePresets(
    (
      [
        ["every-5-minutes", "*/5 * * * *", "prEvery5"],
        ["hourly", "0 * * * *", "prHourly"],
        ["daily", "0 0 * * *", "prDaily"],
        ["weekdays-9am", "0 9 * * 1-5", "prWeekdays9"],
        ["weekly", "0 0 * * 0", "prWeekly"],
        ["monthly", "0 0 1 * *", "prMonthly"],
      ] as const
    ).map(([id, v, k]) => ({ id, label: t[k], hint: v, values: { expr: v } })),
    { expr: [expr, setExpr] },
  );

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <Presets ctl={presets} c={c} />
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <Input label={t.expression} value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" className="font-mono text-base" spellCheck={false} placeholder="*/5 * * * *" />
          </div>
          <CopyButton text={expr} c={c} size="md" />
        </div>
        <Select label={t.presets} containerClassName="w-full sm:w-80" value="" placeholder={t.pickPreset} onChange={(v) => setExpr(v)} options={PRESETS.map(([v, k]) => ({ value: v, label: t[k], description: v }))} />
        <ErrorText msg={res.error} />
      </div>
      {res.cron && (
        <div className="panel">
          <p className="text-lg font-medium text-text-primary">{describe(res.cron, t)}</p>
          {res.cron.expanded !== expr.trim() && (
            <p className="mt-1 font-mono text-sm text-text-tertiary" dir="ltr">
              = {res.cron.expanded}
            </p>
          )}
        </div>
      )}
      {res.cron && (
        <Table head={[t.field, t.value, t.allowed]}>
          {res.cron.fields
            .filter((f) => f.kind !== "second" || res.cron!.hasSeconds)
            .map((f) => (
              <tr key={f.kind}>
                <td className={td}>{t[`f_${f.kind}`]}</td>
                <td className={`${td} font-mono`} dir="ltr">
                  {f.raw}
                </td>
                <td className={`${td} text-text-secondary`}>
                  <span dir="ltr">
                    {RANGES[f.kind][0]}-{f.kind === "dow" ? 6 : RANGES[f.kind][1]}
                  </span>
                  {f.kind === "month" && " · JAN-DEC"}
                  {f.kind === "dow" && ` · SUN-SAT (${t.sundayZero})`}
                  {f.kind === "dom" && " · L"}
                </td>
              </tr>
            ))}
        </Table>
      )}
      {res.cron && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-end gap-4">
            <h3 className="me-auto text-sm font-medium text-text-primary">{t.nextRuns}</h3>
            <Field label={t.zone}>
              <Segmented value={utc} onChange={setUtc} label={t.zone} options={[{ value: "local", label: t.local }, { value: "utc", label: "UTC" }]} />
            </Field>
            <Select label={t.count} containerClassName="w-24" value={count} onChange={setCount} options={["5", "10", "25", "50"].map((v) => ({ value: v, label: v }))} />
          </div>
          {runs.length ? (
            <ol className="divide-y divide-border text-sm">
              {runs.map((d, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span className="text-text-primary">{fmtRun(d)}</span>
                  <span className="font-mono text-xs text-text-tertiary" dir="ltr">
                    {d.toISOString()}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-semantic-warning">{t.never}</p>
          )}
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.syntaxNote}</p>
    </div>
  );
}
