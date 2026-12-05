// Immutable audio sources and their waveform peak pyramids.
// A source owns one AudioBuffer (the only copy of the samples); clips reference it by id.
// Peaks are built progressively in small slices so opening an hour-long file never blocks the tab.

import { resample, type Pcm } from "../_media/audio";

export type Pyramid = {
  /** Block sizes in frames, smallest first. */
  blocks: number[];
  /** levels[l][ch] = interleaved min/max per block. */
  levels: Float32Array[][];
  /** Frames already summarised at level 0. */
  done: number;
};

export type Source = { id: string; name: string; buf: AudioBuffer; ch: Float32Array[]; len: number; rate: number; peaks: Pyramid };

const BLOCKS = [256, 2048, 16384];

const listeners = new Set<() => void>();
/** Subscribe to "more peaks are ready" ticks (for redrawing). */
export function onPeaks(f: () => void) {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export function makeSource(id: string, name: string, pcm: Pcm | AudioBuffer): Source {
  let buf: AudioBuffer;
  if (pcm instanceof AudioBuffer) buf = pcm;
  else {
    const len = Math.max(1, pcm.ch[0]?.length ?? 1);
    buf = new AudioBuffer({ length: len, numberOfChannels: Math.max(1, pcm.ch.length), sampleRate: pcm.rate });
    pcm.ch.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  }
  const ch = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  const nCh = Math.min(2, ch.length);
  const levels = BLOCKS.map((b) => Array.from({ length: nCh }, () => new Float32Array(Math.ceil(buf.length / b) * 2)));
  const s: Source = { id, name, buf, ch, len: buf.length, rate: buf.sampleRate, peaks: { blocks: BLOCKS, levels, done: 0 } };
  queue(s);
  return s;
}

/** Convert decoded audio to the project rate (no-op when it already matches). */
export async function toRate(b: AudioBuffer, rate: number): Promise<AudioBuffer | Pcm> {
  if (b.sampleRate === rate) return b;
  const ch = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  return resample({ ch, rate: b.sampleRate }, rate);
}

export const asPcm = (s: Source): Pcm => ({ ch: s.ch, rate: s.rate });

/* ---------- progressive peak building ---------- */

const pending: Source[] = [];
let running = false;

function queue(s: Source) {
  // Small sources: do it now, so a fresh effect result draws immediately.
  if (s.len <= 1 << 19) {
    build(s, s.len);
    return;
  }
  pending.push(s);
  if (!running) {
    running = true;
    setTimeout(work, 0);
  }
}

function work() {
  const t0 = performance.now();
  while (pending.length && performance.now() - t0 < 12) {
    const s = pending[0];
    build(s, 1 << 18);
    if (s.peaks.done >= s.len) pending.shift();
  }
  listeners.forEach((f) => f());
  if (pending.length) setTimeout(work, 0);
  else running = false;
}

/** Summarise up to `count` more frames of a source (level 0, then the coarser levels from it). */
function build(s: Source, count: number) {
  const P = s.peaks;
  const b0 = P.blocks[0];
  const start = P.done;
  const end = Math.min(s.len, start + count);
  const nCh = P.levels[0].length;
  for (let c = 0; c < nCh; c++) {
    const x = s.ch[c];
    const L = P.levels[0][c];
    for (let blk = Math.floor(start / b0); blk * b0 < end; blk++) {
      const a = blk * b0;
      const e = Math.min(s.len, a + b0);
      let lo = 1,
        hi = -1;
      for (let i = a; i < e; i++) {
        const v = x[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      if (lo > hi) lo = hi = 0;
      L[blk * 2] = lo;
      L[blk * 2 + 1] = hi;
    }
  }
  // Coarser levels for blocks fully covered by what is done.
  for (let l = 1; l < P.blocks.length; l++) {
    const r = P.blocks[l] / P.blocks[l - 1];
    const prev = P.levels[l - 1];
    const cur = P.levels[l];
    const from = Math.floor(start / P.blocks[l]);
    const to = Math.ceil(end / P.blocks[l]);
    for (let c = 0; c < nCh; c++)
      for (let k = from; k < to; k++) {
        let lo = 1,
          hi = -1;
        for (let j = k * r; j < (k + 1) * r && j * 2 < prev[c].length; j++) {
          if (prev[c][j * 2] < lo) lo = prev[c][j * 2];
          if (prev[c][j * 2 + 1] > hi) hi = prev[c][j * 2 + 1];
        }
        if (lo > hi) lo = hi = 0;
        cur[c][k * 2] = lo;
        cur[c][k * 2 + 1] = hi;
      }
  }
  P.done = end;
}

/** Min and max of source channel `c` over frames [a, b). Uses the pyramid where ready, else a strided scan. */
export function minMax(s: Source, c: number, a: number, b: number): [number, number] {
  c = Math.min(c, s.ch.length - 1);
  a = Math.max(0, Math.floor(a));
  b = Math.min(s.len, Math.ceil(b));
  if (b <= a) return [0, 0];
  const span = b - a;
  const P = s.peaks;
  const pc = Math.min(c, P.levels[0].length - 1);
  let lvl = -1;
  for (let l = P.blocks.length - 1; l >= 0; l--)
    if (P.blocks[l] * 2 <= span) {
      lvl = l;
      break;
    }
  if (lvl >= 0 && b <= P.done) {
    const B = P.blocks[lvl];
    const L = P.levels[lvl][pc];
    let lo = 1,
      hi = -1;
    for (let k = Math.floor(a / B); k < Math.ceil(b / B); k++) {
      if (L[k * 2] < lo) lo = L[k * 2];
      if (L[k * 2 + 1] > hi) hi = L[k * 2 + 1];
    }
    return lo > hi ? [0, 0] : [lo, hi];
  }
  const x = s.ch[c];
  const step = span > 4000 ? Math.floor(span / 2000) : 1;
  let lo = 1,
    hi = -1;
  for (let i = a; i < b; i += step) {
    const v = x[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo > hi ? [0, 0] : [lo, hi];
}

export const sourceBytes = (s: Source) => s.len * s.ch.length * 4;
