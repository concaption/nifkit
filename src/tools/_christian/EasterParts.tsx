"use client";
// Building blocks shared by the Easter, Orthodox Easter and Lent tools: a year stepper, a table of dates
// counted from Easter, and a multi-year table with CSV and print.
import { useState } from "react";
import { ChevronLeft, ChevronRight, Download, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { download, fmt } from "../kit";
import { dateLabel, num, printTable, toCsv, weekdayName } from "../_faith/format";
import { todayIn } from "../_faith/zone";
import { daysBetween, type FeastDay } from "./feasts";

export function YearStepper({ year, setYear, label, prev, next, min = 1583, max = 4099 }: { year: number; setYear: (y: number) => void; label: string; prev: string; next: string; min?: number; max?: number }) {
  return (
    <div className="flex items-end gap-2">
      <IconButton label={prev} onClick={() => setYear(Math.max(min, year - 1))} disabled={year <= min}>
        <ChevronLeft size={18} className="rtl:rotate-180" />
      </IconButton>
      <NumberField label={label} value={year} min={min} max={max} step={1} onChange={(v) => v !== null && setYear(Math.round(v))} className="w-32" />
      <IconButton label={next} onClick={() => setYear(Math.min(max, year + 1))} disabled={year >= max}>
        <ChevronRight size={18} className="rtl:rotate-180" />
      </IconButton>
    </div>
  );
}

/** "in 12 days" / "today" / "3 days ago" from templates in t (inDays, today, daysAgo). */
export function relDays(day: number, t: Record<string, string>, lang: string) {
  const n = daysBetween(todayIn(), day);
  if (n === 0) return t.today;
  return n > 0 ? fmt(n === 1 ? t.tomorrow : t.inDays, { n: num(n, lang) }) : fmt(n === -1 ? t.yesterday : t.daysAgo, { n: num(-n, lang) });
}

/** Dates relative to Easter: name, weekday and date, offset and how far away. */
export function FeastTable({ rows, t, lang, prefix = "ev_", highlight }: { rows: FeastDay[]; t: Record<string, string>; lang: string; prefix?: string; highlight?: string }) {
  const today = todayIn();
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[30rem] text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-text-tertiary">
            <th scope="col" className="px-2 py-2 text-start font-medium">{t.colDay}</th>
            <th scope="col" className="px-2 py-2 text-start font-medium">{t.colDate}</th>
            <th scope="col" className="px-2 py-2 text-start font-medium">{t.colFromEaster}</th>
            <th scope="col" className="px-2 py-2 text-start font-medium">{t.colWhen}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={cn("border-b border-border last:border-0", r.id === highlight && "bg-brand-primary/5 font-medium", r.day < today && "text-text-tertiary")}>
              <td className="px-2 py-1.5 text-text-primary">{t[prefix + r.id] ?? r.id}</td>
              <td className="px-2 py-1.5 tabular-nums">
                {weekdayName(r.day, lang, "short")}, {dateLabel(r.day, lang, "medium")}
              </td>
              <td className="px-2 py-1.5 tabular-nums" dir="ltr">
                {r.offset === 0 ? "0" : (r.offset > 0 ? "+" : "") + num(r.offset, lang)}
              </td>
              <td className="px-2 py-1.5 text-text-secondary">{relDays(r.day, t, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type YearColumn = { key: string; label: string; date: (y: number) => number; extra?: (y: number) => string };

/** A table of one or more dates for a run of years, with CSV download and print. */
export function MultiYear({ t, lang, columns, from, filename, title, defaultCount = 10 }: { t: Record<string, string>; lang: string; columns: YearColumn[]; from: number; filename: string; title: string; defaultCount?: number }) {
  const [start, setStart] = useState(from);
  const [count, setCount] = useState(defaultCount);
  const years = Array.from({ length: count }, (_, i) => start + i).filter((y) => y >= 1583 && y <= 4099);
  const head = [t.year, ...columns.flatMap((c) => (c.extra ? [c.label, t.colNote] : [c.label]))];
  const rows = years.map((y) => [String(y), ...columns.flatMap((c) => [dateLabel(c.date(y), lang, "medium"), ...(c.extra ? [c.extra(y)] : [])])]);
  return (
    <section className="panel space-y-3" aria-label={t.multiYear}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-sm font-semibold text-text-primary">{t.multiYear}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <NumberField label={t.fromYear} value={start} min={1583} max={4099} step={1} onChange={(v) => v !== null && setStart(Math.round(v))} className="w-32" />
          <NumberField label={t.years} value={count} min={1} max={200} step={5} onChange={(v) => v !== null && setCount(Math.round(v))} className="w-28" />
          <Button type="button" size="sm" variant="secondary" onClick={() => download(toCsv([head, ...rows]), `${filename}-${start}-${start + count - 1}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => printTable(title, `${start} - ${start + count - 1}`, head, rows, lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
        </div>
      </div>
      <div className="max-h-96 overflow-auto rounded-xl border border-border">
        <table className="w-full min-w-[24rem] text-sm">
          <thead className="sticky top-0 bg-surface-card">
            <tr className="border-b border-border text-xs text-text-tertiary">
              {head.map((h) => (
                <th key={h} scope="col" className="px-2 py-2 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]} className="border-b border-border last:border-0">
                {r.map((c, i) => (
                  <td key={i} className={cn("px-2 py-1.5 tabular-nums", i === 0 ? "font-medium text-text-primary" : "text-text-secondary")}>
                    {i === 0 ? num(+c, lang) : c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
