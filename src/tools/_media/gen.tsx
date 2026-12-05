"use client";
// Helpers for the sound generators: one graph-building function drives both live
// playback (AudioContext) and file export (OfflineAudioContext), so they always match.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Download } from "@/components/icons";
import { ErrorText } from "../kit";
import { audioCtx, fromBuffer, type Pcm } from "./audio";
import { ConverterNote, FormatSelect, ProgressBar, useEncoder, useOutFormat } from "./ui";
import { needsConverter } from "./encode";

type T = Record<string, string>;

/** Builds the sound into `out`, starting at ctx time `t0`. Returns a cleanup/stop function. */
export type Build = (ctx: BaseAudioContext, out: AudioNode, t0: number, dur: number | null) => (() => void) | void;

export async function renderOffline(build: Build, dur: number, channels = 2, rate = 44100): Promise<Pcm> {
  const off = new OfflineAudioContext(channels, Math.max(1, Math.round(dur * rate)), rate);
  const g = off.createGain();
  // Short fades so exported files start and end without a click.
  g.gain.setValueAtTime(0, 0);
  g.gain.linearRampToValueAtTime(1, 0.01);
  g.gain.setValueAtTime(1, Math.max(0.01, dur - 0.01));
  g.gain.linearRampToValueAtTime(0, dur);
  g.connect(off.destination);
  build(off, g, 0, dur);
  return fromBuffer(await off.startRendering());
}

/** Live playback of a graph. `restart()` rebuilds it (for changes that cannot be ramped). */
export function useLive(build: Build) {
  const [playing, setPlaying] = useState(false);
  const stopFn = useRef<(() => void) | null>(null);
  const master = useRef<GainNode | null>(null);
  const bRef = useRef(build);
  bRef.current = build;
  const stop = useCallback(() => {
    const m = master.current;
    const s = stopFn.current;
    master.current = null;
    stopFn.current = null;
    if (m) {
      const ctx = m.context;
      m.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      setTimeout(() => {
        s?.();
        m.disconnect();
      }, 120);
    }
    setPlaying(false);
  }, []);
  const start = useCallback(() => {
    const ctx = audioCtx();
    if (master.current) {
      const old = master.current;
      const s = stopFn.current;
      old.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
      setTimeout(() => {
        s?.();
        old.disconnect();
      }, 80);
    }
    const m = ctx.createGain();
    m.gain.setValueAtTime(0, ctx.currentTime);
    m.gain.setTargetAtTime(1, ctx.currentTime, 0.01);
    m.connect(ctx.destination);
    master.current = m;
    stopFn.current = bRef.current(ctx, m, ctx.currentTime + 0.01, null) || null;
    setPlaying(true);
  }, []);
  useEffect(() => () => stop(), [stop]);
  return {
    playing,
    start,
    stop,
    toggle: () => (master.current ? stop() : start()),
  };
}

/** Rebuild a running sound when its inputs change (debounced lightly). */
export function useRestartOn(live: ReturnType<typeof useLive>, deps: unknown[]) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!live.playing) return;
    const id = setTimeout(live.start, 60);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** "Save as a file" panel: length + format + download. */
export function ExportPanel({ t, c, build, name, defaultDur = 10, maxDur = 600, fixedDur, channels = 2 }: { t: T; c: Record<string, string>; build: Build; name: string; defaultDur?: number; maxDur?: number; fixedDur?: number; channels?: number }) {
  const [dur, setDur] = useState<number | null>(defaultDur);
  const [f, setF] = useOutFormat();
  const [rendering, setRendering] = useState(false);
  const enc = useEncoder(t);
  const len = fixedDur ?? dur ?? 0;
  async function save() {
    if (!len) return;
    setRendering(true);
    try {
      const pcm = await renderOffline(build, len, channels);
      setRendering(false);
      await enc.save(pcm, f, name);
    } finally {
      setRendering(false);
    }
  }
  return (
    <div className="panel space-y-3">
      <div className="text-sm font-medium text-text-primary">{t.saveTitle}</div>
      <div className="flex flex-wrap items-end gap-4">
        {fixedDur == null && (
          <div className="w-36">
            <NumberField label={t.length} value={dur} onChange={setDur} min={1} max={maxDur} step={1} suffix="s" />
          </div>
        )}
        <FormatSelect t={t} value={f} onChange={setF} />
        <Button variant="secondary" className="gap-1.5" isLoading={rendering || enc.busy} disabled={!len} onClick={save}>
          <Download size={15} aria-hidden="true" />
          {c.download}
        </Button>
      </div>
      {enc.busy && <ProgressBar value={enc.progress} label={enc.line} />}
      {needsConverter(f) && !enc.busy && <ConverterNote t={t} />}
      <ErrorText msg={enc.err} />
    </div>
  );
}

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** Nearest note name and cents offset, e.g. "A4 +3 ct". */
export function noteName(f: number) {
  if (!(f > 0)) return "";
  const n = 12 * Math.log2(f / 440) + 69;
  const r = Math.round(n);
  const cents = Math.round((n - r) * 100);
  return `${NOTES[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1}${cents ? ` ${cents > 0 ? "+" : ""}${cents} ct` : ""}`;
}

/** Log-scale slider mapping: position 0..1000 <-> frequency lo..hi. */
export const logPos = (f: number, lo: number, hi: number) => Math.round((1000 * Math.log(f / lo)) / Math.log(hi / lo));
export const logFreq = (p: number, lo: number, hi: number) => lo * Math.pow(hi / lo, p / 1000);

/** Seamlessly looping noise buffer data (the tail is crossfaded into the head). */
export function noise(kind: "white" | "pink" | "brown" | "blue" | "violet", len: number): Float32Array {
  const X = Math.min(4096, Math.floor(len / 4));
  const raw = new Float32Array(len + X);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0,
    last = 0,
    prevW = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1;
    let v: number;
    switch (kind) {
      case "pink":
        // Paul Kellet's refined pink filter.
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
        break;
      case "brown":
        last = (last + 0.02 * w) / 1.02;
        v = last * 3.5;
        break;
      case "blue":
        v = (w - prevW) * 0.5;
        break;
      case "violet": {
        const d = w - prevW;
        v = (d - last) * 0.35;
        last = d;
        break;
      }
      default:
        v = w * 0.5;
    }
    prevW = w;
    raw[i] = v;
  }
  const out = raw.slice(0, len);
  for (let i = 0; i < X; i++) {
    const a = (i + 0.5) / X;
    out[i] = raw[len + i] * Math.cos((a * Math.PI) / 2) + raw[i] * Math.sin((a * Math.PI) / 2);
  }
  return out;
}
