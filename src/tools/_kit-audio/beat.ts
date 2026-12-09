// Step-sequencer model for the audio kit: patterns of per-step velocities for each drum track, song chains, a compact
// share code for URLs, starter grooves, and conversion to timed events for live playback, WAV render and MIDI.
// Pure, so it runs in node tests.
import type { DrumId, KitId } from "./voices";

export const TRACKS: DrumId[] = ["kick", "snare", "clap", "hat", "openHat", "lowTom", "highTom", "rim", "cowbell", "crash"];
export const KIT_IDS: KitId[] = ["boom", "punch", "studio", "lofi"];
export const MAX_PATTERNS = 8;
export const LETTERS = "ABCDEFGH";

/** Velocity level per step: 0 off, 1 soft, 2 normal, 3 accent. */
export type Level = 0 | 1 | 2 | 3;
export const LEVEL_GAIN = [0, 0.42, 0.72, 1] as const;
export const LEVEL_MIDI = [0, 56, 92, 124] as const;

export type Pattern = Record<DrumId, Level[]>;
export type Song = {
  bpm: number;
  /** 0..0.75 */
  swing: number;
  kit: KitId;
  steps: 16 | 32;
  patterns: Pattern[];
  /** Pattern indexes in play order (song mode). */
  chain: number[];
  /** Per-track volume 0..1. */
  volume: Record<DrumId, number>;
};

export function emptyPattern(steps: number): Pattern {
  return Object.fromEntries(TRACKS.map((d) => [d, new Array(steps).fill(0)])) as Pattern;
}

export function resizePattern(p: Pattern, steps: number): Pattern {
  return Object.fromEntries(TRACKS.map((d) => [d, Array.from({ length: steps }, (_, i) => (p[d][i] ?? (steps > p[d].length ? p[d][i % p[d].length] : 0)) as Level)])) as Pattern;
}

export const isEmpty = (p: Pattern) => TRACKS.every((d) => p[d].every((v) => !v));

export const defaultVolume = (): Record<DrumId, number> => Object.fromEntries(TRACKS.map((d) => [d, 0.8])) as Record<DrumId, number>;

/** Build a pattern from strings like "x...x...x...x..." (x accent, o normal, - soft, . off). */
export function pat(steps: number, rows: Partial<Record<DrumId, string>>): Pattern {
  const p = emptyPattern(steps);
  for (const [d, s] of Object.entries(rows) as [DrumId, string][]) {
    for (let i = 0; i < steps; i++) {
      const ch = s.replace(/\s/g, "")[i % s.replace(/\s/g, "").length];
      p[d][i] = ch === "x" ? 3 : ch === "o" ? 2 : ch === "-" ? 1 : 0;
    }
  }
  return p;
}

export type Starter = { id: string; bpm: number; swing: number; kit: KitId; patterns: Pattern[]; chain: number[] };

export const STARTERS: Starter[] = [
  {
    id: "house",
    bpm: 124,
    swing: 0,
    kit: "punch",
    patterns: [
      pat(16, { kick: "x...x...x...x...", clap: "....o.......o...", hat: "..o...o...o...o.", openHat: "", rim: "" }),
      pat(16, { kick: "x...x...x...x...", clap: "....o.......o...", hat: "-.o.-.o.-.o.-.o.", openHat: "..............o.", crash: "x..............." }),
    ],
    chain: [0, 0, 0, 1],
  },
  {
    id: "boomBap",
    bpm: 90,
    swing: 0.18,
    kit: "lofi",
    patterns: [
      pat(16, { kick: "x.....o...o.....", snare: "....x.......x...", hat: "o.o.o.o.o.o.o.o." }),
      pat(16, { kick: "x.....o...o..o..", snare: "....x.......x..-", hat: "o.o.o.o.o.o.o.oo" }),
    ],
    chain: [0, 0, 0, 1],
  },
  {
    id: "trap",
    bpm: 140,
    swing: 0,
    kit: "boom",
    patterns: [pat(32, { kick: "x......o..o.....x.......o.......", snare: "........x...............x.......", hat: "o.o.o.o.o.o.ooooo.o.o.o.o-o-o-o-", openHat: "..............................o." })],
    chain: [0],
  },
  {
    id: "rock",
    bpm: 112,
    swing: 0,
    kit: "studio",
    patterns: [
      pat(16, { kick: "x.......x.x.....", snare: "....x.......x...", hat: "o.o.o.o.o.o.o.o." }),
      pat(16, { kick: "x.......x.x.....", snare: "....x.......x.oo", hat: "o.o.o.o.o.o.....", highTom: "............o...", lowTom: ".............o.o", crash: "" }),
    ],
    chain: [0, 0, 0, 1],
  },
  {
    id: "reggaeton",
    bpm: 96,
    swing: 0,
    kit: "punch",
    patterns: [pat(16, { kick: "x...x...x...x...", snare: "...o..o....o..o.", hat: "o.o.o.o.o.o.o.o." })],
    chain: [0],
  },
  {
    id: "breakbeat",
    bpm: 170,
    swing: 0,
    kit: "studio",
    patterns: [pat(16, { kick: "x.........x.....", snare: "....x..-.o..x...", hat: "o.o.o.o.o.o.o.o.", rim: "" })],
    chain: [0],
  },
  {
    id: "funk",
    bpm: 104,
    swing: 0.12,
    kit: "studio",
    patterns: [pat(16, { kick: "x..o..x...o..o..", snare: "....x..-.-..x..-", hat: "oooooooooooooooo".replace(/o/g, (_m: string, i: number) => (i % 4 === 0 ? "x" : "-")), cowbell: "" })],
    chain: [0],
  },
];

export function songFromStarter(s: Starter): Song {
  const steps = (s.patterns[0].kick.length === 32 ? 32 : 16) as 16 | 32;
  return { bpm: s.bpm, swing: s.swing, kit: s.kit, steps, patterns: s.patterns.map((p) => resizePattern(p, steps)), chain: s.chain, volume: defaultVolume() };
}

/* ------------------------------------------------------------- share code */

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function toB64(bytes: number[]): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = i + 2 < bytes.length ? 4 : i + 1 < bytes.length ? 3 : 2;
    for (let k = 0; k < chars; k++) out += B64[(n >> (18 - 6 * k)) & 63];
  }
  return out;
}

function fromB64(s: string): number[] | null {
  const out: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const chunk = s.slice(i, i + 4);
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const v = k < chunk.length ? B64.indexOf(chunk[k]) : 0;
      if (v < 0) return null;
      n |= v << (18 - 6 * k);
    }
    out.push((n >> 16) & 255);
    if (chunk.length > 2) out.push((n >> 8) & 255);
    if (chunk.length > 3) out.push(n & 255);
  }
  return out;
}

/** Compact URL-safe code for a whole song (version 1). About 60 characters per used 16-step pattern. */
export function encodeSong(s: Song): string {
  let used = s.patterns.length;
  while (used > 1 && isEmpty(s.patterns[used - 1]) && !s.chain.includes(used - 1)) used--;
  const bytes: number[] = [1, Math.round(s.bpm) - 40, Math.round(s.swing * 100), KIT_IDS.indexOf(s.kit), s.steps, used, s.chain.length, ...s.chain];
  for (const d of TRACKS) bytes.push(Math.round((s.volume[d] ?? 0.8) * 100));
  for (let p = 0; p < used; p++) {
    for (const d of TRACKS) {
      const row = s.patterns[p][d];
      for (let i = 0; i < s.steps; i += 4) bytes.push((row[i] << 6) | ((row[i + 1] ?? 0) << 4) | ((row[i + 2] ?? 0) << 2) | (row[i + 3] ?? 0));
    }
  }
  return toB64(bytes);
}

export function decodeSong(code: string): Song | null {
  const b = fromB64(code.trim());
  if (!b || b[0] !== 1 || b.length < 8) return null;
  let o = 1;
  const bpm = Math.max(40, Math.min(240, b[o++] + 40));
  const swing = Math.max(0, Math.min(0.75, b[o++] / 100));
  const kit = KIT_IDS[b[o++]] ?? "boom";
  const steps = b[o++] === 32 ? 32 : 16;
  const used = Math.max(1, Math.min(MAX_PATTERNS, b[o++]));
  const chainLen = b[o++];
  const chain = b.slice(o, o + chainLen).filter((i) => i < used);
  o += chainLen;
  const volume = {} as Record<(typeof TRACKS)[number], number>;
  for (const d of TRACKS) volume[d] = Math.max(0, Math.min(1, (b[o++] ?? 80) / 100));
  const patterns: Pattern[] = [];
  for (let p = 0; p < used; p++) {
    const pt = emptyPattern(steps);
    for (const d of TRACKS) {
      for (let i = 0; i < steps; i += 4) {
        const v = b[o++] ?? 0;
        pt[d][i] = ((v >> 6) & 3) as Level;
        pt[d][i + 1] = ((v >> 4) & 3) as Level;
        pt[d][i + 2] = ((v >> 2) & 3) as Level;
        pt[d][i + 3] = (v & 3) as Level;
      }
    }
    patterns.push(pt);
  }
  return { bpm, swing, kit, steps, patterns, chain: chain.length ? chain : [0], volume };
}

/** Parse "A A B A" / "AABA" / "a, b" into pattern indexes. Null if invalid. */
export function parseChain(text: string, count: number): number[] | null {
  const letters = text.toUpperCase().replace(/[\s,;|-]+/g, "");
  if (!letters || letters.length > 64) return null;
  const out: number[] = [];
  for (const ch of letters) {
    const i = LETTERS.indexOf(ch);
    if (i < 0 || i >= count) return null;
    out.push(i);
  }
  return out;
}

export const chainText = (chain: number[]) => chain.map((i) => LETTERS[i]).join(" ");

/** All hits of a song (or one pattern looped) with times in seconds. */
export function hits(s: Song, order: number[], swingOn = true): { time: number; drum: DrumId; level: Level }[] {
  const dur = 60 / s.bpm / 4;
  const out: { time: number; drum: DrumId; level: Level }[] = [];
  let step = 0;
  for (const p of order) {
    const pt = s.patterns[p];
    for (let i = 0; i < s.steps; i++, step++) {
      const time = step * dur + (swingOn && step % 2 === 1 ? s.swing * dur : 0);
      for (const d of TRACKS) if (pt[d][i]) out.push({ time, drum: d, level: pt[d][i] });
    }
  }
  return out;
}
