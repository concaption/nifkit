"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { fromInput, toInput } from "./dates";
import { DateInput } from "./_utilities-2/ui";
import { addDays, dayOfYear, isLeap, isoWeek, isoWeekStart, usWeek, weeksInYear } from "./_utilities-2/week";

const long = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" });
const short = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });

export default function WeekNumber({ t }: ToolProps) {
  const [date, setDate] = useState("");
  const [wy, setWy] = useState<number | null>(null);
  const [ww, setWw] = useState<number | null>(1);
  useEffect(() => {
    const n = new Date();
    setDate(toInput(n));
    setWy(isoWeek(n).year);
    setWw(isoWeek(n).week);
  }, []);
  const d = fromInput(date);
  const iw = d ? isoWeek(d) : null;
  const mon = iw ? isoWeekStart(iw.year, iw.week) : null;
  const y = d?.getFullYear() ?? 0;
  const doy = d ? dayOfYear(d) : 0;
  const yearDays = isLeap(y) ? 366 : 365;

  const ry = wy ?? new Date().getFullYear();
  const maxW = weeksInYear(ry);
  const rw = Math.min(ww ?? 1, maxW);
  const rs = isoWeekStart(ry, rw);
  const thisWeek = iw;
  // Keep the looked-up week visible inside the scrolling table (without scrolling the page).
  const tableBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = tableBox.current;
    const row = box?.querySelector<HTMLElement>(`[data-week="${rw}"]`);
    if (box && row) box.scrollTop = row.offsetTop - box.clientHeight / 2 + row.clientHeight / 2;
  }, [ry, rw]);

  return (
    <div className="space-y-4">
      <Controls>
        <DateInput label={t.date} value={date} onChange={setDate} className="w-48" />
        <Button size="sm" variant="secondary" onClick={() => setDate(toInput(new Date()))}>
          {t.today}
        </Button>
      </Controls>
      {d && iw && mon && (
        <>
          <Stats>
            <Stat label={t.isoWeek} value={iw.week} hint={`${iw.year}-W${String(iw.week).padStart(2, "0")}-${d.getDay() || 7}`} />
            <Stat label={t.usWeek} value={usWeek(d)} hint={t.usWeekHint} />
            <Stat label={t.dayOfYear} value={doy} hint={fmt(t.daysLeft, { n: yearDays - doy })} />
            <Stat label={t.quarter} value={`Q${Math.floor(d.getMonth() / 3) + 1}`} hint={fmt(t.weeksInYear, { n: weeksInYear(iw.year), y: iw.year })} />
          </Stats>
          <Panel>
            <p className="text-sm text-text-secondary">{t.weekRange}</p>
            <p className="mt-1 text-lg font-medium text-text-primary">
              {long(mon)} - {long(addDays(mon, 6))}
            </p>
          </Panel>
        </>
      )}
      <Panel className="space-y-4">
        <p className="text-sm font-medium text-text-primary">{t.lookup}</p>
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <NumberField label={t.year} value={wy} onChange={setWy} min={1} max={9999} />
          </div>
          <div className="w-[calc(50%-0.5rem)] sm:w-36">
            <NumberField label={t.week} value={ww} onChange={setWw} min={1} max={53} />
          </div>
          <p className="pb-2.5 text-text-primary">
            {long(rs)} - {long(addDays(rs, 6))}
          </p>
        </div>
        <div ref={tableBox} className="relative max-h-96 overflow-auto rounded-xl border border-border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-section">
              <tr>
                <th className="px-3 py-2 text-start font-medium text-text-secondary">{t.week}</th>
                <th className="px-3 py-2 text-start font-medium text-text-secondary">{t.from}</th>
                <th className="px-3 py-2 text-start font-medium text-text-secondary">{t.to}</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: maxW }, (_, i) => {
                const s = isoWeekStart(ry, i + 1);
                const cur = thisWeek && thisWeek.year === ry && thisWeek.week === i + 1;
                return (
                  <tr key={i} data-week={i + 1} className={`border-t border-border ${cur ? "bg-brand-primary-light" : ""} ${i + 1 === rw ? "font-semibold text-text-primary" : ""}`}>
                    <td className="px-3 py-1.5 font-mono">{i + 1}</td>
                    <td className="px-3 py-1.5">{short(s)}</td>
                    <td className="px-3 py-1.5">{short(addDays(s, 6))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
