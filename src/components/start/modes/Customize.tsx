"use client";
// Customize studio (2026-12-06 redesign). A non-modal editor beside the live page: on desktop a resizable panel
// at the inline end (the page reflows beside it, no scrim), on phones a bottom sheet with a grab handle and two snap
// points (peek about 45 % so the page stays visible, full height for long lists). Tabs: Design, Wallpaper, Widgets,
// Layout, Sounds and timer, Advanced. Layout and look are saved into the active mode; name, search engine, 12/24 h,
// site header and site icons are global (StartPrefs). Built from the inspector kit (ChipGrid, InspectorSection,
// ValueSlider, SwatchRow, PresetGallery).
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import {
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Download,
  GripVertical,
  Image as ImageIcon,
  LayoutGrid,
  Link as LinkIcon,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { CloseButton, IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { SearchInput } from "@/components/ui/SearchInput";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ValueSlider } from "@/components/ui/ValueSlider";
import { ChipGrid, InspectorHint, InspectorSection, PresetGallery, SwatchRow } from "@/tools/kit-inspector";
import { ENGINES, catOf, isBase, toolOf, deleteBgImage, loadBgImage, resetStartLook, saveBgImage, setStart, sizeOf, type StartPrefs, type WidgetId, type WidgetShow, type WidgetSize } from "@/lib/start";
import { LAYOUTS, exportMode, importMode, resetMode, shareConfig, updateMode, type Accent, type Bg, type Cards, type ClockStyle, type Cols, type Layout, type Mode, type Radius, type StartFont, type Width } from "@/lib/focus/modes";
import { PROFILES, type Profile } from "@/lib/focus/pomodoro";
import { SOUNDS, type SoundId } from "@/lib/focus/sounds";
import { PALETTES } from "@/lib/palettes";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { usePhone } from "../widgets/common";
import { EFFECTS, type Effect } from "@/lib/start-wp";
import { shrink } from "./Background";
import { modeName } from "./ModeSwitcher";
import { useOS } from "../os/context";

const WallpaperPicker = dynamic(() => import("./WallpaperPicker"), { ssr: false, loading: () => <div className="skeleton mt-3 h-40 rounded-xl" aria-hidden="true" /> });
/** Picture on the "Wallpaper" swatch (the library itself is not loaded for it). */
const WALLPAPER_SWATCH =
  "radial-gradient(circle at 72% 30%, #fff6c8 0 9%, transparent 10%), linear-gradient(160deg, transparent 55%, #6cb6db 56% 70%, #2b7fb3 71%), linear-gradient(180deg, #ffc9b0, #c4b5f5)";

type Tab = "design" | "wallpaper" | "widgets" | "layout" | "sounds" | "advanced";
const TABS: Tab[] = ["design", "wallpaper", "widgets", "layout", "sounds", "advanced"];

const W_KEY = "nifkit:start-studio-w";
const W_MIN = 360;
const defaultWidth = () => Math.round(Math.min(560, Math.max(400, window.innerWidth * 0.34)));
const maxWidth = () => Math.round(window.innerWidth * 0.6);
const readWidth = () => {
  try {
    const v = Number(localStorage.getItem(W_KEY));
    if (v >= W_MIN) return Math.min(v, maxWidth());
  } catch {}
  return defaultWidth();
};
const PEEK = 0.45;
const FULL = 0.92;

const fadeMask = (start: boolean, end: boolean) => {
  const m = `linear-gradient(to var(--fade-to), ${start ? "transparent, #000 2.5rem" : "#000"}, ${end ? "#000 calc(100% - 2.5rem), transparent" : "#000"})`;
  return { maskImage: m, WebkitMaskImage: m };
};

export type StudioArea = { side: number; bottom: number };

export default function Customize({
  open,
  onClose,
  onEditLayout,
  onBrowse,
  onManage,
  onStudio,
  prefs,
  mode,
  ui,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  onEditLayout: () => void;
  onBrowse: () => void;
  onManage: () => void;
  onStudio: (a: StudioArea) => void;
  prefs: StartPrefs;
  mode: Mode;
  ui: Ui;
  locale: string;
}) {
  const phone = usePhone();
  const [tab, setTab] = useState<Tab>("design");
  const [width, setWidth] = useState(480);
  const [snap, setSnap] = useState<"peek" | "full">("peek");
  const [drag, setDrag] = useState<number | null>(null); // phone: live sheet height while dragging (px)
  const [vh, setVh] = useState(800);
  // Phone tab row scrolls sideways; fade whichever edge has more tabs behind it.
  const tabRow = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState({ start: false, end: false });
  const measureTabs = useCallback(() => {
    const el = tabRow.current;
    if (!el) return;
    const x = Math.abs(el.scrollLeft);
    const max = el.scrollWidth - el.clientWidth;
    setFade((f) => {
      const n = { start: x > 2, end: max - x > 2 };
      return n.start === f.start && n.end === f.end ? f : n;
    });
  }, []);
  useEffect(() => {
    if (!open || !phone) return;
    measureTabs();
    tabRow.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open, phone, tab, measureTabs]);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    setWidth(readWidth());
    setVh(window.innerHeight);
    const r = () => (setVh(window.innerHeight), setWidth((w) => Math.min(w, maxWidth())));
    window.addEventListener("resize", r);
    return () => window.removeEventListener("resize", r);
  }, []);
  // Tell the page how much room to leave so the live result stays visible.
  useEffect(() => {
    onStudio(!open ? { side: 0, bottom: 0 } : phone ? { side: 0, bottom: Math.round(vh * PEEK) } : { side: width, bottom: 0 });
  }, [open, phone, width, vh, onStudio]);
  useEffect(() => () => onStudio({ side: 0, bottom: 0 }), [onStudio]);
  // Focus moves into the panel on open and back to the opener on close; Escape closes. Not modal: the page stays usable.
  useEffect(() => {
    if (!open) return;
    setSnap("peek");
    const opener = document.activeElement as HTMLElement | null;
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus());
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open]);

  const saveWidth = (w: number) => {
    try {
      localStorage.setItem(W_KEY, String(w));
    } catch {}
  };
  const clampW = (w: number) => Math.round(Math.min(maxWidth(), Math.max(W_MIN, w)));
  const rtl = () => !!panel.current && getComputedStyle(panel.current).direction === "rtl";
  const onResizeDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = width;
    const r = rtl();
    let last = w0;
    const move = (ev: PointerEvent) => {
      last = clampW(w0 + (r ? ev.clientX - x0 : x0 - ev.clientX));
      setWidth(last);
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      saveWidth(last);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const onResizeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    // Arrows move the edge: towards the page (inline start) widens the panel.
    const wider = rtl() ? "ArrowRight" : "ArrowLeft";
    const narrower = rtl() ? "ArrowLeft" : "ArrowRight";
    let w: number | null = null;
    if (e.key === wider) w = width + step;
    else if (e.key === narrower) w = width - step;
    else if (e.key === "Home") w = W_MIN;
    else if (e.key === "End") w = maxWidth();
    else if (e.key === "Enter") w = defaultWidth();
    if (w == null) return;
    e.preventDefault();
    const c = clampW(w);
    setWidth(c);
    saveWidth(c);
  };

  // Phone sheet: drag the handle (or the tab bar) to resize; release snaps to peek / full, or closes when pulled down.
  const onSheetDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[role="tab"],button:not([data-grab])')) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const y0 = e.clientY;
    const h0 = (snap === "full" ? FULL : PEEK) * vh;
    const t0 = performance.now();
    let h = h0;
    const move = (ev: PointerEvent) => {
      h = Math.max(80, Math.min(FULL * vh, h0 + (y0 - ev.clientY)));
      setDrag(h);
    };
    const up = (ev: PointerEvent) => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setDrag(null);
      const dy = ev.clientY - y0;
      const fast = Math.abs(dy) / Math.max(1, performance.now() - t0) > 0.6;
      if (h < PEEK * vh - 90 || (fast && dy > 0 && snap === "peek")) return closeRef.current();
      if (fast) return setSnap(dy < 0 ? "full" : "peek");
      setSnap(h > ((PEEK + FULL) / 2) * vh ? "full" : "peek");
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const sheetH = drag ?? (snap === "full" ? FULL : PEEK) * vh;

  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.indexOf(tab);
    const r = rtl();
    let j: number | null = null;
    if (e.key === (r ? "ArrowLeft" : "ArrowRight")) j = (i + 1) % TABS.length;
    else if (e.key === (r ? "ArrowRight" : "ArrowLeft")) j = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = TABS.length - 1;
    if (j == null) return;
    e.preventDefault();
    setTab(TABS[j]);
    panel.current?.querySelector<HTMLElement>(`[data-tab="${TABS[j]}"]`)?.focus();
  };

  if (!open) return null;
  const tabs = (
    <div
      ref={tabRow}
      role="tablist"
      aria-label={ui.startCustomize}
      onKeyDown={onTabKey}
      onScroll={measureTabs}
      style={phone && (fade.start || fade.end) ? fadeMask(fade.start, fade.end) : undefined}
      className="start-swipe flex gap-1 overflow-x-auto px-3 pb-2 [--fade-to:right] rtl:[--fade-to:left] sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-4"
    >
      {TABS.map((t) => (
        <button
          key={t}
          type="button"
          role="tab"
          data-tab={t}
          id={`studio-tab-${t}`}
          aria-selected={tab === t}
          aria-controls="studio-panel"
          tabIndex={tab === t ? 0 : -1}
          onClick={() => (setTab(t), phone && snap === "peek" && t === "widgets" && setSnap("full"))}
          className={cn(
            "h-9 shrink-0 rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-11",
            tab === t ? "bg-text-primary/[0.07] text-text-primary" : "text-text-tertiary hover:text-text-primary",
          )}
        >
          {ui[`startTab_${t}`]}
        </button>
      ))}
    </div>
  );
  const header = (
    <div className="flex items-start gap-3 px-4 pb-2 pt-3 sm:px-5">
      <div className="min-w-0 flex-1">
        <h2 id={titleId} className="text-[16px] font-semibold text-text-primary">
          {ui.startCustomize}
        </h2>
        <p className="line-clamp-2 text-[12.5px] leading-[17px] text-text-secondary">{ui.startCustomizing.replace("{mode}", modeName(mode, ui))}</p>
      </div>
      <CloseButton onClick={onClose} label={ui.startClose} />
    </div>
  );
  const body = (
    <div id="studio-panel" role="tabpanel" aria-labelledby={`studio-tab-${tab}`} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6 pt-3 sm:px-5">
      <div className="space-y-6">
        {tab === "design" && <DesignTab mode={mode} ui={ui} onBrowse={onBrowse} />}
        {tab === "wallpaper" && <WallpaperTab mode={mode} ui={ui} />}
        {tab === "widgets" && <WidgetsTab mode={mode} ui={ui} onEditLayout={onEditLayout} />}
        {tab === "layout" && <LayoutTab mode={mode} ui={ui} onEditLayout={onEditLayout} />}
        {tab === "sounds" && <SoundsTab mode={mode} ui={ui} />}
        {tab === "advanced" && <AdvancedTab mode={mode} ui={ui} prefs={prefs} locale={locale} onManage={onManage} onClose={onClose} />}
      </div>
    </div>
  );
  const footer = (
    <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-5">
      <Button
        variant="ghost"
        size="sm"
        className="gap-1.5"
        onClick={() => {
          resetStartLook();
          if (mode.builtin) resetMode(mode.id);
        }}
      >
        <RotateCcw size={14} aria-hidden="true" />
        {ui.startReset}
      </Button>
      <Button variant="primary" size="sm" onClick={onClose}>
        {ui.startDone}
      </Button>
    </div>
  );

  if (phone)
    return (
      <div
        ref={panel}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        className={cn("start-studio fixed inset-x-0 bottom-0 z-[60] flex flex-col rounded-t-3xl border border-b-0 border-border bg-surface-card shadow-[0_-12px_40px_rgb(0_0_0/0.18)]", drag == null && "motion-safe:transition-[height] motion-safe:duration-200")}
        style={{ height: sheetH }}
      >
        <div onPointerDown={onSheetDown} className="shrink-0 touch-none select-none">
          <button
            type="button"
            data-grab
            onClick={() => setSnap((s) => (s === "full" ? "peek" : "full"))}
            aria-label={snap === "full" ? ui.startSheetCollapse : ui.startSheetExpand}
            aria-expanded={snap === "full"}
            className="mx-auto flex h-6 w-24 items-center justify-center focus-visible:shadow-focus focus-visible:outline-none"
          >
            <span className="h-1.5 w-10 rounded-full bg-text-primary/20" aria-hidden="true" />
          </button>
          {header}
          {tabs}
        </div>
        {body}
        {footer}
      </div>
    );

  return (
    <div ref={panel} role="dialog" aria-modal="false" aria-labelledby={titleId} className="start-studio animate-slide-in-end fixed inset-y-0 end-0 z-[60] flex flex-col border-s border-border bg-surface-card shadow-2xl" style={{ width }}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={ui.startResize}
        aria-valuemin={W_MIN}
        aria-valuemax={typeof window === "undefined" ? 900 : maxWidth()}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={onResizeDown}
        onKeyDown={onResizeKey}
        onDoubleClick={() => {
          const w = defaultWidth();
          setWidth(w);
          saveWidth(w);
        }}
        title={ui.startResize}
        className="group/rs absolute inset-y-0 -start-2 z-10 flex w-4 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none"
      >
        <span className="h-12 w-1 rounded-full bg-border transition-colors group-hover/rs:bg-brand-primary group-focus-visible/rs:bg-brand-primary group-focus-visible/rs:shadow-focus" aria-hidden="true" />
      </div>
      {header}
      {tabs}
      <div className="h-px bg-border" aria-hidden="true" />
      {body}
      {footer}
    </div>
  );
}

/* ---------------------------------------------------------------- tabs */

const useSet = (mode: Mode) => useCallback((p: Partial<Mode>) => updateMode(mode.id, p), [mode.id]);

function DesignTab({ mode, ui, onBrowse }: { mode: Mode; ui: Ui; onBrowse: () => void }) {
  const set = useSet(mode);
  const palettes = (ui as unknown as { palettes?: Record<string, string> }).palettes ?? {};
  const fonts = (ui as unknown as { fonts?: Record<string, string> }).fonts ?? {};
  const FONT_CSS: Record<string, string | undefined> = { site: undefined, sans: "var(--fx-stack-sans)", serif: "var(--fx-stack-serif)", mono: "var(--fx-stack-mono)", rounded: "var(--fx-stack-rounded)" };
  return (
    <>
      <button
        type="button"
        onClick={onBrowse}
        className="flex w-full items-center gap-3 rounded-2xl border border-border bg-gradient-to-br from-brand-primary/10 to-transparent p-3 text-start transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
      >
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-primary text-brand-on-primary">
          <Sparkles size={18} aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold text-text-primary">{ui.startDesigns}</span>
          <span className="block text-[12.5px] leading-[18px] text-text-secondary">{ui.startBrowseDesc}</span>
        </span>
      </button>
      <InspectorSection label={ui.startCards}>
        <PresetGallery
          label={ui.startCards}
          value={mode.cards}
          onPick={(v) => set({ cards: v as Cards })}
          columns={4}
          captions
          items={(["solid", "glass", "outline", "bare"] as Cards[]).map((c) => ({
            value: c,
            label: ui[`startCards_${c}`] ?? c,
            preview: (
              <span className="absolute inset-0 bg-gradient-to-br from-brand-primary/45 to-brand-primary/5">
                <span
                  className={cn(
                    "absolute inset-x-2.5 inset-y-4 rounded-lg",
                    c === "solid" && "border border-border bg-surface-card",
                    c === "glass" && "border border-white/40 bg-surface-card/50 backdrop-blur",
                    c === "outline" && "border border-text-tertiary/60",
                    c === "bare" && "border border-dashed border-text-tertiary/30",
                  )}
                />
              </span>
            ),
          }))}
        />
      </InspectorSection>
      <InspectorSection label={ui.startRadius}>
        <ChipGrid<Radius> label={ui.startRadius} value={mode.radius} onChange={(v) => set({ radius: v })} options={(["sharp", "rounded", "round"] as Radius[]).map((r) => ({ value: r, label: ui[`startRadius_${r}`] }))} />
      </InspectorSection>
      <InspectorSection label={ui.startAccent}>
        <SwatchRow<Accent>
          label={ui.startAccent}
          value={mode.accent}
          onChange={(v) => set({ accent: v })}
          options={[{ value: "site", color: "conic-gradient(#f97316, #e11d48, #7c3aed, #2563eb, #059669, #f97316)", label: ui.startAccentSite }, ...PALETTES.map((p) => ({ value: p.id as Accent, color: p.swatch, label: palettes[p.id] ?? p.id }))]}
        />
      </InspectorSection>
      <InspectorSection label={ui.startFont}>
        <ChipGrid<StartFont>
          label={ui.startFont}
          value={mode.font}
          onChange={(v) => set({ font: v })}
          columns={3}
          options={(["site", "sans", "serif", "mono", "rounded"] as StartFont[]).map((f) => ({
            value: f,
            label: <span style={{ fontFamily: FONT_CSS[f] }}>{f === "site" ? ui.startFontSite : (fonts[f] ?? f)}</span>,
          }))}
        />
        <ValueSlider label={ui.startScale} value={mode.scale} min={80} max={140} step={5} unit="%" defaultValue={100} onChange={(v) => set({ scale: v })} />
      </InspectorSection>
      <InspectorSection label={ui.startClockStyle}>
        <ChipGrid<ClockStyle>
          label={ui.startClockStyle}
          value={mode.clockStyle}
          onChange={(v) => set({ clockStyle: v })}
          options={[
            { value: "digital", label: ui.startClockDigital },
            { value: "analog", label: ui.startClockAnalog },
            { value: "flip", label: ui.startClockFlip },
          ]}
        />
      </InspectorSection>
      <InspectorSection label={ui.startDensity}>
        <ChipGrid
          label={ui.startDensity}
          value={mode.density}
          onChange={(v) => set({ density: v })}
          columns={2}
          options={[
            { value: "comfortable" as const, label: ui.startComfortable },
            { value: "compact" as const, label: ui.startCompact },
          ]}
        />
      </InspectorSection>
    </>
  );
}

function WallpaperTab({ mode, ui }: { mode: Mode; ui: Ui }) {
  const set = useSet(mode);
  const file = useRef<HTMLInputElement>(null);
  const [hasImage, setHasImage] = useState(false);
  useEffect(() => {
    loadBgImage().then((b) => setHasImage(!!b));
  }, []);
  return (
    <>
      <InspectorSection label={ui.startBg}>
        <PresetGallery<Bg>
          label={ui.startBg}
          value={mode.bg}
          columns={3}
          captions
          onPick={(b) => {
            set({ bg: b });
            if (b === "image" && !hasImage) file.current?.click();
          }}
          items={(["wallpaper", "plain", "gradient", "aurora", "mesh", "dots", "dusk", "night", "image"] as Bg[]).map((b) => ({
            value: b,
            label: ui[`startBg${b[0].toUpperCase()}${b.slice(1)}`] ?? b,
            preview:
              b === "image" ? (
                <span className="absolute inset-0 grid place-items-center text-text-tertiary">
                  <ImageIcon size={18} />
                </span>
              ) : (
                <span className={cn("absolute inset-0", b !== "wallpaper" && `start-bg start-bg-${b}`)} style={b === "wallpaper" ? { background: WALLPAPER_SWATCH } : undefined} />
              ),
          }))}
        />
      </InspectorSection>
      {mode.bg === "wallpaper" && (
        <InspectorSection label={ui.startBgWallpaper ?? ui.startBg} collapsible={false}>
          <WallpaperPicker mode={mode} ui={ui} set={set} />
        </InspectorSection>
      )}
      {mode.bg === "image" && (
        <InspectorSection label={ui.startBgImage ?? ui.startBg} collapsible={false}>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => file.current?.click()}>
              <ImageIcon size={14} aria-hidden="true" />
              {ui.startBgPick}
            </Button>
            {hasImage && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={async () => {
                  await deleteBgImage();
                  setHasImage(false);
                  set({ bg: "plain" });
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
                {ui.startBgRemove}
              </Button>
            )}
          </div>
          <InspectorHint>{ui.startBgNote}</InspectorHint>
          <ValueSlider label={ui.startDim} value={mode.dim} min={0} max={80} step={5} unit="%" defaultValue={35} onChange={(v) => set({ dim: v })} />
        </InspectorSection>
      )}
      <InspectorSection label={ui.startFx_title}>
        <ChipGrid<Effect> label={ui.startFx_title} value={mode.effect} onChange={(v) => set({ effect: v })} columns={4} size="compact" options={EFFECTS.map((e) => ({ value: e, label: ui[`startFx_${e}`] ?? e }))} />
        <InspectorHint>{ui.startFx_desc}</InspectorHint>
      </InspectorSection>
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          await saveBgImage(await shrink(f));
          setHasImage(true);
          set({ bg: "image" });
          window.dispatchEvent(new Event("nifkit:start-bg"));
        }}
      />
    </>
  );
}

function WidgetsTab({ mode, ui, onEditLayout }: { mode: Mode; ui: Ui; onEditLayout: () => void }) {
  const set = useSet(mode);
  const os = useOS();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const [say, setSay] = useState("");
  const widgetName = (id: WidgetId) => {
    if (isBase(id)) return ui[`startW_${id}`] ?? id;
    if (id.startsWith("tool:")) return os.tool(toolOf(id))?.name ?? toolOf(id);
    if (id.startsWith("cat:")) return os.catName(catOf(id));
    return mode.widgets.find((w) => w.id === id)?.name || ui.startFolder;
  };
  const moveTo = (i: number, j: number) => {
    if (i === j || j < 0 || j >= mode.widgets.length) return;
    const w = [...mode.widgets];
    const [x] = w.splice(i, 1);
    w.splice(j, 0, x);
    set({ widgets: w });
    setSay(ui.startMoved.replace("{name}", widgetName(x.id)).replace("{n}", String(j + 1)).replace("{total}", String(w.length)));
  };
  const setSlot = (id: WidgetId, p: { size?: WidgetSize; show?: WidgetShow }) => set({ widgets: mode.widgets.map((x) => (x.id === id ? { ...x, ...p } : x)) });
  const norm = q.trim().toLowerCase();
  const rows = mode.widgets.map((w, i) => ({ w, i })).filter(({ w }) => !norm || widgetName(w.id).toLowerCase().includes(norm));
  const onGrip = (e: RPointerEvent<HTMLSpanElement>, i: number) => {
    if (norm) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let over = i;
    setDrag({ from: i, over: i });
    const move = (ev: PointerEvent) => {
      const items = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
      let k = items.length - 1;
      for (let n = 0; n < items.length; n++) {
        const r = items[n].getBoundingClientRect();
        if (ev.clientY < r.top + r.height / 2) {
          k = n;
          break;
        }
      }
      over = k;
      setDrag({ from: i, over: k });
    };
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      setDrag(null);
      moveTo(i, over);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  };
  const sizeOpts =
    mode.layout === "grid" && mode.cols < 2
      ? null
      : [
          { value: "s" as WidgetSize, label: ui.startSizeS },
          { value: "m" as WidgetSize, label: ui.startSizeM },
          { value: "l" as WidgetSize, label: ui.startSizeL },
        ];
  return (
    <>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" className="gap-1.5" onClick={() => os.openGallery()}>
          <Plus size={14} aria-hidden="true" />
          {ui.startAddWidget}
        </Button>
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={onEditLayout}>
          <LayoutGrid size={14} aria-hidden="true" />
          {ui.startEditOnPage}
        </Button>
      </div>
      <SearchInput value={q} onChange={setQ} debounceMs={40} size="sm" placeholder={ui.startWidgetFilter} ariaLabel={ui.startWidgetFilter} />
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
      <ul ref={list} className="-mx-1 space-y-0.5" aria-label={ui.startWidgets}>
        {rows.map(({ w, i }, k) => {
          const name = widgetName(w.id);
          const exp = open === w.id && w.on;
          const target = drag && drag.over === k && drag.from !== i;
          return (
            <li
              key={w.id}
              data-row
              className={cn(
                "rounded-xl transition-colors",
                drag?.from === i && "bg-brand-primary/10 opacity-70",
                target && (drag!.from < i ? "shadow-[inset_0_-2px_0_rgb(var(--fx-brand-primary))]" : "shadow-[inset_0_2px_0_rgb(var(--fx-brand-primary))]"),
                exp && "bg-text-primary/[0.04]",
              )}
            >
              <div className="flex h-11 items-center gap-1.5 px-1 touch:h-12">
                <span
                  onPointerDown={(e) => onGrip(e, i)}
                  title={ui.startDrag.replace("{name}", name)}
                  aria-hidden="true"
                  className={cn("grid h-9 w-6 shrink-0 cursor-grab touch-none place-items-center text-text-tertiary hover:text-text-primary", norm && "invisible")}
                >
                  <GripVertical size={15} />
                </span>
                <Switch checked={w.on} onChange={(on) => set({ widgets: mode.widgets.map((x) => (x.id === w.id ? { ...x, on } : x)) })} aria-label={name} size="sm" />
                <span className={cn("min-w-0 flex-1 truncate text-[13.5px]", w.on ? "text-text-primary" : "text-text-tertiary")} dir="auto">
                  {name}
                </span>
                {w.on && (sizeOf(w) !== "s" || w.show) && <span className="hidden shrink-0 rounded-md bg-text-primary/[0.06] px-1.5 py-0.5 text-[11px] text-text-tertiary sm:inline">{[sizeOf(w) !== "s" ? sizeOf(w).toUpperCase() : "", w.show === "desktop" ? ui.startShowDesktopShort : w.show === "mobile" ? ui.startShowMobileShort : ""].filter(Boolean).join(" · ")}</span>}
                <IconButton label={`${ui.startMoveUp}: ${name}`} size="sm" disabled={i === 0} onClick={() => moveTo(i, i - 1)} className="max-sm:hidden">
                  <ChevronUp aria-hidden="true" />
                </IconButton>
                <IconButton label={`${ui.startMoveDown}: ${name}`} size="sm" disabled={i === mode.widgets.length - 1} onClick={() => moveTo(i, i + 1)} className="max-sm:hidden">
                  <ChevronDown aria-hidden="true" />
                </IconButton>
                <IconButton label={`${ui.startWidgetMore}: ${name}`} size="sm" disabled={!w.on} active={exp} aria-expanded={exp} onClick={() => setOpen(exp ? null : w.id)}>
                  <SlidersHorizontal aria-hidden="true" />
                </IconButton>
              </div>
              {exp && (
                <div className="space-y-2.5 px-2 pb-3 pt-1">
                  {sizeOpts && <ChipGrid<WidgetSize> label={`${ui.startSize}: ${name}`} showLabel value={sizeOf(w)} onChange={(v) => setSlot(w.id, { size: v })} size="compact" options={sizeOpts} />}
                  <ChipGrid<WidgetShow>
                    label={`${ui.startShow}: ${name}`}
                    showLabel
                    value={w.show ?? "all"}
                    onChange={(v) => setSlot(w.id, { show: v })}
                    size="compact"
                    options={[
                      { value: "all", label: ui.startShowAll },
                      { value: "desktop", label: ui.startShowDesktopShort },
                      { value: "mobile", label: ui.startShowMobileShort },
                    ]}
                  />
                  <div className="flex gap-2 sm:hidden">
                    <Button size="sm" variant="secondary" className="flex-1 gap-1" disabled={i === 0} onClick={() => moveTo(i, i - 1)}>
                      <ChevronUp size={14} aria-hidden="true" />
                      {ui.startMoveUp}
                    </Button>
                    <Button size="sm" variant="secondary" className="flex-1 gap-1" disabled={i === mode.widgets.length - 1} onClick={() => moveTo(i, i + 1)}>
                      <ChevronDown size={14} aria-hidden="true" />
                      {ui.startMoveDown}
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function LayoutTab({ mode, ui, onEditLayout }: { mode: Mode; ui: Ui; onEditLayout: () => void }) {
  const set = useSet(mode);
  return (
    <>
      <InspectorSection label={ui.startTemplate}>
        <ChipGrid<Layout> label={ui.startTemplate} value={mode.layout} onChange={(v) => set({ layout: v })} columns={3} options={LAYOUTS.map((l) => ({ value: l, label: ui[`startL_${l}`] ?? l }))} />
        <InspectorHint>{ui[`startLD_${mode.layout}`]}</InspectorHint>
      </InspectorSection>
      <InspectorSection label={ui.startColumns}>
        <ChipGrid<Cols> label={ui.startColumns} value={mode.cols} onChange={(v) => set({ cols: v })} columns={4} options={([1, 2, 3, 4] as Cols[]).map((n) => ({ value: n, label: String(n) }))} />
        <InspectorHint>{ui.startColumnsDesc}</InspectorHint>
      </InspectorSection>
      <InspectorSection label={ui.startWidth}>
        <ChipGrid<Width>
          label={ui.startWidth}
          value={mode.width}
          onChange={(v) => set({ width: v })}
          columns={4}
          options={[
            { value: "narrow", label: ui.startWidthNarrow },
            { value: "auto", label: ui.startWidthAuto },
            { value: "wide", label: ui.startWidthWide },
            { value: "full", label: ui.startWidthFull },
          ]}
        />
      </InspectorSection>
      <InspectorSection label={ui.startValign}>
        <ChipGrid
          label={ui.startValign}
          value={mode.valign}
          onChange={(v) => set({ valign: v })}
          columns={2}
          options={[
            { value: "top" as const, label: ui.startValignTop },
            { value: "center" as const, label: ui.startValignCenter },
          ]}
        />
      </InspectorSection>
      <Button variant="secondary" size="sm" className="w-full gap-1.5" onClick={onEditLayout}>
        <LayoutGrid size={14} aria-hidden="true" />
        {ui.startEditOnPage}
      </Button>
    </>
  );
}

function SoundsTab({ mode, ui }: { mode: Mode; ui: Ui }) {
  const set = useSet(mode);
  const t = mode.timer;
  const preset = (Object.entries(PROFILES) as [string, Profile][]).find(([, p]) => p.focus === t.focus && p.short === t.short && p.long === t.long && p.every === t.every)?.[0] ?? "custom";
  const level = (id: SoundId) => mode.sound[id] ?? 0;
  const on = SOUNDS.filter((id) => level(id) > 0);
  const [all, setAll] = useState(false);
  const shown = all ? SOUNDS : SOUNDS.filter((id, i) => i < 8 || level(id) > 0);
  const setT = (p: Partial<Profile>) => set({ timer: { ...t, ...p } });
  return (
    <>
      <InspectorSection label={ui.startSoundMix} action={on.length ? { label: ui.startSoundsOff, onClick: () => set({ sound: {} }) } : undefined}>
        <InspectorHint>{ui.startSoundMixDesc}</InspectorHint>
        <div className="space-y-1.5">
          {shown.map((id) => (
            <ValueSlider key={id} size="compact" label={ui[`startF_s_${id}`] ?? id} value={level(id)} min={0} max={100} step={5} unit="%" defaultValue={0} onChange={(v) => set({ sound: { ...mode.sound, [id]: v } })} />
          ))}
        </div>
        {!all && SOUNDS.length > shown.length && (
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            {ui.startSoundsAll.replace("{n}", String(SOUNDS.length))}
          </Button>
        )}
      </InspectorSection>
      <InspectorSection label={ui.startTimer}>
        <ChipGrid
          label={ui.startTimer}
          value={preset}
          onChange={(v) => v !== "custom" && set({ timer: { ...PROFILES[v as keyof typeof PROFILES] } })}
          columns={3}
          options={[
            { value: "focus", label: <span dir="ltr">25 / 5</span> },
            { value: "study", label: <span dir="ltr">50 / 10</span> },
            { value: "custom", label: ui.startTimerCustom, disabled: preset !== "custom" },
          ]}
        />
        <ValueSlider label={ui.startF_focusMin} value={t.focus} min={5} max={120} step={5} defaultValue={25} onChange={(v) => setT({ focus: v })} />
        <ValueSlider label={ui.startF_shortMin} value={t.short} min={1} max={30} step={1} defaultValue={5} onChange={(v) => setT({ short: v })} />
        <ValueSlider label={ui.startF_longMin} value={t.long} min={5} max={60} step={5} defaultValue={15} onChange={(v) => setT({ long: v })} />
        <ValueSlider label={ui.startF_every} value={t.every} min={2} max={8} step={1} defaultValue={4} onChange={(v) => setT({ every: v })} />
      </InspectorSection>
      <Row title={ui.startTitleCountdown} desc={ui.startTitleCountdownDesc}>
        <Switch checked={mode.titleCountdown} onChange={(v) => set({ titleCountdown: v })} aria-label={ui.startTitleCountdown} />
      </Row>
    </>
  );
}

function Row({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium text-text-primary">{title}</p>
        {desc && <p className="mt-0.5 text-[12.5px] leading-[18px] text-text-secondary">{desc}</p>}
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

function AdvancedTab({ mode, ui, prefs, locale, onManage, onClose }: { mode: Mode; ui: Ui; prefs: StartPrefs; locale: string; onManage: () => void; onClose: () => void }) {
  const set = useSet(mode);
  const modeFile = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  const name = mode.name || modeName(mode, ui);
  return (
    <>
      <InspectorSection label={ui.startSchedule}>
        <InspectorHint>{ui.startScheduleDesc}</InspectorHint>
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={onManage}>
          <CalendarClock size={14} aria-hidden="true" />
          {ui.startModeManage}
        </Button>
      </InspectorSection>
      <InspectorSection label={ui.startBehaviour}>
        <div className="space-y-4">
          <Row title={ui.startNightMode} desc={ui.startNightDesc}>
            <Switch checked={mode.night} onChange={(v) => set({ night: v })} aria-label={ui.startNightMode} />
          </Row>
          <Row title={ui.startChrome} desc={ui.startChromeDesc}>
            <Switch checked={prefs.chrome} onChange={(v) => setStart({ chrome: v })} aria-label={ui.startChrome} />
          </Row>
          <Row title={ui.startIcons} desc={ui.startIconsDesc}>
            <Switch checked={prefs.icons} onChange={(v) => setStart({ icons: v })} aria-label={ui.startIcons} />
          </Row>
        </div>
      </InspectorSection>
      <InspectorSection label={ui.startYou}>
        <Input label={ui.startName} value={prefs.name} onChange={(e) => setStart({ name: e.target.value.slice(0, 40) })} dir="auto" autoComplete="given-name" />
        <Select label={ui.startEngine} size="sm" value={prefs.engine} onChange={(v) => setStart({ engine: v as StartPrefs["engine"] })} options={ENGINES.map((e) => ({ value: e.id, label: e.name }))} />
        <ChipGrid
          label={ui.startClock}
          showLabel
          value={prefs.clock}
          onChange={(v) => setStart({ clock: v })}
          columns={3}
          options={[
            { value: "auto" as const, label: ui.startClockAuto },
            { value: "12" as const, label: ui.startClock12 },
            { value: "24" as const, label: ui.startClock24 },
          ]}
        />
      </InspectorSection>
      <InspectorSection label={ui.startShare}>
        <InspectorHint>{ui.startShareDesc}</InspectorHint>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={async () => {
              const url = `${location.origin}/${locale}/start/#mode=${shareConfig(mode)}`;
              try {
                await navigator.clipboard.writeText(url);
                setMsg(ui.startShareCopied);
              } catch {
                setMsg(url);
              }
            }}
          >
            <LinkIcon size={14} aria-hidden="true" />
            {ui.startShareLink}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={() => {
              const blob = new Blob([exportMode({ ...mode, name })], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `nifkit-start-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "mode"}.json`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            }}
          >
            <Download size={14} aria-hidden="true" />
            {ui.startExport}
          </Button>
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => modeFile.current?.click()}>
            <Upload size={14} aria-hidden="true" />
            {ui.startImport}
          </Button>
          <input
            ref={modeFile}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f || f.size > 200_000) return setMsg(ui.startImportBad);
              const id = importMode(await f.text(), ui.startImported);
              setMsg(id ? ui.startImportDone : ui.startImportBad);
            }}
          />
        </div>
        <p className="min-h-5 break-all text-[12.5px] text-text-secondary" role="status">
          {msg}
        </p>
      </InspectorSection>
      <InspectorSection label={ui.startHelpTitle}>
        <InspectorHint>{ui.startHelpShort}</InspectorHint>
        <Link href={`/${locale}/settings/#s-start`} className="inline-block text-[13px] font-medium text-brand-primary hover:underline" onClick={onClose}>
          {ui.startHelpLink}
        </Link>
      </InspectorSection>
    </>
  );
}
