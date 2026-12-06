"use client";
// Ambient sound mixer UI, used by the Start page "Ambient sounds" widget and the focus pack tools.
// Settings live in "nifkit:focus-mix" (lib/focus/sounds.ts); the engine loads on first play. Recorded sounds
// download when first turned on (spinner on the tile); credits for the CC0 recordings are linked below.
import { useEffect, useMemo, useState } from "react";
import { Activity, BookOpen, Building, ChevronDown, Cloud, CloudDownload, Compass, Cookie, Flame, Headphones, Heart, Infinity as InfinityIcon, Keyboard, Loader2, Map as MapIcon, Moon, Pause, Play, Plus, Radio, RotateCw, Smile, Sparkline, Sun, Trash2, X, Zap } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { PRESETS, SOUNDS, anyOn, newId, sameLevels, setMix, useMix, type Band, type Levels, type SoundId } from "@/lib/focus/sounds";
import { loadAmbient, loadedAmbient, toggleAmbient, useAmbient } from "@/lib/focus/player";
import type { IconComponent } from "@/components/icons";
import { cn } from "@/lib/utils";

type S = Record<string, string>;
// Explicit map (not `import *`) so only these icons land in the chunk.
export const ICON: Record<SoundId, IconComponent> = {
  rain: Cloud,
  heavyRain: CloudDownload,
  thunder: Zap,
  wind: InfinityIcon,
  ocean: Activity,
  stream: Sparkline,
  fire: Flame,
  birds: Sun,
  forest: Compass,
  crickets: Moon,
  cafe: Cookie,
  library: BookOpen,
  keyboard: Keyboard,
  train: MapIcon,
  city: Building,
  purr: Smile,
  fan: RotateCw,
  white: Radio,
  pink: Radio,
  brown: Radio,
  heart: Heart,
  binaural: Headphones,
};
const CREDITS = "/sounds/ambient/CREDITS.txt";
const f = (s: string | undefined, v: Record<string, string | number>) => (s ?? "").replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export default function Mixer({
  s,
  compact = false,
  sounds = SOUNDS as unknown as SoundId[],
  showPresets = true,
  defaultSleep,
  title,
  collapse,
}: {
  s: S;
  compact?: boolean;
  /** Limit the tiles (use-case pages show a few). */
  sounds?: SoundId[];
  showPresets?: boolean;
  /** Sleep timer minutes to pick when playback starts (e.g. baby white noise). */
  defaultSleep?: number;
  /** Media Session title. */
  title?: string;
  /** Show only this many tiles (plus any that are on) until "More sounds" is pressed. */
  collapse?: number;
}) {
  const mix = useMix();
  const amb = useAmbient();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [all, setAll] = useState(false);
  const [sleepPick, setSleepPick] = useState(String(defaultSleep ?? 0));
  const levels = mix.levels;

  // Load the engine once the mixer is on screen and the browser is idle, so the first play is instant.
  useEffect(() => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    const id = ric ? ric(() => void loadAmbient()) : window.setTimeout(() => void loadAmbient(), 1500);
    return () => {
      if (!ric) clearTimeout(id);
    };
  }, []);
  useEffect(() => {
    if (!amb.sleepEnd) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [amb.sleepEnd]);

  const setLevel = (id: SoundId, v: number) => setMix({ levels: { ...levels, [id]: v } });
  const toggle = (id: SoundId) => setLevel(id, (levels[id] ?? 0) > 0 ? 0 : 45);
  const on = (sounds as SoundId[]).filter((id) => (levels[id] ?? 0) > 0);
  const preset = useMemo(() => PRESETS.find((p) => sameLevels(p.levels, levels))?.id ?? "", [levels]);
  const name4 = (id: SoundId) => s[`s_${id}`] ?? id;
  const play = () => {
    if (!amb.playing && !anyOn(levels)) setMix({ levels: { ...levels, [sounds[0]]: 45 } });
    const starting = !amb.playing;
    toggleAmbient(title ?? s.mediaTitle);
    if (starting && +sleepPick > 0) void loadAmbient().then((e) => e.sleep(+sleepPick));
  };
  const apply = (l: Levels) => setMix({ levels: l });
  const sleepLeft = amb.sleepEnd ? Math.max(0, amb.sleepEnd - now) : 0;
  const mmss = `${Math.floor(sleepLeft / 60000)}:${String(Math.floor((sleepLeft % 60000) / 1000)).padStart(2, "0")}`;

  return (
    <div className={cn("@container space-y-4", compact && "space-y-3")}>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" size={compact ? "md" : "lg"} className="min-w-28 gap-2" onClick={play} aria-pressed={amb.playing}>
          {amb.playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          {amb.playing ? s.pause : s.play}
        </Button>
        <div className="min-w-40 flex-1">
          <Slider label={s.master} value={mix.master} onChange={(v) => setMix({ master: v })} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={s.master} />
        </div>
      </div>
      {!amb.playing && !collapse && <p className="text-[12.5px] text-text-tertiary">{s.tapToPlay}</p>}

      <ul className={cn("grid gap-2", compact ? "grid-cols-3 @xl:grid-cols-4 @2xl:grid-cols-5" : "grid-cols-2 @xl:grid-cols-3 @3xl:grid-cols-4")}>
        {(sounds as SoundId[]).filter((id, i) => all || !collapse || i < collapse || (levels[id] ?? 0) > 0).map((id) => {
          const loading = amb.loading.includes(id);
          const Icon = loading ? Loader2 : ICON[id];
          const active = (levels[id] ?? 0) > 0;
          return (
            <li key={id}>
              <button
                type="button"
                aria-pressed={active}
                aria-busy={loading || undefined}
                title={loading ? f(s.loadingOf, { name: name4(id) }) : undefined}
                onClick={() => toggle(id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-xl border px-2.5 text-start text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                  compact ? "h-11" : "h-12",
                  active ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                )}
              >
                <Icon size={16} aria-hidden="true" className={cn("shrink-0", active ? "text-brand-primary" : "text-text-tertiary", loading && "motion-safe:animate-spin")} />
                <span className="min-w-0 flex-1 truncate">{name4(id)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {!!collapse && sounds.length > collapse && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="-mt-1 inline-flex items-center gap-1 rounded-md text-[12.5px] font-medium text-text-secondary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
          <ChevronDown size={14} aria-hidden="true" className={cn("transition-transform", all && "rotate-180")} />
          {all ? s.fewerSounds : f(s.moreSounds, { n: sounds.filter((id, i) => i >= collapse && !((levels[id] ?? 0) > 0)).length })}
        </button>
      )}

      {on.length > 0 && (
        <ul className="space-y-2.5">
          {on.map((id) => (
            <li key={id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Slider label={name4(id)} value={levels[id] ?? 0} onChange={(v) => setLevel(id, Math.max(1, v))} min={1} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={f(s.volumeOf, { name: name4(id) })} />
              </div>
              <IconButton label={f(s.turnOff, { name: name4(id) })} size="sm" onClick={() => setLevel(id, 0)} className="mt-5">
                <X aria-hidden="true" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      {amb.failed.length > 0 && (
        <p className="text-[12.5px] text-text-secondary" role="status">
          {f(s.loadFailed, { names: amb.failed.map(name4).join(", ") })}
        </p>
      )}

      {(levels.binaural ?? 0) > 0 && (
        <div className="rounded-xl border border-border bg-surface-section p-3">
          <Segmented
            value={mix.band}
            onChange={(b: Band) => setMix({ band: b })}
            label={s.band}
            showLabel
            size="sm"
            options={[
              { value: "alpha", label: s.bandAlpha },
              { value: "beta", label: s.bandBeta },
              { value: "theta", label: s.bandTheta },
            ]}
          />
          <p className="mt-2 text-[12.5px] text-text-secondary">{s.headphones}</p>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        {showPresets && (
          <Select
            size="sm"
            label={s.presets}
            value={preset}
            placeholder={s.noPreset}
            containerClassName="w-44"
            onChange={(id) => {
              const p = PRESETS.find((x) => x.id === id);
              if (p) apply(p.levels);
            }}
            options={PRESETS.map((p) => ({ value: p.id, label: s[`p_${p.id}`] ?? p.id }))}
          />
        )}
        <Select
          size="sm"
          label={s.sleep}
          value={sleepPick}
          containerClassName="w-36"
          onChange={(v) => {
            setSleepPick(v);
            const e = loadedAmbient();
            if (e?.state.playing) e.sleep(+v || null);
          }}
          options={[{ value: "0", label: s.sleepOff }, ...[15, 30, 60, 90].map((m) => ({ value: String(m), label: f(s.minutes, { n: m }) }))]}
        />
        <div className="flex h-9 items-center gap-2" title={s.animateHint}>
          <Switch checked={mix.animate} onChange={(v) => setMix({ animate: v })} label={s.animate} size="sm" />
        </div>
      </div>
      {amb.sleepEnd && (
        <p className="text-[12.5px] tabular-nums text-text-secondary" role="status">
          {f(s.stopsIn, { t: mmss })}
        </p>
      )}

      {showPresets && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {mix.saved.map((m) => (
              <span key={m.id} className="inline-flex items-center rounded-full border border-border bg-surface-card ps-3 text-[12.5px] text-text-primary">
                <button type="button" className="py-1 font-medium hover:text-brand-primary" onClick={() => apply(m.levels)} dir="auto">
                  {m.name}
                </button>
                <IconButton label={f(s.deleteMix, { name: m.name })} size="sm" onClick={() => setMix({ saved: mix.saved.filter((x) => x.id !== m.id) })} className="!h-7 !w-7">
                  <Trash2 aria-hidden="true" />
                </IconButton>
              </span>
            ))}
            {naming ? (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!name.trim()) return;
                  setMix({ saved: [...mix.saved, { id: newId(), name: name.trim().slice(0, 40), levels: { ...levels } }].slice(-50) });
                  setName("");
                  setNaming(false);
                }}
              >
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={s.mixName} aria-label={s.mixName} maxLength={40} dir="auto" className="field h-8 w-40 text-[13px]" />
                <Button size="sm" variant="primary" type="submit" disabled={!name.trim()}>
                  {s.saveMix}
                </Button>
                <IconButton label={s.cancel} size="sm" onClick={() => setNaming(false)}>
                  <X aria-hidden="true" />
                </IconButton>
              </form>
            ) : (
              anyOn(levels) && (
                <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setNaming(true)}>
                  <Plus size={14} aria-hidden="true" />
                  {s.saveMix}
                </Button>
              )
            )}
          </div>
        </div>
      )}
      <p className="text-[12px] leading-5 text-text-tertiary">
        {s.synthNote} {s.creditsNote}{" "}
        <a href={CREDITS} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-text-primary">
          {s.credits}
        </a>
      </p>
    </div>
  );
}
