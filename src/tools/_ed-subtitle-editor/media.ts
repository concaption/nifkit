// Media helpers for the subtitle editor: waveform peaks, a playback clock, and the built-in sample.
import { useSyncExternalStore } from "react";
import { decodeAudio, yieldNow } from "../_media/audio";
import { encodeWav } from "../_media/encode";

export type Peaks = { min: Float32Array; max: Float32Array; perSec: number; duration: number };

/** Decode a media file's audio and reduce it to min/max pairs, `perSec` per second. Yields so the tab stays responsive. */
export async function computePeaks(file: Blob, perSec = 100, cancelled: () => boolean = () => false): Promise<Peaks | null> {
  const pcm = await decodeAudio(file);
  if (cancelled()) return null;
  const len = pcm.ch[0]?.length ?? 0;
  const per = Math.max(1, Math.floor(pcm.rate / perSec));
  const n = Math.ceil(len / per);
  const min = new Float32Array(n);
  const max = new Float32Array(n);
  const chs = pcm.ch;
  for (let b = 0; b < n; b++) {
    let lo = 0;
    let hi = 0;
    const end = Math.min(len, (b + 1) * per);
    for (let i = b * per; i < end; i++) {
      let v = 0;
      for (const c of chs) v += c[i];
      v /= chs.length;
      if (v < lo) lo = v;
      else if (v > hi) hi = v;
    }
    min[b] = lo;
    max[b] = hi;
    if (b % 2000 === 1999) {
      await yieldNow();
      if (cancelled()) return null;
    }
  }
  return { min, max, perSec: pcm.rate / per, duration: (len / pcm.rate) * 1000 };
}

// ---------------------------------------------------------------- clock

/** Current playback time in ms, shared without re-rendering the whole editor on every frame. */
export type Clock = { get: () => number; set: (ms: number) => void; sub: (f: () => void) => () => void };
export function createClock(): Clock {
  let t = 0;
  const ls = new Set<() => void>();
  return {
    get: () => t,
    set(ms) {
      if (ms === t) return;
      t = ms;
      ls.forEach((f) => f());
    },
    sub(f) {
      ls.add(f);
      return () => ls.delete(f);
    },
  };
}
/** Re-render when `pick(time)` changes (pick coarsely to avoid 60 renders a second). */
export function useClock<T>(clock: Clock, pick: (ms: number) => T): T {
  return useSyncExternalStore(clock.sub, () => pick(clock.get()), () => pick(0));
}

// ---------------------------------------------------------------- sample

const SAMPLE_CUES: [number, number, string][] = [
  [500, 2600, "Welcome to the subtitle editor."],
  [2900, 5200, "Each block on the timeline is one cue."],
  [5500, 8200, "Drag a block to move it,\nor drag its edges to change the timing."],
  [8500, 10400, "Press Space to play or pause."],
  [10700, 13300, "Use [ and ] to set the start and end\nfrom the playhead."],
  [12900, 15600, "This cue overlaps the one before it."],
  [15900, 16600, "This one is far too fast to read comfortably."],
  [17000, 19500, "Export as SRT, WebVTT, ASS, SBV or text."],
];

export function sampleSrt(): string {
  const f = (ms: number) => {
    const p = (v: number, w = 2) => String(Math.floor(v)).padStart(w, "0");
    return `${p(ms / 3600000)}:${p((ms / 60000) % 60)}:${p((ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  return SAMPLE_CUES.map(([s, e, t], i) => `${i + 1}\n${f(s)} --> ${f(e)}\n${t}`).join("\n\n") + "\n";
}

/** A 20 s voice-like clip: syllable bursts where the sample cues are, silence between, so the waveform lines up. */
export function sampleSpeech(): Blob {
  const rate = 22050;
  const len = rate * 20;
  const out = new Float32Array(len);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (const [s, e, text] of SAMPLE_CUES) {
    const a = Math.floor((s / 1000) * rate);
    const b = Math.min(len, Math.floor(((e - 150) / 1000) * rate));
    const syll = Math.max(3, Math.round(text.length / 5));
    const f0 = 140 + (s % 7) * 12;
    for (let i = a; i < b; i++) {
      const x = (i - a) / (b - a);
      const env = Math.pow(Math.sin(Math.PI * ((x * syll) % 1)), 2) * Math.sin(Math.PI * x) ** 0.3;
      const tt = i / rate;
      const voice = 0.5 * Math.sin(2 * Math.PI * f0 * tt) + 0.25 * Math.sin(2 * Math.PI * f0 * 2.02 * tt) + 0.12 * Math.sin(2 * Math.PI * f0 * 3.1 * tt);
      out[i] = 0.55 * env * (voice + 0.15 * rnd());
    }
  }
  return encodeWav({ ch: [out], rate }, 16);
}
