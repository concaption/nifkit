"use client";
// The Start page (/<locale>/start/): a calm new-tab page with switchable modes (Minimal, Focus, Study, Relax,
// Night, Dashboard and custom ones). A mode decides widgets, look, default sound mix and timer profile
// (src/lib/focus/modes.ts, "nifkit:start-modes"); global settings stay in "nifkit:start" (src/lib/start.ts).
// Heavy widgets (timer, sounds, stats, clocks, countdowns, quote, breathing, habits, flashcards, news, radio)
// are separate chunks loaded only when shown.
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Bookmark, SlidersHorizontal } from "@/components/icons";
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
import Background, { NightLayer } from "./modes/Background";
import ModeSwitcher from "./modes/ModeSwitcher";
import type { Ui } from "./widgets/common";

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
const ManageModes = dynamic(() => import("./modes/ManageModes"), { ssr: false });

const TOP_BTN =
  "inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-surface-card/85 px-3 text-[13px] font-medium text-text-secondary shadow-xs backdrop-blur transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-11";

export default function StartPage({ locale, ui }: { locale: string; ui: Ui }) {
  const prefs = useStart();
  const modes = useModes();
  const mode = activeMode(modes);
  const mix = useMix();
  const [mounted, setMounted] = useState(false);
  const [customize, setCustomize] = useState(false);
  const [manage, setManage] = useState(false);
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

  const image = mode.bg === "image";
  const compact = mode.density === "compact";
  const still = mode.night;
  const h12 = prefs.clock === "auto" ? undefined : prefs.clock === "12";

  const render = (id: WidgetId): ReactNode => {
    switch (id) {
      case "clock":
        return <Greeting locale={locale} ui={ui} name={prefs.name} hour={prefs.clock} onImage={image || mode.bg === "night"} compact={compact} style={mode.clockStyle} still={still} />;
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

  return (
    <>
      {mounted && <Background bg={mode.bg} dim={mode.dim} still={still} />}
      {mounted && <NightLayer on={mode.night} />}
      <div
        data-img={image || mode.bg === "night" || undefined}
        className={cn("group/start relative mx-auto max-w-3xl", compact ? "pt-4" : "pt-6 sm:pt-8", still && "[&_*]:!animate-none [&_*]:!transition-none")}
      >
        <div className="flex items-center justify-between gap-2">
          {mounted ? <ModeSwitcher ui={ui} state={modes} onCustomize={() => setCustomize(true)} onManage={() => setManage(true)} /> : <span className="h-9" />}
          <div className="flex items-center gap-2">
            <Link href={`/${locale}/bookmarks/`} className={TOP_BTN} aria-label={ui.bmTitle}>
              <Bookmark size={15} aria-hidden="true" />
              <span className="hidden sm:inline">{ui.bmTitle}</span>
            </Link>
            <button type="button" onClick={() => setCustomize(true)} className={TOP_BTN} aria-label={ui.startCustomize}>
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span className="hidden sm:inline">{ui.startCustomize}</span>
            </button>
          </div>
        </div>
        <h1 className="sr-only">{ui.startTitle}</h1>
        {mounted && (
          <div key={mode.id} className={cn("flex flex-col", !still && "animate-fade-in", compact ? "gap-5 pt-4" : "gap-8 pt-[6vh]")}>
            {shown.map((w) => (
              <div key={w.id}>{render(w.id)}</div>
            ))}
            {!shown.length && (
              <p className="py-16 text-center text-[14px] text-text-secondary">
                <button type="button" className="font-medium text-brand-primary hover:underline" onClick={() => setCustomize(true)}>
                  {ui.startCustomize}
                </button>
              </p>
            )}
          </div>
        )}
      </div>
      {(customize || seen.c) && <Customize open={customize} onClose={() => setCustomize(false)} prefs={prefs} mode={mode} ui={ui} locale={locale} />}
      {(manage || seen.m) && <ManageModes open={manage} onClose={() => setManage(false)} ui={ui} state={modes} locale={locale} />}
    </>
  );
}
