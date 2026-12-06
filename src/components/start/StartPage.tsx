"use client";
// The Start page (/<locale>/start/): a calm new-tab page with switchable modes (Minimal, Focus, Study, Relax,
// Night, Dashboard and custom ones). A mode decides widgets, look, default sound mix and timer profile
// (src/lib/focus/modes.ts, "nifkit:start-modes"); global settings stay in "nifkit:start" (src/lib/start.ts).
// Heavy widgets (timer, sounds, stats, clocks, countdowns, quote, breathing, habits, flashcards, news, radio)
// are separate chunks loaded only when shown.
import dynamic from "next/dynamic";
import Link from "next/link";
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, Bookmark, Check, Home, LayoutGrid, Plus, SlidersHorizontal, Sparkles } from "@/components/icons";
import { catOf, isBase, toolOf, useStart, type WidgetId, type WidgetSlot } from "@/lib/start";
import { activeMode, addMode, applySchedule, modeFromData, readShareConfig, updateMode, useModes, type Mode } from "@/lib/focus/modes";
import type { Design } from "@/lib/start-designs";
import { anyOn, getMix, sameLevels, setMix, useMix } from "@/lib/focus/sounds";
import { setProfile } from "@/lib/focus/pomodoro";
import { loadedAmbient, stopAmbient } from "@/lib/focus/player";
import { cn } from "@/lib/utils";
import { usePageVisible } from "@/lib/start-time";
import { clearShell, saveShell, shellScript } from "@/lib/start-shell";
import { intlLocale } from "@/lib/i18n";
import Greeting from "./widgets/Clock";
import StartSearch from "./widgets/Search";
import Shortcuts from "./widgets/Shortcuts";
import ToolShelf from "./widgets/ToolShelf";
import QuickNote from "./widgets/Note";
import Todo from "./widgets/Todo";
import OneThing from "./widgets/OneThing";
import Background, { NightLayer, clearPrePaint, isDarkBg } from "./modes/Background";
import { useWallpaper } from "./modes/useWallpaper";
import ModeSwitcher, { modeName } from "./modes/ModeSwitcher";
import StartGrid, { widthClass } from "./StartGrid";
import type { Cols } from "@/lib/focus/modes";
import { GHOST_BTN, useIndex, type Ui } from "./widgets/common";
import TemplateLayout, { type Zone } from "./Layouts";
import { Dock, GenericWidget } from "./os/ToolWidgets";
import { OSProvider, useLookups, type StartOS } from "./os/context";

const Skel = ({ h }: { h: string }) => <div className={cn("skeleton rounded-2xl", h)} aria-hidden="true" />;
const PomodoroWidget = dynamic(() => import("./widgets/PomodoroWidget"), { ssr: false, loading: () => <Skel h="h-80" /> });
const SoundsWidget = dynamic(() => import("./widgets/SoundsWidget"), { ssr: false, loading: () => <Skel h="h-64" /> });
const StatsWidget = dynamic(() => import("./widgets/StatsWidget"), { ssr: false, loading: () => <Skel h="h-48" /> });
const WorldClocks = dynamic(() => import("./widgets/WorldClocks"), { ssr: false, loading: () => <Skel h="h-28" /> });
const Countdowns = dynamic(() => import("./widgets/Countdowns"), { ssr: false, loading: () => <Skel h="h-28" /> });
const QuoteWidget = dynamic(() => import("./widgets/QuoteWidget"), { ssr: false, loading: () => <Skel h="h-32" /> });
const BreathingWidget = dynamic(() => import("./widgets/BreathingWidget"), { ssr: false, loading: () => <Skel h="h-80" /> });
const HabitsWidget = dynamic(() => import("./widgets/HabitsWidget"), { ssr: false, loading: () => <Skel h="h-40" /> });
const FlashcardsWidget = dynamic(() => import("./widgets/FlashcardsWidget"), { ssr: false, loading: () => <Skel h="h-32" /> });
const NewsWidget = dynamic(() => import("./widgets/NewsWidget"), { ssr: false, loading: () => <Skel h="h-80" /> });
const RadioWidget = dynamic(() => import("./widgets/RadioWidget"), { ssr: false, loading: () => <Skel h="h-48" /> });
const Customize = dynamic(() => import("./modes/Customize"), { ssr: false });
const Effects = dynamic(() => import("./modes/Effects"), { ssr: false });
const ManageModes = dynamic(() => import("./modes/ManageModes"), { ssr: false });
const DesignGallery = dynamic(() => import("./modes/DesignGallery"), { ssr: false });
const SoundDock = dynamic(() => import("./os/SoundDock"), { ssr: false, loading: () => <Skel h="h-14 w-72 mx-auto !rounded-full" /> });
const AppDrawer = dynamic(() => import("./os/AppDrawer"), { ssr: false });
const WidgetGallery = dynamic(() => import("./os/WidgetGallery"), { ssr: false });
const ToolPanel = dynamic(() => import("./os/ToolPanel"), { ssr: false });

/** Seconds without pointer movement before the header controls fade out (pointer devices only, see globals.css). */
const IDLE_MS = 2500;

export default function StartPage({ locale, ui, common }: { locale: string; ui: Ui; common: Record<string, string> }) {
  const prefs = useStart();
  const modes = useModes();
  // "Try" a home design (or open a shared link): shown on the page without saving until "Use".
  const [trial, setTrial] = useState<{ mode: Mode; name: string; from: "design" | "link" } | null>(null);
  const mode = trial?.mode ?? activeMode(modes);
  const [designs, setDesigns] = useState(false);
  // Customize studio footprint: the page makes room for it (desktop: inline-end panel; phone: bottom sheet).
  const [studio, setStudio] = useState<{ side: number; bottom: number }>({ side: 0, bottom: 0 });
  // With the desktop studio open the page breaks out of the site container and fills the viewport left of the
  // panel (normal side gutter), so the live result uses the freed space instead of a squeezed centred column.
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<CSSProperties | undefined>(undefined);
  useLayoutEffect(() => {
    const el = frame.current?.parentElement;
    if (!studio.side || !el) return setRoom(studio.bottom ? { paddingBottom: studio.bottom } : undefined);
    const fit = () => {
      const r = el.getBoundingClientRect();
      const cw = document.documentElement.clientWidth;
      const rtl = getComputedStyle(el).direction === "rtl";
      const startGap = rtl ? cw - r.right : r.left;
      const endGap = rtl ? r.left : cw - r.right;
      const gutter = cw >= 1024 ? 40 : 24;
      setRoom({ marginInlineStart: gutter - startGap, marginInlineEnd: gutter - endGap + studio.side });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [studio.side, studio.bottom]);
  const mix = useMix();
  const [mounted, setMounted] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [manage, setManage] = useState(false);
  const [editing, setEditing] = useState(false);
  const [idle, setIdle] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [panel, setPanel] = useState<string | null>(null);
  const [wantIx, setWantIx] = useState(false);
  // Load the sheets' code on first open, then keep them mounted so closing animates and restores focus.
  const [seen, setSeen] = useState({ c: false, m: false, d: false, g: false, p: false, z: false });
  useEffect(() => {
    if (customize || manage || drawer || gallery || panel || designs) setSeen((s) => ({ c: s.c || customize, m: s.m || manage, d: s.d || drawer, g: s.g || gallery, p: s.p || !!panel, z: s.z || designs }));
  }, [customize, manage, drawer, gallery, panel, designs]);
  // A shared link (#mode=...) opens as a preview; the hash is cleared so a reload does not re-open it.
  useEffect(() => {
    const m = /^#mode=([A-Za-z0-9_-]+)$/.exec(location.hash);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    const data = readShareConfig(m[1]);
    if (data) setTrial({ mode: { id: "trial-link", ...data }, name: ui.startShared, from: "link" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Escape leaves a preview (and returns to the design library it came from).
  useEffect(() => {
    if (!trial) return;
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      const back = trial.from === "design";
      setTrial(null);
      if (back) setDesigns(true);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [trial]);
  const tryDesign = (d: Design, name: string) => {
    setDesigns(false);
    setCustomize(false);
    setTrial({ mode: { id: `trial-${d.id}`, ...modeFromData(d.data) }, name, from: "design" });
  };
  const applyTrial = (edit: boolean) => {
    if (!trial) return;
    const { id: _id, ...data } = trial.mode;
    void _id;
    addMode(data, trial.name);
    setTrial(null);
    if (edit) setCustomize(true);
  };
  // Alt+Shift+A opens the app drawer.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.code === "KeyA") {
        e.preventDefault();
        setDrawer((d) => !d);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => setMounted(true), []);
  // Bare by default (like a browser new tab): hide the site header and footer unless the user turned them on.
  // theme-script.ts sets this before paint on a full load; this keeps it right after client navigation and toggles.
  useEffect(() => {
    const el = document.documentElement;
    if (prefs.chrome) delete el.dataset.bare;
    else el.dataset.bare = "";
    return () => {
      delete el.dataset.bare;
    };
  }, [prefs.chrome]);
  useEffect(() => () => clearPrePaint(), []);

  // A mode's own accent colour applies to the whole page (and its sheets) while it is open, then the site's returns.
  useEffect(() => {
    if (!mounted || mode.accent === "site") return;
    const el = document.documentElement;
    const prev = el.dataset.palette;
    if (mode.accent === "orange") delete el.dataset.palette;
    else el.dataset.palette = mode.accent;
    return () => {
      if (prev) el.dataset.palette = prev;
      else delete el.dataset.palette;
    };
  }, [mounted, mode.accent]);
  // The header controls fade out once the pointer rests, and come back when it moves (or on hover / keyboard focus).
  useEffect(() => {
    if (editing) return setIdle(false);
    let t = 0;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), IDLE_MS);
    };
    wake();
    window.addEventListener("pointermove", wake, { passive: true });
    window.addEventListener("pointerdown", wake, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
    };
  }, [editing]);
  // Escape leaves the layout editor.
  useEffect(() => {
    if (!editing) return;
    const on = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && setEditing(false);
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [editing]);

  // Schedule: check now and every 30 s while the tab is visible (switches only when a new time slot starts).
  const visible = usePageVisible();
  useEffect(() => {
    if (!modes.schedule.on || !visible) return;
    applySchedule();
    const t = setInterval(() => applySchedule(), 30000);
    return () => clearInterval(t);
  }, [modes.schedule.on, modes.schedule.rules, visible]);

  // Entering a mode: its timer profile and default sound mix take over (sound never starts by itself).
  useEffect(() => {
    if (!mounted) return;
    setProfile(mode.timer);
    if (!sameLevels(getMix().levels, mode.sound)) setMix({ levels: mode.sound });
    if (!anyOn(mode.sound) && loadedAmbient()?.state.playing) stopAmbient();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, mode.id]);
  // Mixer changes made on this page are remembered as the mode's mix.
  useEffect(() => {
    if (!mounted || sameLevels(mix.levels, mode.sound)) return;
    updateMode(mode.id, { sound: mix.levels });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mix.levels]);

  const wall = useWallpaper(mode);
  const image = isDarkBg(mode, wall);
  const compact = mode.density === "compact";
  const still = mode.night;
  const h12 = prefs.clock === "auto" ? undefined : prefs.clock === "12";

  // First-paint clock (src/lib/start-shell.ts): the prerendered HTML carries an empty fixed element that an inline
  // script fills with the time where the last visit's digital clock was. Once the real clock is up it goes: at once
  // if the real one is not exactly there, else right after the real one has faded in on top of it.
  // True only while hydrating the prerendered HTML (a client-side visit never creates the element or its script).
  const [shell, setShell] = useState(() => typeof document === "undefined" || !!document.querySelector("[data-start-shell]"));
  useEffect(() => {
    if (!mounted) return;
    const el = document.querySelector<HTMLElement>("[data-start-shell]");
    if (!el || el.hidden) return setShell(false);
    let t = 0;
    const raf = requestAnimationFrame(() => {
      const real = frame.current?.querySelector<HTMLElement>("[data-start-time]");
      const a = el.getBoundingClientRect();
      const b = real?.getBoundingClientRect();
      const same = !!b && Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.width - b.width) < 1 && real!.textContent === el.textContent;
      if (!same) setShell(false);
      else t = window.setTimeout(() => setShell(false), 250);
    });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [mounted]);
  // Remember the clock's place for the next tab: once settled, and whenever the tab is left. Forgotten when the
  // active mode shows no digital clock (or zooms it); left alone during previews, layout editing and Customize.
  const clockOn = mode.widgets.some((w) => w.id === "clock" && w.on);
  const shellFits = clockOn && mode.clockStyle === "digital" && mode.scale === 100;
  useEffect(() => {
    if (!mounted || trial || editing || customize) return;
    if (!shellFits) return clearShell();
    const save = () => {
      const el = frame.current?.querySelector<HTMLElement>("[data-start-time]");
      if (el) saveShell(el, locale, intlLocale(locale), h12);
    };
    const t = window.setTimeout(save, 1500);
    const onHide = () => document.visibilityState === "hidden" && save();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", save);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", save);
    };
  }, [mounted, trial, editing, customize, shellFits, locale, h12, mode.id, mode.layout]);

  const layout = editing ? "grid" : mode.layout;
  // The search index (tool names, descriptions, categories) loads only when something on screen needs it.
  const shownRaw = mode.widgets.filter((w) => w.on);
  const needIx = wantIx || customize || shownRaw.some((w) => !isBase(w.id) || w.id === "dock");
  const ix = useIndex(locale, needIx);
  const look = useLookups(ix);
  const known = (w: WidgetSlot) => !ix || (w.id.startsWith("tool:") ? !!look.tool(toolOf(w.id)) : w.id.startsWith("cat:") ? look.hasCat(catOf(w.id)) : true);

  const render = (w: WidgetSlot, zone?: Zone): ReactNode => {
    const id = w.id;
    if (!isBase(id)) return <GenericWidget slot={w} />;
    switch (id) {
      case "clock": {
        const hero = zone === "main" && (layout === "minimal" || layout === "relax" || layout === "night");
        const size = hero ? "xl" : zone === "hero" || (zone === "band" && layout === "study") ? "s" : zone === "band" ? "m" : undefined;
        return <Greeting locale={locale} ui={ui} name={prefs.name} hour={prefs.clock} onImage={image} compact={compact} style={mode.clockStyle} still={still} size={size} align={layout === "dashboard" && zone === "band" ? "start" : "center"} />;
      }
      case "search":
        return <StartSearch locale={locale} ui={ui} engine={prefs.engine} />;
      case "onething":
        return <OneThing ui={ui} />;
      case "pomodoro":
        return <PomodoroWidget ui={ui} modeId={mode.id} titleCountdown={mode.titleCountdown} compact={compact} />;
      case "sounds":
        return zone === "dock" ? <SoundDock ui={ui} sleep={mode.night ? 30 : undefined} /> : <SoundsWidget ui={ui} compact={compact} sleep={mode.night ? 30 : undefined} />;
      case "stats":
        return <StatsWidget ui={ui} locale={locale} compact={compact} />;
      case "worldclocks":
        return <WorldClocks ui={ui} locale={locale} h12={h12} />;
      case "countdowns":
        return <Countdowns ui={ui} locale={locale} />;
      case "shortcuts":
        return <Shortcuts ui={ui} locale={locale} icons={prefs.icons} compact={compact} />;
      case "favourites":
      case "recent":
        return <ToolShelf kind={id} locale={locale} ui={ui} />;
      case "note":
        return <QuickNote ui={ui} />;
      case "todo":
        return <Todo ui={ui} />;
      case "quote":
        return <QuoteWidget ui={ui} compact={compact} />;
      case "breathing":
        return <BreathingWidget ui={ui} compact={compact} />;
      case "habits":
        return <HabitsWidget ui={ui} locale={locale} compact={compact} />;
      case "flashcards":
        return <FlashcardsWidget ui={ui} locale={locale} compact={compact} />;
      case "news":
        return <NewsWidget ui={ui} locale={locale} compact={compact} />;
      case "radio":
        return <RadioWidget ui={ui} locale={locale} compact={compact} />;
      case "dock":
        return <Dock slot={w} />;
    }
  };
  const label = (id: WidgetId): string => {
    if (isBase(id)) return ui[`startW_${id}`] ?? id;
    if (id.startsWith("tool:")) return look.tool(toolOf(id))?.name ?? toolOf(id);
    if (id.startsWith("cat:")) return look.catName(catOf(id));
    return mode.widgets.find((w) => w.id === id)?.name || ui.startFolder;
  };
  const shown = shownRaw.filter(known);
  const modeLabel = modeName(mode, ui);
  const addWidget = useCallback(
    (slot: WidgetSlot) => {
      const cur = mode.widgets;
      const had = cur.find((w) => w.id === slot.id);
      if (had?.on) return;
      const rest = cur.filter((w) => w.id !== slot.id);
      const lastOn = rest.reduce((a, w, i) => (w.on ? i : a), -1);
      const next = { ...(had ?? {}), ...slot, on: true };
      updateMode(mode.id, { widgets: [...rest.slice(0, lastOn + 1), next, ...rest.slice(lastOn + 1)] });
    },
    [mode.id, mode.widgets],
  );
  const os: StartOS = useMemo(
    () => ({
      locale,
      ui,
      ix,
      need: () => setWantIx(true),
      tool: look.tool,
      catName: look.catName,
      modeName: modeLabel,
      openPanel: (slug) => setPanel(slug),
      openDrawer: () => setDrawer(true),
      openGallery: () => setGallery(true),
      addWidget,
      updateSlot: (id, patch) => updateMode(mode.id, { widgets: mode.widgets.map((w) => (w.id === id ? { ...w, ...patch } : w)) }),
      removeSlot: (id) => updateMode(mode.id, { widgets: mode.widgets.filter((w) => w.id !== id) }),
      hasWidget: (id) => mode.widgets.some((w) => w.id === id && w.on),
    }),
    [locale, ui, ix, look, modeLabel, addWidget, mode.id, mode.widgets],
  );
  const center = mode.valign === "center" && !editing;
  const font = mode.font === "site" ? undefined : `var(--fx-stack-${mode.font})`;

  return (
    <OSProvider value={os}>
      {shell && (
        <>
          <div data-start-shell="" hidden aria-hidden="true" suppressHydrationWarning dangerouslySetInnerHTML={{ __html: "" }} />
          <script dangerouslySetInnerHTML={{ __html: shellScript }} />
        </>
      )}
      {mounted && <Background bg={mode.bg} dim={mode.dim} still={still} dark={image} wall={wall.view} />}
      {mounted && mode.effect !== "none" && !still && <Effects kind={mode.effect} dark={image || (mode.bg !== "wallpaper" && document.documentElement.classList.contains("dark"))} />}
      {mounted && <NightLayer on={mode.night} />}
      <div ref={frame} style={room} className="motion-safe:transition-[margin,padding] motion-safe:duration-200">
      <div
        data-img={image || undefined}
        data-cards={mode.cards}
        data-radius={mode.radius}
        style={font ? { fontFamily: font } : undefined}
        className={cn(
          "group/start relative mx-auto flex w-full flex-col",
          widthClass(mode),
          compact ? "pt-4" : "pt-6 sm:pt-8",
          center && "min-h-[calc(100dvh-3rem)]",
          still && "[&_*]:!animate-none [&_*]:!transition-none",
        )}
      >
        <div data-idle={idle || undefined} className={cn("start-chrome relative z-30 flex items-center justify-between gap-2", editing && "sticky top-2 z-40 -mx-2 rounded-2xl bg-surface-page/80 p-1.5 shadow-xs backdrop-blur")}>
          <div className="flex min-w-0 items-center gap-0.5">
            {mounted ? <ModeSwitcher ui={ui} state={modes} onCustomize={() => setCustomize(true)} onManage={() => setManage(true)} onEditLayout={() => setEditing(true)} onAddWidget={() => setGallery(true)} onBrowse={() => setDesigns(true)} /> : <span className="h-9" />}
            {!editing && (
              <>
                <Link prefetch={false} href={`/${locale}/`} className={GHOST_BTN} aria-label={ui.startHome} title={ui.startHome}>
                  <Home size={16} aria-hidden="true" />
                </Link>
                <button type="button" onClick={() => setDrawer(true)} className={GHOST_BTN} aria-label={ui.startApps} title={`${ui.startApps} (Alt+Shift+A)`} aria-haspopup="dialog">
                  <LayoutGrid size={16} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
          {trial ? null : editing ? (
            <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setGallery(true)} className={cn(GHOST_BTN, "border border-border bg-surface-card/80")} aria-haspopup="dialog">
              <Plus size={15} aria-hidden="true" />
              <span className="max-sm:sr-only">{ui.startAddWidget}</span>
            </button>
            <button type="button" onClick={() => setEditing(false)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-[13px] font-semibold text-brand-on-primary shadow-xs transition-colors hover:bg-brand-primary-hover focus-visible:shadow-focus focus-visible:outline-none touch:h-11">
              <Check size={15} aria-hidden="true" />
              {ui.startEditDone}
            </button>
            </div>
          ) : (
            <div className="flex items-center gap-0.5">
              <Link prefetch={false} href={`/${locale}/bookmarks/`} className={GHOST_BTN} aria-label={ui.bmTitle} title={ui.bmTitle}>
                <Bookmark size={16} aria-hidden="true" />
              </Link>
              <button type="button" onClick={() => setCustomize(true)} className={GHOST_BTN} aria-label={ui.startCustomize} title={ui.startCustomize}>
                <SlidersHorizontal size={16} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        <h1 className="sr-only">{ui.startTitle}</h1>
        {mounted && editing && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-brand-primary/30 bg-surface-card/90 px-3.5 py-2.5 shadow-xs backdrop-blur">
            <p className="min-w-0 flex-1 text-[13px] leading-5 text-text-secondary">{ui.startEditing.replace("{mode}", modeLabel)}</p>
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] font-medium text-text-secondary" id="start-cols">
                {ui.startColumns}
              </span>
              <div className="flex rounded-lg bg-surface-section p-0.5" role="radiogroup" aria-labelledby="start-cols">
                {([1, 2, 3, 4] as Cols[]).map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={mode.cols === n}
                    onClick={() => updateMode(mode.id, { cols: n })}
                    className={cn(
                      "h-7 min-w-8 rounded-md px-2 text-[12.5px] font-semibold tabular-nums transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-9 touch:min-w-10",
                      mode.cols === n ? "bg-surface-card text-text-primary shadow-xs" : "text-text-tertiary hover:text-text-primary",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        {mounted && (
          <div
            key={mode.id}
            style={mode.scale !== 100 ? { zoom: mode.scale / 100 } : undefined}
            className={cn(!still && "animate-fade-in", compact ? "pt-4" : center ? "pt-4" : "pt-[6vh]", center && "my-auto pb-[8vh]", editing && "pb-24")}
          >
            {layout === "grid" ? (
              <StartGrid mode={editing ? mode : { ...mode, widgets: mode.widgets.filter((w) => !w.on || known(w)) }} editing={editing} ui={ui} render={render} label={label} gap={compact ? "gap-4" : "gap-x-6 gap-y-8"} onChange={(widgets) => updateMode(mode.id, { widgets })} />
            ) : (
              <TemplateLayout mode={mode} slots={shown} render={render} />
            )}
            {!shown.length && !editing && (
              <div className="flex flex-col items-center gap-3 py-16 text-center text-[14px] text-text-secondary">
                <p>{ui.startEmpty}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" className={cn(GHOST_BTN, "border border-border bg-surface-card/80")} onClick={() => setDesigns(true)}>
                    <Sparkles size={15} aria-hidden="true" />
                    {ui.startDesigns}
                  </button>
                  <button type="button" className={cn(GHOST_BTN, "border border-border bg-surface-card/80")} onClick={() => setEditing(true)}>
                    <LayoutGrid size={15} aria-hidden="true" />
                    {ui.startEditLayout}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      </div>
      {trial && (
        <div role="region" aria-label={ui.startPreviewing.replace("{name}", trial.name)} className="animate-pop-in fixed inset-x-3 top-3 z-50 mx-auto flex max-w-2xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-card/95 p-2 ps-3.5 text-text-primary shadow-2xl backdrop-blur-xl">
          <Sparkles size={16} aria-hidden="true" className="shrink-0 text-brand-primary" />
          <p className="min-w-0 flex-1 truncate text-[13.5px]">
            {ui.startPreviewing.split("{name}").map((part, i) => (
              <Fragment key={i}>
                {i > 0 && (
                  <strong className="font-semibold" dir="auto">
                    {trial.name}
                  </strong>
                )}
                {part}
              </Fragment>
            ))}
          </p>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => (setTrial(null), trial.from === "design" && setDesigns(true))} className={cn(GHOST_BTN, "gap-1.5")} title="Esc">
              <ArrowLeft size={15} aria-hidden="true" className="rtl:-scale-x-100" />
              {ui.startPreviewBack}
            </button>
            <button type="button" onClick={() => applyTrial(true)} className={cn(GHOST_BTN, "border border-border max-sm:hidden")}>
              <SlidersHorizontal size={15} aria-hidden="true" />
              {ui.startDesignCopy}
            </button>
            <button type="button" onClick={() => applyTrial(false)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-[13px] font-semibold text-brand-on-primary shadow-xs transition-colors hover:bg-brand-primary-hover focus-visible:shadow-focus focus-visible:outline-none touch:h-11">
              <Check size={15} aria-hidden="true" />
              {ui.startDesignUse}
            </button>
          </div>
        </div>
      )}
      {(customize || seen.c) && <Customize open={customize} onClose={() => setCustomize(false)} onEditLayout={() => {
            setCustomize(false);
            setEditing(true);
          }} onBrowse={() => (setCustomize(false), setDesigns(true))} onManage={() => setManage(true)} onStudio={setStudio} prefs={prefs} mode={mode} ui={ui} locale={locale} />}
      {(designs || seen.z) && (
        <DesignGallery
          open={designs}
          onClose={() => setDesigns(false)}
          onTry={(d) => tryDesign(d, ui[`startDz_${d.id}`] ?? d.id)}
          onUse={(d) => (addMode(d.data, ui[`startDz_${d.id}`] ?? d.id), setDesigns(false))}
          onCopy={(d) => (addMode(d.data, ui[`startDz_${d.id}`] ?? d.id), setDesigns(false), setCustomize(true))}
        />
      )}
      {(manage || seen.m) && <ManageModes open={manage} onClose={() => setManage(false)} ui={ui} state={modes} locale={locale} />}
      {(drawer || seen.d) && <AppDrawer open={drawer} onClose={() => setDrawer(false)} />}
      {(gallery || seen.g) && <WidgetGallery open={gallery} onClose={() => setGallery(false)} />}
      {(panel || seen.p) && <ToolPanel slug={panel} common={common} onClose={() => setPanel(null)} />}
    </OSProvider>
  );
}
