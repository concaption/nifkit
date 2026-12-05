"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { Eye, EyeOff, FilePlus, FolderOpen, Sparkles, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import type { Common } from "../kit";
import { entriesFromDrop, entriesFromInput, type Entry } from "./entries";

/**
 * Drop zone that accepts files and whole folders (drag and drop or picker).
 * `folderLabel` shows a "choose folder" button; leave it out for file-only tools.
 */
export function FolderDrop({
  c,
  onEntries,
  filesLabel,
  folderLabel,
  title,
  hint,
  accept,
  multiple = true,
  compact,
  onBusy,
  sample,
}: {
  c: Common;
  onEntries: (e: Entry[]) => void;
  filesLabel: string;
  folderLabel?: string;
  title?: string;
  hint?: string;
  accept?: string;
  multiple?: boolean;
  compact?: boolean;
  onBusy?: (b: boolean) => void;
  /** Optional "Try sample files" button: label plus a loader that returns entries. Hidden in compact mode. */
  sample?: { label: string; load: () => Promise<Entry[]> };
}) {
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const dirProps = { webkitdirectory: "", directory: "" } as Record<string, string>;
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={title ?? (multiple ? c.dropFiles : c.dropFile)}
      onClick={() => files.current?.click()}
      onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), files.current?.click())}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onBusy?.(true);
        entriesFromDrop(e.dataTransfer)
          .then((list) => list.length && onEntries(multiple ? list : list.slice(0, 1)))
          .finally(() => onBusy?.(false));
      }}
      className={cn(
        "group flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-center transition-[background-color,border-color,box-shadow] duration-150 focus-visible:shadow-focus focus-visible:outline-none",
        compact ? "px-4 py-5" : "px-6 py-10 sm:py-12",
        over ? "border-brand-primary bg-brand-primary-light/60" : "border-border bg-surface-card hover:border-brand-primary/50 hover:bg-brand-primary-light/25",
      )}
    >
      <span className={cn("grid place-items-center rounded-2xl bg-brand-primary-light text-brand-primary transition-transform duration-200 group-hover:-translate-y-0.5", compact ? "h-9 w-9" : "h-12 w-12")}>
        <Upload size={compact ? 18 : 22} aria-hidden="true" />
      </span>
      <span className={cn("font-semibold text-text-primary", compact ? "text-sm" : "text-[15px]")}>{title ?? (multiple ? c.dropFiles : c.dropFile)}</span>
      {hint && !compact && <span className="max-w-md text-xs text-text-tertiary">{hint}</span>}
      <div className="mt-1 flex flex-wrap justify-center gap-2" onClick={stop}>
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => files.current?.click()}>
          <FilePlus size={15} aria-hidden="true" />
          {filesLabel}
        </Button>
        {folderLabel && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => folder.current?.click()}>
            <FolderOpen size={15} aria-hidden="true" />
            {folderLabel}
          </Button>
        )}
      </div>
      {sample && !compact && (
        <button
          type="button"
          disabled={loading}
          onClick={async (e) => {
            e.stopPropagation();
            setLoading(true);
            onBusy?.(true);
            try {
              const list = await sample.load();
              if (list.length) onEntries(multiple ? list : list.slice(0, 1));
            } finally {
              setLoading(false);
              onBusy?.(false);
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-brand-primary transition-colors hover:bg-brand-primary-light focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-60 touch:min-h-11"
        >
          <Sparkles size={14} aria-hidden="true" />
          {sample.label}
        </button>
      )}
      <input
        ref={files}
        type="file"
        hidden
        onClick={stop}
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const list = entriesFromInput(e.target.files);
          if (list.length) onEntries(list);
          e.target.value = "";
        }}
      />
      {folderLabel && (
        <input
          ref={folder}
          type="file"
          hidden
          onClick={stop}
          {...dirProps}
          onChange={(e) => {
            const list = entriesFromInput(e.target.files);
            if (list.length) onEntries(list);
            e.target.value = "";
          }}
        />
      )}
    </div>
  );
}

export function Progress({ value, label }: { value: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="space-y-1">
      <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} aria-label={label}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-150" style={{ width: `${pct}%` }} />
      </div>
      {label && <p className="text-xs text-text-tertiary tabular-nums">{label}</p>}
    </div>
  );
}

/** Horizontal share bar used in size breakdowns. */
export function Bar({ pct }: { pct: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
      <div className="h-full rounded-full bg-brand-primary" style={{ width: `${Math.max(pct > 0 ? 1 : 0, Math.min(100, pct))}%` }} />
    </div>
  );
}

/** Simple bordered table wrapper that scrolls sideways on phones. */
export function TableBox({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("overflow-auto rounded-2xl border border-border bg-surface-card shadow-xs", className)}>{children}</div>;
}

export const th = "px-3 py-2 text-start text-xs font-medium text-text-tertiary whitespace-nowrap";
export const td = "px-3 py-2 text-sm text-text-primary";

export function fmtDate(d: Date | number | null | undefined) {
  if (d == null) return "";
  const x = typeof d === "number" ? new Date(d) : d;
  if (isNaN(x.getTime())) return "";
  return x.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Classic hex dump lines: offset | 16 hex bytes | ASCII. */
export function hexLines(b: Uint8Array, base = 0, width = 16) {
  const lines: { off: string; hex: string[]; ascii: string }[] = [];
  for (let i = 0; i < b.length; i += width) {
    const row = b.subarray(i, i + width);
    lines.push({
      off: (base + i).toString(16).padStart(8, "0"),
      hex: Array.from(row, (x) => x.toString(16).padStart(2, "0")),
      ascii: Array.from(row, (x) => (x >= 32 && x < 127 ? String.fromCharCode(x) : ".")).join(""),
    });
  }
  return lines;
}

/** Password input with a show/hide toggle. */
export function PasswordField({ label, value, onChange, show, hide, autoComplete = "new-password", onEnter, error }: { label: string; value: string; onChange: (v: string) => void; show: string; hide: string; autoComplete?: string; onEnter?: () => void; error?: boolean }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className={cn("field min-w-0 flex-1", error && "border-semantic-error")}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onEnter?.()}
          autoComplete={autoComplete}
          spellCheck={false}
          dir="ltr"
        />
        <IconButton label={visible ? hide : show} variant="secondary" onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
        </IconButton>
      </div>
    </div>
  );
}

/** "Try sample files" button for tools that use the kit FileDrop. */
export function SampleButton({ label, onClick }: { label: string; onClick: () => void | Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className="gap-1.5"
      isLoading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await onClick();
        } finally {
          setBusy(false);
        }
      }}
    >
      <Sparkles size={15} aria-hidden="true" />
      {label}
    </Button>
  );
}

/** Compact facts row: same props as the kit Stat/Stats, but sized for a handful of numbers, not hero cards. */
export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-tertiary">{label}</dt>
      <dd className="text-lg font-semibold leading-tight text-text-primary tabular-nums [overflow-wrap:anywhere]">{value}</dd>
      {hint && <dd className="truncate text-xs text-text-secondary">{hint}</dd>}
    </div>
  );
}

export function Stats({ children }: { children: ReactNode }) {
  return (
    <dl aria-live="polite" className="panel grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
      {children}
    </dl>
  );
}
