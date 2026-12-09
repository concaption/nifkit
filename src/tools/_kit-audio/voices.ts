"use client";
// Playable instruments for the audio kit. Every instrument works on any BaseAudioContext, so the same code plays
// live and renders offline to WAV. Melodic instruments share one interface (noteOn returns a handle you release);
// drums are one-shot hits. All sounds are synthesised: no sample files, no licences, works offline.
import { renderPiano, renderPluck } from "./synth";

export type VoiceHandle = {
  /** Start the release at `at` (seconds, context time). */
  release: (at?: number) => void;
  /** Cut immediately. */
  stop: () => void;
};

export type MelodicId = "piano" | "epiano" | "organ" | "pluck" | "sine";
export const MELODIC: MelodicId[] = ["piano", "epiano", "organ", "pluck", "sine"];

const freqOf = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/* ------------------------------------------------------- rendered note cache */

const cache = new Map<string, AudioBuffer>();
let cacheBytes = 0;
const CACHE_LIMIT = 96 * 1024 * 1024;

function toBuffer(data: Float32Array, sampleRate: number): AudioBuffer {
  const b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate });
  b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
  return b;
}

function cached(kind: "piano" | "pluck", midi: number, sampleRate: number): AudioBuffer {
  const key = `${kind}:${sampleRate}:${midi}`;
  let b = cache.get(key);
  if (b) {
    // Refresh recency.
    cache.delete(key);
    cache.set(key, b);
    return b;
  }
  const data = kind === "piano" ? renderPiano(midi, sampleRate) : renderPluck(freqOf(midi), sampleRate, 2.8, 0.55);
  b = toBuffer(data, sampleRate);
  cache.set(key, b);
  cacheBytes += data.length * 4;
  while (cacheBytes > CACHE_LIMIT && cache.size > 1) {
    const [k, old] = cache.entries().next().value as [string, AudioBuffer];
    cache.delete(k);
    cacheBytes -= old.length * 4;
  }
  return b;
}

/** Pre-render notes in idle time so the first press of each key has no delay. Returns a cancel function. */
export function warmUp(kind: "piano" | "pluck", midis: number[], sampleRate: number): () => void {
  let i = 0;
  let cancelled = false;
  const ric: (cb: () => void) => number = typeof window !== "undefined" && "requestIdleCallback" in window ? (cb) => window.requestIdleCallback(cb, { timeout: 400 }) : (cb) => window.setTimeout(cb, 30);
  const step = () => {
    if (cancelled || i >= midis.length) return;
    const t0 = performance.now();
    while (i < midis.length && performance.now() - t0 < 12) cached(kind, midis[i++], sampleRate);
    ric(step);
  };
  ric(step);
  return () => {
    cancelled = true;
  };
}

/* ----------------------------------------------------------------- melodic */

export type NoteOptions = {
  /** 0..1 */
  velocity?: number;
  /** -1..1 stereo position (piano spreads by pitch when left out). */
  pan?: number;
};

/** Start a note. `at` is context time (defaults to now). */
export function noteOn(ctx: BaseAudioContext, dest: AudioNode, instrument: MelodicId, midi: number, at = ctx.currentTime, opts: NoteOptions = {}): VoiceHandle {
  const vel = Math.max(0.05, Math.min(1, opts.velocity ?? 0.75));
  const out = ctx.createGain();
  const panner = typeof ctx.createStereoPanner === "function" ? ctx.createStereoPanner() : null;
  const pan = opts.pan ?? (instrument === "piano" || instrument === "epiano" ? Math.max(-0.6, Math.min(0.6, (midi - 64) / 50)) : 0);
  if (panner) {
    panner.pan.value = pan;
    out.connect(panner).connect(dest);
  } else out.connect(dest);

  const nodes: AudioScheduledSourceNode[] = [];
  let releaseTime = 0.25;
  const loud = Math.pow(vel, 1.6);

  if (instrument === "piano" || instrument === "pluck") {
    const src = ctx.createBufferSource();
    src.buffer = cached(instrument, midi, ctx.sampleRate);
    // Velocity brightness: soft notes are darker as well as quieter.
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = Math.min(18000, freqOf(midi) * (2 + 14 * vel) + 600);
    lp.Q.value = 0.3;
    src.connect(lp).connect(out);
    out.gain.setValueAtTime(loud * (instrument === "piano" ? 1.4 : 1), at);
    src.start(at);
    nodes.push(src);
    releaseTime = instrument === "piano" ? 0.12 + Math.max(0, (60 - midi) / 200) : 0.08;
  } else if (instrument === "epiano") {
    // Two-operator FM (tine), with a quick bell-like attack partial.
    const f = freqOf(midi);
    const car = ctx.createOscillator();
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.frequency.value = f;
    const modGain = ctx.createGain();
    const idx = f * (0.6 + 1.6 * vel);
    modGain.gain.setValueAtTime(idx, at);
    modGain.gain.exponentialRampToValueAtTime(idx * 0.12 + 0.01, at + 1.2);
    mod.connect(modGain).connect(car.frequency);
    const tine = ctx.createOscillator();
    tine.frequency.value = f * 14;
    const tineGain = ctx.createGain();
    tineGain.gain.setValueAtTime(0.12 * vel, at);
    tineGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.08);
    tine.connect(tineGain).connect(out);
    car.connect(out);
    const dec = Math.max(0.8, 4.5 - (midi - 40) / 18);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(loud * 0.32, at + 0.004);
    out.gain.setTargetAtTime(0, at + 0.004, dec / 3);
    for (const o of [car, mod, tine]) {
      o.start(at);
      nodes.push(o);
    }
    releaseTime = 0.2;
  } else if (instrument === "organ") {
    // Drawbar organ: sub, fundamental, octave, twelfth, with a short key click and slow tremolo.
    const f = freqOf(midi);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(0.11 * (0.6 + 0.4 * vel), at + 0.008);
    for (const [ratio, g] of [
      [0.5, 0.6],
      [1, 1],
      [2, 0.7],
      [3, 0.45],
      [4, 0.25],
    ] as const) {
      if (f * ratio > ctx.sampleRate / 2.2) continue;
      const o = ctx.createOscillator();
      o.frequency.value = f * ratio;
      const gn = ctx.createGain();
      gn.gain.value = g;
      o.connect(gn).connect(out);
      o.start(at);
      nodes.push(o);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(out.gain);
    lfo.start(at);
    nodes.push(lfo);
    releaseTime = 0.06;
  } else {
    // Plain sine (reference tones, ear training).
    const o = ctx.createOscillator();
    o.frequency.value = freqOf(midi);
    o.connect(out);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(0.3 * loud + 0.05, at + 0.02);
    o.start(at);
    nodes.push(o);
    releaseTime = 0.08;
  }

  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    try {
      out.disconnect();
      panner?.disconnect();
    } catch {
      /* gone */
    }
  };
  nodes[0].onended = end;
  return {
    release: (t = ctx.currentTime) => {
      if (done) return;
      const r = Math.max(t, ctx.currentTime);
      out.gain.cancelScheduledValues(r);
      out.gain.setValueAtTime(out.gain.value, r);
      out.gain.setTargetAtTime(0, r, releaseTime / 4);
      for (const n of nodes) {
        try {
          n.stop(r + releaseTime * 1.5 + 0.05);
        } catch {
          /* not started */
        }
      }
    },
    stop: () => {
      for (const n of nodes) {
        try {
          n.stop();
        } catch {
          /* not started */
        }
      }
      end();
    },
  };
}

/** Play a single tone of fixed length (reference pitch, preview). */
export function playTone(ctx: BaseAudioContext, dest: AudioNode, instrument: MelodicId, midiOrFreq: { midi?: number; freq?: number }, seconds = 2, velocity = 0.8): VoiceHandle {
  const midi = midiOrFreq.midi ?? 69 + 12 * Math.log2((midiOrFreq.freq ?? 440) / 440);
  if (Number.isInteger(midi) || instrument === "sine" || instrument === "organ" || instrument === "epiano") {
    const h = noteOn(ctx, dest, instrument, midi, ctx.currentTime, { velocity });
    h.release(ctx.currentTime + seconds);
    return h;
  }
  // Non-integer pitch on a rendered instrument: render it exactly (used when A4 is not 440).
  const freq = midiOrFreq.freq ?? freqOf(midi);
  const data = instrument === "piano" ? renderPiano(midi, ctx.sampleRate) : renderPluck(freq, ctx.sampleRate, Math.max(1, seconds + 0.5), 0.55);
  const src = ctx.createBufferSource();
  src.buffer = toBuffer(data, ctx.sampleRate);
  const g = ctx.createGain();
  g.gain.value = Math.pow(velocity, 1.6) * 1.2;
  src.connect(g).connect(dest);
  src.start();
  return {
    release: (t = ctx.currentTime) => {
      g.gain.setTargetAtTime(0, Math.max(t, ctx.currentTime), 0.03);
      src.stop(Math.max(t, ctx.currentTime) + 0.2);
    },
    stop: () => {
      try {
        src.stop();
      } catch {
        /* */
      }
    },
  };
}

/* ------------------------------------------------------------------- drums */

export type DrumId = "kick" | "snare" | "clap" | "hat" | "openHat" | "lowTom" | "highTom" | "rim" | "cowbell" | "crash";
export const DRUMS: DrumId[] = ["kick", "snare", "clap", "hat", "openHat", "lowTom", "highTom", "rim", "cowbell", "crash"];
/** General MIDI percussion keys (channel 10) for MIDI export. */
export const GM_DRUM: Record<DrumId, number> = { kick: 36, snare: 38, clap: 39, hat: 42, openHat: 46, lowTom: 45, highTom: 50, rim: 37, cowbell: 56, crash: 49 };

export type KitId = "boom" | "punch" | "studio" | "lofi";
export const KITS: KitId[] = ["boom", "punch", "studio", "lofi"];

type KitParams = { kickF: number; kickSweep: number; kickDecay: number; kickClick: number; snareTone: number; snareNoise: number; snareDecay: number; hatDecay: number; hatTone: number; tomScale: number; lofi: boolean };
const KIT: Record<KitId, KitParams> = {
  boom: { kickF: 48, kickSweep: 3.2, kickDecay: 0.9, kickClick: 0.15, snareTone: 185, snareNoise: 0.55, snareDecay: 0.2, hatDecay: 0.05, hatTone: 1, tomScale: 1, lofi: false },
  punch: { kickF: 55, kickSweep: 4.5, kickDecay: 0.38, kickClick: 0.6, snareTone: 210, snareNoise: 0.85, snareDecay: 0.17, hatDecay: 0.045, hatTone: 1.15, tomScale: 1.1, lofi: false },
  studio: { kickF: 62, kickSweep: 2.2, kickDecay: 0.3, kickClick: 0.9, snareTone: 200, snareNoise: 1, snareDecay: 0.24, hatDecay: 0.06, hatTone: 1.3, tomScale: 0.85, lofi: false },
  lofi: { kickF: 52, kickSweep: 3, kickDecay: 0.45, kickClick: 0.3, snareTone: 190, snareNoise: 0.7, snareDecay: 0.2, hatDecay: 0.04, hatTone: 0.9, tomScale: 1, lofi: true },
};

const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseBuffers.get(ctx);
  if (!b) {
    const len = ctx.sampleRate * 2;
    b = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = b.getChannelData(0);
    let seed = 22222;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = (seed / 2147483647) * 2 - 1;
    }
    noiseBuffers.set(ctx, b);
  }
  return b;
}

function env(g: GainNode, at: number, peak: number, decay: number, attack = 0.001) {
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
}

function noiseHit(ctx: BaseAudioContext, dest: AudioNode, at: number, type: BiquadFilterType, freq: number, q: number, peak: number, decay: number, offset = 0) {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, at, peak, decay);
  src.connect(f).connect(g).connect(dest);
  src.start(at, offset);
  src.stop(at + decay + 0.05);
}

function toneHit(ctx: BaseAudioContext, dest: AudioNode, at: number, type: OscillatorType, f0: number, f1: number, sweep: number, peak: number, decay: number) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + sweep);
  const g = ctx.createGain();
  env(g, at, peak, decay);
  o.connect(g).connect(dest);
  o.start(at);
  o.stop(at + decay + 0.05);
}

/** Lo-fi bus: band-limited and gently saturated. One per context and destination. */
const lofiBus = new WeakMap<AudioNode, AudioNode>();
function bus(ctx: BaseAudioContext, dest: AudioNode, lofi: boolean): AudioNode {
  if (!lofi) return dest;
  let b = lofiBus.get(dest);
  if (!b) {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 3800;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 45;
    const sh = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 1.8) / Math.tanh(1.8);
    }
    sh.curve = curve;
    sh.connect(lp).connect(hp).connect(dest);
    b = sh;
    lofiBus.set(dest, b);
  }
  return b;
}

/** Fire one drum hit at `at` (context time). `velocity` 0..1. `tune` shifts pitch in semitones. */
export function playDrum(ctx: BaseAudioContext, dest: AudioNode, drum: DrumId, at: number, velocity = 0.8, kit: KitId = "boom", tune = 0) {
  const k = KIT[kit];
  const out = bus(ctx, dest, k.lofi);
  const v = Math.max(0.05, Math.min(1, velocity));
  const p = Math.pow(2, tune / 12);
  switch (drum) {
    case "kick": {
      toneHit(ctx, out, at, "sine", k.kickF * k.kickSweep * p, k.kickF * p, 0.07, 0.95 * v, k.kickDecay);
      if (k.kickClick > 0) noiseHit(ctx, out, at, "lowpass", 2500, 0.7, 0.35 * k.kickClick * v, 0.012);
      break;
    }
    case "snare": {
      toneHit(ctx, out, at, "triangle", k.snareTone * 1.4 * p, k.snareTone * p, 0.03, 0.45 * v, 0.1);
      noiseHit(ctx, out, at, "highpass", 1800, 0.5, 0.42 * k.snareNoise * v, k.snareDecay);
      noiseHit(ctx, out, at, "bandpass", 4500, 0.8, 0.25 * k.snareNoise * v, k.snareDecay * 0.6, 0.3);
      break;
    }
    case "clap": {
      // Three quick bursts then a short tail, like several hands slightly out of sync.
      for (const [d, a] of [
        [0, 0.5],
        [0.011, 0.45],
        [0.022, 0.4],
      ] as const)
        noiseHit(ctx, out, at + d, "bandpass", 1300 * p, 1.6, a * v, 0.012, d * 10);
      noiseHit(ctx, out, at + 0.03, "bandpass", 1200 * p, 1.2, 0.45 * v, 0.18, 0.5);
      break;
    }
    case "hat":
    case "openHat": {
      const decay = drum === "hat" ? k.hatDecay : k.hatDecay * 6;
      const g = ctx.createGain();
      env(g, at, (drum === "hat" ? 0.22 : 0.18) * v, decay);
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 7000 * k.hatTone;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 10000 * k.hatTone;
      bp.Q.value = 0.6;
      bp.connect(hp).connect(g).connect(out);
      // Six detuned square waves: the classic metallic cluster.
      for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) {
        const o = ctx.createOscillator();
        o.type = "square";
        o.frequency.value = f * 1.7 * k.hatTone * p;
        o.connect(bp);
        o.start(at);
        o.stop(at + decay + 0.05);
      }
      noiseHit(ctx, out, at, "highpass", 8000, 0.5, 0.06 * v, decay * 0.8, 0.7);
      break;
    }
    case "lowTom":
    case "highTom": {
      const f = (drum === "lowTom" ? 95 : 150) * k.tomScale * p;
      toneHit(ctx, out, at, "sine", f * 1.6, f, 0.12, 0.8 * v, drum === "lowTom" ? 0.45 : 0.32);
      noiseHit(ctx, out, at, "lowpass", 3000, 0.6, 0.08 * v, 0.03, 1.1);
      break;
    }
    case "rim": {
      toneHit(ctx, out, at, "triangle", 1700 * p, 1600 * p, 0.01, 0.4 * v, 0.03);
      noiseHit(ctx, out, at, "bandpass", 2500, 2, 0.25 * v, 0.02, 1.3);
      break;
    }
    case "cowbell": {
      const g = ctx.createGain();
      env(g, at, 0.22 * v, 0.35);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 900 * p;
      bp.Q.value = 1.2;
      bp.connect(g).connect(out);
      for (const f of [562, 845]) {
        const o = ctx.createOscillator();
        o.type = "square";
        o.frequency.value = f * p;
        o.connect(bp);
        o.start(at);
        o.stop(at + 0.4);
      }
      break;
    }
    case "crash": {
      noiseHit(ctx, out, at, "highpass", 5000 * p, 0.4, 0.3 * v, 1.6, 1.5);
      noiseHit(ctx, out, at, "bandpass", 9000 * p, 0.7, 0.18 * v, 1.1, 0.2);
      break;
    }
  }
}

/** Short click for metronomes and count-ins. `accent` for the first beat of a bar. */
export function playClick(ctx: BaseAudioContext, dest: AudioNode, at: number, accent = false, volume = 0.6) {
  const o = ctx.createOscillator();
  o.type = "triangle";
  o.frequency.setValueAtTime(accent ? 2000 : 1300, at);
  o.frequency.exponentialRampToValueAtTime(accent ? 1000 : 650, at + 0.03);
  const g = ctx.createGain();
  env(g, at, volume * (accent ? 1 : 0.7), 0.035);
  o.connect(g).connect(dest);
  o.start(at);
  o.stop(at + 0.06);
}
