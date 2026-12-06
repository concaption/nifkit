"use client";
// The Start page (/<locale>/start/): a calm new-tab page with switchable modes (Minimal, Focus, Study, Relax,
// Night, Dashboard and custom ones). A mode decides widgets, look, default sound mix and timer profile
// (src/lib/focus/modes.ts, "nifkit:start-modes"); global settings stay in "nifkit:start" (src/lib/start.ts).
// Heavy widgets (timer, sounds, stats, clocks, countdowns, quote, breathing, habits, flashcards, news, radio)
// are separate chunks loaded only when shown.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Bookmark, Check, SlidersHorizontal } from "@/components/icons";
import { useStart, type WidgetId } from "@/lib/start";
import { activeMode, applySchedule, updateMode, useModes } from "@/lib/focus/modes";
import { anyOn, getMix, sameLevels, setMix, useMix } from "@/lib/focus/sounds";
import { setProfile } from "@/lib/focus/pomodoro";
import { loadedAmbient, stopAmbient } from "@/lib/focus/player";
import { cn } from "@/lib/utils";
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
import { GHOST_BTN, type Ui } from "./widgets/common";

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

/** Seconds without pointer movement before the header controls fade out (pointer devices only, see globals.css). */
const IDLE_MS = 2500;

export default function StartPage({ locale, ui }: { locale: string; ui: Ui }) {
  const prefs = useStart();
  const modes = useModes();
  const mode = activeMode(modes);
  const mix = useMix();
  const [mounted, setMounted] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [manage, setManage] = useState(false);
  const [editing, setEditing] = useState(false);
  const [idle, setIdle] = useState(false);
  // Load the sheets' code on first open, then keep them mounted so closing animates and restores focus.
  const [seen, setSeen] = useState({ c: false, m: false });
  useEffect(() => {
    if (customize || manage) setSeen((s) => ({ c: s.c || customize, m: s.m || manage }));
  }, [customize, manage]);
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

  // Schedule: check now and every 30 s (switches only when a new time slot starts).
  useEffect(() => {
    if (!modes.schedule.on) return;
    applySchedule();
    const t = setInterval(() => applySchedule(), 30000);
    return () => clearInterval(t);
  }, [modes.schedule.on, modes.schedule.rules]);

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

  const render = (id: WidgetId): ReactNode => {
    switch (id) {
      case "clock":
        return <Greeting locale={locale} ui={ui} name={prefs.name} hour={prefs.clock} onImage={image} compact={compact} style={mode.clockStyle} still={still} />;
      case "search":
        return <StartSearch locale={locale} ui={ui} engine={prefs.engine} />;
      case "onething":
        return <OneThing ui={ui} />;
      case "pomodoro":
        return <PomodoroWidget ui={ui} modeId={mode.id} titleCountdown={mode.titleCountdown} compact={compact} />;
      case "sounds":
        return <SoundsWidget ui={ui} compact={compact} sleep={mode.night ? 30 : undefined} />;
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
    }
  };
  const shown = mode.widgets.filter((w) => w.on);
  const modeLabel = modeName(mode, ui);
  const center = mode.valign === "center" && !editing;
  const font = mode.font === "site" ? undefined : `var(--fx-stack-${mode.font})`;

  return (
    <>
      {mounted && <Background bg={mode.bg} dim={mode.dim} still={still} dark={image} wall={wall.view} />}
      {mounted && mode.effect !== "none" && !still && <Effects kind={mode.effect} dark={image || (mode.bg !== "wallpaper" && document.documentElement.classList.contains("dark"))} />}
      {mounted && <NightLayer on={mode.night} />}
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
          {mounted ? <ModeSwitcher ui={ui} state={modes} onCustomize={() => setCustomize(true)} onManage={() => setManage(true)} onEditLayout={() => setEditing(true)} /> : <span className="h-9" />}
          {editing ? (
            <button type="button" onClick={() => setEditing(false)} className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-[13px] font-semibold text-brand-on-primary shadow-xs transition-colors hover:bg-brand-primary-hover focus-visible:shadow-focus focus-visible:outline-none touch:h-11">
              <Check size={15} aria-hidden="true" />
              {ui.startEditDone}
            </button>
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
            <StartGrid mode={mode} editing={editing} ui={ui} render={render} gap={compact ? "gap-4" : "gap-x-6 gap-y-8"} onChange={(widgets) => updateMode(mode.id, { widgets })} />
            {!shown.length && !editing && (
              <p className="py-16 text-center text-[14px] text-text-secondary">
                <button type="button" className="font-medium text-brand-primary hover:underline" onClick={() => setEditing(true)}>
                  {ui.startEditLayout}
                </button>
              </p>
            )}
          </div>
        )}
      </div>
      {(customize || seen.c) && <Customize open={customize} onClose={() => setCustomize(false)} onEditLayout={() => {
            setCustomize(false);
            setEditing(true);
          }} prefs={prefs} mode={mode} ui={ui} locale={locale} />}
      {(manage || seen.m) && <ManageModes open={manage} onClose={() => setManage(false)} ui={ui} state={modes} locale={locale} />}
    </>
  );
}
