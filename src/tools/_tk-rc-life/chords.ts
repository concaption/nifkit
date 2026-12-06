// Chord theory for chord-finder: spelling, parsing, naming from notes, guitar voicing search and fingering.
// Research: memory/discovery/tool-research/chord-finder.md. All voicings are computed, not copied from a chord book.

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
export const ROOTS = ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"];
/** Chips shown for picking a root: one spelling per pitch, the common one. */
export const ROOT_CHIPS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

export type Iv = [deg: number, semis: number];
export type Quality = { id: string; label: string; aliases: string[]; ivs: Iv[]; omit?: number[] };

// id is the suffix written after the root. omit: semitone offsets that a guitar voicing may leave out.
export const QUALITIES: Quality[] = [
  { id: "", label: "major", aliases: ["maj", "M", "major"], ivs: [[1, 0], [3, 4], [5, 7]], omit: [7] },
  { id: "m", label: "minor", aliases: ["min", "-", "minor", "mi"], ivs: [[1, 0], [3, 3], [5, 7]], omit: [7] },
  { id: "5", label: "power chord", aliases: ["power"], ivs: [[1, 0], [5, 7]] },
  { id: "7", label: "dominant 7th", aliases: ["dom7", "dom"], ivs: [[1, 0], [3, 4], [5, 7], [7, 10]], omit: [7] },
  { id: "maj7", label: "major 7th", aliases: ["M7", "Δ7", "Δ", "ma7", "j7"], ivs: [[1, 0], [3, 4], [5, 7], [7, 11]], omit: [7] },
  { id: "m7", label: "minor 7th", aliases: ["min7", "-7", "mi7"], ivs: [[1, 0], [3, 3], [5, 7], [7, 10]], omit: [7] },
  { id: "mMaj7", label: "minor major 7th", aliases: ["m(maj7)", "mM7", "minmaj7", "-Δ7", "mmaj7"], ivs: [[1, 0], [3, 3], [5, 7], [7, 11]], omit: [7] },
  { id: "6", label: "major 6th", aliases: ["maj6", "M6"], ivs: [[1, 0], [3, 4], [5, 7], [6, 9]], omit: [7] },
  { id: "m6", label: "minor 6th", aliases: ["min6", "-6"], ivs: [[1, 0], [3, 3], [5, 7], [6, 9]], omit: [7] },
  { id: "6/9", label: "6/9", aliases: ["69", "6add9"], ivs: [[1, 0], [3, 4], [5, 7], [6, 9], [9, 14]], omit: [7] },
  { id: "dim", label: "diminished", aliases: ["°", "o", "mb5"], ivs: [[1, 0], [3, 3], [5, 6]] },
  { id: "dim7", label: "diminished 7th", aliases: ["°7", "o7"], ivs: [[1, 0], [3, 3], [5, 6], [7, 9]] },
  { id: "m7b5", label: "half-diminished", aliases: ["ø", "ø7", "min7b5", "-7b5", "m7(b5)"], ivs: [[1, 0], [3, 3], [5, 6], [7, 10]] },
  { id: "aug", label: "augmented", aliases: ["+", "#5", "(#5)"], ivs: [[1, 0], [3, 4], [5, 8]] },
  { id: "aug7", label: "augmented 7th", aliases: ["+7", "7#5", "7(#5)", "7+5"], ivs: [[1, 0], [3, 4], [5, 8], [7, 10]] },
  { id: "sus2", label: "suspended 2nd", aliases: ["2"], ivs: [[1, 0], [2, 2], [5, 7]] },
  { id: "sus4", label: "suspended 4th", aliases: ["sus", "4"], ivs: [[1, 0], [4, 5], [5, 7]] },
  { id: "7sus4", label: "7th suspended 4th", aliases: ["7sus", "sus7"], ivs: [[1, 0], [4, 5], [5, 7], [7, 10]], omit: [7] },
  { id: "add9", label: "added 9th", aliases: ["add2", "(add9)"], ivs: [[1, 0], [3, 4], [5, 7], [9, 14]], omit: [7] },
  { id: "madd9", label: "minor added 9th", aliases: ["m(add9)", "-add9", "madd2"], ivs: [[1, 0], [3, 3], [5, 7], [9, 14]], omit: [7] },
  { id: "9", label: "dominant 9th", aliases: ["dom9"], ivs: [[1, 0], [3, 4], [5, 7], [7, 10], [9, 14]], omit: [7] },
  { id: "maj9", label: "major 9th", aliases: ["M9", "Δ9"], ivs: [[1, 0], [3, 4], [5, 7], [7, 11], [9, 14]], omit: [7] },
  { id: "m9", label: "minor 9th", aliases: ["min9", "-9"], ivs: [[1, 0], [3, 3], [5, 7], [7, 10], [9, 14]], omit: [7] },
  { id: "7b9", label: "7th flat 9", aliases: ["7(b9)"], ivs: [[1, 0], [3, 4], [5, 7], [7, 10], [9, 13]], omit: [7] },
  { id: "7#9", label: "7th sharp 9", aliases: ["7(#9)", "hendrix"], ivs: [[1, 0], [3, 4], [5, 7], [7, 10], [9, 15]], omit: [7] },
  { id: "7b5", label: "7th flat 5", aliases: ["7(b5)", "7-5"], ivs: [[1, 0], [3, 4], [5, 6], [7, 10]] },
  { id: "11", label: "dominant 11th", aliases: ["dom11"], ivs: [[1, 0], [3, 4], [5, 7], [7, 10], [9, 14], [11, 17]], omit: [4, 7, 14] },
  { id: "m11", label: "minor 11th", aliases: ["min11", "-11"], ivs: [[1, 0], [3, 3], [5, 7], [7, 10], [9, 14], [11, 17]], omit: [7, 14] },
  { id: "13", label: "dominant 13th", aliases: ["dom13"], ivs: [[1, 0], [3, 4], [5, 7], [7, 10], [9, 14], [13, 21]], omit: [7, 14] },
  { id: "maj13", label: "major 13th", aliases: ["M13", "Δ13"], ivs: [[1, 0], [3, 4], [5, 7], [7, 11], [9, 14], [13, 21]], omit: [7, 14] },
];

export const mod12 = (n: number) => ((n % 12) + 12) % 12;
const ACC: Record<string, number> = { "": 0, "#": 1, b: -1, "##": 2, bb: -2, "♯": 1, "♭": -1, x: 2 };

/** Pitch class of a note name like "C#", "Eb", "Bbb". null if invalid. */
export function pc(note: string): number | null {
  const m = note.match(/^([A-Ga-g])(##|bb|#|b|♯|♭|x)?$/);
  if (!m) return null;
  return mod12(NATURAL[LETTERS.indexOf(m[1].toUpperCase() as (typeof LETTERS)[number])] + ACC[m[2] ?? ""]);
}

/** Spell the note at `deg` (1-13) and `semis` above `root` with the right letter. */
export function spell(root: string, deg: number, semis: number): string {
  const li = LETTERS.indexOf(root[0].toUpperCase() as (typeof LETTERS)[number]);
  const rpc = pc(root)!;
  const letter = LETTERS[(li + deg - 1) % 7];
  const target = mod12(rpc + semis);
  let diff = mod12(target - NATURAL[LETTERS.indexOf(letter)]);
  if (diff > 6) diff -= 12;
  const acc = diff === 0 ? "" : diff === 1 ? "#" : diff === 2 ? "##" : diff === -1 ? "b" : diff === -2 ? "bb" : null;
  return acc == null ? sharpName(target) : letter + acc;
}

const SHARPS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
export const sharpName = (p: number) => SHARPS[mod12(p)];
export const nameFor = (p: number, flats: boolean) => (flats ? FLATS : SHARPS)[mod12(p)];

/** Interval label for display ("1", "b3", "5", "b7", "#9"...). */
export function ivLabel([deg, semis]: Iv): string {
  const major: Record<number, number> = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11, 9: 14, 11: 17, 13: 21 };
  const d = semis - major[deg];
  return (d === -2 ? "bb" : d === -1 ? "b" : d === 1 ? "#" : "") + deg;
}

export type Chord = { root: string; q: Quality; bass: string | null };

const ALIASES = new Map<string, Quality>();
for (const q of QUALITIES) for (const a of [q.id, ...q.aliases]) if (!ALIASES.has(a)) ALIASES.set(a, q);

/** Parse "Am7", "F#m7b5", "Bb/D", "Cmaj7", "G7sus4", "D°7". null if not understood. */
export function parseChord(s: string): Chord | null {
  const str = s.trim().replace(/\s+/g, "").replace(/♯/g, "#").replace(/♭/g, "b");
  const m = str.match(/^([A-Ga-g](?:#|b)?)(.*?)(?:\/([A-Ga-g](?:#|b)?))?$/);
  if (!m) return null;
  const root = m[1][0].toUpperCase() + m[1].slice(1);
  const suffix = m[2];
  const q = ALIASES.get(suffix) ?? ALIASES.get(suffix.replace(/[()]/g, "")) ?? ALIASES.get(suffix.toLowerCase());
  if (!q) return null;
  const bass = m[3] ? m[3][0].toUpperCase() + m[3].slice(1) : null;
  if (pc(root) == null || (bass && pc(bass) == null)) return null;
  return { root, q, bass: bass && pc(bass) !== pc(root) ? bass : null };
}

export const chordName = (c: Chord) => `${c.root}${c.q.id}${c.bass ? `/${c.bass}` : ""}`;
export const chordNotes = (c: Chord) => c.q.ivs.map(([d, s]) => spell(c.root, d, s));
export const chordPcs = (c: Chord) => c.q.ivs.map(([, s]) => mod12(pc(c.root)! + s));

/** Transpose a chord by semitones, keeping a flat or sharp spelling style. */
export function transpose(c: Chord, semis: number, flats?: boolean): Chord {
  const f = flats ?? (c.root.includes("b") || ["F"].includes(c.root));
  return { root: nameFor(pc(c.root)! + semis, f), q: c.q, bass: c.bass ? nameFor(pc(c.bass)! + semis, f) : null };
}

/** Name chords whose notes are exactly `pcs` (bass = lowest note, may be null). Best first. */
export function identify(pcs: number[], bassPc: number | null, flats = false): Chord[] {
  const set = new Set(pcs.map(mod12));
  if (set.size < 2) return [];
  const out: [number, Chord][] = [];
  for (const r of set) {
    for (const [qi, q] of QUALITIES.entries()) {
      const need = q.ivs.map(([, s]) => mod12(r + s));
      const needSet = new Set(need);
      const optional = new Set((q.omit ?? []).map((s) => mod12(r + s)));
      if (![...set].every((p) => needSet.has(p))) continue;
      const missing = [...needSet].filter((p) => !set.has(p));
      if (missing.some((p) => !optional.has(p)) || missing.length > 1) continue;
      const root = nameFor(r, flats);
      const bass = bassPc != null && mod12(bassPc) !== r ? nameFor(bassPc, flats) : null;
      const score = qi + missing.length * 40 + (bass ? 25 : 0);
      out.push([score, { root, q, bass }]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
}

// ---------- guitar ----------

export type Tuning = { id: string; label: string; notes: string[] }; // low string first, with octave e.g. "E2"
export const TUNINGS: Tuning[] = [
  { id: "standard", label: "Standard (EADGBE)", notes: ["E2", "A2", "D3", "G3", "B3", "E4"] },
  { id: "dropd", label: "Drop D (DADGBE)", notes: ["D2", "A2", "D3", "G3", "B3", "E4"] },
  { id: "halfdown", label: "Half step down (Eb)", notes: ["D#2", "G#2", "C#3", "F#3", "A#3", "D#4"] },
  { id: "dadgad", label: "DADGAD", notes: ["D2", "A2", "D3", "G3", "A3", "D4"] },
  { id: "openg", label: "Open G (DGDGBD)", notes: ["D2", "G2", "D3", "G3", "B3", "D4"] },
  { id: "opend", label: "Open D (DADF#AD)", notes: ["D2", "A2", "D3", "F#3", "A3", "D4"] },
  { id: "ukulele", label: "Ukulele (GCEA)", notes: ["G4", "C4", "E4", "A4"] },
  { id: "bass", label: "Bass (EADG)", notes: ["E1", "A1", "D2", "G2"] },
];

/** MIDI number of "E2", "C#4". */
export function midi(n: string): number {
  const m = n.match(/^([A-G](?:#|b)?)(-?\d)$/)!;
  return pc(m[1])! + (Number(m[2]) + 1) * 12;
}

/** -1 = muted string; otherwise fret number (relative to the capo). */
export type Voicing = { frets: number[]; base: number; score: number };

/**
 * Playable voicings of `c` on `tuning` with `capo`: every required chord tone present, nothing outside the chord,
 * lowest sounding note = root (or the slash bass), at most 4 fingers (a barre on the lowest fret counts as one),
 * span at most 4 frets (5 with an open-string shape below fret 5), muted strings only at the low end
 * (one inside mute allowed when the shape needs it). Ranked by a playability score, best first.
 */
export function voicings(c: Chord, tuning: Tuning, capo = 0, max = 12, maxFret = 14): Voicing[] {
  const open = tuning.notes.map((n) => midi(n) + capo);
  const S = open.length;
  const pcs = chordPcs(c);
  const allowed = new Set(pcs);
  const rootPc = pc(c.root)!;
  const bassPc = c.bass ? pc(c.bass)! : rootPc;
  if (c.bass) allowed.add(bassPc);
  const optional = new Set((c.q.omit ?? []).map((s) => mod12(rootPc + s)));
  const required = pcs.filter((p) => !optional.has(p));
  const minStrings = Math.min(S, Math.max(3, Math.min(required.length + (c.bass ? 1 : 0), S === 4 ? 3 : 4)));
  // Re-entrant tunings (ukulele) do not put the root in the bass.
  const bassFirst = open.every((n, i) => i === 0 || n > open[i - 1]);
  const found = new Map<string, Voicing>();
  const frets = new Array<number>(S).fill(-1);

  for (let lo = 0; lo <= maxFret - 3; lo++) {
    const hi = lo + (lo === 0 ? 4 : 3);
    const opts: number[][] = open.map((o) => {
      const list = [-1];
      if (allowed.has(mod12(o))) list.push(0);
      for (let f = Math.max(1, lo); f <= hi; f++) if (allowed.has(mod12(o + f))) list.push(f);
      return list;
    });
    const rec = (s: number) => {
      if (s === S) return consider();
      for (const f of opts[s]) {
        frets[s] = f;
        rec(s + 1);
      }
    };
    const consider = () => {
      const sounding = frets.map((f, i) => (f < 0 ? null : open[i] + f));
      const idx = sounding.map((v, i) => (v == null ? -1 : i)).filter((i) => i >= 0);
      if (idx.length < minStrings) return;
      const lowest = idx.reduce((a, i) => (sounding[i]! < sounding[a]! ? i : a), idx[0]);
      if ((bassFirst || c.bass) && mod12(sounding[lowest]!) !== bassPc) return;
      const have = new Set(idx.map((i) => mod12(sounding[i]!)));
      if (!required.every((p) => have.has(p)) || (c.bass && !have.has(bassPc))) return;
      // mutes: leading mutes fine; at most one interior mute
      const first = idx[0];
      let inner = 0;
      for (let i = first; i < S; i++) if (frets[i] < 0) inner++;
      if (inner > 1 || (inner === 1 && S === 4)) return;
      const fretted = frets.filter((f) => f > 0);
      if (fretted.length) {
        const mn = Math.min(...fretted), mx = Math.max(...fretted);
        if (mx - mn > 3 + (mn <= 4 && frets.includes(0) ? 1 : 0)) return;
        if (fingering(frets) == null) return;
      }
      const key = frets.join(",");
      if (found.has(key)) return;
      const mn = fretted.length ? Math.min(...fretted) : 0;
      const fingers = fretted.length ? Math.max(...(fingering(frets) ?? [0])) : 0;
      let score = 0;
      const span = fretted.length ? Math.max(...fretted) - mn : 0;
      const opens = frets.filter((f) => f === 0).length;
      score += mn * 2.2; // lower positions first
      score += (S - idx.length) * 3; // fuller chords
      score += inner * 11;
      score += fingers * 1.5;
      score += opens * (mn <= 3 ? -1.5 : 2.5); // open strings ring near the nut, clash high up
      score += span * 2.5;
      if (opens && span >= 2) score += 3 + opens; // stretching over ringing open strings
      score += mod12(sounding[lowest]!) === rootPc ? 0 : 2;
      found.set(key, { frets: [...frets], base: mn, score });
    };
    rec(0);
  }
  return [...found.values()].sort((a, b) => a.score - b.score).slice(0, max);
}

/**
 * Finger numbers per string (0 = open or muted) or null when more than 4 fingers are needed.
 * The lowest fretted fret is barred when it appears on 2+ strings and nothing lower-pitched in between is open.
 */
export function fingering(frets: number[]): number[] | null {
  const fretted = frets.map((f, i) => [f, i] as const).filter(([f]) => f > 0);
  const out = frets.map(() => 0);
  if (!fretted.length) return out;
  const mn = Math.min(...fretted.map(([f]) => f));
  const onMin = fretted.filter(([f]) => f === mn).map(([, i]) => i);
  const a = onMin[0];
  const b = onMin[onMin.length - 1];
  const barre = onMin.length >= 2 && frets.slice(a, b + 1).every((f) => f >= mn);
  let finger = 1;
  if (barre) {
    for (const i of onMin) out[i] = 1;
    finger = 2;
  }
  for (const [, i] of fretted.filter(([, i]) => out[i] === 0).sort((x, y) => x[0] - y[0] || x[1] - y[1])) out[i] = finger++;
  return finger - 1 > 4 ? null : out;
}

/** "x32010" style tab (frets above 9 in parentheses-free dash form: "x-10-12-..."). */
export const tabOf = (frets: number[]) => (frets.some((f) => f > 9) ? frets.map((f) => (f < 0 ? "x" : f)).join("-") : frets.map((f) => (f < 0 ? "x" : f)).join(""));

/** Parse "x32010" or "x-10-12-12-11-x" into frets for `strings` strings. */
export function parseTab(s: string, strings: number): number[] | null {
  const t = s.trim().toLowerCase();
  const parts = /[-\s,]/.test(t) ? t.split(/[-\s,]+/).filter(Boolean) : [...t];
  if (parts.length !== strings) return null;
  const out = parts.map((p) => (p === "x" ? -1 : /^\d{1,2}$/.test(p) ? Number(p) : NaN));
  return out.some((n) => Number.isNaN(n) || n > 24) ? null : out;
}

/** Diagram SVG for a voicing. Strings vertical, low string on the left (mirrored when lefty). */
export function diagramSvg(v: Voicing, o: { title: string; capo: number; lefty: boolean; fg: string; bg: string; accent: string; dot?: string; labels?: string[]; fingers?: boolean }): string {
  const S = v.frets.length;
  const fr = fingering(v.frets) ?? v.frets.map(() => 0);
  const W = 40 + (S - 1) * 28 + 40, rows = 5, top = 70, gap = 30, left = 40;
  const H = top + rows * gap + 46;
  const fretted = v.frets.filter((f) => f > 0);
  const maxF = fretted.length ? Math.max(...fretted) : 0;
  const start = maxF <= 5 ? 1 : Math.min(...fretted);
  const x = (s: number) => left + (o.lefty ? S - 1 - s : s) * 28;
  const y = (f: number) => top + (f - start) * gap + gap / 2;
  const p: string[] = [];
  p.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 2}" height="${H * 2}" font-family="system-ui, sans-serif">`);
  p.push(`<rect width="${W}" height="${H}" fill="${o.bg}"/>`);
  p.push(`<text x="${W / 2}" y="26" text-anchor="middle" font-size="18" font-weight="700" fill="${o.fg}">${o.title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`);
  if (start === 1) p.push(`<rect x="${left - 1}" y="${top - 5}" width="${(S - 1) * 28 + 2}" height="5" fill="${o.fg}"/>`);
  else p.push(`<text x="${o.lefty ? left + (S - 1) * 28 + 10 : left - 10}" y="${top + gap / 2 + 5}" text-anchor="${o.lefty ? "start" : "end"}" font-size="13" fill="${o.fg}">${start}fr</text>`);
  for (let r = 0; r <= rows; r++) p.push(`<line x1="${left}" y1="${top + r * gap}" x2="${left + (S - 1) * 28}" y2="${top + r * gap}" stroke="${o.fg}" stroke-opacity="0.55" stroke-width="1.2"/>`);
  for (let s = 0; s < S; s++) p.push(`<line x1="${x(s)}" y1="${top}" x2="${x(s)}" y2="${top + rows * gap}" stroke="${o.fg}" stroke-opacity="0.8" stroke-width="${1 + (S - s) * 0.12}"/>`);
  // barre
  const ones = v.frets.map((f, i) => (fr[i] === 1 && f > 0 ? i : -1)).filter((i) => i >= 0);
  if (ones.length >= 2) {
    const a = Math.min(...ones.map(x)), b = Math.max(...ones.map(x));
    p.push(`<rect x="${a - 10}" y="${y(v.frets[ones[0]]) - 10}" width="${b - a + 20}" height="20" rx="10" fill="${o.accent}"/>`);
  }
  v.frets.forEach((f, s) => {
    if (f < 0) p.push(`<text x="${x(s)}" y="${top - 14}" text-anchor="middle" font-size="15" fill="${o.fg}">×</text>`);
    else if (f === 0) p.push(`<circle cx="${x(s)}" cy="${top - 19}" r="6" fill="none" stroke="${o.fg}" stroke-width="1.6"/>`);
    else {
      p.push(`<circle cx="${x(s)}" cy="${y(f)}" r="10" fill="${o.accent}"/>`);
      if (o.fingers !== false && fr[s] && !(ones.length >= 2 && fr[s] === 1 && s !== ones[0])) p.push(`<text x="${x(s)}" y="${y(f) + 4.5}" text-anchor="middle" font-size="12" font-weight="700" fill="${o.dot ?? o.bg}">${fr[s]}</text>`);
    }
    if (o.labels?.[s]) p.push(`<text x="${x(s)}" y="${top + rows * gap + 22}" text-anchor="middle" font-size="12" fill="${o.fg}" fill-opacity="0.75">${o.labels[s]}</text>`);
  });
  if (o.capo) p.push(`<text x="${W / 2}" y="${H - 4}" text-anchor="middle" font-size="11" fill="${o.fg}" fill-opacity="0.7">capo ${o.capo}</text>`);
  p.push("</svg>");
  return p.join("");
}

/** Piano voicing in MIDI numbers: root position from octave 4 (or the given inversion), bass an octave below for slash chords. */
export function pianoNotes(c: Chord, inversion = 0): number[] {
  const r = pc(c.root)!;
  const base = 60 + r - (r > 6 ? 12 : 0);
  let notes = c.q.ivs.map(([, s]) => base + (s > 12 && c.q.ivs.length <= 5 ? s - 12 : s));
  notes = [...new Set(notes)].sort((a, b) => a - b);
  for (let i = 0; i < inversion % notes.length; i++) notes = [...notes.slice(1), notes[0] + 12];
  if (c.bass) notes = [base - 12 + mod12(pc(c.bass)! - r), ...notes];
  return notes;
}
