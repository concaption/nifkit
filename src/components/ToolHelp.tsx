"use client";
// Help for a tool page: one dialog with the tool's "How to use" steps, its keyboard shortcuts (registered by the tool
// with useShortcuts, plus the site's own) and a way to bring back tips the person hid. Opened by the help icon in the
// title row, the header bar, the zen bar, or the "?" key. Mounted once per tool page.
import { useEffect, useState } from "react";
import { Help, Keyboard, ListOrdered, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import Modal from "./Modal";
import { HELP_EVENT, openHelp, restoreHints, typing, useHiddenHintCount, useShortcutList, type Shortcut } from "@/lib/tool-chrome";
import { cn } from "@/lib/utils";

export type HelpUi = {
  help: string;
  helpTip: string;
  shortcuts: string;
  kbSearch: string;
  kbHelp: string;
  kbZenExit: string;
  showTips: string;
  close: string;
};

export function HelpButton({ ui, className, size = "md" }: { ui: Pick<HelpUi, "helpTip">; className?: string; size?: "sm" | "md" }) {
  return (
    <button
      type="button"
      onClick={openHelp}
      aria-label={ui.helpTip}
      title={`${ui.helpTip} (?)`}
      aria-haspopup="dialog"
      className={cn(
        "grid shrink-0 place-items-center rounded-lg text-text-muted transition-[color,background-color,border-color,transform] duration-150 hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90",
        size === "md" ? "h-10 w-10 border border-border bg-surface-card shadow-xs hover:border-border-hover" : "h-8 w-8 hover:bg-surface-section touch:h-10 touch:w-10",
        className,
      )}
    >
      <Help size={size === "md" ? 18 : 16} aria-hidden="true" />
    </button>
  );
}

const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1" dir="ltr">
      {keys.map((k, i) => (
        <Kbd key={i}>{k === "Mod" ? (isMac() ? "⌘" : "Ctrl") : k}</Kbd>
      ))}
    </span>
  );
}

export function HelpDialog({ title, steps, ui, zen }: { title: string; steps: string[]; ui: HelpUi; zen: boolean }) {
  const [open, setOpen] = useState(false);
  const tool = useShortcutList();
  const hidden = useHiddenHintCount();
  useEffect(() => {
    const show = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && !typing(e) && !document.querySelector("[role=dialog]")) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener(HELP_EVENT, show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(HELP_EVENT, show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  const site: Shortcut[] = [
    { keys: ["?"], label: ui.kbHelp },
    { keys: ["Mod", "K"], label: ui.kbSearch },
    ...(zen ? [{ keys: ["Esc"], label: ui.kbZenExit }] : []),
  ];
  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title={ui.help}
      closeLabel={ui.close}
      wide
      footer={
        hidden > 0 ? (
          <Button variant="ghost" size="sm" className="me-auto gap-1.5" onClick={restoreHints}>
            <RotateCcw size={15} aria-hidden="true" />
            {ui.showTips} ({hidden})
          </Button>
        ) : undefined
      }
    >
      <section aria-labelledby="help-howto" className="space-y-3">
        <h3 id="help-howto" className="flex items-center gap-2 text-[13px] font-semibold text-text-primary">
          <ListOrdered size={16} aria-hidden="true" className="text-text-tertiary" />
          {title}
        </h3>
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3">
              <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-primary-light text-[12px] font-semibold tabular-nums text-brand-primary">
                {i + 1}
              </span>
              <p className="min-w-0 pt-0.5 text-[14px] leading-6 text-text-secondary">{s}</p>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="help-keys" className="mt-5 space-y-2 border-t border-border pt-4">
        <h3 id="help-keys" className="flex items-center gap-2 text-[13px] font-semibold text-text-primary">
          <Keyboard size={16} aria-hidden="true" className="text-text-tertiary" />
          {ui.shortcuts}
        </h3>
        <ul className="divide-y divide-border">
          {[...tool, ...site].map((s, i) => (
            <li key={i} className="flex items-center justify-between gap-4 py-1.5 text-[13px] text-text-secondary">
              <span className="min-w-0">{s.label}</span>
              <Keys keys={s.keys} />
            </li>
          ))}
        </ul>
      </section>
    </Modal>
  );
}
