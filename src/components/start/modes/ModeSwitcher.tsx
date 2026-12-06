"use client";
// Compact mode menu at the top of the Start page. Keyboard: Enter/Space/ArrowDown opens, arrows move,
// Enter picks, Escape closes; Alt+Shift+M opens it from anywhere on the page.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { BookOpen, Check, ChevronDown, LayoutDashboard, LayoutGrid, Moon, Plus, Settings2, SlidersHorizontal, Sparkles, Square, Target, User } from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import { setActive, type Mode, type ModesState } from "@/lib/focus/modes";
import { cn } from "@/lib/utils";
import { GHOST_BTN, type Ui } from "../widgets/common";

export const MODE_ICON: Record<string, IconComponent> = { minimal: Square, focus: Target, study: BookOpen, relax: Sparkles, night: Moon, dashboard: LayoutDashboard };
export const modeIcon = (m: Mode) => (m.builtin ? MODE_ICON[m.builtin] : User);
export const modeName = (m: Mode, ui: Ui) => m.name || (m.builtin ? ui[`startMode_${m.builtin}`] : m.id === "mine" ? ui.startModeMine : "") || m.id;

export default function ModeSwitcher({ ui, state, onCustomize, onManage, onEditLayout, onAddWidget, onBrowse }: { ui: Ui; state: ModesState; onCustomize: () => void; onManage: () => void; onEditLayout: () => void; onAddWidget: () => void; onBrowse: () => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const active = state.modes.find((m) => m.id === state.active) ?? state.modes[0];
  const Icon = modeIcon(active);
  // Items: every mode, then the five actions (browse designs, add widget, edit layout, customize, manage modes).
  const count = state.modes.length + 5;

  useEffect(() => {
    if (!open) return;
    setHi(Math.max(0, state.modes.findIndex((m) => m.id === state.active)));
    const away = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>(`[data-i="${hi}"]`)?.focus();
  }, [open, hi]);
  useEffect(() => {
    const k = (e: globalThis.KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.code === "KeyM") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  };
  const choose = (i: number) => {
    const n = state.modes.length;
    if (i < n) setActive(state.modes[i].id);
    else if (i === n) onBrowse();
    else if (i === n + 1) onAddWidget();
    else if (i === n + 2) onEditLayout();
    else if (i === n + 3) onCustomize();
    else onManage();
    close(i < state.modes.length);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") (e.preventDefault(), setHi((h) => (h + 1) % count));
    else if (e.key === "ArrowUp") (e.preventDefault(), setHi((h) => (h - 1 + count) % count));
    else if (e.key === "Home") (e.preventDefault(), setHi(0));
    else if (e.key === "End") (e.preventDefault(), setHi(count - 1));
    else if (e.key === "Escape") (e.preventDefault(), close());
    else if (e.key === "Tab") setOpen(false);
  };
  const item = "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-[13.5px] text-text-primary outline-none hover:bg-surface-section focus:bg-surface-section";

  return (
    <div className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${ui.startMode}: ${modeName(active, ui)}`}
        title={`${ui.startModeSwitch} (Alt+Shift+M)`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) (e.preventDefault(), setOpen(true));
        }}
        className={GHOST_BTN}
      >
        <Icon size={15} aria-hidden="true" />
        <span className="max-w-[9rem] truncate">{modeName(active, ui)}</span>
        <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div ref={menu} role="menu" aria-label={ui.startModes} onKeyDown={onKey} className="animate-pop-in absolute start-0 top-full z-40 mt-2 max-h-[min(36rem,calc(100dvh-5rem))] w-64 overflow-y-auto rounded-2xl border border-border bg-surface-card p-1.5 shadow-2xl">
          <p className="px-2.5 pb-1 pt-1.5 text-[11.5px] font-semibold uppercase tracking-wider text-text-tertiary">{ui.startModes}</p>
          {state.modes.map((m, i) => {
            const I = modeIcon(m);
            const on = m.id === state.active;
            return (
              <button key={m.id} type="button" role="menuitemradio" aria-checked={on} data-i={i} tabIndex={hi === i ? 0 : -1} onClick={() => choose(i)} onMouseMove={() => setHi(i)} className={item}>
                <I size={16} aria-hidden="true" className={on ? "text-brand-primary" : "text-text-tertiary"} />
                <span className="min-w-0 flex-1 truncate" dir="auto">
                  {modeName(m, ui)}
                </span>
                {on && <Check size={15} aria-hidden="true" className="text-brand-primary" />}
              </button>
            );
          })}
          <div className="my-1 h-px bg-border" role="separator" />
          {([
            [Sparkles, ui.startDesigns],
            [Plus, ui.startAddWidget],
            [LayoutGrid, ui.startEditLayout],
            [SlidersHorizontal, ui.startModeCustomize],
            [Settings2, ui.startModeManage],
          ] as const).map(([I, label], k) => {
            const i = state.modes.length + k;
            return (
              <button key={i} type="button" role="menuitem" data-i={i} tabIndex={hi === i ? 0 : -1} onClick={() => choose(i)} onMouseMove={() => setHi(i)} className={item}>
                <I size={16} aria-hidden="true" className="text-text-tertiary" />
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

