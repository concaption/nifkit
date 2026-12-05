// Destructive effects for the audio editor. Each takes PCM and returns new PCM (never writes its input).
// The simple ones are plain loops; EQ and compressor use the browser's own filters in an OfflineAudioContext.

import { clone, dbToGain, fade, fromBuffer, peak, reverse, speed, stretch, pitchShift, yieldNow, type Curve, type Pcm } from "../_media/audio";
import { clipEnd, envAt, type Project } from "./model";
import type { Source } from "./sources";

export type EffectId = "fadeIn" | "fadeOut" | "gain" | "normalize" | "reverse" | "invert" | "speed" | "pitch" | "gate" | "eq" | "compressor" | "echo" | "dc";
export type Params = Record<string, number | string | boolean>;

export type ParamSpec =
  | { key: string; kind: "num"; min: number; max: number; step: number; unit?: string; def: number }
  | { key: string; kind: "choice"; options: string[]; def: string }
  | { key: string; kind: "bool"; def: boolean };

export const EFFECTS: { id: EffectId; params: ParamSpec[]; changesLength?: boolean }[] = [
  { id: "fadeIn", params: [{ key: "curve", kind: "choice", options: ["linear", "exp", "log", "scurve"], def: "scurve" }] },
  { id: "fadeOut", params: [{ key: "curve", kind: "choice", options: ["linear", "exp", "log", "scurve"], def: "scurve" }] },
  { id: "gain", params: [{ key: "db", kind: "num", min: -48, max: 24, step: 0.5, unit: "dB", def: 3 }, { key: "limit", kind: "bool", def: false }] },
  { id: "normalize", params: [{ key: "target", kind: "num", min: -24, max: 0, step: 0.1, unit: "dB", def: -1 }, { key: "perChannel", kind: "bool", def: false }] },
  { id: "reverse", params: [] },
  { id: "invert", params: [] },
  {
    id: "speed",
    changesLength: true,
    params: [
      { key: "factor", kind: "num", min: 0.25, max: 4, step: 0.01, unit: "x", def: 1.25 },
      { key: "keepPitch", kind: "bool", def: true },
    ],
  },
  { id: "pitch", params: [{ key: "semis", kind: "num", min: -12, max: 12, step: 0.5, unit: "st", def: 2 }] },
  {
    id: "gate",
    params: [
      { key: "threshold", kind: "num", min: -80, max: 0, step: 1, unit: "dB", def: -40 },
      { key: "reduction", kind: "num", min: -100, max: 0, step: 1, unit: "dB", def: -60 },
      { key: "attack", kind: "num", min: 0.1, max: 100, step: 0.1, unit: "ms", def: 5 },
      { key: "hold", kind: "num", min: 0, max: 500, step: 1, unit: "ms", def: 50 },
      { key: "release", kind: "num", min: 1, max: 1000, step: 1, unit: "ms", def: 120 },
    ],
  },
  {
    id: "eq",
    params: [
      { key: "low", kind: "num", min: -24, max: 24, step: 0.5, unit: "dB", def: 0 },
      { key: "lowHz", kind: "num", min: 40, max: 600, step: 10, unit: "Hz", def: 200 },
      { key: "mid", kind: "num", min: -24, max: 24, step: 0.5, unit: "dB", def: 0 },
      { key: "midHz", kind: "num", min: 300, max: 6000, step: 10, unit: "Hz", def: 1000 },
      { key: "high", kind: "num", min: -24, max: 24, step: 0.5, unit: "dB", def: 3 },
      { key: "highHz", kind: "num", min: 1500, max: 16000, step: 100, unit: "Hz", def: 5000 },
    ],
  },
  {
    id: "compressor",
    params: [
      { key: "threshold", kind: "num", min: -60, max: 0, step: 1, unit: "dB", def: -24 },
      { key: "ratio", kind: "num", min: 1, max: 20, step: 0.5, unit: ":1", def: 4 },
      { key: "knee", kind: "num", min: 0, max: 40, step: 1, unit: "dB", def: 10 },
      { key: "attack", kind: "num", min: 0, max: 1000, step: 1, unit: "ms", def: 5 },
      { key: "release", kind: "num", min: 10, max: 1000, step: 5, unit: "ms", def: 150 },
      { key: "makeup", kind: "num", min: 0, max: 24, step: 0.5, unit: "dB", def: 6 },
    ],
  },
  {
    id: "echo",
    params: [
      { key: "delay", kind: "num", min: 10, max: 2000, step: 5, unit: "ms", def: 300 },
      { key: "feedback", kind: "num", min: 0, max: 95, step: 1, unit: "%", def: 40 },
      { key: "mix", kind: "num", min: 0, max: 100, step: 1, unit: "%", def: 35 },
    ],
  },
  { id: "dc", params: [] },
];

export const defaults = (id: EffectId): Params => Object.fromEntries((EFFECTS.find((e) => e.id === id)?.params ?? []).map((p) => [p.key, p.def]));

const num = (v: Params[string]) => Number(v);

export async function applyEffect(id: EffectId, p: Pcm, prm: Params, onProgress?: (f: number) => void): Promise<Pcm> {
  const len = p.ch[0]?.length ?? 0;
  switch (id) {
    case "fadeIn":
      return fade(p, len / p.rate, 0, prm.curve as Curve);
    case "fadeOut":
      return fade(p, 0, len / p.rate, prm.curve as Curve);
    case "gain": {
      const g = dbToGain(num(prm.db));
      const out = clone(p);
      for (const c of out.ch) for (let i = 0; i < c.length; i++) c[i] = prm.limit ? softClip(c[i] * g) : c[i] * g;
      return out;
    }
    case "normalize": {
      const target = dbToGain(num(prm.target));
      const out = clone(p);
      if (prm.perChannel)
        out.ch.forEach((c) => {
          const m = peak({ ch: [c], rate: p.rate });
          if (m > 0) for (let i = 0; i < c.length; i++) c[i] *= target / m;
        });
      else {
        const m = peak(p);
        if (m > 0) for (const c of out.ch) for (let i = 0; i < c.length; i++) c[i] *= target / m;
      }
      return out;
    }
    case "reverse":
      return reverse(p);
    case "invert":
      return { ch: p.ch.map((c) => c.map((v) => -v)), rate: p.rate };
    case "speed":
      return prm.keepPitch ? stretch(p, num(prm.factor), onProgress) : speed(p, num(prm.factor));
    case "pitch":
      return pitchShift(p, num(prm.semis), onProgress);
    case "gate":
      return gate(p, prm);
    case "eq":
      return offline(p, (ctx, src) => {
        const mk = (type: BiquadFilterType, f: number, g: number) => {
          const b = ctx.createBiquadFilter();
          b.type = type;
          b.frequency.value = Math.min(f, p.rate / 2 - 100);
          b.gain.value = g;
          if (type === "peaking") b.Q.value = 0.8;
          return b;
        };
        const lo = mk("lowshelf", num(prm.lowHz), num(prm.low));
        const mid = mk("peaking", num(prm.midHz), num(prm.mid));
        const hi = mk("highshelf", num(prm.highHz), num(prm.high));
        src.connect(lo).connect(mid).connect(hi);
        return hi;
      });
    case "compressor":
      return offline(p, (ctx, src) => {
        const c = ctx.createDynamicsCompressor();
        c.threshold.value = num(prm.threshold);
        c.ratio.value = num(prm.ratio);
        c.knee.value = num(prm.knee);
        c.attack.value = num(prm.attack) / 1000;
        c.release.value = num(prm.release) / 1000;
        const g = ctx.createGain();
        g.gain.value = dbToGain(num(prm.makeup));
        src.connect(c).connect(g);
        return g;
      });
    case "echo": {
      const d = Math.max(1, Math.round((num(prm.delay) / 1000) * p.rate));
      const fb = num(prm.feedback) / 100;
      const mix = num(prm.mix) / 100;
      const ch: Float32Array[] = [];
      for (const x of p.ch) {
        const line = new Float32Array(x.length); // the delayed (wet) signal
        const y = new Float32Array(x.length);
        for (let i = 0; i < x.length; i++) {
          const w = i >= d ? x[i - d] + fb * line[i - d] : 0;
          line[i] = w;
          y[i] = x[i] + mix * w;
        }
        ch.push(y);
        await yieldNow();
      }
      return { ch, rate: p.rate };
    }
    case "dc": {
      const ch = p.ch.map((x) => {
        let s = 0;
        for (let i = 0; i < x.length; i++) s += x[i];
        const m = x.length ? s / x.length : 0;
        return x.map((v) => v - m);
      });
      return { ch, rate: p.rate };
    }
  }
}

function softClip(v: number) {
  const a = Math.abs(v);
  if (a <= 0.9) return v;
  return Math.sign(v) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1));
}

/** Noise gate: a peak envelope (across channels) opens the gate above the threshold, with hold and smooth attack/release. */
function gate(p: Pcm, prm: Params): Pcm {
  const thr = dbToGain(num(prm.threshold));
  const floor = dbToGain(num(prm.reduction));
  const r = p.rate;
  const att = Math.exp(-1 / Math.max(1, (num(prm.attack) / 1000) * r));
  const rel = Math.exp(-1 / Math.max(1, (num(prm.release) / 1000) * r));
  const hold = Math.round((num(prm.hold) / 1000) * r);
  const n = p.ch[0]?.length ?? 0;
  const out = p.ch.map(() => new Float32Array(n));
  let env = 0;
  let g = floor;
  let held = 0;
  const envRel = Math.exp(-1 / (0.01 * r));
  for (let i = 0; i < n; i++) {
    let a = 0;
    for (const c of p.ch) a = Math.max(a, Math.abs(c[i]));
    env = a > env ? a : env * envRel + a * (1 - envRel);
    let target: number;
    if (env >= thr) {
      target = 1;
      held = hold;
    } else if (held > 0) {
      target = 1;
      held--;
    } else target = floor;
    const k = target > g ? att : rel;
    g = target + (g - target) * k;
    for (let c = 0; c < p.ch.length; c++) out[c][i] = p.ch[c][i] * g;
  }
  return { ch: out, rate: p.rate };
}

async function offline(p: Pcm, chain: (ctx: OfflineAudioContext, src: AudioNode) => AudioNode): Promise<Pcm> {
  const len = Math.max(1, p.ch[0]?.length ?? 1);
  const ctx = new OfflineAudioContext(p.ch.length, len, p.rate);
  const b = ctx.createBuffer(p.ch.length, len, p.rate);
  p.ch.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  const src = ctx.createBufferSource();
  src.buffer = b;
  chain(ctx, src).connect(ctx.destination);
  src.start();
  return fromBuffer(await ctx.startRendering());
}

/**
 * Flatten one track's clips over [a, b) into PCM (clip gain and fades applied, track volume/pan not),
 * so a destructive effect can work on exactly what is heard on that track.
 */
export function renderTrack(p: Project, sources: Map<string, Source>, track: string, a: number, b: number): Pcm {
  const clips = p.clips.filter((c) => c.track === track && c.start < b && clipEnd(c) > a);
  const nCh = Math.max(1, ...clips.map((c) => Math.min(2, sources.get(c.src)?.ch.length ?? 1)));
  const len = Math.max(0, b - a);
  const out = Array.from({ length: nCh }, () => new Float32Array(len));
  for (const c of clips) {
    const s = sources.get(c.src);
    if (!s) continue;
    const g = dbToGain(c.gain);
    const from = Math.max(a, c.start);
    const to = Math.min(b, clipEnd(c));
    for (let o = 0; o < nCh; o++) {
      const x = s.ch[Math.min(o, s.ch.length - 1)];
      const mono = nCh === 1 && s.ch.length > 1 ? s.ch[1] : null;
      const y = out[o];
      for (let t = from; t < to; t++) {
        const li = t - c.start;
        const si = c.offset + li;
        const v = mono ? (x[si] + mono[si]) * 0.5 : x[si];
        y[t - a] += v * g * (c.fadeIn || c.fadeOut ? envAt(c, li) : 1);
      }
    }
  }
  return { ch: out, rate: p.rate };
}
