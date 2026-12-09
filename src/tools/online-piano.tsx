"use client";
// Online piano: play with the computer keyboard, mouse, multi-touch or a MIDI keyboard; record, play back and export
// MIDI or WAV. Research and spec: memory/discovery/tool-research/online-piano.md (private repo).
// The piano is synthesised in the browser (_kit-audio/synth.ts), so there is nothing to download and it works offline.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ValueSlider } from "@/components/ui/ValueSlider";
import { ChevronLeft, ChevronRight, Download, Pause, Play, Plug, StopCircle, Trash2, Timer } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, ErrorText, MoreOptions, Segmented, download, fmt, useIsPhone, useUrlState, type ToolProps } from "./kit";
import { getCtx, hasMidi, listenMidi, renderOffline } from "./_kit-audio/audio";
import { encodeWav, normalizePeak, writeMidi, type MidiNote } from "./_kit-audio/export";
import { chordName, noteName } from "./_kit-audio/notes";
import { PianoKeyboard } from "./_kit-audio/PianoKeyboard";
import { Transport } from "./_kit-audio/transport";
import { typingTarget } from "./_kit-audio/ui";
import { noteOn, playClick, warmUp, type MelodicId, type VoiceHandle } from "./_kit-audio/voices";

type Labels = "none" | "notes" | "solfege" | "keys";
type Sound = Extract<MelodicId, "piano" | "epiano" | "organ">;
type RangeId = "2" | "3" | "4" | "61" | "88";
const RANGES: Record<RangeId, { from: number; to: number }> = {
  "2": { from: 60, to: 84 },
  "3": { from: 48, to: 84 },
  "4": { from: 48, to: 96 },
  "61": { from: 36, to: 96 },
  "88": { from: 21, to: 108 },
};

/** Computer keys (physical positions, so it works on any layout) to semitones from the mapped base note. */
const KEYMAP: Record<string, [number, string]> = {
  KeyZ: [0, "Z"], KeyS: [1, "S"], KeyX: [2, "X"], KeyD: [3, "D"], KeyC: [4, "C"], KeyV: [5, "V"], KeyG: [6, "G"], KeyB: [7, "B"], KeyH: [8, "H"], KeyN: [9, "N"], KeyJ: [10, "J"], KeyM: [11, "M"],
  Comma: [12, ","], KeyL: [13, "L"], Period: [14, "."], Semicolon: [15, ";"], Slash: [16, "/"],
  KeyQ: [12, "Q"], Digit2: [13, "2"], KeyW: [14, "W"], Digit3: [15, "3"], KeyE: [16, "E"], KeyR: [17, "R"], Digit5: [18, "5"], KeyT: [19, "T"], Digit6: [20, "6"], KeyY: [21, "Y"], Digit7: [22, "7"], KeyU: [23, "U"],
  KeyI: [24, "I"], Digit9: [25, "9"], KeyO: [26, "O"], Digit0: [27, "0"], KeyP: [28, "P"], BracketLeft: [29, "["], Equal: [30, "="], BracketRight: [31, "]"],
};

type Ev = { t: number; type: "on" | "off" | "sus"; midi: number; vel: number };
const TAKE_KEY = "nifkit:online-piano:take";

/** Turn recorded events into notes. `pedal` extends releases while the sustain pedal is down (for audio render). */
function takeToNotes(evs: Ev[], pedal: boolean): MidiNote[] {
  const notes: MidiNote[] = [];
  const open = new Map<number, { t: number; vel: number }>();
  let sus = false;
  const held = new Set<number>();
  const pending = new Map<number, { t: number; vel: number }>();
  const close = (midi: number, o: { t: number; vel: number }, t: number) => notes.push({ time: o.t, duration: Math.max(0.03, t - o.t), midi, velocity: Math.round(o.vel * 127) });
  for (const e of evs) {
    if (e.type === "sus") {
      sus = e.vel > 0;
      if (!sus && pedal) {
        for (const [m, o] of pending) close(m, o, e.t);
        pending.clear();
      }
    } else if (e.type === "on") {
      const prev = open.get(e.midi) ?? pending.get(e.midi);
      if (prev) close(e.midi, prev, e.t);
      pending.delete(e.midi);
      open.set(e.midi, { t: e.t, vel: e.vel });
      held.add(e.midi);
    } else {
      const o = open.get(e.midi);
      held.delete(e.midi);
      if (!o) continue;
      open.delete(e.midi);
      if (pedal && sus) pending.set(e.midi, o);
      else close(e.midi, o, e.t);
    }
  }
  const end = evs.length ? evs[evs.length - 1].t : 0;
  for (const [m, o] of open) close(m, o, end + 0.3);
  for (const [m, o] of pending) close(m, o, end + 0.3);
  return notes.sort((a, b) => a.time - b.time);
}

export default function OnlinePiano({ t, c }: ToolProps) {
  const phone = useIsPhone();
  const [sound, setSound] = useState<Sound>("piano");
  const [range, setRange] = useState<RangeId>("3");
  const [shift, setShift] = useState(0); // octaves the visible range is moved by
  const [labels, setLabels] = useState<Labels>("keys");
  const [sustain, setSustain] = useState(false);
  const [velocity, setVelocity] = useState(90);
  const [volume, setVolume] = useState(80);
  const [kbBase, setKbBase] = useState(48);
  const [metro, setMetro] = useState(false);
  const [bpm, setBpm] = useState(90);
  const [active, setActive] = useState<Set<number>>(new Set());
  const [pedalDown, setPedalDown] = useState(false);
  const [midiNames, setMidiNames] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [recording, setRecording] = useState(false);
  const [take, setTake] = useState<Ev[]>([]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);

  useUrlState({
    sound: { value: sound, set: (v: string) => (["piano", "epiano", "organ"].includes(v) ? setSound(v as Sound) : undefined), default: "piano" },
    keys: { value: range, set: (v: string) => (v in RANGES ? setRange(v as RangeId) : undefined), default: "3" },
    labels: { value: labels, set: (v: string) => (["none", "notes", "solfege", "keys"].includes(v) ? setLabels(v as Labels) : undefined), default: "keys" },
  });

  // Phones start on two octaves so the keys are wide enough to hit.
  useEffect(() => {
    if (!phone) return;
    setRange((r) => (r === "3" ? "2" : r));
    setLabels((l) => (l === "keys" ? "notes" : l));
  }, [phone]);

  // Restore the last take.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(TAKE_KEY);
      if (raw) {
        const v = JSON.parse(raw);
        if (Array.isArray(v) && v.length < 20000) setTake(v);
      }
    } catch {
      /* storage blocked */
    }
  }, []);

  const base = RANGES[range];
  const canShift = range === "2" || range === "3" || range === "4";
  const from = canShift ? Math.max(21, Math.min(108 - (base.to - base.from), base.from + shift * 12)) : base.from;
  const to = from + (base.to - base.from);

  /* ------------------------------------------------------------- audio */

  const out = useRef<GainNode | null>(null);
  const bus = useCallback(() => {
    const ctx = getCtx();
    if (!out.current || out.current.context !== ctx) {
      const g = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      g.connect(comp).connect(ctx.destination);
      out.current = g;
    }
    out.current.gain.value = (volume / 100) * 0.9;
    return { ctx, dest: out.current };
  }, [volume]);
  useEffect(() => {
    if (out.current) out.current.gain.value = (volume / 100) * 0.9;
  }, [volume]);

  // Pre-render the visible keys in idle time (the piano is synthesised per note on first use).
  useEffect(() => {
    if (sound !== "piano" || typeof window === "undefined" || typeof AudioContext !== "function") return;
    const sr = getCtx().sampleRate; // the shared context: created suspended, it starts on the first key press
    const midis: number[] = [];
    const mid = Math.round((from + to) / 2);
    for (let d = 0; d <= to - from; d++) for (const m of [mid + d, mid - d]) if (m >= from && m <= to && !midis.includes(m)) midis.push(m);
    return warmUp("piano", midis, sr);
  }, [from, to, sound]);

  const voices = useRef(new Map<number, VoiceHandle>());
  const sustained = useRef(new Map<number, VoiceHandle>());
  const held = useRef(new Set<number>());
  const pedal = useRef(false);
  const recStart = useRef(0);
  const recRef = useRef<Ev[] | null>(null);
  const sustainRef = useRef(sustain);
  sustainRef.current = sustain;

  const log = (type: Ev["type"], midi: number, vel: number) => {
    if (recRef.current) recRef.current.push({ t: performance.now() / 1000 - recStart.current, type, midi, vel });
  };

  const press = useCallback(
    (midi: number, vel: number) => {
      if (midi < 0 || midi > 127) return;
      const { ctx, dest } = bus();
      voices.current.get(midi)?.release();
      sustained.current.get(midi)?.release();
      sustained.current.delete(midi);
      voices.current.set(midi, noteOn(ctx, dest, sound, midi, ctx.currentTime, { velocity: vel }));
      held.current.add(midi);
      setActive(new Set(held.current));
      log("on", midi, vel);
    },
    [bus, sound],
  );

  const releaseKey = useCallback((midi: number) => {
    const v = voices.current.get(midi);
    held.current.delete(midi);
    setActive(new Set(held.current));
    log("off", midi, 0);
    if (!v) return;
    voices.current.delete(midi);
    if (pedal.current || sustainRef.current) sustained.current.set(midi, v);
    else v.release();
  }, []);

  const setPedal = useCallback((down: boolean) => {
    if (pedal.current === down) return;
    pedal.current = down;
    setPedalDown(down);
    log("sus", 0, down ? 1 : 0);
    if (!down && !sustainRef.current) {
      for (const v of sustained.current.values()) v.release();
      sustained.current.clear();
    }
  }, []);

  // Turning the sustain switch off releases what it was holding.
  useEffect(() => {
    if (!sustain && !pedal.current) {
      for (const v of sustained.current.values()) v.release();
      sustained.current.clear();
    }
  }, [sustain]);

  /* ---------------------------------------------------------- keyboard */

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || typingTarget(e)) return;
      if (e.code === "Space") {
        if ((e.target as HTMLElement).closest("button")) return;
        e.preventDefault();
        if (!e.repeat) setPedal(true);
        return;
      }
      if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        if ((e.target as HTMLElement).closest("[role=radiogroup],[role=slider]")) return;
        e.preventDefault();
        setKbBase((b) => Math.max(24, Math.min(84, b + (e.code === "ArrowLeft" ? -12 : 12))));
        return;
      }
      const k = KEYMAP[e.code];
      if (!k || e.repeat) return;
      e.preventDefault();
      press(kbBase + k[0], velocity / 127);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setPedal(false);
        return;
      }
      const k = KEYMAP[e.code];
      if (k) releaseKey(kbBase + k[0]);
    };
    const blur = () => {
      for (const m of [...held.current]) releaseKey(m);
      setPedal(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [kbBase, velocity, press, releaseKey, setPedal]);

  // Keep the mapped computer-key octaves on screen when the range moves.
  useEffect(() => {
    setKbBase((b) => {
      if (b >= from && b + 12 <= to) return b;
      const up = from + ((12 - (from % 12)) % 12);
      return up + 12 <= to ? up : from - (from % 12);
    });
  }, [from, to]);

  /* --------------------------------------------------------------- MIDI */

  const stopMidi = useRef<(() => void) | null>(null);
  // MIDI callbacks go through a ref so they always use the current sound, range and volume.
  const handlers = useRef({ press, releaseKey, setPedal });
  handlers.current = { press, releaseKey, setPedal };
  const connectMidi = async () => {
    setErr("");
    if (!hasMidi()) {
      setErr(t.errNoMidi);
      return;
    }
    try {
      stopMidi.current?.();
      stopMidi.current = await listenMidi(
        (m) => {
          const h = handlers.current;
          if (m.type === "on") h.press(m.note, m.velocity / 127);
          else if (m.type === "off") h.releaseKey(m.note);
          else if (m.type === "cc" && m.controller === 64) h.setPedal(m.value >= 64);
        },
        (names) => setMidiNames(names),
      );
    } catch {
      setErr(t.errMidiDenied);
    }
  };
  useEffect(() => () => stopMidi.current?.(), []);

  /* ---------------------------------------------------------- metronome */

  const metroRef = useRef<Transport | null>(null);
  const [beat, setBeat] = useState(-1);
  useEffect(() => {
    if (!metro) {
      metroRef.current?.stop();
      metroRef.current = null;
      setBeat(-1);
      return;
    }
    const { ctx, dest } = bus();
    const tr = new Transport(ctx, (e) => playClick(ctx, dest, e.time, e.step % 4 === 0, 0.5), { bpm, stepsPerBeat: 1 }, (s) => setBeat(s % 4));
    metroRef.current = tr;
    tr.start();
    return () => tr.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metro]);
  useEffect(() => {
    if (metroRef.current) metroRef.current.bpm = bpm;
  }, [bpm]);

  /* ---------------------------------------------------- record and play */

  const startRec = () => {
    recStart.current = performance.now() / 1000;
    recRef.current = [];
    if (pedal.current) recRef.current.push({ t: 0, type: "sus", midi: 0, vel: 1 });
    setRecording(true);
  };
  const stopRec = () => {
    const evs = recRef.current ?? [];
    recRef.current = null;
    setRecording(false);
    // Trim the silence before the first note.
    const first = evs.find((e) => e.type === "on");
    const shiftT = first ? Math.max(0, first.t - 0.05) : 0;
    const trimmed = evs.map((e) => ({ ...e, t: Math.max(0, +(e.t - shiftT).toFixed(4)) }));
    if (!trimmed.some((e) => e.type === "on")) return;
    setTake(trimmed);
    try {
      localStorage.setItem(TAKE_KEY, JSON.stringify(trimmed));
    } catch {
      /* storage full or blocked */
    }
  };

  const playTimers = useRef<number[]>([]);
  const playVoices = useRef<VoiceHandle[]>([]);
  const stopPlayback = useCallback(() => {
    playTimers.current.forEach(clearTimeout);
    playTimers.current = [];
    playVoices.current.forEach((v) => v.stop());
    playVoices.current = [];
    setPlaying(false);
    setActive(new Set(held.current));
  }, []);
  const play = () => {
    if (!take.length) return;
    stopPlayback();
    const { ctx, dest } = bus();
    const t0 = ctx.currentTime + 0.1;
    const notes = takeToNotes(take, true);
    const shown = new Set<number>();
    for (const n of notes) {
      const v = noteOn(ctx, dest, sound, n.midi, t0 + n.time, { velocity: n.velocity / 127 });
      v.release(t0 + n.time + n.duration);
      playVoices.current.push(v);
      playTimers.current.push(
        window.setTimeout(() => {
          shown.add(n.midi);
          setActive(new Set([...held.current, ...shown]));
        }, (n.time + 0.1) * 1000),
        window.setTimeout(() => {
          shown.delete(n.midi);
          setActive(new Set([...held.current, ...shown]));
        }, (n.time + 0.1 + Math.min(n.duration, 0.6)) * 1000),
      );
    }
    const end = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0);
    playTimers.current.push(window.setTimeout(stopPlayback, (end + 0.6) * 1000));
    setPlaying(true);
  };
  useEffect(() => stopPlayback, [stopPlayback]);

  const exportMidi = () => {
    const notes = takeToNotes(take, false);
    const cc = take.filter((e) => e.type === "sus").map((e) => ({ time: e.t, controller: 64, value: e.vel > 0 ? 127 : 0 }));
    const program = sound === "piano" ? 0 : sound === "epiano" ? 4 : 16;
    download(new Blob([writeMidi([{ notes, cc, program, name: t.trackName }], { bpm: 120 })], { type: "audio/midi" }), "piano-recording.mid", "audio/midi");
  };
  const exportWav = async () => {
    setBusy(true);
    try {
      const notes = takeToNotes(take, true);
      const end = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0) + 2.5;
      const chans = await renderOffline(end, (ctx, dest) => {
        const g = ctx.createGain();
        g.gain.value = 0.9;
        g.connect(dest);
        for (const n of notes) noteOn(ctx, g, sound, n.midi, n.time + 0.05, { velocity: n.velocity / 127 }).release(n.time + 0.05 + n.duration);
      });
      normalizePeak(chans);
      download(new Blob([encodeWav(chans, 44100)], { type: "audio/wav" }), "piano-recording.wav", "audio/wav");
    } finally {
      setBusy(false);
    }
  };
  const clearTake = () => {
    stopPlayback();
    setTake([]);
    try {
      localStorage.removeItem(TAKE_KEY);
    } catch {
      /* */
    }
  };

  /* ------------------------------------------------------------ display */

  const keyLabel = useMemo(() => {
    const byNote = new Map<number, string>();
    for (const [, [semi, ch]] of Object.entries(KEYMAP)) {
      const m = kbBase + semi;
      if (!byNote.has(m)) byNote.set(m, ch);
    }
    return byNote;
  }, [kbBase]);
  const label = (m: number): string | null => {
    if (labels === "none") return null;
    if (labels === "keys") return keyLabel.get(m) ?? null;
    if (labels === "solfege") return noteName(m, "solfege", false);
    return noteName(m, "sharp", m % 12 === 0);
  };

  const sorted = [...active].sort((a, b) => a - b);
  const chord = chordName(sorted);
  const takeNotes = take.filter((e) => e.type === "on").length;
  const takeLen = take.length ? take[take.length - 1].t : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <ChipGroup
          label={t.sound}
          value={sound}
          onChange={setSound}
          options={[
            { value: "piano", label: t.sndPiano },
            { value: "epiano", label: t.sndEpiano },
            { value: "organ", label: t.sndOrgan },
          ]}
        />
        <div className="ms-auto flex items-center gap-2">
          <Switch checked={sustain} onChange={setSustain} label={t.sustain} size="sm" />
        </div>
      </div>

      <div className="panel space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-h-7 text-sm text-text-secondary" aria-live="polite" dir="ltr">
            {sorted.length ? (
              <span>
                <span className="font-semibold text-text-primary">{chord ?? sorted.map((m) => noteName(m)).join(" ")}</span>
                {chord && <span className="ms-2 text-text-tertiary">{sorted.map((m) => noteName(m)).join(" ")}</span>}
              </span>
            ) : (
              <span className="text-text-tertiary">{t.playHint}</span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {(pedalDown || sustain) && <span className="rounded-md bg-brand-primary/15 px-2 py-0.5 text-xs font-medium text-brand-primary-ink dark:text-brand-primary">{t.pedal}</span>}
            {canShift && (
              <>
                <IconButton label={t.octaveDown} size="sm" variant="secondary" onClick={() => setShift((s) => s - 1)} disabled={from <= 21}>
                  <ChevronLeft className="rtl:rotate-180" />
                </IconButton>
                <IconButton label={t.octaveUp} size="sm" variant="secondary" onClick={() => setShift((s) => s + 1)} disabled={to >= 108}>
                  <ChevronRight className="rtl:rotate-180" />
                </IconButton>
              </>
            )}
          </div>
        </div>
        <PianoKeyboard
          from={from}
          to={to}
          active={active}
          label={label}
          keyName={(m) => noteName(m)}
          onDown={press}
          onUp={releaseKey}
          ariaLabel={t.keyboard}
          height={phone ? 150 : 190}
          minWhite={range === "88" ? 22 : 30}
        />
        <p className="text-[13px] text-text-secondary">{fmt(t.keysHint, { low: noteName(kbBase), high: noteName(kbBase + 12) })}</p>
      </div>

      <div className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {recording ? (
            <Button variant="danger" onClick={stopRec}>
              <StopCircle size={18} aria-hidden="true" />
              {t.stopRec}
            </Button>
          ) : (
            <Button variant={take.length ? "secondary" : "primary"} onClick={startRec} disabled={playing}>
              <span aria-hidden="true" className="h-3 w-3 rounded-full bg-semantic-error" />
              {take.length ? t.recordAgain : t.record}
            </Button>
          )}
          {take.length > 0 && !recording && (
            <>
              <Button variant={playing ? "secondary" : "primary"} onClick={playing ? stopPlayback : play}>
                {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                {playing ? t.stopPlay : t.play}
              </Button>
              <Button variant="secondary" onClick={exportMidi}>
                <Download size={16} aria-hidden="true" />
                MIDI
              </Button>
              <Button variant="secondary" onClick={exportWav} isLoading={busy}>
                <Download size={16} aria-hidden="true" />
                WAV
              </Button>
              <IconButton label={t.clearTake} variant="ghost" onClick={clearTake}>
                <Trash2 />
              </IconButton>
            </>
          )}
        </div>
        <p className={cn("text-[13px]", recording ? "font-medium text-semantic-error" : "text-text-secondary")} aria-live="polite">
          {recording ? t.recordingNow : take.length ? fmt(t.takeInfo, { notes: takeNotes, secs: takeLen.toFixed(1) }) : t.recordHint}
        </p>
      </div>

      <div className="panel flex flex-wrap items-center gap-3">
        <Button variant={metro ? "primary" : "secondary"} size="sm" onClick={() => setMetro((m) => !m)} aria-pressed={metro}>
          <Timer size={16} aria-hidden="true" />
          {t.metronome}
        </Button>
        <div className="min-w-48 flex-1">
          <ValueSlider label={t.tempo} value={bpm} onChange={setBpm} min={40} max={220} step={1} unit=" BPM" size="compact" defaultValue={90} />
        </div>
        <div className="flex gap-1.5" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={cn("h-3 w-3 rounded-full border", beat === i ? "border-brand-primary bg-brand-primary" : "border-border-hover bg-surface-section")} />
          ))}
        </div>
        <Button variant="secondary" size="sm" onClick={connectMidi}>
          <Plug size={16} aria-hidden="true" />
          {midiNames ? (midiNames.length ? fmt(t.midiConnected, { names: midiNames.join(", ") }) : t.midiNone) : t.connectMidi}
        </Button>
      </div>

      <ErrorText msg={err} variant="panel" />

      <MoreOptions c={c}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label={t.range}
            value={range}
            onChange={(v) => {
              setRange(v as RangeId);
              setShift(0);
            }}
            options={(["2", "3", "4", "61", "88"] as RangeId[]).map((r) => ({ value: r, label: t[`range_${r}`] }))}
          />
          <div>
            <Segmented
              value={labels}
              onChange={setLabels}
              label={t.labels}
              showLabel
              options={[
                { value: "keys", label: t.lblKeys },
                { value: "notes", label: t.lblNotes },
                { value: "solfege", label: t.lblSolfege },
                { value: "none", label: t.lblNone },
              ]}
            />
          </div>
          <ValueSlider label={t.velocity} value={velocity} onChange={setVelocity} min={20} max={127} step={1} defaultValue={90} />
          <ValueSlider label={t.volume} value={volume} onChange={setVolume} min={0} max={100} step={1} unit="%" defaultValue={80} />
        </div>
        <p className="text-[13px] text-text-secondary">{t.soundNote}</p>
      </MoreOptions>
    </div>
  );
}
