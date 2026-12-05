"use client";
// One AudioContext for the whole focus suite (timer chime + ambient mixer). Created lazily, and only
// from a user gesture: call getCtx() synchronously inside a click handler before any await.
let ctx: AudioContext | null = null;

export function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    try {
      ctx = new C({ latencyHint: "playback" });
    } catch {
      ctx = new C();
    }
  }
  if (ctx.state === "suspended") void ctx.resume().catch(() => {});
  return ctx;
}

/** The context if it already exists (never creates one, so it is safe outside a gesture). */
export const peekCtx = () => ctx;

/** A soft two-note bell. `kind` picks the interval: "done" falls, "start" rises. */
export function chime(kind: "done" | "start" = "done", volume = 0.25) {
  const a = ctx;
  if (!a || a.state !== "running") return;
  const notes = kind === "done" ? [880, 659.25, 523.25] : [523.25, 659.25];
  const out = a.createGain();
  out.gain.value = volume;
  out.connect(a.destination);
  notes.forEach((f, i) => {
    const t0 = a.currentTime + 0.02 + i * 0.22;
    // A bell is a few inharmonic partials with different decays.
    for (const [mul, amp, dec] of [
      [1, 1, 1.6],
      [2.76, 0.32, 0.6],
      [5.4, 0.12, 0.25],
    ] as const) {
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = "sine";
      o.frequency.value = f * mul;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(amp * 0.5, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dec);
      o.connect(g).connect(out);
      o.start(t0);
      o.stop(t0 + dec + 0.05);
      o.onended = () => g.disconnect();
    }
  });
  setTimeout(() => out.disconnect(), 3000);
}
