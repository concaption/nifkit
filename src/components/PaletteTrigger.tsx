"use client";
// Header search button plus the palette shortcuts (Cmd/Ctrl+K, "/", openPalette()). The palette itself
// (CommandPalette.tsx: search engine, icon set, voice search) is a separate chunk: it is fetched when the browser is
// idle, or at once on the first hover, focus or shortcut, and mounted the first time someone opens it.
import { useCallback, useEffect, useState, type ComponentType } from "react";
import { Search } from "@/components/icons";
import { Kbd } from "@/components/ui/Kbd";
import type { Locale } from "@/lib/i18n";
import { OPEN_EVENT, openPalette, type OpenDetail } from "@/lib/palette";
import type { PaletteUi } from "@/lib/palette-ui";

type PaletteProps = { locale: Locale; ui: PaletteUi; initial?: OpenDetail | null };
let chunk: Promise<ComponentType<PaletteProps>> | null = null;
const loadPalette = () => {
  chunk ??= import("./CommandPalette").then((m) => m.default);
  chunk.catch(() => (chunk = null));
  return chunk;
};

export default function PaletteTrigger({ locale, ui }: { locale: Locale; ui: PaletteUi }) {
  const [Palette, setPalette] = useState<ComponentType<PaletteProps> | null>(null);
  const [initial, setInitial] = useState<OpenDetail | null>(null);
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)), []);

  const open = useCallback((detail: OpenDetail) => {
    loadPalette()
      .then((P) => {
        setInitial(detail);
        setPalette(() => P);
      })
      .catch(() => {});
  }, []);

  // Until the palette is mounted, this catches its shortcuts; after that the palette listens itself.
  useEffect(() => {
    if (Palette) return;
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey) && !e.altKey) {
        e.preventDefault();
        open({});
      } else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        open({});
      } else if (e.key === "Meta" || e.key === "Control") loadPalette().catch(() => {});
    };
    const onOpen = (e: Event) => open((e as CustomEvent<OpenDetail>).detail ?? {});
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, [Palette, open]);

  // Fetch the chunk once the page has settled, so the first Cmd/Ctrl+K opens at once.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const warm = () => void loadPalette().catch(() => {});
    let idle = 0;
    const timer = window.setTimeout(() => {
      idle = w.requestIdleCallback ? w.requestIdleCallback(warm, { timeout: 5000 }) : window.setTimeout(warm, 0);
    }, 2500);
    return () => {
      clearTimeout(timer);
      if (idle) (w.cancelIdleCallback ?? clearTimeout)(idle);
    };
  }, []);

  const warm = () => void loadPalette().catch(() => {});
  return (
    <>
      <button
        type="button"
        onClick={() => (Palette ? openPalette() : open({}))}
        onPointerEnter={warm}
        onFocus={warm}
        onTouchStart={warm}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        aria-label={ui.cmdSearch}
        className="flex h-9 items-center gap-2 rounded-xl border border-border bg-surface-card px-2.5 text-sm text-text-tertiary shadow-xs transition-colors hover:border-border-hover hover:text-text-secondary focus-visible:shadow-focus focus-visible:outline-none touch:h-11 max-sm:w-9 max-sm:justify-center max-sm:px-0 max-sm:touch:w-11 sm:w-56 lg:w-64"
      >
        <Search size={16} aria-hidden="true" />
        <span className="hidden flex-1 truncate text-start sm:inline">{ui.cmdSearch}</span>
        <Kbd className="hidden sm:inline-flex">{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>
      {Palette && <Palette locale={locale} ui={ui} initial={initial} />}
    </>
  );
}
