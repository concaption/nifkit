"use client";
// Themed date range picker (ported from FoxReach): presets on the start side, two months (one on narrow
// screens), the chosen range and Cancel/Apply in the footer. A preset applies at once; a custom range on Apply.
// Values are local "YYYY-MM-DD" days. Use this instead of a pair of <input type="date">.
import { intlLocale } from "@/lib/i18n";
import { useRef, useState } from "react";
import { CalendarDays, ChevronDown, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Calendar } from "./Calendar";
import { PickerPopover } from "./PickerPopover";
import { usePickerUi } from "./picker-ui";
import { addMonths, daysInclusive, formatRange, matchPreset, nextRangeSelection, PRESETS, startOfMonth, todayIso, type DatePreset, type DateRange, type IsoDate } from "@/lib/date-picker";

export const PAST_PRESETS: DatePreset[] = [PRESETS.today, PRESETS.yesterday, PRESETS.last7, PRESETS.last30, PRESETS.thisMonth, PRESETS.lastMonth];
export const FUTURE_PRESETS: DatePreset[] = [PRESETS.today, PRESETS.next7, PRESETS.next30, PRESETS.thisMonth, PRESETS.thisYear];

export function DateRangePicker({
  value,
  onChange,
  presets = PAST_PRESETS,
  min,
  max,
  maxSpanDays,
  placeholder,
  clearable = false,
  label,
  "aria-label": ariaLabel,
  align = "start",
  size = "md",
  className,
}: {
  /** null = no range (shows `placeholder`). */
  value: DateRange | null;
  onChange: (range: DateRange | null) => void;
  /** Ids in PRESETS have translated labels; pass [] for none. */
  presets?: DatePreset[];
  min?: IsoDate;
  max?: IsoDate;
  /** Longest allowed range in days, inclusive. */
  maxSpanDays?: number;
  placeholder?: string;
  clearable?: boolean;
  label?: string;
  "aria-label"?: string;
  align?: "start" | "end";
  size?: "sm" | "md";
  className?: string;
}) {
  const { locale, t } = usePickerUi();
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [twoMonths, setTwoMonths] = useState(true);
  const today = todayIso();
  const active = matchPreset(presets, value, today);
  const name = label ?? ariaLabel ?? t.dateRange;
  const text = value ? formatRange(locale, value) : "";
  const close = () => setOpen(false);
  return (
    <div className={cn("w-full", className)}>
      {label && <span className="mb-1.5 block text-sm font-medium text-text-primary">{label}</span>}
      <div ref={anchor} className="relative">
        <button
          type="button"
          onClick={() => {
            if (open) return close();
            setTwoMonths(window.innerWidth >= 720);
            setOpen(true);
          }}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${name}: ${text || placeholder || t.anyDate}`}
          className={cn(
            "inline-flex w-full items-center gap-2 rounded-xl border bg-surface-card pe-2.5 ps-3 text-start text-sm transition-[border-color,box-shadow]",
            size === "sm" ? "h-8 touch:min-h-10" : "h-[42px] touch:min-h-11",
            open ? "border-brand-primary shadow-focus" : "border-border bg-[image:var(--fx-sheen)] shadow-raised hover:border-border-hover hover:shadow-raised-hover",
          )}
        >
          <CalendarDays size={16} aria-hidden="true" className="shrink-0 text-text-tertiary" />
          <span className={cn("truncate", value ? "font-medium text-text-primary" : "text-text-muted")}>{active ? t.preset[active.id] ?? text : text || placeholder || t.anyDate}</span>
          {active && value && <span className="hidden truncate text-text-tertiary md:inline">{text}</span>}
          {clearable && value ? (
            <span
              role="button"
              tabIndex={0}
              aria-label={t.clear}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange(null);
                }
              }}
              className="ms-auto rounded-md p-1 text-text-tertiary hover:bg-surface-section hover:text-text-primary"
            >
              <X size={14} aria-hidden="true" />
            </span>
          ) : (
            <ChevronDown size={16} aria-hidden="true" className={cn("ms-auto shrink-0 text-text-tertiary transition-transform", open && "rotate-180")} />
          )}
        </button>
      </div>
      <PickerPopover anchor={anchor} open={open} onClose={close} align={align} label={name}>
        <RangePanel
          value={value}
          presets={presets}
          min={min}
          max={max}
          maxSpanDays={maxSpanDays}
          clearable={clearable}
          twoMonths={twoMonths}
          today={today}
          onApply={(r) => {
            onChange(r);
            close();
          }}
          onCancel={close}
        />
      </PickerPopover>
    </div>
  );
}

function RangePanel({ value, presets, min, max, maxSpanDays, clearable, twoMonths, today, onApply, onCancel }: { value: DateRange | null; presets: DatePreset[]; min?: IsoDate; max?: IsoDate; maxSpanDays?: number; clearable: boolean; twoMonths: boolean; today: IsoDate; onApply: (r: DateRange | null) => void; onCancel: () => void }) {
  const { locale, t } = usePickerUi();
  const [draft, setDraft] = useState<{ start: IsoDate | null; end: IsoDate | null }>(value ? { ...value } : { start: null, end: null });
  const anchorDay = value?.end || (max && today > max ? max : today);
  const [month, setMonth] = useState<IsoDate>(startOfMonth(twoMonths ? addMonths(anchorDay, -1) : anchorDay));
  const active = matchPreset(presets, value, today);
  const span = draft.start && draft.end ? daysInclusive(draft.start, draft.end) : 0;
  const tooLong = !!maxSpanDays && span > maxSpanDays;
  const canApply = !!draft.start && !!draft.end && !tooLong;
  const nf = new Intl.NumberFormat(intlLocale(locale));
  return (
    <>
      <div className="flex flex-col sm:flex-row">
        {presets.length > 0 && (
          <div className="flex gap-1 overflow-x-auto border-b border-border p-2 sm:w-40 sm:flex-col sm:border-b-0 sm:border-e" aria-label={t.presets}>
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onApply(p.range(today))}
                aria-pressed={active?.id === p.id}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-start text-sm transition-colors",
                  active?.id === p.id ? "bg-brand-primary/10 font-medium text-brand-primary-ink" : "text-text-secondary hover:bg-surface-section hover:text-text-primary",
                )}
              >
                {t.preset[p.id] ?? p.id}
              </button>
            ))}
          </div>
        )}
        <div className="p-3">
          <Calendar
            value={{ mode: "range", start: draft.start, end: draft.end }}
            onSelect={(d) => setDraft((cur) => nextRangeSelection(cur, d))}
            month={month}
            onMonthChange={setMonth}
            numberOfMonths={twoMonths ? 2 : 1}
            min={min}
            max={max}
            today={today}
            initialFocus={draft.end || draft.start || today}
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2.5">
        <p className={cn("w-full text-sm sm:me-auto sm:w-auto", tooLong ? "text-semantic-error" : "text-text-secondary")} aria-live="polite">
          {tooLong
            ? t.tooLong.replace("{n}", nf.format(maxSpanDays!))
            : draft.start && draft.end
              ? `${formatRange(locale, { start: draft.start, end: draft.end })} (${span === 1 ? t.oneDay : t.days.replace("{n}", nf.format(span))})`
              : draft.start
                ? t.pickLast
                : t.pickFirst}
        </p>
        <div className="ms-auto flex items-center gap-2">
          {clearable && (
            <button type="button" onClick={() => onApply(null)} className="h-8 rounded-lg px-3 text-sm text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary">
              {t.clear}
            </button>
          )}
          <button type="button" onClick={onCancel} className="h-8 rounded-lg border border-border bg-surface-card px-3 text-sm text-text-primary shadow-raised transition-[border-color,background-color] hover:border-border-hover active:bg-surface-section">
            {t.cancel}
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => draft.start && draft.end && onApply({ start: draft.start, end: draft.end })}
            className="h-8 rounded-lg bg-brand-primary bg-[linear-gradient(180deg,rgb(255_255_255/0.12),rgb(255_255_255/0)_60%)] px-3 text-sm font-semibold text-brand-on-primary shadow-button transition-colors hover:bg-brand-primary-strong active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t.apply}
          </button>
        </div>
      </div>
    </>
  );
}
