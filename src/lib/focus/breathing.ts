"use client";
// Breathing patterns, saved preferences ("nifkit:focus-breath") and the soft guide tones (shared AudioContext).
import { peekCtx } from "./audio";

export type PatternId = "box" | "478" | "coherent" | "custom";
/** Seconds for inhale, hold (full), exhale, hold (empty). */
export type Steps = [number, number, number, number];
export const PATTERNS: Record<Exclude<PatternId, "custom">, Steps> = { box: [4, 4, 4, 4], "478": [4, 7, 8, 0], coherent: [5.5, 0, 5.5, 0] };
export const PATTERN_IDS: PatternId[] = ["box", "478", "coherent", "custom"];
export type BreathPrefs = { pattern: PatternId; custom: Steps; minutes: number; tones: boolean };
export const DEFAULT_BREATH: BreathPrefs = { pattern: "box", custom: [4, 2, 6, 0], minutes: 3, tones: false };
export const KEY = "nifkit:focus-breath";
export const PHASES = ["in", "holdIn", "out", "holdOut"] as const;
export type BreathPhase = (typeof PHASES)[number];

const clampStep = (n: unknown, min: number) => Math.max(min, Math.min(20, Math.round((Number(n) || 0) * 2) / 2));
export function cleanBreath(v: unknown): BreathPrefs {
  const r = (v ?? {}) as Partial<BreathPrefs>;
  const c = Array.isArray(r.custom) ? r.custom : DEFAULT_BREATH.custom;
  return {
    pattern: PATTERN_IDS.includes(r.pattern as PatternId) ? (r.pattern as PatternId) : DEFAULT_BREATH.pattern,
    custom: [clampStep(c[0], 1), clampStep(c[1], 0), clampStep(c[2], 1), clampStep(c[3], 0)],
    minutes: [0, 1, 2, 3, 5, 10, 15, 20].includes(Number(r.minutes)) ? Number(r.minutes) : DEFAULT_BREATH.minutes,
    tones: !!r.tones,
  };
}
export const stepsOf = (p: BreathPrefs): Steps => (p.pattern === "custom" ? p.custom : PATTERNS[p.pattern]);
export const cycleLen = (s: Steps) => s[0] + s[1] + s[2] + s[3];

/** Where we are `t` seconds into the session. */
export function position(s: Steps, t: number) {
  const len = cycleLen(s);
  const cycle = Math.floor(t / len);
  let r = t - cycle * len;
  for (let i = 0; i < 4; i++) {
    if (s[i] <= 0) continue;
    if (r < s[i]) return { cycle, phase: PHASES[i], index: i, into: r, dur: s[i], left: s[i] - r };
    r -= s[i];
  }
  return { cycle: cycle + 1, phase: PHASES[0], index: 0, into: 0, dur: s[0], left: s[0] };
}

/** Circle size (0..1) at a point in the cycle: grows on the inhale, stays full, shrinks on the exhale. */
export function sizeAt(phase: BreathPhase, frac: number) {
  const e = 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, frac))) / 2;
  return phase === "in" ? e : phase === "holdIn" ? 1 : phase === "out" ? 1 - e : 0;
}

/** A quiet guide tone for a phase: a rising glide on the inhale, falling on the exhale, a soft tick on holds. */
export function breathTone(phase: BreathPhase, dur: number, volume = 0.07) {
  const a = peekCtx();
  if (!a || a.state !== "running") return;
  const t0 = a.currentTime + 0.01;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = "sine";
  if (phase === "in" || phase === "out") {
    const [f0, f1] = phase === "in" ? [196, 293.66] : [293.66, 196];
    const len = Math.max(0.6, dur - 0.1);
    o.frequency.setValueAtTime(f0, t0);
    o.frequency.exponentialRampToValueAtTime(f1, t0 + len);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(volume, t0 + Math.min(0.6, len / 3));
    g.gain.setValueAtTime(volume, t0 + len * 0.7);
    g.gain.linearRampToValueAtTime(0, t0 + len);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + len + 0.05);
  } else {
    o.frequency.value = phase === "holdIn" ? 440 : 330;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(volume * 0.8, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
    o.connect(g).connect(a.destination);
    o.start(t0);
    o.stop(t0 + 0.65);
  }
  o.onended = () => g.disconnect();
}
