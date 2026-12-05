// Synthesized meditation bells (no samples): each strike is a few inharmonic sine partials with long, different
// decays; pairs of slightly detuned partials give the slow "beating" of a real bowl. Strikes are scheduled on the
// AudioContext clock, so they ring on time even when the tab is in the background and timers are throttled.
export type BellKind = "bowl" | "bell" | "gong";
export const BELLS: BellKind[] = ["bowl", "bell", "gong"];

type Partial = [ratio: number, amp: number, decay: number, detune: number];
const SPEC: Record<BellKind, { f: number; partials: Partial[]; attack: number }> = {
  bowl: {
    f: 196,
    attack: 0.015,
    partials: [
      [1, 1, 9, 0.6],
      [2.71, 0.45, 6, 1.1],
      [5.15, 0.18, 3.5, 1.8],
      [8.43, 0.07, 1.8, 2.5],
    ],
  },
  bell: {
    f: 523.25,
    attack: 0.004,
    partials: [
      [1, 1, 4.5, 0.4],
      [2.0, 0.35, 3, 0.7],
      [2.76, 0.28, 2.2, 1],
      [5.4, 0.12, 1, 1.5],
      [8.9, 0.05, 0.5, 2],
    ],
  },
  gong: {
    f: 98,
    attack: 0.04,
    partials: [
      [1, 1, 10, 0.3],
      [1.48, 0.6, 8, 0.6],
      [2.31, 0.4, 6, 0.9],
      [3.12, 0.25, 4, 1.4],
      [4.7, 0.12, 2.5, 2],
    ],
  },
};

/** Schedule one strike at audio time `when`. Returns a canceller (stops and disconnects every node). */
export function strike(ctx: AudioContext, when: number, kind: BellKind, volume: number): () => void {
  const spec = SPEC[kind];
  const out = ctx.createGain();
  out.gain.value = Math.max(0, Math.min(1, volume)) * 0.35;
  out.connect(ctx.destination);
  const nodes: OscillatorNode[] = [];
  let maxEnd = when;
  for (const [ratio, amp, decay, detune] of spec.partials) {
    for (const side of [-1, 1]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = spec.f * ratio + (side * detune) / 2;
      g.gain.setValueAtTime(0, when);
      g.gain.linearRampToValueAtTime((amp * 0.5) / spec.partials.length, when + spec.attack);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      o.connect(g).connect(out);
      o.start(when);
      o.stop(when + decay + 0.1);
      o.onended = () => g.disconnect();
      nodes.push(o);
      maxEnd = Math.max(maxEnd, when + decay + 0.1);
    }
  }
  const cleanup = setTimeout(() => out.disconnect(), (maxEnd - ctx.currentTime + 1) * 1000);
  return () => {
    clearTimeout(cleanup);
    for (const o of nodes)
      try {
        o.stop();
      } catch {}
    out.disconnect();
  };
}
