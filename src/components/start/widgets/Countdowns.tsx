"use client";
// Countdowns to dates (exams, launches, trips), several at once ("nifkit:start-countdowns").
import { intlLocale } from "@/lib/i18n";
import { useEffect, useState } from "react";
import { CalendarClock, Plus, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { IconButton } from "@/components/ui/IconButton";
import { COUNTDOWNS_KEY } from "@/lib/start";
import { newId } from "@/lib/focus/sounds";
import { cn } from "@/lib/utils";
import { CARD, Label, MUTED, todayKey, useStored, type Ui } from "./common";

type Cd = { id: string; label: string; date: string };
const clean = (v: unknown): Cd[] =>
  Array.isArray(v)
    ? v
        .filter((c) => c && typeof c.label === "string" && /^\d{4}-\d\d-\d\d$/.test(c.date))
        .slice(0, 12)
        .map((c) => ({ id: String(c.id), label: c.label.slice(0, 60), date: c.date }))
    : [];

/** Whole calendar days from today to `iso` (negative = past). */
function daysTo(iso: string, today: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
}

export default function Countdowns({ ui, locale }: { ui: Ui; locale: string }) {
  const [list, save, ready] = useStored<Cd[]>(COUNTDOWNS_KEY, [], clean);
  const [today, setToday] = useState(todayKey());
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setToday(todayKey()), 60000);
    return () => clearInterval(t);
  }, []);
  if (!ready) return null;
  const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
  const add = () => {
    if (!label.trim() || !date) return;
    save([...list, { id: newId(), label: label.trim().slice(0, 60), date }]);
    setLabel("");
    setDate("");
    setOpen(false);
  };
  const fmtDate = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Intl.DateTimeFormat(intlLocale(locale), { month: "short", day: "numeric", year: y === Number(today.slice(0, 4)) ? undefined : "numeric" }).format(new Date(y, m - 1, d));
  };
  return (
    <section>
      <Label
        icon={<CalendarClock size={13} aria-hidden="true" />}
        action={
          list.length < 12 && !open ? (
            <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-text-secondary hover:text-text-primary hover:underline group-data-[img]/start:text-white/90">
              <Plus size={13} aria-hidden="true" />
              {ui.startCdAdd}
            </button>
          ) : undefined
        }
      >
        {ui.startW_countdowns}
      </Label>
      {(open || !list.length) && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className={cn(CARD, "mb-2 flex flex-wrap items-end gap-2 p-2")}
        >
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={ui.startCdLabel}
            aria-label={ui.startCdLabel}
            dir="auto"
            maxLength={60}
            className="field h-9 min-w-0 flex-[2_1_10rem]"
          />
          <DatePicker value={date} onChange={setDate} min={today} aria-label={ui.startCdDate} placeholder={ui.startCdDate} size="sm" className="flex-[1_1_9rem]" />
          <Button type="submit" size="sm" variant="primary" disabled={!label.trim() || !date}>
            {ui.startCdAdd}
          </Button>
        </form>
      )}
      {!list.length && <p className={MUTED}>{ui.startCdEmpty}</p>}
      {sorted.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 @xl:grid-cols-3">
          {sorted.map((c) => {
            const n = daysTo(c.date, today);
            const num = new Intl.NumberFormat(intlLocale(locale)).format(Math.abs(n));
            const big = n === 0 ? ui.startCdToday : n < 0 ? ui.startCdAgo.replace("{n}", num) : n === 1 ? ui.startCdDay : ui.startCdDays.replace("{n}", num);
            return (
              <li key={c.id} className={cn(CARD, "group relative px-3 py-2.5", n < 0 && "opacity-70")}>
                <p className="truncate pe-6 text-[13px] font-medium text-text-secondary" dir="auto">
                  {c.label}
                </p>
                <p className={cn("mt-0.5 text-[22px] font-semibold leading-8", n === 0 ? "text-brand-primary" : "text-text-primary")}>{big}</p>
                <p className="truncate text-[12px] text-text-tertiary">
                  {fmtDate(c.date)}
                </p>
                <IconButton
                  label={ui.startCdRemove.replace("{name}", c.label)}
                  size="sm"
                  onClick={() => save(list.filter((x) => x.id !== c.id))}
                  className="absolute end-1 top-1 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100"
                >
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
