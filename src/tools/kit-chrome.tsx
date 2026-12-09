"use client";
// Tool-side hooks into the page chrome (lib/tool-chrome.ts):
// - HeaderActions: a compact copy of a tool's key actions (undo, reset, download...) shown in the site header once the
//   page scrolls past the tool's title. Keep the inline controls too; this is a shortcut, not the only place.
// - useShortcuts: list the tool's keyboard shortcuts in the help dialog ("?").
// - Hint: a tip the person can hide (remembered per tool).
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { useHeaderSlot } from "@/lib/tool-chrome";

export { useShortcuts, openHelp, type Shortcut } from "@/lib/tool-chrome";
export { default as Hint } from "@/components/Hint";

export function HeaderActions({ children }: { children: ReactNode }) {
  const el = useHeaderSlot();
  return el ? createPortal(children, el) : null;
}

/** A small icon button for HeaderActions, sized like the header bar's own buttons. */
export function HeaderButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-secondary transition-[color,background-color,transform] duration-150 hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90 disabled:pointer-events-none disabled:opacity-35 touch:h-10 touch:w-10 [&_svg]:h-4 [&_svg]:w-4"
    >
      {children}
    </button>
  );
}
