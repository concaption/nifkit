"use client";
// Shared state between a tool and the page chrome around it (src/app/[locale]/[tool]/page.tsx):
// - keyboard shortcuts a tool registers (useShortcuts) and the help dialog lists (ToolHelp),
// - tips a person hid (useHint), remembered per tool in localStorage and restorable from the help dialog,
// - the header slot where a tool's own actions appear once the page scrolls past the title (HeaderActions),
// - opening the help dialog from anywhere (openHelp).
import { useEffect, useMemo, useSyncExternalStore } from "react";

export type Shortcut = { keys: string[]; label: string };

type Listener = () => void;
function store<T>(initial: T) {
  let value = initial;
  const subs = new Set<Listener>();
  return {
    get: () => value,
    set: (v: T) => {
      value = v;
      subs.forEach((f) => f());
    },
    sub: (f: Listener) => (subs.add(f), () => void subs.delete(f)),
  };
}

// ---- Shortcuts ---------------------------------------------------------------------------------------------------

const shortcuts = store<Shortcut[][]>([]);
const EMPTY: Shortcut[] = [];
let flat: Shortcut[] = EMPTY;
shortcuts.sub(() => (flat = shortcuts.get().flat()));

/** Register the keyboard shortcuts a tool supports, so the help dialog can list them. Labels should be translated. */
export function useShortcuts(items: Shortcut[]) {
  const key = JSON.stringify(items);
  useEffect(() => {
    const mine = JSON.parse(key) as Shortcut[];
    shortcuts.set([...shortcuts.get(), mine]);
    return () => shortcuts.set(shortcuts.get().filter((x) => x !== mine));
  }, [key]);
}

export function useShortcutList(): Shortcut[] {
  return useSyncExternalStore(shortcuts.sub, () => flat, () => EMPTY);
}

// ---- Help dialog -------------------------------------------------------------------------------------------------

export const HELP_EVENT = "nk:help";
export const openHelp = () => window.dispatchEvent(new Event(HELP_EVENT));

/** True when a key press belongs to a text field, so single-key shortcuts must not fire. */
export function typing(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  return !!el?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable=true], [role=textbox]");
}

// ---- Dismissible tips --------------------------------------------------------------------------------------------

const hints = store(0); // bumped on every change, so every useHint re-reads localStorage
const PREFIX = "nk-hint:";

function scope() {
  if (typeof location === "undefined") return "";
  // /en/rotate-pdf/ -> rotate-pdf; tips are remembered per tool, in every language.
  return location.pathname.split("/").filter(Boolean)[1] ?? "";
}
const hintKey = (id: string) => `${PREFIX}${scope()}:${id}`;

function readHidden(id: string) {
  try {
    return localStorage.getItem(hintKey(id)) === "1";
  } catch {
    return false;
  }
}

/** A tip the person can hide. Returns [hidden, hide]. Hidden tips come back from "Show hidden tips" in the help dialog. */
export function useHint(id: string): [boolean, () => void] {
  const v = useSyncExternalStore(hints.sub, hints.get, () => -1);
  // Server and first client render: shown (v = -1), so the markup matches; hidden ones drop out right after mount.
  const hidden = useMemo(() => v >= 0 && readHidden(id), [v, id]);
  const hide = () => {
    try {
      localStorage.setItem(hintKey(id), "1");
    } catch {}
    hints.set(hints.get() + 1);
  };
  return [hidden, hide];
}

/** How many tips are hidden on this tool's page. */
export function useHiddenHintCount() {
  const v = useSyncExternalStore(hints.sub, hints.get, () => -1);
  return useMemo(() => {
    if (v < 0) return 0;
    try {
      const p = `${PREFIX}${scope()}:`;
      return Object.keys(localStorage).filter((k) => k.startsWith(p)).length;
    } catch {
      return 0;
    }
  }, [v]);
}

export function restoreHints() {
  try {
    const p = `${PREFIX}${scope()}:`;
    Object.keys(localStorage)
      .filter((k) => k.startsWith(p))
      .forEach((k) => localStorage.removeItem(k));
  } catch {}
  hints.set(hints.get() + 1);
}

// ---- Header actions slot -----------------------------------------------------------------------------------------

const slot = store<HTMLElement | null>(null);
export function setHeaderSlot(el: HTMLElement | null) {
  if (slot.get() !== el) slot.set(el);
}
export function useHeaderSlot() {
  return useSyncExternalStore(slot.sub, slot.get, () => null);
}
