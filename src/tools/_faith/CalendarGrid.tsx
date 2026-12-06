"use client";
// Month grid for any calendar: a big primary number per day, an optional second-calendar date under it,
// coloured event dots or a small custom mark (a moon phase), selection and "today". Presentational only:
// the tool decides which days belong to the month (monthDays from ./calendar-system) and what to show.
//
//   <CalendarGrid
//     title="Kislev 5787" subtitle="Nov - Dec 2026" lang={lang} weekStart={weekStart(lang)}
//     days={days.map((day, i) => ({ day, label: num(i + 1), sub: gregShort(day), dots: ev[day] ? ["success"] : [] }))}
//     today={today} selected={sel} onSelect={setSel}
//     onPrev={() => step(-1)} onNext={() => step(1)} onToday={jumpToday}
//     labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
//   >
//     {details of the selected day}
//   </CalendarGrid>
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { DAY } from "./zone";

export type DotTone = "brand" | "success" | "warning" | "error" | "muted";
export type GridDay = {
  /** Day number (UTC-midnight ms). */
  day: number;
  /** Main label (the day of the month in the grid's calendar). */
  label: string;
  /** Small second line (another calendar's date, a time). */
  sub?: string;
  dots?: DotTone[];
  /** Tooltip and accessible extra text (event names). */
  title?: string;
  /** A small visual in the cell's corner (e.g. a moon phase SVG). */
  mark?: ReactNode;
  /** Draw the label in the brand colour (Fridays, Sabbath, holy days). */
  accent?: boolean;
};

const DOT: Record<DotTone, string> = {
  brand: "bg-brand-primary",
  success: "bg-semantic-success",
  warning: "bg-semantic-warning",
  error: "bg-semantic-error",
  muted: "bg-text-tertiary",
};

export function CalendarGrid({
  title,
  subtitle,
  days,
  lang,
  weekStart,
  today,
  selected,
  onSelect,
  onPrev,
  onNext,
  onToday,
  labels,
  children,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  days: GridDay[];
  lang: string;
  /** 0 Sunday ... 6 Saturday. */
  weekStart: number;
  today?: number | null;
  selected?: number | null;
  onSelect?: (day: number) => void;
  onPrev?: () => void;
  onNext?: () => void;
  onToday?: () => void;
  labels: { prev: string; next: string; today: string; grid?: string };
  /** Details shown under the grid (usually about the selected day). */
  children?: ReactNode;
  className?: string;
}) {
  if (!days.length) return null;
  const wdOf = (d: number) => new Date(d).getUTCDay();
  const lead = (wdOf(days[0].day) - weekStart + 7) % 7;
  let heads: string[];
  try {
    const f = new Intl.DateTimeFormat(lang, { timeZone: "UTC", weekday: "short" });
    heads = Array.from({ length: 7 }, (_, i) => f.format(Date.UTC(2026, 0, 4) + ((weekStart + i) % 7) * DAY)); // 4 Jan 2026 is a Sunday
  } catch {
    heads = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((_, i, a) => a[(weekStart + i) % 7]);
  }
  const inMonth = today != null && today >= days[0].day && today <= days[days.length - 1].day;
  return (
    <section aria-label={typeof title === "string" ? title : labels.grid} className={cn("panel space-y-3", className)}>
      <div className="flex items-center justify-between gap-2">
        {onPrev ? (
          <IconButton label={labels.prev} onClick={onPrev}>
            <ChevronLeft size={18} className="rtl:rotate-180" />
          </IconButton>
        ) : (
          <span />
        )}
        <div className="min-w-0 text-center">
          <h2 className="text-lg font-semibold text-text-primary">{title}</h2>
          {subtitle && <p className="text-xs text-text-tertiary">{subtitle}</p>}
        </div>
        {onNext ? (
          <IconButton label={labels.next} onClick={onNext}>
            <ChevronRight size={18} className="rtl:rotate-180" />
          </IconButton>
        ) : (
          <span />
        )}
      </div>
      {onToday && today != null && !inMonth && (
        <div className="text-center">
          <Button type="button" size="sm" variant="ghost" onClick={onToday}>
            {labels.today}
          </Button>
        </div>
      )}
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={typeof title === "string" ? title : labels.grid}>
        {heads.map((w, i) => (
          <div key={i} className="pb-1 text-xs font-medium text-text-tertiary" role="columnheader">
            {w}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`e${i}`} aria-hidden="true" />
        ))}
        {days.map((g) => (
          <button
            key={g.day}
            type="button"
            role="gridcell"
            aria-selected={g.day === selected}
            aria-current={g.day === today ? "date" : undefined}
            title={g.title}
            aria-label={g.title ? `${g.label} ${g.sub ?? ""} - ${g.title}` : undefined}
            onClick={() => onSelect?.(g.day)}
            className={cn(
              "relative flex min-h-12 min-w-0 flex-col items-center justify-center rounded-lg border border-transparent px-0.5 py-1 transition-colors hover:bg-surface-section focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary sm:min-h-14",
              g.day === today && "border-brand-primary",
              g.day === selected && "bg-brand-primary/10",
            )}
          >
            <span className={cn("text-base font-semibold sm:text-lg", g.accent ? "text-brand-primary" : "text-text-primary")}>{g.label}</span>
            {g.sub && <span className="max-w-full truncate text-[10px] leading-tight text-text-tertiary sm:text-[11px]">{g.sub}</span>}
            {g.mark && <span className="absolute top-1 start-1" aria-hidden="true">{g.mark}</span>}
            {!!g.dots?.length && (
              <span className="absolute top-1 end-1 flex gap-0.5" aria-hidden="true">
                {g.dots.slice(0, 3).map((t, i) => (
                  <span key={i} className={cn("h-1.5 w-1.5 rounded-full", DOT[t])} />
                ))}
              </span>
            )}
          </button>
        ))}
      </div>
      {children && (
        <div className="rounded-xl bg-surface-section p-3 text-sm" aria-live="polite">
          {children}
        </div>
      )}
    </section>
  );
}
