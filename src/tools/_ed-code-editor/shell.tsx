"use client";
// App-shell pieces shared by the code and subtitle editors: the frame (inline or full screen, drop target),
// a desktop-style menu bar, toolbar, status bar, dialogs, an IndexedDB recovery store and an undo history hook.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check as CheckIcon, Close, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { cn } from "@/lib/utils";

export const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** "Mod+Shift+S" -> "Ctrl+Shift+S" or "Cmd+Shift+S". */
export function keyLabel(k: string) {
  return k.replace(/Mod/g, isMac() ? "Cmd" : "Ctrl").replace(/Alt/g, isMac() ? "Option" : "Alt");
}

/** Does a keyboard event match "Mod+Shift+S" style spec? Letters compare case-insensitively. */
export function matchKey(e: KeyboardEvent | React.KeyboardEvent, spec: string) {
  const parts = spec.split("+");
  const key = parts.pop()!;
  const want = { mod: parts.includes("Mod"), shift: parts.includes("Shift"), alt: parts.includes("Alt") };
  const mod = isMac() ? e.metaKey : e.ctrlKey;
  if (mod !== want.mod || e.shiftKey !== want.shift || e.altKey !== want.alt) return false;
  if (!want.mod && (isMac() ? e.ctrlKey : e.metaKey)) return false;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  // With Alt on macOS e.key is a symbol; fall back to the physical key.
  const code = e.code.startsWith("Key") ? e.code.slice(3).toLowerCase() : e.code.startsWith("Digit") ? e.code.slice(5) : e.code === "BracketLeft" ? "[" : e.code === "BracketRight" ? "]" : e.code === "Slash" ? "/" : "";
  const target = key.length === 1 ? key.toLowerCase() : key;
  return k === target || (key.length === 1 && code === target);
}

/** True when the event comes from a place where typing should not trigger single-key shortcuts. */
export function isTyping(e: { target: EventTarget | null }) {
  const el = e.target as HTMLElement | null;
  return !!el?.closest?.("input, textarea, select, [contenteditable=true], .cm-editor");
}

// ---------------------------------------------------------------- frame

/** The editor window. Inline it is a bordered box of about min(80vh, 900px); full screen it covers the page. */
export function EditorFrame({
  full,
  setFull,
  onDropData,
  dropLabel,
  children,
  onKeyDownCapture,
}: {
  full: boolean;
  setFull: (b: boolean) => void;
  onDropData: (dt: DataTransfer) => void;
  dropLabel: string;
  children: ReactNode;
  onKeyDownCapture?: (e: React.KeyboardEvent) => void;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  useEffect(() => {
    if (!full) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[data-ed-modal]")) setFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      root.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [full, setFull]);
  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  return (
    <div
      onKeyDownCapture={onKeyDownCapture}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1);
        if (!depth.current) setOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        onDropData(e.dataTransfer);
      }}
      className={cn(
        "relative flex min-w-0 flex-col overflow-hidden bg-surface-card text-text-primary",
        full ? "fixed inset-0 z-50 bg-surface-page" : "h-[min(80vh,900px)] min-h-[560px] rounded-2xl border border-border shadow-xs",
      )}
    >
      {children}
      {over && (
        <div className="pointer-events-none absolute inset-2 z-40 grid place-items-center rounded-xl border-2 border-dashed border-brand-primary bg-brand-primary-light/70">
          <span className="flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Upload size={18} aria-hidden="true" />
            {dropLabel}
          </span>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- menu bar

export type MenuItem =
  | { sep: true }
  | { sep?: false; label: string; shortcut?: string; onSelect: () => void; disabled?: boolean; checked?: boolean };
export type Menu = { label: string; items: MenuItem[] };

export function MenuBar({ menus, label, children }: { menus: Menu[]; label: string; children?: ReactNode }) {
  const [open, setOpen] = useState<number | null>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number }>({ top: 0 });

  useLayoutEffect(() => {
    if (open === null) return;
    const b = btns.current[open];
    if (!b) return;
    const r = b.getBoundingClientRect();
    const rtl = getComputedStyle(b).direction === "rtl";
    const w = 240;
    if (rtl) setPos({ top: r.bottom + 2, right: Math.max(4, window.innerWidth - r.right) });
    else setPos({ top: r.bottom + 2, left: Math.max(4, Math.min(r.left, window.innerWidth - w - 4)) });
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("[role^=menuitem]:not([disabled])")?.focus());
  }, [open]);

  useEffect(() => {
    if (open === null) return;
    const close = (e: PointerEvent) => {
      const el = e.target as Node;
      if (panel.current?.contains(el) || btns.current.some((b) => b?.contains(el))) return;
      setOpen(null);
    };
    const onScroll = () => setOpen(null);
    document.addEventListener("pointerdown", close, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", close, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [open]);

  const move = (dir: number) => {
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([disabled])") ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + dir + items.length) % items.length]?.focus();
  };
  const switchMenu = (dir: number) => setOpen((o) => (o === null ? o : (o + dir + menus.length) % menus.length));

  return (
    <div role="menubar" aria-label={label} className="flex h-10 min-w-0 shrink-0 items-center gap-0.5 border-b border-border px-1.5">
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
        {menus.map((m, i) => (
          <button
            key={m.label}
            ref={(el) => {
              btns.current[i] = el;
            }}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            onClick={() => setOpen((o) => (o === i ? null : i))}
            onPointerEnter={() => open !== null && open !== i && setOpen(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(i);
              } else if (e.key === "ArrowRight") btns.current[(i + 1) % menus.length]?.focus();
              else if (e.key === "ArrowLeft") btns.current[(i - 1 + menus.length) % menus.length]?.focus();
            }}
            className={cn(
              "shrink-0 rounded-lg px-2.5 py-1 text-[13px] font-medium text-text-primary transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10",
              open === i && "bg-surface-section",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      {children && <div className="ms-auto flex shrink-0 items-center gap-1">{children}</div>}
      {open !== null && (
        <div
          ref={panel}
          role="menu"
          aria-label={menus[open].label}
          style={{ position: "fixed", top: pos.top, left: pos.left, right: pos.right }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") (e.preventDefault(), move(1));
            else if (e.key === "ArrowUp") (e.preventDefault(), move(-1));
            else if (e.key === "ArrowRight") (e.preventDefault(), switchMenu(1));
            else if (e.key === "ArrowLeft") (e.preventDefault(), switchMenu(-1));
            else if (e.key === "Escape" || e.key === "Tab") {
              e.preventDefault();
              const i = open;
              setOpen(null);
              btns.current[i]?.focus();
            }
          }}
          className="animate-dropdown-in z-[60] max-h-[70vh] w-60 overflow-y-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
        >
          {menus[open].items.map((it, k) =>
            it.sep ? (
              <div key={k} role="separator" className="my-1 h-px bg-border" />
            ) : (
              <button
                key={k}
                type="button"
                role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                aria-checked={it.checked}
                disabled={it.disabled}
                onClick={() => {
                  setOpen(null);
                  it.onSelect();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] text-text-primary outline-none hover:bg-surface-section focus-visible:bg-surface-section disabled:opacity-40 touch:min-h-10"
              >
                <span className="grid w-4 shrink-0 place-items-center text-brand-primary">{it.checked && <CheckIcon size={14} aria-hidden="true" />}</span>
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                {it.shortcut && (
                  <span className="shrink-0 text-[11px] text-text-tertiary" dir="ltr">
                    {keyLabel(it.shortcut)}
                  </span>
                )}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- toolbar + status bar

export function Toolbar({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="toolbar" aria-label={label} className="flex h-11 min-w-0 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border px-1.5 [scrollbar-width:thin]">
      {children}
    </div>
  );
}

export function ToolSep() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

export function StatusBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-8 min-w-0 shrink-0 items-center gap-3 overflow-x-auto whitespace-nowrap border-t border-border bg-surface-section px-3 text-xs text-text-secondary [scrollbar-width:none]">
      {children}
    </div>
  );
}

/** A small button that lives in the status bar (language, line endings...). */
export function StatusButton({ children, onClick, title }: { children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button type="button" title={title} onClick={onClick} className="shrink-0 rounded px-1.5 py-0.5 hover:bg-surface-elevated hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- dialog

export function Dialog({
  open,
  title,
  onClose,
  children,
  footer,
  closeLabel,
  wide,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  closeLabel: string;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("input, textarea, button[data-primary], select, button")?.focus());
    return () => prev?.focus?.();
  }, [open]);
  if (!open) return null;
  return (
    <div
      data-ed-modal=""
      className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className={cn("flex max-h-[90vh] w-full flex-col rounded-2xl border border-border bg-surface-card shadow-elevated", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-[15px] font-semibold text-text-primary">{title}</h2>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="grid h-8 w-8 place-items-center rounded-lg text-text-tertiary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
            <Close size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function ShortcutsDialog({ open, onClose, title, closeLabel, list }: { open: boolean; onClose: () => void; title: string; closeLabel: string; list: { keys: string; label: string }[] }) {
  return (
    <Dialog open={open} onClose={onClose} title={title} closeLabel={closeLabel} wide>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {list.map((s) => (
          <div key={s.label + s.keys} className="flex items-center justify-between gap-3 border-b border-border/60 py-1.5 text-sm">
            <dt className="text-text-secondary">{s.label}</dt>
            <dd className="flex shrink-0 flex-wrap gap-1" dir="ltr">
              {keyLabel(s.keys)
                .split(" / ")
                .map((k, i) => (
                  <Kbd key={i}>{k}</Kbd>
                ))}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}

/** Restore banner shown when a recovery copy exists. */
export function RecoveryBanner({ text, restore, discard, onRestore, onDiscard }: { text: string; restore: string; discard: string; onRestore: () => void; onDiscard: () => void }) {
  return (
    <div role="status" className="flex flex-wrap items-center gap-2 border-b border-border bg-brand-primary-light/50 px-3 py-2 text-[13px] text-text-primary">
      <span className="min-w-0 flex-1">{text}</span>
      <Button size="sm" variant="primary" onClick={onRestore}>
        {restore}
      </Button>
      <Button size="sm" variant="ghost" onClick={onDiscard}>
        {discard}
      </Button>
    </div>
  );
}

/** A one-line dismissible notice under the toolbar. */
export function Notice({ text, onClose, closeLabel, tone = "info" }: { text: string; onClose: () => void; closeLabel: string; tone?: "info" | "error" }) {
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("flex items-center gap-2 border-b border-border px-3 py-1.5 text-[13px]", tone === "error" ? "bg-semantic-error/10 text-semantic-error" : "bg-surface-section text-text-secondary")}>
      <span className="min-w-0 flex-1">{text}</span>
      <button type="button" aria-label={closeLabel} onClick={onClose} className="grid h-6 w-6 place-items-center rounded hover:bg-surface-elevated">
        <Close size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- side drawers

/** A side panel: docked on wide screens, an overlay drawer on narrow ones. */
export function SidePanel({ side, open, children, label, width = "w-64", onClose }: { side: "start" | "end"; open: boolean; children: ReactNode; label: string; width?: string; onClose: () => void }) {
  if (!open) return null;
  return (
    <>
      <div className="absolute inset-0 z-20 bg-black/20 lg:hidden" onClick={onClose} aria-hidden="true" />
      <aside
        aria-label={label}
        className={cn(
          "absolute inset-y-0 z-30 flex min-h-0 max-w-[85%] flex-col overflow-hidden bg-surface-card shadow-elevated lg:static lg:z-auto lg:max-w-none lg:shrink-0 lg:shadow-none",
          width,
          side === "start" ? "start-0 border-e border-border" : "end-0 border-s border-border",
        )}
      >
        {children}
      </aside>
    </>
  );
}

export function PanelTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-h-10 shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-1.5">
      <h3 className="truncate text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{children}</h3>
      {actions && <div className="flex items-center gap-0.5">{actions}</div>}
    </div>
  );
}

/** Narrow screens start with side panels closed. */
export function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = matchMedia("(min-width: 1024px)");
    setWide(mq.matches);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return wide;
}

/** Follows the site theme (the `dark` class on <html>). */
export function useDarkTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

// ---------------------------------------------------------------- recovery store (IndexedDB)

const DB = "toolkit-editors";
const STORE = "recovery";
function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((res, rej) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  } finally {
    db.close();
  }
}
export type Recovery<T> = { savedAt: number; data: T };
export async function loadRecovery<T>(key: string): Promise<Recovery<T> | null> {
  try {
    return ((await tx("readonly", (s) => s.get(key))) as Recovery<T> | undefined) ?? null;
  } catch {
    return null;
  }
}
export async function saveRecovery<T>(key: string, data: T): Promise<boolean> {
  try {
    await tx("readwrite", (s) => s.put({ savedAt: Date.now(), data }, key));
    return true;
  } catch {
    return false;
  }
}
export async function clearRecovery(key: string) {
  try {
    await tx("readwrite", (s) => s.delete(key));
  } catch {}
}

/**
 * Offer the last session once on open, then autosave `get()` 1.5 s after each `touch()`.
 * Saving is paused until the user has answered the restore offer, so it is never overwritten by accident.
 */
export function useRecovery<T>(key: string, get: () => T | null) {
  const [offer, setOffer] = useState<Recovery<T> | null>(null);
  const [status, setStatus] = useState<"idle" | "saved" | "off">("idle");
  const ready = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const getRef = useRef(get);
  getRef.current = get;
  useEffect(() => {
    let live = true;
    loadRecovery<T>(key).then((r) => {
      if (!live) return;
      if (r) setOffer(r);
      else ready.current = true;
    });
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [key]);
  const flush = useCallback(async () => {
    const data = getRef.current();
    if (data === null) {
      await clearRecovery(key);
      setStatus("idle");
      return;
    }
    setStatus((await saveRecovery(key, data)) ? "saved" : "off");
  }, [key]);
  const touch = useCallback(() => {
    if (!ready.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 1500);
  }, [flush]);
  const answer = useCallback(
    (restore: boolean) => {
      const o = offer;
      setOffer(null);
      ready.current = true;
      if (!restore) void clearRecovery(key);
      return restore ? (o?.data ?? null) : null;
    },
    [offer, key],
  );
  return { offer, answer, touch, status, setStatus };
}

// ---------------------------------------------------------------- undo history

/**
 * Undo/redo over immutable values. `apply` records a step (steps with the same `merge` key within 1 s join),
 * `preview` changes the value without a step (drags), `commit` turns the previews since the last step into one.
 */
export function useHistory<T>(initial: T, limit = 300) {
  const [, force] = useState(0);
  const s = useRef({ present: initial, past: [] as T[], future: [] as T[], base: null as T | null, mergeKey: "", mergeAt: 0 });
  const rerender = () => force((n) => n + 1);
  const api = useRef({
    get value() {
      return s.current.present;
    },
    apply(next: T, merge?: string) {
      const h = s.current;
      if (next === h.present) return;
      const now = Date.now();
      const joining = merge && merge === h.mergeKey && now - h.mergeAt < 1000;
      if (!joining) {
        h.past.push(h.base ?? h.present);
        if (h.past.length > limit) h.past.shift();
      }
      h.base = null;
      h.future = [];
      h.present = next;
      h.mergeKey = merge ?? "";
      h.mergeAt = now;
      rerender();
    },
    preview(next: T) {
      const h = s.current;
      if (h.base === null) h.base = h.present;
      h.present = next;
      rerender();
    },
    commit() {
      const h = s.current;
      if (h.base === null) return;
      if (h.base !== h.present) {
        h.past.push(h.base);
        if (h.past.length > limit) h.past.shift();
        h.future = [];
      }
      h.base = null;
      h.mergeKey = "";
      rerender();
    },
    undo() {
      const h = s.current;
      api.current.commit();
      const prev = h.past.pop();
      if (prev === undefined) return;
      h.future.push(h.present);
      h.present = prev;
      h.mergeKey = "";
      rerender();
    },
    redo() {
      const h = s.current;
      const next = h.future.pop();
      if (next === undefined) return;
      h.past.push(h.present);
      h.present = next;
      h.mergeKey = "";
      rerender();
    },
    reset(v: T) {
      s.current = { present: v, past: [], future: [], base: null, mergeKey: "", mergeAt: 0 };
      rerender();
    },
    get canUndo() {
      return s.current.past.length > 0 || s.current.base !== null;
    },
    get canRedo() {
      return s.current.future.length > 0;
    },
  });
  return api.current;
}

/** Read files out of a drop, walking dropped folders. Paths are folder paths relative to what was dropped ("" at the top). */
export async function filesFromDrop(dt: DataTransfer, skipDir: (name: string) => boolean = () => false): Promise<{ file: File; path: string }[]> {
  const entries = Array.from(dt.items ?? [])
    .map((it) => (it.kind === "file" ? (it as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() : null))
    .filter((e): e is FileSystemEntry => !!e);
  if (!entries.length || !entries.some((e) => e.isDirectory)) return Array.from(dt.files).map((file) => ({ file, path: "" }));
  const out: { file: File; path: string }[] = [];
  const walk = async (e: FileSystemEntry, dir: string): Promise<void> => {
    if (out.length > 5000) return;
    if (e.isFile) {
      const file = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej));
      out.push({ file, path: dir });
    } else if (e.isDirectory) {
      if (skipDir(e.name)) return;
      const reader = (e as FileSystemDirectoryEntry).createReader();
      const sub = dir ? `${dir}/${e.name}` : e.name;
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const b of batch) await walk(b, sub);
      }
    }
  };
  for (const e of entries) await walk(e, "");
  return out;
}
