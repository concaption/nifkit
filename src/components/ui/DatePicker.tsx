"use client";
// Themed replacements for the browser's native date, time, datetime and month inputs (ported from FoxReach,
// made locale-aware). Values are the same strings the native inputs used, so a swap is drop-in:
//   DatePicker      "YYYY-MM-DD"        (<input type="date">)
//   DateTimePicker  "YYYY-MM-DDTHH:mm"  (<input type="datetime-local">; "HH:mm:ss" with `seconds`)
//   TimePicker      "HH:mm"             (<input type="time">; "HH:mm:ss" with `seconds`)
//   MonthPicker     "YYYY-MM"           (<input type="month">)
// An empty value is "". Clearing emits "". Use these instead of native inputs (see memory/design-system/README.md).
import { type ReactNode, useId, useRef, useState } from "react";
import { CalendarDays, Clock, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Calendar } from "./Calendar";
import { PickerPopover } from "./PickerPopover";
import { usePickerUi } from "./picker-ui";
import { formatDay, formatMonth, formatTime, isIsoDay, joinTime, monthNames, pad2, parseTime, splitLocalDateTime, startOfMonth, todayIso, uses12h, type IsoDate } from "@/lib/date-picker";

type Size = "sm" | "md";
type FieldBase = {
  /** Visible label above the field (like <Input label>). */
  label?: string;
  /** Accessible name when there is no visible label. */
  "aria-label"?: string;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  size?: Size;
  id?: string;
  className?: string;
  align?: "start" | "end";
};

/** The trigger shared by every picker: looks like our Input, opens a popover. */
function Field({
  label,
  ariaLabel,
  id,
  icon,
  text,
  empty,
  open,
  onToggle,
  onClear,
  disabled,
  size = "md",
  className,
  anchor,
  children,
}: {
  label?: string;
  ariaLabel: string;
  id?: string;
  icon: ReactNode;
  text: string;
  empty: string;
  open: boolean;
  onToggle: () => void;
  onClear?: () => void;
  disabled?: boolean;
  size?: Size;
  className?: string;
  anchor: React.RefObject<HTMLDivElement | null>;
  children?: ReactNode;
}) {
  const gen = useId();
  const fid = id ?? gen;
  const { t } = usePickerUi();
  return (
    <div className={cn("w-full", className)}>
      {label && (
        <label htmlFor={fid} className="mb-1.5 block text-sm font-medium text-text-primary">
          {label}
        </label>
      )}
      <div
        ref={anchor}
        className={cn(
          "relative flex w-full items-center rounded-xl border bg-surface-card text-sm transition-[border-color,box-shadow]",
          size === "sm" ? "h-8 touch:min-h-10" : "h-[42px] touch:min-h-11",
          open ? "border-brand-primary shadow-focus" : "border-border bg-[image:var(--fx-sheen)] shadow-raised hover:border-border-hover hover:shadow-raised-hover",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <button
          id={fid}
          type="button"
          disabled={disabled}
          onClick={onToggle}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={label ? undefined : `${ariaLabel}: ${text || empty}`}
          className="inline-flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl pe-2 ps-3 text-start focus-visible:outline-none"
        >
          <span className="shrink-0 text-text-tertiary" aria-hidden="true">
            {icon}
          </span>
          <span className={cn("truncate", text ? "text-text-primary" : "text-text-muted")}>{text || empty}</span>
        </button>
        {onClear && text && !disabled && (
          <button type="button" onClick={onClear} aria-label={t.clear} className="me-1.5 rounded-md p-1 text-text-tertiary hover:bg-surface-section hover:text-text-primary">
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

function FooterButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="h-8 rounded-lg px-3 text-sm font-medium text-brand-primary-ink hover:bg-surface-section">
      {children}
    </button>
  );
}

/* ---------- Date ---------- */

export function DatePicker({ value, onChange, min, max, ...f }: FieldBase & { value: string; onChange: (v: string) => void; min?: IsoDate; max?: IsoDate }) {
  const { locale, t } = usePickerUi();
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const v = isIsoDay(value) ? value : null;
  return (
    <Field
      {...f}
      ariaLabel={f["aria-label"] ?? f.label ?? t.date}
      icon={<CalendarDays size={16} />}
      text={v ? formatDay(locale, v) : ""}
      empty={f.placeholder ?? t.pickDate}
      open={open}
      onToggle={() => setOpen(!open)}
      onClear={f.clearable ? () => onChange("") : undefined}
      anchor={anchor}
    >
      <PickerPopover anchor={anchor} open={open} onClose={() => setOpen(false)} align={f.align} label={f.label ?? f["aria-label"] ?? t.date}>
        <DayPanel
          value={v}
          min={min}
          max={max}
          onSelect={(d) => {
            onChange(d);
            setOpen(false);
          }}
          onClear={f.clearable ? () => (onChange(""), setOpen(false)) : undefined}
        />
      </PickerPopover>
    </Field>
  );
}

function DayPanel({ value, min, max, onSelect, onClear, extra }: { value: IsoDate | null; min?: IsoDate; max?: IsoDate; onSelect: (d: IsoDate) => void; onClear?: () => void; extra?: ReactNode }) {
  const { t } = usePickerUi();
  const today = todayIso();
  const [month, setMonth] = useState<IsoDate>(startOfMonth(value || (max && today > max ? max : min && today < min ? min : today)));
  const todayOk = !(min && today < min) && !(max && today > max);
  return (
    <div className="p-3">
      <Calendar value={{ mode: "single", selected: value }} onSelect={onSelect} month={month} onMonthChange={setMonth} min={min} max={max} today={today} initialFocus={value || today} />
      {extra}
      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
        {todayOk ? <FooterButton onClick={() => onSelect(today)}>{t.today}</FooterButton> : <span />}
        {onClear && value && <FooterButton onClick={onClear}>{t.clear}</FooterButton>}
      </div>
    </div>
  );
}

/* ---------- Date and time ---------- */

export function DateTimePicker({ value, onChange, min, max, seconds, ...f }: FieldBase & { value: string; onChange: (v: string) => void; min?: string; max?: string; seconds?: boolean }) {
  const { locale, t } = usePickerUi();
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const { day, time } = splitLocalDateTime(value);
  const tm = parseTime(time) ?? { h: 9, m: 0, s: 0 };
  const join = (d: IsoDate, h: number, m: number, s: number) => `${d}T${joinTime(h, m, seconds ? s : undefined)}`;
  const text = day ? `${formatDay(locale, day)}, ${formatTime(locale, time || "09:00", seconds)}` : "";
  return (
    <Field
      {...f}
      ariaLabel={f["aria-label"] ?? f.label ?? t.date}
      icon={<CalendarDays size={16} />}
      text={text}
      empty={f.placeholder ?? t.pickDate}
      open={open}
      onToggle={() => setOpen(!open)}
      onClear={f.clearable ? () => onChange("") : undefined}
      anchor={anchor}
    >
      <PickerPopover anchor={anchor} open={open} onClose={() => setOpen(false)} align={f.align} label={f.label ?? f["aria-label"] ?? t.date}>
        <DayPanel
          value={day}
          min={min?.slice(0, 10)}
          max={max?.slice(0, 10)}
          onSelect={(d) => onChange(join(d, tm.h, tm.m, tm.s))}
          onClear={f.clearable ? () => (onChange(""), setOpen(false)) : undefined}
          extra={
            <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-[13px] text-text-secondary">{t.time}</span>
              <TimeSpinners value={joinTime(tm.h, tm.m, tm.s)} seconds={seconds} onChange={(v) => {
                const p = parseTime(v)!;
                onChange(join(day ?? todayIso(), p.h, p.m, p.s));
              }} />
            </div>
          }
        />
        <div className="flex justify-end border-t border-border px-3 py-2">
          <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-lg bg-brand-primary px-3 text-sm font-semibold text-brand-on-primary shadow-button hover:bg-brand-primary-strong">
            {t.apply}
          </button>
        </div>
      </PickerPopover>
    </Field>
  );
}

/* ---------- Time ---------- */

/** Hour, minute (and second) fields with an AM/PM toggle on 12-hour locales. Arrow keys step, typing works. */
function TimeSpinners({ value, onChange, seconds, step = 1 }: { value: string; onChange: (v: string) => void; seconds?: boolean; step?: number }) {
  const { locale, t } = usePickerUi();
  const p = parseTime(value) ?? { h: 0, m: 0, s: 0 };
  const h12 = uses12h(locale);
  const pm = p.h >= 12;
  const emit = (h: number, m: number, s: number) => onChange(joinTime(((h % 24) + 24) % 24, ((m % 60) + 60) % 60, seconds ? ((s % 60) + 60) % 60 : undefined));
  const box = "h-9 w-11 rounded-lg border border-border bg-surface-card text-center text-sm tabular-nums text-text-primary shadow-field focus:border-brand-primary focus:shadow-focus focus:outline-none";
  const unit = (label: string, shown: number, set: (n: number) => void, inc: (d: number) => void, max: number) => (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      value={pad2(shown)}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          inc(e.key === "ArrowUp" ? 1 : -1);
        }
      }}
      onChange={(e) => {
        const n = Number(e.target.value.replace(/\D/g, "").slice(-2));
        if (Number.isFinite(n) && n <= max) set(n);
      }}
      className={box}
    />
  );
  const shownH = h12 ? p.h % 12 || 12 : p.h;
  return (
    <div className="flex items-center gap-1" dir="ltr">
      {unit(t.hour, shownH, (n) => emit(h12 ? (n % 12) + (pm ? 12 : 0) : n, p.m, p.s), (d) => emit(p.h + d, p.m, p.s), h12 ? 12 : 23)}
      <span className="text-text-tertiary">:</span>
      {unit(t.minute, p.m, (n) => emit(p.h, n, p.s), (d) => emit(p.h, p.m + d * step, p.s), 59)}
      {seconds && (
        <>
          <span className="text-text-tertiary">:</span>
          {unit(t.second, p.s, (n) => emit(p.h, p.m, n), (d) => emit(p.h, p.m, p.s + d), 59)}
        </>
      )}
      {h12 && (
        <button type="button" onClick={() => emit(p.h + 12, p.m, p.s)} className="ms-1 h-9 rounded-lg border border-border bg-surface-card px-2.5 text-sm font-medium text-text-primary shadow-raised hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none">
          {pm ? t.pm : t.am}
        </button>
      )}
    </div>
  );
}

const QUICK = ["00:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"];

export function TimePicker({ value, onChange, seconds, step, ...f }: FieldBase & { value: string; onChange: (v: string) => void; seconds?: boolean; /** Minute step for the arrow keys. */ step?: number }) {
  const { locale, t } = usePickerUi();
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const ok = !!parseTime(value);
  const now = () => {
    const d = new Date();
    onChange(joinTime(d.getHours(), d.getMinutes(), seconds ? d.getSeconds() : undefined));
  };
  return (
    <Field
      {...f}
      ariaLabel={f["aria-label"] ?? f.label ?? t.time}
      icon={<Clock size={16} />}
      text={ok ? formatTime(locale, value, seconds) : ""}
      empty={f.placeholder ?? t.pickTime}
      open={open}
      onToggle={() => setOpen(!open)}
      onClear={f.clearable ? () => onChange("") : undefined}
      anchor={anchor}
    >
      <PickerPopover anchor={anchor} open={open} onClose={() => setOpen(false)} align={f.align} label={f.label ?? f["aria-label"] ?? t.time}>
        <div className="w-[260px] p-3">
          <div className="flex justify-center">
            <TimeSpinners value={ok ? value : "09:00"} onChange={onChange} seconds={seconds} step={step} />
          </div>
          <div className="mt-3 grid grid-cols-4 gap-1">
            {QUICK.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => onChange(seconds ? `${q}:00` : q)}
                className={cn("h-8 rounded-lg text-[13px] tabular-nums transition-colors", value.startsWith(q) ? "bg-brand-primary/10 font-medium text-brand-primary-ink" : "text-text-secondary hover:bg-surface-section hover:text-text-primary")}
              >
                {formatTime(locale, q)}
              </button>
            ))}
            <button type="button" onClick={now} className="h-8 rounded-lg text-[13px] font-medium text-brand-primary-ink hover:bg-surface-section">
              {t.now}
            </button>
          </div>
          <div className="mt-3 flex justify-end border-t border-border pt-2">
            <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-lg bg-brand-primary px-3 text-sm font-semibold text-brand-on-primary shadow-button hover:bg-brand-primary-strong">
              {t.apply}
            </button>
          </div>
        </div>
      </PickerPopover>
    </Field>
  );
}

/* ---------- Month ---------- */

export function MonthPicker({ value, onChange, min, max, ...f }: FieldBase & { value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const { locale, t } = usePickerUi();
  const anchor = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const ok = /^\d{4}-\d{2}$/.test(value);
  const [year, setYear] = useState(() => Number((ok ? value : todayIso()).slice(0, 4)));
  const names = monthNames(locale);
  const nf = new Intl.NumberFormat(locale, { useGrouping: false });
  return (
    <Field
      {...f}
      ariaLabel={f["aria-label"] ?? f.label ?? t.month}
      icon={<CalendarDays size={16} />}
      text={ok ? formatMonth(locale, value) : ""}
      empty={f.placeholder ?? t.pickMonth}
      open={open}
      onToggle={() => {
        if (!open && ok) setYear(Number(value.slice(0, 4)));
        setOpen(!open);
      }}
      onClear={f.clearable ? () => onChange("") : undefined}
      anchor={anchor}
    >
      <PickerPopover anchor={anchor} open={open} onClose={() => setOpen(false)} align={f.align} label={f.label ?? f["aria-label"] ?? t.month}>
        <div className="w-[260px] p-3">
          <div className="flex items-center justify-between">
            <button type="button" aria-label={t.prevYear} onClick={() => setYear((y) => y - 1)} className="h-8 rounded-lg px-2.5 text-sm text-text-secondary hover:bg-surface-section">
              <span className="rtl:hidden">‹</span>
              <span className="hidden rtl:inline">›</span>
            </button>
            <span className="text-sm font-medium text-text-primary tabular-nums">{nf.format(year)}</span>
            <button type="button" aria-label={t.nextYear} onClick={() => setYear((y) => y + 1)} className="h-8 rounded-lg px-2.5 text-sm text-text-secondary hover:bg-surface-section">
              <span className="rtl:hidden">›</span>
              <span className="hidden rtl:inline">‹</span>
            </button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {names.map((n, i) => {
              const m = `${String(year).padStart(4, "0")}-${pad2(i + 1)}`;
              const off = (!!min && m < min.slice(0, 7)) || (!!max && m > max.slice(0, 7));
              return (
                <button
                  key={i}
                  type="button"
                  disabled={off}
                  onClick={() => {
                    onChange(m);
                    setOpen(false);
                  }}
                  className={cn("h-10 rounded-lg text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40", m === value ? "bg-brand-primary font-semibold text-brand-on-primary" : "text-text-primary hover:bg-surface-section")}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <div className="mt-2 border-t border-border pt-2">
            <FooterButton
              onClick={() => {
                onChange(todayIso().slice(0, 7));
                setOpen(false);
              }}
            >
              {t.preset.thisMonth}
            </FooterButton>
          </div>
        </div>
      </PickerPopover>
    </Field>
  );
}
