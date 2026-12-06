"use client";
// Shared prayer-bead counter (tasbih, japa mala, rosary decades, simran, omer, chaplet...). A big tap
// target that also answers Space, Enter and the up arrow; a target per round (33 / 99 / 100 / 108 /
// custom) with completed rounds; optional vibration, a soft chime at the end of a round and a screen
// wake lock; and a session history. Everything is remembered on this device under `storageKey`.
//
//   <BeadCounter storageKey="tasbih" presets={PRESETS} tx={beadTx(t)} lang={lang} />
//
// Presets carry the original-script text first (Arabic, Devanagari, Gurmukhi...), then a transliteration
// and a gloss. Never put scripture in a preset that the community would not recite as a counted phrase.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Minus, RotateCcw, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";

export type BeadPreset = {
  id: string;
  /** Short name in the UI language. */
  label: string;
  /** Text in the original script, shown large. */
  text?: string;
  /** Transliteration in Latin letters. */
  translit?: string;
  /** Meaning in the UI language. */
  gloss?: string;
  /** Default count per round for this preset. */
  target: number;
  /** BCP-47 language and direction of `text` (e.g. "ar" + "rtl", "pa" + "ltr"). */
  lang?: string;
  dir?: "rtl" | "ltr";
};

export type BeadTx = {
  preset: string;
  target: string;
  custom: string;
  count: string;
  rounds: string;
  total: string;
  tapHint: string;
  undo: string;
  reset: string;
  vibrate: string;
  sound: string;
  keepAwake: string;
  history: string;
  noHistory: string;
  clearHistory: string;
  roundDone: string;
};

/** Counter strings from a tool's t (keys: beadPreset, beadTarget, beadCustom, beadCount, beadRounds, beadTotal, beadTapHint,
 * beadUndo, beadReset, beadVibrate, beadSound, beadKeepAwake, beadHistory, beadNoHistory, beadClearHistory, beadRoundDone). */
export function beadTx(t: Record<string, string>): BeadTx {
  return {
    preset: t.beadPreset,
    target: t.beadTarget,
    custom: t.beadCustom,
    count: t.beadCount,
    rounds: t.beadRounds,
    total: t.beadTotal,
    tapHint: t.beadTapHint,
    undo: t.beadUndo,
    reset: t.beadReset,
    vibrate: t.beadVibrate,
    sound: t.beadSound,
    keepAwake: t.beadKeepAwake,
    history: t.beadHistory,
    noHistory: t.beadNoHistory,
    clearHistory: t.beadClearHistory,
    roundDone: t.beadRoundDone,
  };
}

type State = { preset: string; target: number; count: number; rounds: number; total: number; vibrate: boolean; sound: boolean; awake: boolean };
type Session = { at: number; preset: string; total: number; rounds: number };

const TARGETS = [33, 99, 100, 108];

function load<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return v && typeof v === "object" ? { ...fallback, ...v } : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage blocked */
  }
}

/** A short soft chime on the AudioContext (no samples). */
function chime(ctx: AudioContext, strong: boolean) {
  const t = ctx.currentTime;
  for (const [f, a] of strong ? ([[660, 0.25], [990, 0.12], [1320, 0.06]] as const) : ([[1200, 0.05]] as const)) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(a, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (strong ? 1.6 : 0.08));
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + (strong ? 1.7 : 0.1));
  }
}

export function BeadCounter({ storageKey, presets, tx, lang, targets = TARGETS }: { storageKey: string; presets: BeadPreset[]; tx: BeadTx; lang: string; targets?: number[] }) {
  const key = `nifkit:beads:${storageKey}`;
  const hkey = `${key}:history`;
  const first = presets[0];
  const [s, setS] = useState<State>({ preset: first?.id ?? "", target: first?.target ?? 33, count: 0, rounds: 0, total: 0, vibrate: true, sound: false, awake: true });
  const [history, setHistory] = useState<Session[]>([]);
  const [flash, setFlash] = useState(false);
  const undoStack = useRef<State[]>([]);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    setS((cur) => load(key, cur));
    setHistory(load<{ list: Session[] }>(hkey, { list: [] }).list);
  }, [key, hkey]);

  const update = useCallback(
    (fn: (cur: State) => State) =>
      setS((cur) => {
        const next = fn(cur);
        save(key, next);
        return next;
      }),
    [key],
  );

  const preset = presets.find((p) => p.id === s.preset) ?? first;
  const nf = useMemo(() => {
    try {
      return new Intl.NumberFormat(lang);
    } catch {
      return new Intl.NumberFormat("en");
    }
  }, [lang]);

  const sRef = useRef(s);
  sRef.current = s;
  const tap = useCallback(() => {
    // Side effects (vibration, sound) run once here, outside the state updater.
    const cur = sRef.current;
    undoStack.current = [...undoStack.current.slice(-49), cur];
    const count = cur.count + 1;
    const done = cur.target > 0 && count >= cur.target;
    if (cur.vibrate && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(done ? [60, 60, 120] : 12);
    if (cur.sound) {
      try {
        audio.current ??= new AudioContext();
        chime(audio.current, done);
      } catch {
        /* no audio */
      }
    }
    if (done) {
      setFlash(true);
      setTimeout(() => setFlash(false), 900);
    }
    const next = { ...cur, count: done ? 0 : count, rounds: cur.rounds + (done ? 1 : 0), total: cur.total + 1 };
    sRef.current = next;
    update(() => next);
  }, [update]);

  const undo = () => {
    const prev = undoStack.current.pop();
    if (prev) update((cur) => ({ ...cur, count: prev.count, rounds: prev.rounds, total: prev.total }));
  };

  const reset = () => {
    if (s.total > 0) {
      const list = [{ at: Date.now(), preset: s.preset, total: s.total, rounds: s.rounds }, ...history].slice(0, 50);
      setHistory(list);
      save(hkey, { list });
    }
    undoStack.current = [];
    update((cur) => ({ ...cur, count: 0, rounds: 0, total: 0 }));
  };

  // Keyboard: Space, Enter or arrow up anywhere on the page counts (unless typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.closest("input, textarea, select, [contenteditable], [role=listbox], [role=combobox], button") || e.repeat)) return;
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp") {
        e.preventDefault();
        tap();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tap]);

  // Keep the screen on while counting.
  useEffect(() => {
    if (!s.awake || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const get = async () => {
      try {
        if (document.visibilityState === "visible") lock = await (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen");
        if (!alive) lock?.release();
      } catch {
        /* denied or unsupported */
      }
    };
    get();
    const vis = () => document.visibilityState === "visible" && get();
    document.addEventListener("visibilitychange", vis);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", vis);
      lock?.release().catch(() => {});
    };
  }, [s.awake]);

  const pct = s.target > 0 ? s.count / s.target : 0;
  const R = 46;
  const C = 2 * Math.PI * R;
  const isCustom = !targets.includes(s.target);

  return (
    <div className="space-y-4">
      <div className="panel grid gap-3 sm:grid-cols-2">
        {presets.length > 1 && (
          <Select
            label={tx.preset}
            value={s.preset}
            onChange={(v) => {
              const p = presets.find((x) => x.id === v);
              if (p) update((cur) => ({ ...cur, preset: v, target: p.target, count: 0 }));
            }}
            options={presets.map((p) => ({ value: p.id, label: p.label, description: p.translit }))}
          />
        )}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <Select
              label={tx.target}
              value={isCustom ? "custom" : String(s.target)}
              onChange={(v) => update((cur) => ({ ...cur, target: v === "custom" ? (isCustom ? cur.target : 1000) : +v, count: 0 }))}
              options={[...targets.map((n) => ({ value: String(n), label: nf.format(n) })), { value: "custom", label: tx.custom }]}
              searchable={false}
            />
          </div>
          {isCustom && (
            <div className="w-28">
              <NumberField label={tx.custom} value={s.target} min={1} max={100000} onChange={(v) => update((cur) => ({ ...cur, target: Math.max(1, Math.round(v ?? 1)), count: 0 }))} />
            </div>
          )}
        </div>
      </div>

      {preset && (preset.text || preset.translit || preset.gloss) && (
        <div className="panel space-y-1 text-center">
          {preset.text && (
            <p lang={preset.lang} dir={preset.dir ?? "auto"} className="text-2xl leading-relaxed text-text-primary sm:text-3xl">
              {preset.text}
            </p>
          )}
          {preset.translit && <p className="text-sm italic text-text-secondary">{preset.translit}</p>}
          {preset.gloss && <p className="text-sm text-text-tertiary">{preset.gloss}</p>}
        </div>
      )}

      <div className="flex flex-col items-center gap-3">
        <button
          type="button"
          onClick={tap}
          aria-label={`${tx.count}: ${s.count} / ${s.target}. ${tx.tapHint}`}
          className={cn(
            "relative grid aspect-square w-full max-w-[18rem] touch-manipulation select-none place-items-center rounded-full border border-border bg-surface-card shadow-card transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-primary/40",
            flash && "ring-4 ring-semantic-success/50",
          )}
        >
          <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="3" className="stroke-border" />
            <circle cx="50" cy="50" r={R} fill="none" strokeWidth="3.5" strokeLinecap="round" className="stroke-brand-primary transition-[stroke-dashoffset] duration-150" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} />
          </svg>
          <span className="relative flex flex-col items-center">
            <span className="text-6xl font-semibold tabular-nums text-text-primary" aria-live="polite">
              {nf.format(s.count)}
            </span>
            <span className="text-sm text-text-tertiary">/ {nf.format(s.target)}</span>
          </span>
        </button>
        <p className="text-xs text-text-tertiary">{flash ? tx.roundDone : tx.tapHint}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button type="button" variant="secondary" size="sm" className="gap-1.5" onClick={undo}>
            <Minus size={15} aria-hidden="true" />
            {tx.undo}
          </Button>
          <Button type="button" variant="secondary" size="sm" className="gap-1.5" onClick={reset}>
            <RotateCcw size={15} aria-hidden="true" />
            {tx.reset}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="panel text-center">
          <p className="text-xs text-text-tertiary">{tx.rounds}</p>
          <p className="text-2xl font-semibold tabular-nums text-text-primary">{nf.format(s.rounds)}</p>
        </div>
        <div className="panel text-center">
          <p className="text-xs text-text-tertiary">{tx.total}</p>
          <p className="text-2xl font-semibold tabular-nums text-text-primary">{nf.format(s.total)}</p>
        </div>
      </div>

      <div className="panel flex flex-wrap gap-x-6 gap-y-3">
        <Switch checked={s.vibrate} onChange={(v) => update((cur) => ({ ...cur, vibrate: v }))} label={tx.vibrate} />
        <Switch checked={s.sound} onChange={(v) => update((cur) => ({ ...cur, sound: v }))} label={tx.sound} />
        <Switch checked={s.awake} onChange={(v) => update((cur) => ({ ...cur, awake: v }))} label={tx.keepAwake} />
      </div>

      <section className="panel space-y-2" aria-label={tx.history}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{tx.history}</h2>
          {history.length > 0 && (
            <IconButton
              label={tx.clearHistory}
              variant="danger"
              size="sm"
              onClick={() => {
                setHistory([]);
                save(hkey, { list: [] });
              }}
            >
              <Trash2 size={15} />
            </IconButton>
          )}
        </div>
        {history.length ? (
          <ul className="divide-y divide-border text-sm">
            {history.map((h) => (
              <li key={h.at} className="flex flex-wrap justify-between gap-2 py-2">
                <span className="text-text-secondary">{new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(h.at)}</span>
                <span className="text-text-primary">
                  {presets.find((p) => p.id === h.preset)?.label ?? ""} · {nf.format(h.total)} · {tx.rounds} {nf.format(h.rounds)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-text-tertiary">{tx.noHistory}</p>
        )}
      </section>
    </div>
  );
}
