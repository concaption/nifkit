"use client";
// Small editor pieces shared by the business-2 document tools.
import { useId, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { Field, Segmented, type Common } from "../kit";
import { ACCENTS } from "./DocShell";

/** Collapsible editor section. Optional reorder / hide buttons for sections that can be rearranged. */
export function Section({
  title,
  children,
  open = false,
  c,
  t,
  onUp,
  onDown,
  hidden,
  onToggleHidden,
}: {
  title: ReactNode;
  children: ReactNode;
  open?: boolean;
  c?: Common;
  t?: Record<string, string>;
  onUp?: () => void;
  onDown?: () => void;
  hidden?: boolean;
  onToggleHidden?: () => void;
}) {
  return (
    <details open={open} className={cn("group rounded-2xl border border-border bg-surface-card shadow-xs", hidden && "opacity-60")}>
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <ChevronDown size={16} className="shrink-0 text-text-tertiary transition-transform group-open:rotate-180" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary">{title}</span>
        {c && onUp && (
          <IconButton size="sm" label={c.moveUp} onClick={(e) => (e.preventDefault(), onUp())}>
            <ArrowUp size={14} />
          </IconButton>
        )}
        {c && onDown && (
          <IconButton size="sm" label={c.moveDown} onClick={(e) => (e.preventDefault(), onDown())}>
            <ArrowDown size={14} />
          </IconButton>
        )}
        {t && onToggleHidden && (
          <IconButton size="sm" label={hidden ? t.showSection : t.hideSection} onClick={(e) => (e.preventDefault(), onToggleHidden())}>
            {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
          </IconButton>
        )}
      </summary>
      <div className="space-y-3 border-t border-border px-4 py-4">{children}</div>
    </details>
  );
}

/** Accent colour dots plus a custom picker. */
export function AccentPicker({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  const custom = !ACCENTS.includes(value);
  const dot = "h-7 w-7 rounded-full border border-black/10 shadow-xs focus-visible:shadow-focus focus-visible:outline-none";
  const ring = "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card";
  return (
    <div>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
        {ACCENTS.map((a) => (
          <button key={a} type="button" role="radio" aria-checked={value === a} aria-label={a} title={a} onClick={() => onChange(a)} className={cn(dot, value === a && ring)} style={{ background: a }} />
        ))}
        <label htmlFor={id} className={cn(dot, "relative cursor-pointer overflow-hidden", custom && ring)} style={{ background: custom ? value : "conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#f43f5e)" }}>
          <span className="sr-only">{label}</span>
          <input id={id} type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

/** Template chips (radio group). */
export function TemplatePicker<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-8 rounded-lg border px-2.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
              value === o.value ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Paper and font switches used by every document tool. */
export function PaperFont({ t, paper, font, setPaper, setFont }: { t: Record<string, string>; paper: "a4" | "letter"; font: "sans" | "serif"; setPaper: (v: "a4" | "letter") => void; setFont: (v: "sans" | "serif") => void }) {
  return (
    <div className="flex flex-wrap gap-4">
      <Field label={t.paper}>
        <Segmented value={paper} onChange={setPaper} label={t.paper} options={[{ value: "a4", label: "A4" }, { value: "letter", label: "Letter" }]} />
      </Field>
      <Field label={t.font}>
        <Segmented value={font} onChange={setFont} label={t.font} options={[{ value: "sans", label: t.fontSans }, { value: "serif", label: t.fontSerif }]} />
      </Field>
    </div>
  );
}

/** Multiline textarea with the shared field look. */
export function Area({ label, value, onChange, rows = 4, placeholder, hint }: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; hint?: string }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <textarea id={id} className="field resize-y" rows={rows} dir="auto" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}
