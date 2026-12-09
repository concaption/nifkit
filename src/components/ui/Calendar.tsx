"use client";
import { intlLocale } from "@/lib/i18n";
/*
 * Month-grid calendar shared by DatePicker, DateTimePicker and DateRangePicker (ported from FoxReach).
 * No date library: days are local "YYYY-MM-DD" strings (src/lib/date-picker.ts). Range styling: a continuous
 * tinted band through the range, filled start and end days, rounded band ends at the row edges, today as a ring.
 * Weekday names, month names and the first day of the week follow the site locale; arrows follow reading
 * direction in RTL. Keyboard: arrows move a day/week, PageUp/PageDown a month (Shift: a year), Home/End the
 * week, Enter or Space picks. The month title opens a year/month jump.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { addDays, addMonths, monthGrid, monthLabel, monthNames, spokenDay, startOfMonth, weekStart, weekdayLabels, type IsoDate } from "@/lib/date-picker";
import { usePickerUi } from "./picker-ui";

export type CalendarValue = { mode: "single"; selected: IsoDate | null } | { mode: "range"; start: IsoDate | null; end: IsoDate | null };

interface CalendarProps {
  value: CalendarValue;
  onSelect: (day: IsoDate) => void;
  /** First day of the left-most month shown. */
  month: IsoDate;
  onMonthChange: (month: IsoDate) => void;
  numberOfMonths?: 1 | 2;
  min?: IsoDate;
  max?: IsoDate;
  today: IsoDate;
  /** Day that should take focus when the calendar mounts. */
  initialFocus?: IsoDate;
  isDayDisabled?: (day: IsoDate) => boolean;
  className?: string;
}

export function Calendar({ value, onSelect, month, onMonthChange, numberOfMonths = 1, min, max, today, initialFocus, isDayDisabled, className }: CalendarProps) {
  const { locale, t } = usePickerUi();
  const [focused, setFocused] = useState<IsoDate>(() => initialFocus || (value.mode === "single" ? value.selected : value.start) || today);
  const [hovered, setHovered] = useState<IsoDate | null>(null);
  const [jump, setJump] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const first = weekStart(locale);
  const months = numberOfMonths === 2 ? [startOfMonth(month), startOfMonth(addMonths(month, 1))] : [startOfMonth(month)];
  const lastMonth = months[months.length - 1];
  const disabled = (d: IsoDate) => (min ? d < min : false) || (max ? d > max : false) || (isDayDisabled ? isDayDisabled(d) : false);

  useEffect(() => {
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus({ preventScroll: true });
    // Focus on mount only; later moves focus in moveFocus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveFocus = useCallback(
    (next: IsoDate) => {
      setFocused(next);
      if (next < months[0]) onMonthChange(startOfMonth(next));
      else if (next >= addMonths(lastMonth, 1)) onMonthChange(startOfMonth(addMonths(next, -(months.length - 1))));
      requestAnimationFrame(() => gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${next}"]`)?.focus({ preventScroll: true }));
    },
    [months, lastMonth, onMonthChange],
  );

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (!(e.target as HTMLElement).dataset.day) return;
    const rtl = gridRef.current ? getComputedStyle(gridRef.current).direction === "rtl" : false;
    const dow = (new Date(`${focused}T00:00:00`).getDay() - first + 7) % 7;
    const step: Record<string, () => IsoDate> = {
      ArrowLeft: () => addDays(focused, rtl ? 1 : -1),
      ArrowRight: () => addDays(focused, rtl ? -1 : 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      PageUp: () => addMonths(focused, e.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focused, e.shiftKey ? 12 : 1),
      Home: () => addDays(focused, -dow),
      End: () => addDays(focused, 6 - dow),
    };
    if (step[e.key]) {
      e.preventDefault();
      moveFocus(step[e.key]());
    } else if ((e.key === "Enter" || e.key === " ") && !disabled(focused)) {
      e.preventDefault();
      onSelect(focused);
    }
  };

  // Range shown while hovering for the second click.
  const rangeStart = value.mode === "range" ? value.start : null;
  const rangeEnd = value.mode === "range" ? (value.end ?? (rangeStart && hovered ? hovered : null)) : null;
  const [lo, hi] = rangeStart && rangeEnd ? (rangeStart <= rangeEnd ? [rangeStart, rangeEnd] : [rangeEnd, rangeStart]) : [rangeStart, rangeStart];
  const prevOk = !(min && addMonths(months[0], -1) < startOfMonth(min));
  const nextOk = !(max && addMonths(lastMonth, 1) > max);

  return (
    <div ref={gridRef} className={cn("relative select-none", className)} onKeyDown={onKeyDown} onMouseLeave={() => setHovered(null)}>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between">
        <NavButton label={t.prevMonth} onClick={() => onMonthChange(addMonths(months[0], -1))} disabled={!prevOk}>
          <ChevronLeft size={16} className="rtl:-scale-x-100" aria-hidden="true" />
        </NavButton>
        <NavButton label={t.nextMonth} onClick={() => onMonthChange(addMonths(months[0], 1))} disabled={!nextOk}>
          <ChevronRight size={16} className="rtl:-scale-x-100" aria-hidden="true" />
        </NavButton>
      </div>
      {jump ? (
        <MonthJump
          locale={locale}
          month={months[0]}
          min={min}
          max={max}
          onPick={(m) => {
            onMonthChange(m);
            setJump(false);
          }}
        />
      ) : (
        <div className="flex flex-col gap-6 sm:flex-row sm:gap-8">
          {months.map((m) => (
            <div key={m} className="w-[252px]">
              <div className="flex h-8 items-center justify-center">
                <button type="button" onClick={() => setJump(true)} className="rounded-lg px-2 py-1 text-sm font-medium text-text-primary hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none" aria-live="polite">
                  {monthLabel(locale, m)}
                </button>
              </div>
              <div role="grid" aria-label={monthLabel(locale, m)} className="mt-2">
                <div role="row" className="grid grid-cols-7">
                  {weekdayLabels(locale, first).map((w, i) => (
                    <div key={i} role="columnheader" className="flex h-8 items-center justify-center text-xs font-normal text-text-tertiary">
                      {w}
                    </div>
                  ))}
                </div>
                {monthGrid(m, first)
                  // One month alone drops trailing empty weeks; two months keep six rows so they line up.
                  .filter((week) => numberOfMonths === 2 || week.some((d) => d.inMonth))
                  .map((week, wi) => (
                    <div key={wi} role="row" className="mt-1 grid grid-cols-7">
                      {week.map((d, di) => {
                        if (!d.inMonth) return <div key={d.iso} role="gridcell" className="h-9" />;
                        const isDisabled = disabled(d.iso);
                        const isSingle = value.mode === "single" && value.selected === d.iso;
                        const isStart = value.mode === "range" && !!lo && d.iso === lo;
                        const isEnd = value.mode === "range" && !!hi && d.iso === hi;
                        const inBand = value.mode === "range" && !!lo && !!hi && lo !== hi && d.iso >= lo && d.iso <= hi;
                        const filled = isSingle || isStart || isEnd;
                        const firstInRow = di === 0 || !week[di - 1].inMonth;
                        const lastInRow = di === 6 || !week[di + 1]?.inMonth;
                        return (
                          <div
                            key={d.iso}
                            role="gridcell"
                            aria-selected={filled || inBand}
                            className={cn("flex h-9 items-center justify-center", inBand && "bg-brand-primary/10", inBand && (isStart || firstInRow) && "rounded-s-md", inBand && (isEnd || lastInRow) && "rounded-e-md")}
                          >
                            <button
                              type="button"
                              data-day={d.iso}
                              tabIndex={d.iso === focused ? 0 : -1}
                              disabled={isDisabled}
                              aria-label={spokenDay(locale, d.iso)}
                              aria-current={d.iso === today ? "date" : undefined}
                              aria-pressed={filled}
                              onClick={() => onSelect(d.iso)}
                              onMouseEnter={() => setHovered(d.iso)}
                              onFocus={() => setFocused(d.iso)}
                              className={cn(
                                "relative h-9 w-9 rounded-lg text-sm tabular-nums transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40",
                                filled
                                  ? "bg-brand-primary bg-[linear-gradient(180deg,rgb(255_255_255/0.12),rgb(255_255_255/0)_60%)] font-semibold text-brand-on-primary shadow-[inset_0_1px_0_rgb(255_255_255/0.22)] motion-safe:animate-check-pop"
                                  : inBand
                                    ? "text-brand-primary-ink hover:bg-brand-primary/15"
                                    : d.iso === today
                                      ? "font-semibold text-text-primary ring-1 ring-inset ring-border-strong hover:bg-surface-section"
                                      : "text-text-primary hover:bg-surface-section",
                                isDisabled && "cursor-not-allowed opacity-40 hover:bg-transparent",
                              )}
                            >
                              {new Intl.NumberFormat(intlLocale(locale)).format(Number(d.iso.slice(8)))}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Year stepper plus a 4x3 month grid: jumps far (a birth date, a due date) without dozens of clicks. */
function MonthJump({ locale, month, min, max, onPick }: { locale: string; month: IsoDate; min?: IsoDate; max?: IsoDate; onPick: (m: IsoDate) => void }) {
  const [year, setYear] = useState(Number(month.slice(0, 4)));
  const names = monthNames(locale);
  return (
    <div className="w-[252px]">
      <div className="flex h-8 items-center justify-center gap-1">
        <input
          type="number"
          value={year}
          min={1}
          max={9999}
          onChange={(e) => {
            const y = Number(e.target.value);
            if (y >= 1 && y <= 9999) setYear(y);
          }}
          className="h-8 w-20 rounded-lg border border-border bg-surface-card text-center text-sm font-medium text-text-primary tabular-nums focus:border-brand-primary focus:shadow-focus focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          aria-label={String(year)}
        />
      </div>
      <div className="mt-3 grid grid-cols-3 gap-1.5">
        {names.map((n, i) => {
          const m = `${String(year).padStart(4, "0")}-${String(i + 1).padStart(2, "0")}-01`;
          const off = (!!min && m < startOfMonth(min)) || (!!max && m > max);
          const cur = m === startOfMonth(month);
          return (
            <button
              key={i}
              type="button"
              disabled={off}
              onClick={() => onPick(m)}
              className={cn(
                "h-10 rounded-lg text-sm transition-colors focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40",
                cur ? "bg-brand-primary font-semibold text-brand-on-primary" : "text-text-primary hover:bg-surface-section",
              )}
            >
              {n}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex justify-between">
        <button type="button" onClick={() => setYear((y) => Math.max(1, y - 1))} className="h-8 rounded-lg px-2 text-[13px] text-text-secondary hover:bg-surface-section">
          {new Intl.NumberFormat(intlLocale(locale), { useGrouping: false }).format(year - 1)}
        </button>
        <button type="button" onClick={() => setYear((y) => Math.min(9999, y + 1))} className="h-8 rounded-lg px-2 text-[13px] text-text-secondary hover:bg-surface-section">
          {new Intl.NumberFormat(intlLocale(locale), { useGrouping: false }).format(year + 1)}
        </button>
      </div>
    </div>
  );
}

function NavButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-surface-card bg-[image:var(--fx-sheen)] text-text-secondary shadow-raised transition-[border-color,background-color,color] hover:border-border-hover hover:text-text-primary active:bg-surface-section disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}
