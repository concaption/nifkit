"use client";
// Shared chrome for the tk-productivity tools: a switcher for several lists/boards/maps (new, rename, delete)
// and a footer with the "saved in this browser" note, exports and import.
import { useRef, useState, type ReactNode } from "react";
import { Check, Edit, Plus, Redo, Trash2, Undo, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { fmt, type Common } from "../kit";
import type { Named, SaveStatus } from "./store";

type T = Record<string, string>;

export function BoardBar({
  t,
  items,
  current,
  onSelect,
  onNew,
  onRename,
  onDelete,
  undo,
  redo,
  canUndo,
  canRedo,
  children,
}: {
  t: T;
  items: Named[];
  current: string;
  onSelect: (id: string) => void;
  onNew: () => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  undo?: () => void;
  redo?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  children?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState(false);
  const cur = items.find((b) => b.id === current);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {editing ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-2 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            onRename(name.trim() || cur?.name || t.untitled);
            setEditing(false);
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} aria-label={t.rename} autoFocus dir="auto" maxLength={80} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />
          <IconButton label={t.save} type="submit" variant="secondary">
            <Check size={16} />
          </IconButton>
        </form>
      ) : (
        <Select
          aria-label={t.collection}
          size="sm"
          value={current}
          onChange={onSelect}
          options={items.map((b) => ({ value: b.id, label: b.name || t.untitled }))}
          className="w-full"
          containerClassName="min-w-40 flex-1 sm:max-w-xs"
        />
      )}
      {!editing && (
        <>
          <IconButton
            label={t.rename}
            variant="ghost"
            onClick={() => {
              setName(cur?.name ?? "");
              setEditing(true);
            }}
          >
            <Edit size={16} />
          </IconButton>
          {confirm ? (
            <span className="flex items-center gap-1.5 text-[13px] text-text-secondary">
              {fmt(t.deleteConfirm, { name: cur?.name || t.untitled })}
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  onDelete();
                  setConfirm(false);
                }}
              >
                {t.delete}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                {t.cancel}
              </Button>
            </span>
          ) : (
            <IconButton label={t.delete} variant="ghost" onClick={() => setConfirm(true)}>
              <Trash2 size={16} />
            </IconButton>
          )}
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={onNew}>
            <Plus size={15} aria-hidden="true" />
            {t.newCollection}
          </Button>
        </>
      )}
      <div className="ms-auto flex items-center gap-1">
        {children}
        {undo && (
          <IconButton label={t.undo} variant="ghost" onClick={undo} disabled={!canUndo}>
            <Undo size={16} />
          </IconButton>
        )}
        {redo && (
          <IconButton label={t.redo} variant="ghost" onClick={redo} disabled={!canRedo}>
            <Redo size={16} />
          </IconButton>
        )}
      </div>
    </div>
  );
}

export type ExportAction = { label: string; run: () => void | Promise<void> };

/** Footer: saved-in-this-browser note, export buttons and an import button. */
export function DataBar({
  t,
  c,
  status,
  exports,
  onImport,
  accept = ".json,application/json",
}: {
  t: T;
  c: Common;
  status: SaveStatus;
  exports: ExportAction[];
  onImport?: (text: string, file: File) => string | null | void;
  accept?: string;
}) {
  const inp = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(-1);
  return (
    <div className="space-y-2 rounded-xl border border-border bg-surface-section px-3 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-1 text-[13px] font-medium text-text-secondary">{t.exportLabel}</span>
        {exports.map((x, i) => (
          <Button
            key={x.label}
            size="sm"
            variant="secondary"
            isLoading={busy === i}
            onClick={async () => {
              setBusy(i);
              try {
                await x.run();
              } catch {
                setMsg({ ok: false, text: c.error || "Error" });
              } finally {
                setBusy(-1);
              }
            }}
          >
            {x.label}
          </Button>
        ))}
        {onImport && (
          <>
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => inp.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.importLabel}
            </Button>
            <input
              ref={inp}
              type="file"
              accept={accept}
              className="hidden"
              aria-label={t.importLabel}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  const err = onImport(await f.text(), f);
                  setMsg(err ? { ok: false, text: err } : { ok: true, text: fmt(t.importOk, { name: f.name }) });
                } catch {
                  setMsg({ ok: false, text: t.importBad });
                }
              }}
            />
          </>
        )}
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-[12.5px] leading-5 text-text-tertiary" aria-live="polite">
        <span className={cn("inline-block h-1.5 w-1.5 rounded-full", status === "off" ? "bg-semantic-warning" : "bg-semantic-success")} aria-hidden="true" />
        <span>{status === "off" ? t.statusOff : status === "saving" ? t.statusSaving : t.savedLocal}</span>
        {msg && <span className={msg.ok ? "text-semantic-success" : "text-semantic-error"}>{msg.text}</span>}
      </p>
    </div>
  );
}

/** Small "press this key" hint row. */
export function KeyHints({ items, className }: { items: [string, string][]; className?: string }) {
  return (
    <p className={cn("flex flex-wrap gap-x-3 gap-y-1 text-[12px] text-text-tertiary", className)}>
      {items.map(([k, v]) => (
        <span key={k} className="inline-flex items-center gap-1">
          <kbd dir="ltr" className="rounded border border-border bg-surface-card px-1 font-mono text-[11px] text-text-secondary">
            {k}
          </kbd>
          {v}
        </span>
      ))}
    </p>
  );
}
