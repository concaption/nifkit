// Note and frequency maths for the audio kit: MIDI <-> Hz with an adjustable A4, cents, note names (sharps,
// flats, fixed-do solfege), parsing "E2" style names, and instrument tunings. Pure functions, no DOM, so they run in
// workers and in node tests. Used by the tuner, piano, beat maker and any later music or education tool.

export const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
export const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;
/** Fixed-do solfege (Romance-language convention): C = Do. Sharps add the "#" sign. */
export const SOLFEGE = ["Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"] as const;

export type NoteNaming = "sharp" | "flat" | "solfege";

export const DEFAULT_A4 = 440;

export function midiToFreq(midi: number, a4 = DEFAULT_A4): number {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

/** Fractional MIDI number of a frequency (69 = A4). */
export function freqToMidi(freq: number, a4 = DEFAULT_A4): number {
  return 69 + 12 * Math.log2(freq / a4);
}

/** Distance from `ref` to `freq` in cents (positive = sharp). */
export function cents(freq: number, ref: number): number {
  return 1200 * Math.log2(freq / ref);
}

export const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
export const pitchClass = (midi: number) => ((Math.round(midi) % 12) + 12) % 12;
/** Scientific pitch notation octave (C4 = middle C = MIDI 60). */
export const octaveOf = (midi: number) => Math.floor(Math.round(midi) / 12) - 1;

export function noteLetter(midi: number, naming: NoteNaming = "sharp"): string {
  const pc = pitchClass(midi);
  return naming === "flat" ? FLATS[pc] : naming === "solfege" ? SOLFEGE[pc] : SHARPS[pc];
}

/** "A4", "Eb3", "Sol3". */
export function noteName(midi: number, naming: NoteNaming = "sharp", withOctave = true): string {
  return noteLetter(midi, naming) + (withOctave ? String(octaveOf(midi)) : "");
}

/** Nearest equal-tempered note to a frequency, with the offset in cents. */
export function nearestNote(freq: number, a4 = DEFAULT_A4): { midi: number; cents: number; target: number } {
  const m = freqToMidi(freq, a4);
  const midi = Math.round(m);
  return { midi, cents: (m - midi) * 100, target: midiToFreq(midi, a4) };
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Parse "E2", "f#3", "Bb1", "C-1". Returns a MIDI number or null. */
export function parseNote(text: string): number | null {
  const m = /^\s*([A-Ga-g])\s*([#b♯♭]{0,2})\s*(-?\d{1,2})\s*$/.exec(text);
  if (!m) return null;
  let pc = LETTER[m[1].toUpperCase()];
  for (const ch of m[2]) pc += ch === "#" || ch === "♯" ? 1 : -1;
  const midi = (Number(m[3]) + 1) * 12 + pc;
  return midi >= 0 && midi <= 127 ? midi : null;
}

/** Parse a space or comma separated list of notes ("E2 A2 D3 G3 B3 E4"). Null if any token is not a note. */
export function parseNotes(text: string): number[] | null {
  const parts = text.split(/[\s,]+/).filter(Boolean);
  if (!parts.length || parts.length > 12) return null;
  const out: number[] = [];
  for (const p of parts) {
    const n = parseNote(p);
    if (n == null) return null;
    out.push(n);
  }
  return out;
}

/* ------------------------------------------------------------------ tunings */

export type Tuning = { id: string; notes: string };
export type Instrument = { id: string; tunings: Tuning[] };

/** Strings listed low to high (as a player reads a tuning name), except re-entrant tunings which keep their order. */
export const INSTRUMENTS: Instrument[] = [
  {
    id: "guitar",
    tunings: [
      { id: "standard", notes: "E2 A2 D3 G3 B3 E4" },
      { id: "dropD", notes: "D2 A2 D3 G3 B3 E4" },
      { id: "halfDown", notes: "Eb2 Ab2 Db3 Gb3 Bb3 Eb4" },
      { id: "wholeDown", notes: "D2 G2 C3 F3 A3 D4" },
      { id: "dropC", notes: "C2 G2 C3 F3 A3 D4" },
      { id: "dadgad", notes: "D2 A2 D3 G3 A3 D4" },
      { id: "openG", notes: "D2 G2 D3 G3 B3 D4" },
      { id: "openD", notes: "D2 A2 D3 F#3 A3 D4" },
      { id: "openE", notes: "E2 B2 E3 G#3 B3 E4" },
      { id: "openC", notes: "C2 G2 C3 G3 C4 E4" },
      { id: "sevenString", notes: "B1 E2 A2 D3 G3 B3 E4" },
      { id: "twelveString", notes: "E3 E2 A3 A2 D4 D3 G4 G3 B3 B3 E4 E4" },
    ],
  },
  {
    id: "bass",
    tunings: [
      { id: "standard", notes: "E1 A1 D2 G2" },
      { id: "dropD", notes: "D1 A1 D2 G2" },
      { id: "fiveString", notes: "B0 E1 A1 D2 G2" },
      { id: "halfDown", notes: "Eb1 Ab1 Db2 Gb2" },
    ],
  },
  {
    id: "ukulele",
    tunings: [
      { id: "standard", notes: "G4 C4 E4 A4" },
      { id: "lowG", notes: "G3 C4 E4 A4" },
      { id: "baritone", notes: "D3 G3 B3 E4" },
      { id: "dTuning", notes: "A4 D4 F#4 B4" },
    ],
  },
  { id: "violin", tunings: [{ id: "standard", notes: "G3 D4 A4 E5" }] },
  { id: "viola", tunings: [{ id: "standard", notes: "C3 G3 D4 A4" }] },
  { id: "cello", tunings: [{ id: "standard", notes: "C2 G2 D3 A3" }] },
  { id: "doubleBass", tunings: [{ id: "standard", notes: "E1 A1 D2 G2" }] },
  { id: "mandolin", tunings: [{ id: "standard", notes: "G3 D4 A4 E5" }] },
  {
    id: "banjo",
    tunings: [
      { id: "openG", notes: "G4 D3 G3 B3 D4" },
      { id: "doubleC", notes: "G4 C3 G3 C4 D4" },
      { id: "tenor", notes: "C3 G3 D4 A4" },
    ],
  },
];

/** Index of the string closest to `freq` in cents (ignoring octave errors is the caller's job). */
export function closestString(freq: number, strings: number[], a4 = DEFAULT_A4): number {
  let best = -1;
  let bestD = Infinity;
  strings.forEach((m, i) => {
    const d = Math.abs(cents(freq, midiToFreq(m, a4)));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/* ------------------------------------------------------------------- keys */

const MAJOR_NAMES = SHARPS;
/** Key name for a pitch class and mode, with the conventional spelling (Eb major, not D# major). */
export function keyName(pc: number, minor: boolean): string {
  const majorSpell = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
  const minorSpell = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "G#", "A", "Bb", "B"];
  return (minor ? minorSpell : majorSpell)[((pc % 12) + 12) % 12] ?? MAJOR_NAMES[pc];
}

/** Camelot wheel code for DJs: 8B = C major, 8A = A minor. */
export function camelot(pc: number, minor: boolean): string {
  // Position on the circle of fifths from C (major) or A (minor).
  const ref = minor ? 9 : 0;
  const fifths = ((((pc - ref) * 7) % 12) + 12) % 12;
  const n = ((fifths + 7) % 12) + 1;
  return `${n}${minor ? "A" : "B"}`;
}

/** Open Key notation (Traktor style): 1d = C major, 1m = A minor. */
export function openKey(pc: number, minor: boolean): string {
  const ref = minor ? 9 : 0;
  const fifths = ((((pc - ref) * 7) % 12) + 12) % 12;
  return `${fifths + 1}${minor ? "m" : "d"}`;
}

/* ------------------------------------------------------------------ chords */

const CHORDS: [string, number[]][] = [
  ["", [0, 4, 7]],
  ["m", [0, 3, 7]],
  ["dim", [0, 3, 6]],
  ["aug", [0, 4, 8]],
  ["sus2", [0, 2, 7]],
  ["sus4", [0, 5, 7]],
  ["5", [0, 7]],
  ["7", [0, 4, 7, 10]],
  ["maj7", [0, 4, 7, 11]],
  ["m7", [0, 3, 7, 10]],
  ["m7b5", [0, 3, 6, 10]],
  ["dim7", [0, 3, 6, 9]],
  ["mMaj7", [0, 3, 7, 11]],
  ["6", [0, 4, 7, 9]],
  ["m6", [0, 3, 7, 9]],
  ["add9", [0, 2, 4, 7]],
  ["madd9", [0, 2, 3, 7]],
  ["7sus4", [0, 5, 7, 10]],
  ["9", [0, 2, 4, 7, 10]],
  ["maj9", [0, 2, 4, 7, 11]],
  ["m9", [0, 2, 3, 7, 10]],
  // Common voicings with the fifth left out.
  ["7", [0, 4, 10]],
  ["maj7", [0, 4, 11]],
  ["m7", [0, 3, 10]],
];

/** Name of the chord formed by these notes ("Cmaj7", "Am/C"), or null. The lowest note decides the slash bass. */
export function chordName(midis: number[], naming: NoteNaming = "sharp"): string | null {
  if (midis.length < 2) return null;
  const sorted = [...midis].sort((a, b) => a - b);
  const bass = pitchClass(sorted[0]);
  const pcs = [...new Set(sorted.map(pitchClass))];
  if (pcs.length < 2) return null;
  let best: { root: number; q: string; score: number } | null = null;
  for (const root of pcs) {
    const rel = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b);
    for (let i = 0; i < CHORDS.length; i++) {
      const [q, iv] = CHORDS[i];
      if (iv.length === rel.length && iv.every((x, k) => x === rel[k])) {
        // Prefer root position, then the simpler chord (earlier in the list).
        const score = (root === bass ? 100 : 0) - i;
        if (!best || score > best.score) best = { root, q, score };
      }
    }
  }
  if (!best) return null;
  const name = noteLetter(best.root, naming) + best.q;
  return best.root === bass ? name : `${name}/${noteLetter(bass, naming)}`;
}
