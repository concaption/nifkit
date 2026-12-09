"use client";
// Chromatic and instrument tuner. Research and spec: memory/discovery/tool-research/tuner.md (private repo).
// The microphone is analysed in this tab (McLeod pitch method plus spectral refinement of the fundamental, in
// _kit-audio/pitch.ts) and never recorded or sent anywhere.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ValueSlider } from "@/components/ui/ValueSlider";
import { Check as CheckIcon, Mic, MicOff, Play } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, ErrorText, MoreOptions, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { getCtx, hasMic, micErrorKey, openMic, type MicSession } from "./_kit-audio/audio";
import { INSTRUMENTS, cents, closestString, midiToFreq, nearestNote, noteLetter, noteName, octaveOf, parseNotes, type NoteNaming } from "./_kit-audio/notes";
import { PitchStabilizer, detectPitch, rms } from "./_kit-audio/pitch";
import { playTone, type MelodicId } from "./_kit-audio/voices";
import { CentsHistory, Strobe, TunerNeedle } from "./_kit-audio/TunerDisplay";

type View = "needle" | "strobe";
type RefSound = "pluck" | "piano" | "sine";
const INST_IDS = ["chromatic", ...INSTRUMENTS.map((i) => i.id), "custom"];

export default function Tuner({ t, c }: ToolProps) {
  const [inst, setInst] = useState("chromatic");
  const [tuning, setTuning] = useState("standard");
  const [custom, setCustom] = useState("E2 A2 D3 G3 B3 E4");
  const [a4, setA4] = useState(440);
  const [naming, setNaming] = useState<NoteNaming>("sharp");
  const [view, setView] = useState<View>("needle");
  const [refSound, setRefSound] = useState<RefSound>("pluck");
  const [tolerance, setTolerance] = useState(5);
  const [auto, setAuto] = useState(true);
  const [locked, setLocked] = useState<number | null>(null);

  const [listening, setListening] = useState(false);
  const [err, setErr] = useState("");
  const [reading, setReading] = useState<{ freq: number; stable: boolean } | null>(null);
  const [level, setLevel] = useState(0);
  const [done, setDone] = useState<Set<number>>(new Set());
  const history = useRef<{ t: number; c: number | null }[]>([]);
  const [histTick, setHistTick] = useState(0);

  useUrlState({
    instrument: { value: inst, set: (v: string) => INST_IDS.includes(v) && setInst(v), default: "chromatic" },
    tuning: { value: tuning, set: setTuning, default: "standard", maxLen: 20 },
    notes: { value: inst === "custom" ? custom : "", set: (v: string) => parseNotes(v) && setCustom(v), default: "", maxLen: 80 },
    a4: { value: a4, set: (v: number) => v >= 400 && v <= 480 && setA4(v), default: 440 },
    names: { value: naming, set: (v: string) => (["sharp", "flat", "solfege"].includes(v) ? setNaming(v as NoteNaming) : undefined), default: "sharp" },
    view: { value: view, set: (v: string) => (v === "strobe" || v === "needle" ? setView(v) : undefined), default: "needle" },
  });

  const instrument = INSTRUMENTS.find((i) => i.id === inst);
  const tuningDef = instrument?.tunings.find((x) => x.id === tuning) ?? instrument?.tunings[0];
  const strings = useMemo<number[]>(() => {
    if (inst === "custom") return parseNotes(custom) ?? [];
    return tuningDef ? (parseNotes(tuningDef.notes) ?? []) : [];
  }, [inst, custom, tuningDef]);
  const customBad = inst === "custom" && !parseNotes(custom);

  // Reset per-string progress when the set of strings changes.
  useEffect(() => {
    setDone(new Set());
    setLocked(null);
  }, [strings.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ------------------------------------------------------------ listening */

  const mic = useRef<MicSession | null>(null);
  const loop = useRef(0);
  const stab = useRef(new PitchStabilizer(5, 450));
  const inTuneSince = useRef<{ idx: number; at: number } | null>(null);
  const cfg = useRef({ strings, auto, locked, a4, tolerance });
  cfg.current = { strings, auto, locked, a4, tolerance };

  const stop = useCallback(() => {
    clearInterval(loop.current);
    mic.current?.stop();
    mic.current = null;
    setListening(false);
    setReading(null);
    setLevel(0);
    stab.current.reset();
  }, []);

  const start = useCallback(async () => {
    setErr("");
    if (!hasMic()) {
      setErr("errNoMic");
      return;
    }
    try {
      const s = await openMic({ ring: 32768 });
      mic.current = s;
      setListening(true);
      let lastFreq = 0;
      loop.current = window.setInterval(() => {
        const m = mic.current;
        if (!m || m.frames() < 4096) return;
        // Longer window for low notes: the spectral refinement wants about six periods.
        const n = lastFreq && lastFreq < 75 ? 16384 : 8192;
        const frame = m.latest(n);
        const lv = rms(frame.subarray(frame.length - 2048));
        setLevel(lv);
        const now = performance.now();
        const r = lv > 0.004 ? detectPitch(frame, m.sampleRate, { minFreq: 26, maxFreq: 4200, minClarity: 0.75 }) : null;
        const out = stab.current.push(r?.freq ?? null, now);
        if (out.freq != null) lastFreq = out.freq;
        setReading(out.freq != null ? { freq: out.freq, stable: out.stable } : null);

        // Cents relative to the active target, for the history graph and the "done" ticks.
        const { strings: st, auto: au, locked: lk, a4: ref, tolerance: tol } = cfg.current;
        let cc: number | null = null;
        if (out.freq != null) {
          if (st.length) {
            const idx = au || lk == null ? closestString(out.freq, st, ref) : lk;
            cc = cents(out.freq, midiToFreq(st[idx], ref));
            if (Math.abs(cc) <= tol && out.stable) {
              if (!inTuneSince.current || inTuneSince.current.idx !== idx) inTuneSince.current = { idx, at: now };
              else if (now - inTuneSince.current.at > 700) setDone((d) => (d.has(idx) ? d : new Set(d).add(idx)));
            } else inTuneSince.current = null;
          } else cc = nearestNote(out.freq, ref).cents;
        }
        const h = history.current;
        h.push({ t: now, c: cc });
        while (h.length && now - h[0].t > 10000) h.shift();
        setHistTick((x) => x + 1);
      }, 50);
    } catch (e) {
      setErr(micErrorKey(e));
      stop();
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  /* ------------------------------------------------------ derived display */

  const target = useMemo(() => {
    if (!reading) return null;
    if (strings.length) {
      const idx = auto || locked == null ? closestString(reading.freq, strings, a4) : locked;
      const midi = strings[idx];
      return { idx, midi, cents: cents(reading.freq, midiToFreq(midi, a4)) };
    }
    const n = nearestNote(reading.freq, a4);
    return { idx: -1, midi: n.midi, cents: n.cents };
  }, [reading, strings, auto, locked, a4]);

  const shownMidi = target?.midi ?? (strings.length ? strings[locked ?? 0] : 69);
  const inTune = target != null && Math.abs(target.cents) <= tolerance;
  const status = !target ? (listening ? t.playNote : t.idle) : inTune ? t.inTune : target.cents < 0 ? t.tuneUp : t.tuneDown;

  /* ------------------------------------------------------------ reference */

  const refHandle = useRef<ReturnType<typeof playTone> | null>(null);
  const playRef = (midi: number) => {
    const ctx = getCtx();
    refHandle.current?.stop();
    const sound: MelodicId = refSound;
    refHandle.current = playTone(ctx, ctx.destination, sound, a4 === 440 ? { midi } : { freq: midiToFreq(midi, a4) }, sound === "sine" ? 2.5 : 2.6, 0.8);
  };

  const onString = (i: number) => {
    playRef(strings[i]);
    if (!auto) setLocked(i);
  };

  const label = (m: number) => noteLetter(m, naming);
  const tuningOptions = (instrument?.tunings ?? []).map((x) => ({ value: x.id, label: `${t[`tun_${x.id}`] ?? x.id} (${(parseNotes(x.notes) ?? []).map((m) => noteLetter(m, naming)).join(" ")})` }));

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <ChipGroup
          label={t.instrument}
          value={inst}
          onChange={(v) => {
            setInst(v);
            setTuning(INSTRUMENTS.find((i) => i.id === v)?.tunings[0]?.id ?? "standard");
          }}
          options={INST_IDS.map((id) => ({ value: id, label: t[`inst_${id}`] ?? id }))}
        />
        {instrument && instrument.tunings.length > 1 && (
          <Select label={t.tuning} options={tuningOptions} value={tuningDef?.id} onChange={setTuning} containerClassName="max-w-md" />
        )}
        {inst === "custom" && (
          <div className="max-w-md">
            <Input label={t.customNotes} value={custom} onChange={(e) => setCustom(e.target.value)} dir="ltr" error={customBad ? t.customBad : undefined} placeholder="E2 A2 D3 G3 B3 E4" />
          </div>
        )}
      </div>

      <div className="panel space-y-5" aria-live="off">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented value={view} onChange={setView} label={t.view} options={[{ value: "needle", label: t.needle }, { value: "strobe", label: t.strobe }]} size="sm" />
          {listening ? (
            <Button variant="secondary" size="sm" onClick={stop}>
              <MicOff size={16} aria-hidden="true" />
              {t.stop}
            </Button>
          ) : (
            <Button variant="primary" onClick={start}>
              <Mic size={18} aria-hidden="true" />
              {t.start}
            </Button>
          )}
        </div>

        <div className="text-center">
          <div className={cn("text-6xl font-semibold leading-none tracking-tight tabular-nums sm:text-7xl", !target ? "text-text-tertiary" : inTune ? "text-semantic-success" : "text-text-primary")} dir="ltr">
            {noteLetter(shownMidi, naming)}
            <span className="ms-1 align-top text-2xl font-medium text-text-secondary">{octaveOf(shownMidi)}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-text-secondary tabular-nums" dir="ltr">
            <span>{reading ? `${reading.freq.toFixed(2)} Hz` : "-- Hz"}</span>
            <span>{target ? `${target.cents >= 0 ? "+" : ""}${target.cents.toFixed(1)} ${t.centsUnit}` : `-- ${t.centsUnit}`}</span>
            <span className="text-text-tertiary">{fmt(t.targetHz, { hz: midiToFreq(shownMidi, a4).toFixed(2) })}</span>
          </div>
          <p className={cn("mt-1 text-sm font-medium", inTune ? "text-semantic-success" : "text-text-secondary")} role="status">
            {status}
          </p>
        </div>

        {view === "needle" ? <TunerNeedle cents={target?.cents ?? null} tolerance={tolerance} label={t.needleLabel} /> : <Strobe cents={target?.cents ?? null} tolerance={tolerance} label={t.strobeLabel} />}

        <LevelBar level={level} listening={listening} label={t.inputLevel} />
      </div>

      {strings.length > 0 && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.strings}</h2>
            <Switch checked={auto} onChange={(v) => { setAuto(v); if (v) setLocked(null); }} label={t.autoDetect} size="sm" />
          </div>
          <div className="flex flex-wrap gap-2" dir="ltr">
            {strings.map((m, i) => {
              const active = target?.idx === i;
              const ok = done.has(i);
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => onString(i)}
                  aria-pressed={!auto ? locked === i : undefined}
                  aria-label={fmt(t.stringButton, { note: noteName(m, naming) })}
                  className={cn(
                    "relative flex h-14 min-w-14 flex-col items-center justify-center rounded-xl border px-3 text-base font-semibold transition-colors duration-150 focus-visible:shadow-focus focus-visible:outline-none",
                    active ? (inTune ? "border-semantic-success bg-semantic-success/10 text-semantic-success" : "border-brand-primary bg-brand-primary/10 text-text-primary") : !auto && locked === i ? "border-brand-primary text-text-primary" : "border-border bg-surface-card text-text-primary hover:border-border-hover",
                  )}
                >
                  <span>{label(m)}</span>
                  <span className="text-[11px] font-normal text-text-tertiary">{octaveOf(m)}</span>
                  {ok && (
                    <span className="absolute -end-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-semantic-success text-semantic-success-foreground">
                      <CheckIcon size={12} aria-hidden="true" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="flex items-center gap-1.5 text-[13px] text-text-secondary">
            <Play size={14} aria-hidden="true" />
            {auto ? t.stringsHint : t.stringsHintLocked}
          </p>
        </div>
      )}

      {inst === "chromatic" && (
        <div className="panel space-y-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.reference}</h2>
          <div className="flex flex-wrap gap-1.5" dir="ltr">
            {Array.from({ length: 12 }, (_, i) => 60 + i).map((m) => (
              <Button key={m} size="sm" variant="secondary" onClick={() => playRef(m)} aria-label={fmt(t.playNoteName, { note: noteName(m, naming) })}>
                {noteLetter(m, naming)}
              </Button>
            ))}
          </div>
        </div>
      )}

      <div className="panel space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.history}</h2>
          <span className="text-xs text-text-tertiary">{t.historyHint}</span>
        </div>
        <CentsHistory points={history.current} tick={histTick} tolerance={tolerance} label={t.historyLabel} />
      </div>

      <ErrorText msg={err ? t[err] : ""} variant="panel" />

      <MoreOptions c={c}>
        <div className="grid gap-4 sm:grid-cols-2">
          <ValueSlider label={t.a4} value={a4} onChange={setA4} min={415} max={466} step={0.5} unit=" Hz" defaultValue={440} />
          <ValueSlider label={t.tolerance} value={tolerance} onChange={setTolerance} min={1} max={15} step={1} format={(v) => `±${v} ${t.centsUnit}`} defaultValue={5} />
          <div>
            <Segmented
              value={naming}
              onChange={setNaming}
              label={t.noteNames}
              showLabel
              options={[
                { value: "sharp", label: "C#" },
                { value: "flat", label: "Db" },
                { value: "solfege", label: t.solfege },
              ]}
            />
          </div>
          <div>
            <Segmented
              value={refSound}
              onChange={setRefSound}
              label={t.refSound}
              showLabel
              options={[
                { value: "pluck", label: t.sndPluck },
                { value: "piano", label: t.sndPiano },
                { value: "sine", label: t.sndSine },
              ]}
            />
          </div>
        </div>
        <p className="text-[13px] text-text-secondary">{t.accuracyNote}</p>
      </MoreOptions>
    </div>
  );
}

function LevelBar({ level, listening, label }: { level: number; listening: boolean; label: string }) {
  // RMS to a 0..1 meter on a dB scale (-60..0 dBFS).
  const db = level > 0 ? 20 * Math.log10(level) : -100;
  const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  return (
    <div className="flex items-center gap-3">
      <span className="shrink-0 text-xs text-text-tertiary">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-section" role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(Math.max(-60, db))}>
        <div className={cn("h-full rounded-full bg-brand-primary transition-[width] duration-75 motion-reduce:transition-none", !listening && "opacity-0")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
