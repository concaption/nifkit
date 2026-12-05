"use client";
// Layout pieces shared by the devops pack (on top of ../kit).
import { useId, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Field, Output, type Common } from "../kit";

/** Form on the start side, sticky output on the end side (stacked on phones). */
export function GenLayout({ form, code }: { form: ReactNode; code: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="min-w-0 space-y-4">{form}</div>
      <div className="min-w-0 space-y-3 lg:sticky lg:top-20">{code}</div>
    </div>
  );
}

/** A titled card section of a form. */
export function Section({ title, children, aside, className }: { title?: ReactNode; children: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn("panel space-y-4", className)}>
      {(title || aside) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-text-primary">{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </div>
  );
}

/** Responsive grid for fields. */
export function Grid({ children, cols = 2, className }: { children: ReactNode; cols?: 2 | 3 | 4; className?: string }) {
  return <div className={cn("grid gap-4", cols === 2 && "sm:grid-cols-2", cols === 3 && "sm:grid-cols-3", cols === 4 && "grid-cols-2 sm:grid-cols-4", className)}>{children}</div>;
}

/** Labelled text input. `mono` for code-like values (forced LTR). */
export function Txt({
  label,
  value,
  set,
  placeholder,
  mono = true,
  hint,
  className,
  type = "text",
  error,
}: {
  label: ReactNode;
  value: string;
  set: (s: string) => void;
  placeholder?: string;
  mono?: boolean;
  hint?: ReactNode;
  className?: string;
  type?: string;
  error?: string | null;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint} className={className}>
      <input
        id={id}
        type={type}
        className={cn("field", mono && "font-mono text-[13px]", error && "border-semantic-error")}
        dir={mono ? "ltr" : "auto"}
        value={value}
        placeholder={placeholder}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => set(e.target.value)}
      />
      {error && <p className="mt-1 text-xs text-semantic-error">{error}</p>}
    </Field>
  );
}

/** Labelled multi-line code input. */
export function Area({ label, value, set, placeholder, rows = 4, hint, className, mono = true }: { label: ReactNode; value: string; set: (s: string) => void; placeholder?: string; rows?: number; hint?: ReactNode; className?: string; mono?: boolean }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id} hint={hint} className={className}>
      <textarea id={id} rows={rows} className={cn(mono ? "code-field" : "field", "resize-y")} dir={mono ? "ltr" : "auto"} value={value} placeholder={placeholder} spellCheck={false} onChange={(e) => set(e.target.value)} />
    </Field>
  );
}

/** Labelled select over string options. */
export function Pick<T extends string>({ label, value, set, options, className, searchable }: { label: string; value: T; set: (v: T) => void; options: { value: T; label: string }[]; className?: string; searchable?: boolean }) {
  return <Select label={label} value={value} onChange={(v) => set(v as T)} options={options} containerClassName={className} searchable={searchable} />;
}

/** Toggle chip. */
export function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 items-center rounded-lg border px-2.5 text-[13px] transition-colors focus-visible:shadow-focus focus-visible:outline-none",
        on ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

/** Chips for a multi-select over a fixed list. */
export function ChipSet({ label, all, value, set, mono }: { label?: ReactNode; all: { value: string; label: string }[] | string[]; value: string[]; set: (v: string[]) => void; mono?: boolean }) {
  const items = all.map((a) => (typeof a === "string" ? { value: a, label: a } : a));
  return (
    <div>
      {label && <span className="label">{label}</span>}
      <div className={cn("flex flex-wrap gap-1.5", mono && "font-mono")} dir={mono ? "ltr" : undefined}>
        {items.map((i) => (
          <Chip key={i.value} on={value.includes(i.value)} onClick={() => set(value.includes(i.value) ? value.filter((x) => x !== i.value) : [...value, i.value])}>
            {i.label}
          </Chip>
        ))}
      </div>
    </div>
  );
}

/** Row of preset buttons. */
export function Presets({ label, items, onPick }: { label: string; items: { id: string; label: string }[]; onPick: (id: string) => void }) {
  return (
    <div className="panel">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((p) => (
          <Button key={p.id} type="button" size="sm" variant="secondary" onClick={() => onPick(p.id)}>
            {p.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** Editable list of rows with add / remove / reorder. */
export function Rows<T>({
  items,
  set,
  make,
  render,
  addLabel,
  c,
  reorder,
  min = 0,
}: {
  items: T[];
  set: (v: T[]) => void;
  make: () => T;
  render: (item: T, update: (patch: Partial<T>) => void, index: number) => ReactNode;
  addLabel: string;
  c: Common;
  reorder?: boolean;
  min?: number;
}) {
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = items.slice();
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
  };
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex items-start gap-2 rounded-xl border border-border bg-surface-section p-3">
          <div className="min-w-0 flex-1">{render(it, (patch) => set(items.map((x, k) => (k === i ? { ...x, ...patch } : x))), i)}</div>
          <div className="flex shrink-0 flex-col gap-1">
            {reorder && (
              <>
                <IconButton size="sm" label={c.moveUp} onClick={() => move(i, -1)} disabled={i === 0}>
                  <ArrowUp aria-hidden="true" />
                </IconButton>
                <IconButton size="sm" label={c.moveDown} onClick={() => move(i, 1)} disabled={i === items.length - 1}>
                  <ArrowDown aria-hidden="true" />
                </IconButton>
              </>
            )}
            <IconButton size="sm" variant="danger" label={c.remove} onClick={() => set(items.filter((_, k) => k !== i))} disabled={items.length <= min}>
              <Trash2 aria-hidden="true" />
            </IconButton>
          </div>
        </div>
      ))}
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set([...items, make()])}>
        <Plus size={15} aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}

export type KV = { k: string; v: string };

/** Compact key = value editor. */
export function KVRows({ items, set, c, addLabel, keyLabel, valueLabel, keyPh, valuePh }: { items: KV[]; set: (v: KV[]) => void; c: Common; addLabel: string; keyLabel: string; valueLabel: string; keyPh?: string; valuePh?: string }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-2">
          <input aria-label={keyLabel} className="field min-w-0 flex-1 font-mono text-[13px]" dir="ltr" value={it.k} placeholder={keyPh ?? keyLabel} spellCheck={false} onChange={(e) => set(items.map((x, k) => (k === i ? { ...x, k: e.target.value } : x)))} />
          <input aria-label={valueLabel} className="field min-w-0 flex-[1.4] font-mono text-[13px]" dir="ltr" value={it.v} placeholder={valuePh ?? valueLabel} spellCheck={false} onChange={(e) => set(items.map((x, k) => (k === i ? { ...x, v: e.target.value } : x)))} />
          <IconButton size="sm" variant="danger" label={c.remove} onClick={() => set(items.filter((_, k) => k !== i))}>
            <Trash2 aria-hidden="true" />
          </IconButton>
        </div>
      ))}
      <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set([...items, { k: "", v: "" }])}>
        <Plus size={15} aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}

/** KV list to a plain object, skipping empty keys. */
export function kvObj(items: KV[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (const { k, v } of items) if (k.trim()) o[k.trim()] = v;
  return o;
}

/** Output pane plus optional notes/warnings under it. */
export function CodeOut({ value, c, label, filename, rows = 22, warnings, note }: { value: string; c: Common; label?: ReactNode; filename?: string; rows?: number; warnings?: string[]; note?: ReactNode }) {
  return (
    <>
      <Output value={value} c={c} label={label} filename={filename} rows={rows} />
      {warnings && warnings.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-semantic-warning/40 bg-surface-section p-3 text-xs text-semantic-warning">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      {note && <p className="text-xs text-text-tertiary">{note}</p>}
    </>
  );
}

/** Lines of a textarea, trimmed, non-empty. */
export function lines(s: string) {
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Comma or newline separated list. */
export function list(s: string) {
  return s
    .split(/[\n,]/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Lowercase DNS-1123 label (Kubernetes names). */
export function dnsName(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 253);
}

export function isDnsLabel(s: string) {
  return /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/.test(s) && s.length <= 63;
}
