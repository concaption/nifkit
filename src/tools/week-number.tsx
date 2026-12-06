"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, DataTable, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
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
    // The kit DataTable's scroll box is the first overflow container inside the wrapper.
    const box = tableBox.current?.querySelector<HTMLElement>(".overflow-auto");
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
        <div ref={tableBox}>
          <DataTable
            dense
            framed={false}
            maxHeight="24rem"
            caption={t.lookup}
            className="rounded-xl border border-border"
            rows={Array.from({ length: maxW }, (_, i) => i + 1).map((w) => ({ w, s: isoWeekStart(ry, w) }))}
            rowKey={(r) => r.w}
            rowProps={(r) => ({ "data-week": r.w })}
            rowClassName={(r) => {
              const cur = thisWeek && thisWeek.year === ry && thisWeek.week === r.w;
              return cn(cur && "bg-brand-primary-light", r.w === rw && "font-semibold");
            }}
            columns={[
              { key: "w", header: t.week, mono: true, render: (r) => r.w },
              { key: "from", header: t.from, render: (r) => short(r.s) },
              { key: "to", header: t.to, render: (r) => short(addDays(r.s, 6)) },
            ]}
          />
        </div>
      </Panel>
    </div>
  );
}
