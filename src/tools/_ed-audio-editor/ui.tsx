"use client";
// Small building blocks of the audio editor shell: menu bar, compact faders, dialogs, VU meter, frame-time field.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmtTime, parseTime } from "../_media/audio";

/* ---------- menu bar ---------- */

export type MenuItem = { label: string; kbd?: string; onSelect: () => void; disabled?: boolean; checked?: boolean } | "sep";
export type Menu = { id: string; label: string; items: MenuItem[] };

export function MenuBar({ menus, label }: { menus: Menu[]; label: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const btns = useRef<Record<string, HTMLButtonElement | null>>({});
  const list = useRef<HTMLDivElement>(null);
  const place = useCallback((id: string) => {
    const b = btns.current[id];
    if (!b) return;
    const r = b.getBoundingClientRect();
    setPos({ x: Math.max(8, Math.min(r.left, window.innerWidth - 248)), y: r.bottom + 4 });
  }, []);
  const show = (id: string | null) => {
    setOpen(id);
    if (id) place(id);
  };
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (list.current?.contains(t) || Object.values(btns.current).some((b) => b?.contains(t))) return;
      setOpen(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        btns.current[open]?.focus();
        setOpen(null);
      }
    };
    const close = () => setOpen(null);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (open) list.current?.querySelector<HTMLElement>("[role=menuitem]:not([disabled]),[role=menuitemcheckbox]:not([disabled])")?.focus();
  }, [open]);
  const menu = menus.find((m) => m.id === open);
  const onListKey = (e: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("[role^=menuitem]:not([disabled])") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const k = menus.findIndex((m) => m.id === open);
      show(menus[(k + (e.key === "ArrowRight" ? 1 : menus.length - 1)) % menus.length].id);
    } else if (e.key === "Tab") setOpen(null);
  };
  return (
    <div role="menubar" aria-label={label} className="flex items-center gap-0.5">
      {menus.map((m) => (
        <button
          key={m.id}
          ref={(el) => {
            btns.current[m.id] = el;
          }}
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={open === m.id}
          onClick={() => show(open === m.id ? null : m.id)}
          onPointerEnter={() => open && open !== m.id && show(m.id)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              show(m.id);
            }
          }}
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1.5 text-sm text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10",
            open === m.id && "bg-surface-section text-text-primary",
          )}
        >
          {m.label}
        </button>
      ))}
      {menu && pos && (
        <div
          ref={list}
          role="menu"
          aria-label={menu.label}
          onKeyDown={onListKey}
          style={{ left: pos.x, top: pos.y }}
          className="animate-dropdown-in fixed z-[70] max-h-[70vh] w-60 overflow-y-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
        >
          {menu.items.map((it, i) =>
            it === "sep" ? (
              <div key={i} role="separator" className="my-1 h-px bg-border" />
            ) : (
              <button
                key={i}
                type="button"
                role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                aria-checked={it.checked}
                disabled={it.disabled}
                onClick={() => {
                  setOpen(null);
                  it.onSelect();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm text-text-primary hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40 touch:min-h-10"
              >
                <span className="grid w-4 shrink-0 place-items-center">{it.checked && <Check size={14} aria-hidden="true" />}</span>
                <span className="min-w-0 flex-1 truncate">{it.label}</span>
                {it.kbd && (
                  <span className="shrink-0 text-xs text-text-tertiary" dir="ltr">
                    {it.kbd}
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

/* ---------- compact fader (track headers) ---------- */

export function MiniFader({
  value,
  min,
  max,
  step,
  def,
  onChange,
  onCommit,
  label,
  text,
  center,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  def: number;
  onChange: (v: number) => void;
  onCommit: (v: number) => void;
  label: string;
  text: string;
  center?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cur = useRef(value);
  cur.current = value;
  const clamp = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const at = (x: number) => {
    const r = ref.current!.getBoundingClientRect();
    return clamp(min + ((x - r.left) / r.width) * (max - min));
  };
  const pct = ((value - min) / (max - min)) * 100;
  const zero = center ? ((0 - min) / (max - min)) * 100 : 0;
  return (
    <div className="flex min-w-0 items-center gap-1.5" dir="ltr">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        title={`${label}: ${text}`}
        className="relative h-5 min-w-0 flex-1 cursor-pointer touch-none rounded-sm focus-visible:shadow-focus focus-visible:outline-none"
        onPointerDown={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          onChange(at(e.clientX));
        }}
        onPointerMove={(e) => {
          if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) onChange(at(e.clientX));
        }}
        onPointerUp={() => onCommit(cur.current)}
        onDoubleClick={() => onCommit(def)}
        onKeyDown={(e) => {
          const d = e.key === "ArrowRight" || e.key === "ArrowUp" ? step : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -step : 0;
          if (!d && e.key !== "Home") return;
          e.preventDefault();
          e.stopPropagation();
          onCommit(e.key === "Home" ? def : clamp(value + d * (e.shiftKey ? 5 : 1)));
        }}
      >
        <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surface-elevated" />
        <span className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-brand-primary" style={{ left: `${Math.min(zero, pct)}%`, width: `${Math.abs(pct - zero)}%` }} />
        <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border border-border-hover bg-surface-card shadow-xs" style={{ left: `${pct}%` }} />
      </div>
      <span className="w-11 shrink-0 text-end text-[11px] text-text-tertiary tabular-nums">{text}</span>
    </div>
  );
}

/* ---------- dialog ---------- */

export function Dialog({ title, onClose, children, closeLabel, wide }: { title: string; onClose: () => void; children: ReactNode; closeLabel: string; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("input,button:not([data-close]),select,[tabindex]")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/30 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className={cn("max-h-[90vh] w-full overflow-y-auto rounded-2xl border border-border bg-surface-card p-5 shadow-elevated", wide ? "max-w-xl" : "max-w-md")}>
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-text-primary">{title}</h2>
          <IconButton label={closeLabel} size="sm" onClick={onClose} data-close="">
            <X />
          </IconButton>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------- time field in frames ---------- */

export function FrameInput({ label, value, rate, onCommit, min = 0, max }: { label: string; value: number; rate: number; onCommit: (frames: number) => void; min?: number; max?: number }) {
  const show = (f: number) => fmtTime(f / rate, 3);
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value, rate]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    const s = parseTime(text);
    if (isNaN(s)) return setText(show(value));
    let f = Math.round(s * rate);
    f = Math.max(min, max != null ? Math.min(max, f) : f);
    if (f !== value) onCommit(f);
    else setText(show(value));
  };
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-medium text-text-secondary">{label}</span>
      <input
        className="field h-8 w-full font-mono text-sm tabular-nums"
        dir="ltr"
        value={text}
        spellCheck={false}
        inputMode="decimal"
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          e.stopPropagation();
        }}
      />
    </label>
  );
}

/* ---------- VU meter ---------- */

export function VuMeter({ read, label }: { read: () => [number, number]; label: string }) {
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const holds = useRef([0, 0]);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const lv = read();
      lv.forEach((v, i) => {
        // dB scale from -60 to 0
        const db = v > 0 ? 20 * Math.log10(v) : -90;
        const f = Math.max(0, Math.min(1, (db + 60) / 60));
        holds.current[i] = Math.max(f, holds.current[i] * 0.94);
        const el = bars.current[i];
        if (el) {
          el.style.transform = `scaleX(${holds.current[i]})`;
          el.dataset.clip = v >= 0.999 ? "1" : "";
        }
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [read]);
  return (
    <div className="flex w-24 shrink-0 flex-col justify-center gap-1" role="img" aria-label={label} title={label} dir="ltr">
      {[0, 1].map((i) => (
        <div key={i} className="h-1.5 overflow-hidden rounded-full bg-surface-elevated">
          <span
            ref={(el) => {
              bars.current[i] = el;
            }}
            className="block h-full origin-left rounded-full bg-[linear-gradient(90deg,var(--color-semantic-success)_0%,var(--color-semantic-success)_70%,var(--color-semantic-warning)_85%,var(--color-semantic-error)_100%)] [background-size:6rem_100%] data-[clip='1']:bg-semantic-error"
            style={{ transform: "scaleX(0)" }}
          />
        </div>
      ))}
    </div>
  );
}

/** Toolbar separator. */
export const Sep = () => <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />;

/** Read theme colours from CSS variables, for canvas drawing. */
export function palette() {
  const s = getComputedStyle(document.documentElement);
  const rgb = (n: string, f: string) => s.getPropertyValue(n).trim() || f;
  const c = (n: string, f: string) => (a = 1) => `rgb(${rgb(n, f)} / ${a})`;
  return {
    brand: c("--fx-brand-primary", "234 88 12"),
    text: c("--fx-text-primary", "51 51 51"),
    muted: c("--fx-text-tertiary", "133 133 133"),
    border: c("--fx-border-hover", "204 204 204"),
    card: c("--fx-surface-card", "255 255 255"),
    section: c("--fx-surface-section", "247 247 247"),
  };
}
export type Palette = ReturnType<typeof palette>;

/** Bumps when the theme changes (class/data-theme on <html>) or the OS scheme flips. */
export function useThemeTick() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const bump = () => setN((x) => x + 1);
    const mo = new MutationObserver(bump);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", bump);
    return () => {
      mo.disconnect();
      mq.removeEventListener?.("change", bump);
    };
  }, []);
  return n;
}
