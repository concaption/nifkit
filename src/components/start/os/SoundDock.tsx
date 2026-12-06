"use client";
// Ambient sounds as a compact bottom dock (Relax, Night and Study templates): play / pause, round toggles for a
// few sounds, master volume, an optional sleep timer, and "All sounds" opening the full mixer above the dock.
// Same store and engine as the full mixer ("nifkit:focus-mix"); nothing autoplays.
import { useEffect, useRef, useState } from "react";
import { Moon, Pause, Play, SlidersHorizontal } from "@/components/icons";
import { Slider } from "@/components/ui/Slider";
import Mixer, { ICON } from "@/components/start/focus/Mixer";
import { SOUNDS, anyOn, setMix, useMix, type SoundId } from "@/lib/focus/sounds";
import { loadAmbient, loadedAmbient, toggleAmbient, useAmbient } from "@/lib/focus/player";
import { cn } from "@/lib/utils";
import { CARD, pick, type Ui } from "../widgets/common";

const SLEEPS = [0, 15, 30, 60, 90];
const SHOW = 6;

export default function SoundDock({ ui, sleep }: { ui: Ui; sleep?: number }) {
  const s = pick(ui, "startF_");
  const mix = useMix();
  const amb = useAmbient();
  const [full, setFull] = useState(false);
  const [sleepPick, setSleepPick] = useState(sleep ?? 0);
  const [now, setNow] = useState(() => Date.now());
  const box = useRef<HTMLDivElement>(null);
  const levels = mix.levels;
  useEffect(() => {
    const id = window.setTimeout(() => void loadAmbient(), 2000);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!amb.sleepEnd) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [amb.sleepEnd]);
  useEffect(() => {
    if (!full) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setFull(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.preventDefault(), setFull(false));
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [full]);
  const ids = SOUNDS as readonly SoundId[];
  const tiles = ids.filter((id, i) => i < SHOW || (levels[id] ?? 0) > 0);
  const name = (id: SoundId) => s[`s_${id}`] ?? id;
  const toggle = (id: SoundId) => setMix({ levels: { ...levels, [id]: (levels[id] ?? 0) > 0 ? 0 : 45 } });
  const play = () => {
    if (!amb.playing && !anyOn(levels)) setMix({ levels: { ...levels, [ids[0]]: 45 } });
    const starting = !amb.playing;
    toggleAmbient(s.mediaTitle);
    if (starting && sleepPick > 0) void loadAmbient().then((e) => e.sleep(sleepPick));
  };
  const nextSleep = () => {
    const v = SLEEPS[(SLEEPS.indexOf(sleepPick) + 1) % SLEEPS.length];
    setSleepPick(v);
    const e = loadedAmbient();
    if (e?.state.playing) e.sleep(v || null);
  };
  const left = amb.sleepEnd ? Math.max(0, amb.sleepEnd - now) : 0;
  const mmss = `${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")}`;
  const round = "grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-11 touch:w-11";
  return (
    <div ref={box} className="relative mx-auto w-fit max-w-full">
      {full && (
        <div className={cn(CARD, "animate-pop-in fixed inset-x-4 bottom-24 z-40 mx-auto max-h-[60dvh] max-w-xl overflow-y-auto !bg-surface-card p-4 shadow-2xl")} role="dialog" aria-label={ui.startW_sounds}>
          <Mixer s={s} compact collapse={9} defaultSleep={sleep} />
        </div>
      )}
      <div role="group" aria-label={ui.startW_sounds} className="start-dock flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-border bg-surface-card/75 p-1.5 shadow-2xl backdrop-blur-xl [scrollbar-width:none]">
        <button type="button" onClick={play} aria-pressed={amb.playing} aria-label={amb.playing ? s.pause : s.play} title={amb.playing ? s.pause : s.play} className={cn(round, "bg-brand-primary text-brand-on-primary hover:bg-brand-primary-hover")}>
          {amb.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" className="ms-0.5" />}
        </button>
        {tiles.map((id, i) => {
          const I = ICON[id];
          const on = (levels[id] ?? 0) > 0;
          // Phones: keep play, sleep and "All sounds" in view; extra sounds live in the full mixer.
          return (
            <button key={id} type="button" aria-pressed={on} aria-label={name(id)} title={name(id)} onClick={() => toggle(id)} className={cn(round, i >= 2 && !on && "max-sm:hidden", on ? "bg-brand-primary-light text-brand-primary" : "text-text-tertiary hover:bg-surface-section hover:text-text-primary")}>
              <I size={17} aria-hidden="true" />
            </button>
          );
        })}
        <span className="mx-1 h-6 w-px shrink-0 bg-border max-sm:hidden" aria-hidden="true" />
        <div className="w-24 shrink-0 px-1 max-sm:hidden">
          <Slider value={mix.master} onChange={(v) => setMix({ master: v })} min={0} max={100} showValue={false} thumbLabel={s.master} />
        </div>
        {sleep != null && (
          <button type="button" onClick={nextSleep} title={s.sleep} aria-label={`${s.sleep}: ${sleepPick ? f(s.minutes, sleepPick) : s.sleepOff}`} className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-medium tabular-nums transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-11", sleepPick ? "text-text-primary" : "text-text-tertiary", "hover:bg-surface-section")}>
            <Moon size={15} aria-hidden="true" />
            {amb.sleepEnd ? mmss : sleepPick ? f(s.minutes, sleepPick) : s.sleepOff}
          </button>
        )}
        <button type="button" onClick={() => setFull((v) => !v)} aria-expanded={full} aria-label={ui.startAllSounds} title={ui.startAllSounds} className={cn(round, "text-text-secondary hover:bg-surface-section hover:text-text-primary aria-expanded:bg-surface-section")}>
          <SlidersHorizontal size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
const f = (t: string | undefined, n: number) => (t ?? "{n}").replace("{n}", String(n));
