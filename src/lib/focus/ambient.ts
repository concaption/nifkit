"use client";
// Ambient sound engine. Noise, fan, light rain, heartbeat and binaural are synthesized live with Web Audio;
// the other sounds are CC0 recordings (samples.ts) fetched the first time they are turned on and looped
// gaplessly from a decoded AudioBuffer. Recorded sounds that also have a synth keep it as the fallback when
// the file cannot be fetched or decoded (offline and not cached yet).
// Loaded with a dynamic import only when a mixer is used. One shared AudioContext (./audio.ts).
//
// Graph:  voice.out -> drift (slow "animate" gain) -> level (user volume) -> master -> limiter -> destination
// Voices are built when a sound is turned up from 0 and fully torn down (stopped + disconnected) a moment
// after it goes back to 0 or playback pauses, so toggling never leaks nodes.
// Random events (rain drops, crackles, waves, gusts, thunder) are scheduled ahead on the audio clock by a
// 250 ms timer with a 2 s horizon, which survives background-tab timer throttling (1 tick per second).
import { getCtx, peekCtx } from "./audio";
import { BANDS, SOUNDS, type Band, type Levels, type SoundId } from "./sounds";
import { SAMPLE_BASE, SAMPLES, sampleUrl, type Sample } from "./samples";

type Voice = { out: AudioNode; stop: () => void; tick?: (now: number, until: number) => void; setBand?: (b: Band) => void };
type Slot = { id: SoundId; voice: Voice; drift: GainNode; level: GainNode; driftNext: number; kill?: ReturnType<typeof setTimeout> };

const HORIZON = 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const logRand = (a: number, b: number) => a * Math.pow(b / a, Math.random());
/** Exponential distribution: many small values, a few large (raindrop and crackle loudness). */
const expRand = (mean: number, max: number) => Math.min(max, -Math.log(1 - Math.random()) * mean);

/* ---------- Buffers (made once per context) ---------- */

type Bank = { white: AudioBuffer; pink: AudioBuffer; brown: AudioBuffer; drops: AudioBuffer[]; crackles: AudioBuffer[]; pops: AudioBuffer[] };
let bank: Bank | null = null;

/** Stereo noise loop with different noise per ear, seamless at the loop point (tail crossfaded into the head). */
function noiseBuffer(ctx: BaseAudioContext, kind: "white" | "pink" | "brown", secs = 9): AudioBuffer {
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * secs);
  const x = Math.floor(sr * 0.5);
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(n + x);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") raw[i] = w;
      else if (kind === "pink") {
        // Paul Kellet's refined pink filter.
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
        b6 = w * 0.115926;
      } else {
        // Leaky integrator: a random walk pulled back to zero (no DC drift).
        last = (last + 0.02 * w) / 1.02;
        raw[i] = last;
      }
    }
    const out = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) out[i] = raw[i];
    // Equal-power crossfade of the extra tail into the start, so the loop has no click.
    for (let i = 0; i < x; i++) {
      const k = i / x;
      out[i] = raw[n + i] * Math.cos(k * Math.PI * 0.5) + raw[i] * Math.sin(k * Math.PI * 0.5);
    }
    // Normalize to the same loudness (RMS 0.2) so the per-sound gains below are comparable.
    let s = 0;
    for (let i = 0; i < n; i++) s += out[i] * out[i];
    const g = 0.2 / Math.sqrt(s / n || 1);
    for (let i = 0; i < n; i++) out[i] *= g;
  }
  return buf;
}

/** One-shot mono buffer from a sample function, normalized to peak 1. */
function shot(ctx: BaseAudioContext, secs: number, f: (t: number, i: number) => number): AudioBuffer {
  const n = Math.max(1, Math.floor(ctx.sampleRate * secs));
  const b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    d[i] = f(i / ctx.sampleRate, i);
    peak = Math.max(peak, Math.abs(d[i]));
  }
  if (peak > 0) for (let i = 0; i < n; i++) d[i] /= peak;
  return b;
}

function getBank(ctx: BaseAudioContext): Bank {
  if (bank && bank.white.sampleRate === ctx.sampleRate) return bank;
  // A raindrop is mostly a tiny bubble whose pitch rises quickly (Minnaert resonance) after a soft impact tick.
  const drops = Array.from({ length: 18 }, () => {
    const dur = rand(0.012, 0.035);
    const f0 = logRand(1400, 4200);
    const rise = rand(1.2, 2.6);
    const tau = dur / rand(3, 6);
    const tick = rand(0.2, 0.7);
    let ph = 0;
    return shot(ctx, dur, (t) => {
      ph += (2 * Math.PI * f0 * (1 + rise * (t / dur))) / ctx.sampleRate;
      return Math.sin(ph) * Math.exp(-t / tau) + (Math.random() * 2 - 1) * tick * Math.exp(-t / 0.0012);
    });
  });
  // Fire crackles: very short noise snaps, some with a small resonant ring.
  const crackles = Array.from({ length: 24 }, () => {
    const dur = rand(0.003, 0.014);
    const tau = rand(0.0004, 0.0025);
    const ring = Math.random() < 0.5 ? logRand(1500, 5000) : 0;
    let lp = 0;
    const a = rand(0.3, 0.9);
    return shot(ctx, dur, (t) => {
      lp = lp * (1 - a) + (Math.random() * 2 - 1) * a;
      return (lp + (ring ? Math.sin(2 * Math.PI * ring * t) * 0.6 : 0)) * Math.exp(-t / tau);
    });
  });
  // Pops: a log splitting, a low thump with a crack on top.
  const pops = Array.from({ length: 6 }, () => {
    const f = rand(90, 180);
    return shot(ctx, 0.07, (t) => Math.sin(2 * Math.PI * f * t * (1 - t * 3)) * Math.exp(-t / 0.018) * 0.8 + (Math.random() * 2 - 1) * Math.exp(-t / 0.002));
  });
  bank = { white: noiseBuffer(ctx, "white"), pink: noiseBuffer(ctx, "pink"), brown: noiseBuffer(ctx, "brown"), drops, crackles, pops };
  return bank;
}

/* ---------- Node helpers ---------- */

function loop(ctx: AudioContext, b: AudioBuffer, rate = 1): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.loop = true;
  s.playbackRate.value = rate;
  s.start(ctx.currentTime + 0.01, Math.random() * b.duration);
  return s;
}
function filt(ctx: AudioContext, type: BiquadFilterType, freq: number, q = 0.7, gain = 0): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.gain.value = gain;
  return f;
}
function gain(ctx: AudioContext, v: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = v;
  return g;
}
function panner(ctx: AudioContext, p: number): AudioNode {
  if (typeof ctx.createStereoPanner !== "function") return gain(ctx, 1);
  const s = ctx.createStereoPanner();
  s.pan.value = p;
  return s;
}
/** Chain nodes left to right; returns the last. */
function chain(...n: AudioNode[]): AudioNode {
  for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]);
  return n[n.length - 1];
}
/** Everything a voice creates, so stop() can tear it all down. */
function bag() {
  const nodes: AudioNode[] = [];
  const add = <T extends AudioNode>(n: T) => (nodes.push(n), n);
  const stop = () => {
    for (const n of nodes) {
      try {
        (n as AudioScheduledSourceNode).stop?.();
      } catch {}
      try {
        n.disconnect();
      } catch {}
    }
    nodes.length = 0;
  };
  return { add, stop };
}
/** Play a one-shot buffer at time t into dest, cleaning itself up when done. */
function fire1(ctx: AudioContext, b: AudioBuffer, dest: AudioNode, t: number, vol: number, rate = 1) {
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(g).connect(dest);
  s.onended = () => {
    s.disconnect();
    g.disconnect();
  };
  s.start(t);
}
/** Set of panners spread across the stereo field for scattered one-shots. */
function spread(ctx: AudioContext, add: <T extends AudioNode>(n: T) => T, out: AudioNode, width = 0.85, n = 7) {
  return Array.from({ length: n }, (_, i) => {
    const p = add(panner(ctx, -width + (2 * width * i) / (n - 1)));
    p.connect(out);
    return p;
  });
}
/** Random-walk a param toward new targets every [a,b] seconds (smooth, scheduled ahead). */
function wander(param: AudioParam, lo: number, hi: number, a: number, b: number, tau: number, log = false) {
  let next = 0;
  return (now: number, until: number) => {
    if (next < now) next = now;
    while (next < until) {
      param.setTargetAtTime(log ? logRand(lo, hi) : rand(lo, hi), next, tau);
      next += rand(a, b);
    }
  };
}
/** Poisson events at `rate` per second. */
function poisson(rate: () => number, fn: (t: number) => void) {
  let next = 0;
  return (now: number, until: number) => {
    if (next < now) next = now + Math.random() * 0.05;
    while (next < until) {
      fn(next);
      next += -Math.log(1 - Math.random()) / Math.max(0.01, rate());
    }
  };
}

/* ---------- The sounds ---------- */

type Build = (ctx: AudioContext, b: Bank) => Voice;

const noiseVoice =
  (kind: "white" | "pink" | "brown"): Build =>
  (ctx, b) => {
    const { add, stop } = bag();
    const out = add(gain(ctx, 1));
    const src = add(loop(ctx, b[kind]));
    if (kind === "white") chain(src, add(filt(ctx, "lowpass", 10000, 0.5)), add(gain(ctx, 0.5)), out);
    else if (kind === "pink") chain(src, add(gain(ctx, 0.8)), out);
    else chain(src, add(filt(ctx, "highpass", 28, 0.7)), add(gain(ctx, 1.25)), out);
    return { out, stop };
  };

const rain =
  (heavy: boolean): Build =>
  (ctx, b) => {
    const { add, stop } = bag();
    const out = add(gain(ctx, 1));
    // The wash: many distant drops blur into shaped noise.
    const bedGain = add(gain(ctx, heavy ? 0.55 : 0.32));
    chain(add(loop(ctx, b.pink)), add(filt(ctx, "highpass", heavy ? 250 : 500)), add(filt(ctx, "peaking", heavy ? 1600 : 3800, 0.9, heavy ? 3 : 5)), add(filt(ctx, "lowpass", heavy ? 7500 : 9500)), bedGain, out);
    if (heavy) chain(add(loop(ctx, b.white, 0.9)), add(filt(ctx, "bandpass", 5000, 0.5)), add(gain(ctx, 0.12)), out);
    // Body: low roar of water on surfaces.
    chain(add(loop(ctx, b.brown)), add(filt(ctx, "lowpass", heavy ? 380 : 300)), add(gain(ctx, heavy ? 0.5 : 0.18)), out);
    // Near drops, scattered across the stereo field.
    const dropBus = add(filt(ctx, "highshelf", 6000, 0.7, -4));
    dropBus.connect(out);
    const pans = spread(ctx, add, dropBus);
    const drops = poisson(
      () => (heavy ? 55 : 16),
      (t) => fire1(ctx, b.drops[(Math.random() * b.drops.length) | 0], pans[(Math.random() * pans.length) | 0], t, expRand(heavy ? 0.05 : 0.09, 0.4), rand(0.75, 1.3)),
    );
    const splats = heavy ? poisson(() => 5, (t) => fire1(ctx, b.drops[(Math.random() * b.drops.length) | 0], pans[(Math.random() * pans.length) | 0], t, expRand(0.12, 0.35), rand(0.4, 0.6))) : null;
    // Heavy rain swells with the gusts.
    const swell = heavy ? wander(bedGain.gain, 0.4, 0.7, 2.5, 6, 1.5) : null;
    return {
      out,
      stop,
      tick(now, until) {
        drops(now, until);
        splats?.(now, until);
        swell?.(now, until);
      },
    };
  };

const wind: Build = (ctx, b) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  const ticks: ((n: number, u: number) => void)[] = [];
  // Two independent gust layers, one per side, so the wind moves around you.
  for (const p of [-0.55, 0.55]) {
    const bp = add(filt(ctx, "bandpass", 450, 0.9));
    const g = add(gain(ctx, 0.6));
    chain(add(loop(ctx, b.pink)), bp, g, add(panner(ctx, p)), out);
    ticks.push(wander(bp.frequency, 220, 950, 1.5, 4, 1.4, true), wander(bp.Q, 0.5, 2.2, 2, 5, 2), wander(g.gain, 0.25, 1.1, 1.8, 5, 1.6));
  }
  // A faint whistle through the gaps.
  const wbp = add(filt(ctx, "bandpass", 900, 22));
  const wg = add(gain(ctx, 0.04));
  chain(add(loop(ctx, b.white)), wbp, wg, out);
  ticks.push(wander(wbp.frequency, 600, 1500, 2, 6, 2, true), wander(wg.gain, 0, 0.1, 3, 7, 2.5));
  // Low rumble.
  const rg = add(gain(ctx, 0.35));
  chain(add(loop(ctx, b.brown)), add(filt(ctx, "lowpass", 180)), rg, out);
  ticks.push(wander(rg.gain, 0.2, 0.5, 2, 5, 2));
  return { out, stop, tick: (n, u) => ticks.forEach((f) => f(n, u)) };
};

/** A smooth swell curve: rises like sin^2 to the crest at `r`, then decays back to the start value. */
function swellCurve(low: number, peak: number, r: number, points = 96, sharp = 3.2): Float32Array<ArrayBuffer> {
  const c = new Float32Array(points);
  for (let i = 0; i < points; i++) {
    const x = i / (points - 1);
    const s = x < r ? Math.sin(((x / r) * Math.PI) / 2) ** 2 : Math.exp((-(x - r) / (1 - r)) * sharp) * (1 - (x - r) / (1 - r)) + 0;
    c[i] = low + (peak - low) * s;
  }
  c[points - 1] = low;
  return c;
}

const ocean: Build = (ctx, b) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  const layers = [-0.45, 0.45].map((p, i) => {
    const lp = add(filt(ctx, "lowpass", 400, 0.5));
    const g = add(gain(ctx, 0.15));
    chain(add(loop(ctx, i ? b.pink : b.brown)), lp, g, add(panner(ctx, p)), out);
    // Foam hiss after each crest.
    const fg = add(gain(ctx, 0));
    chain(add(loop(ctx, b.white)), add(filt(ctx, "highpass", 2500)), add(filt(ctx, "lowpass", 9000)), fg, add(panner(ctx, p * 1.3)), out);
    return { lp, g, fg, next: 0, base: i ? 0.9 : 1.15 };
  });
  return {
    out,
    stop,
    tick(now, until) {
      for (const L of layers) {
        if (L.next < now) L.next = now + rand(0, 3);
        while (L.next < until) {
          const P = rand(7, 13);
          const r = rand(0.35, 0.5);
          const peak = rand(0.55, 1) * L.base;
          const t0 = L.next;
          try {
            L.g.gain.setValueCurveAtTime(swellCurve(0.12, peak, r), t0, P);
            L.lp.frequency.setValueCurveAtTime(swellCurve(380, rand(1600, 3200), r), t0, P);
            L.fg.gain.setValueCurveAtTime(swellCurve(0, peak * 0.22, Math.min(0.95, r + 0.08), 96, 5), t0, P);
          } catch {}
          L.next = t0 + P + 0.002;
        }
      }
    },
  };
};

const fire: Build = (ctx, b) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  const roar = add(gain(ctx, 0.6));
  chain(add(loop(ctx, b.brown)), add(filt(ctx, "lowpass", 360)), roar, out);
  const hiss = add(gain(ctx, 0.05));
  chain(add(loop(ctx, b.white)), add(filt(ctx, "highpass", 3200)), hiss, out);
  const crackBus = add(filt(ctx, "highpass", 900));
  crackBus.connect(out);
  const pans = spread(ctx, add, crackBus, 0.6, 5);
  const one = (t: number, v: number) => fire1(ctx, b.crackles[(Math.random() * b.crackles.length) | 0], pans[(Math.random() * pans.length) | 0], t, v, rand(0.7, 1.4));
  // Crackles come in little bursts, plus a few loners.
  const bursts = poisson(
    () => 0.9,
    (t) => {
      const n = 2 + ((Math.random() * 10) | 0);
      const span = rand(0.05, 0.45);
      for (let i = 0; i < n; i++) one(t + Math.random() * span, expRand(0.25, 0.9));
    },
  );
  const singles = poisson(() => 4, (t) => one(t, expRand(0.12, 0.6)));
  const pops = poisson(() => 0.07, (t) => fire1(ctx, b.pops[(Math.random() * b.pops.length) | 0], pans[(Math.random() * pans.length) | 0], t, rand(0.4, 0.7)));
  const flutter = wander(roar.gain, 0.4, 0.8, 0.12, 0.45, 0.08);
  const hissF = wander(hiss.gain, 0.02, 0.07, 0.2, 0.8, 0.15);
  return {
    out,
    stop,
    tick(n, u) {
      bursts(n, u);
      singles(n, u);
      pops(n, u);
      flutter(n, u);
      hissF(n, u);
    },
  };
};

const fan: Build = (ctx, b) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  chain(add(loop(ctx, b.brown)), add(filt(ctx, "lowpass", 750)), add(gain(ctx, 0.9)), out);
  // Air through the blades, gently pulsing at the blade-pass rate.
  const air = add(gain(ctx, 0.16));
  chain(add(loop(ctx, b.pink)), add(filt(ctx, "bandpass", 1100, 0.6)), air, out);
  const lfo = add(ctx.createOscillator());
  lfo.frequency.value = 11.5;
  const depth = add(gain(ctx, 0.03));
  lfo.connect(depth).connect(air.gain);
  lfo.start();
  // Motor hum.
  for (const [f, v] of [
    [118, 0.012],
    [236, 0.005],
  ]) {
    const o = add(ctx.createOscillator());
    o.frequency.value = f;
    o.connect(add(gain(ctx, v))).connect(out);
    o.start();
  }
  return { out, stop };
};

const stream: Build = (ctx, b) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  const ticks: ((n: number, u: number) => void)[] = [];
  chain(add(loop(ctx, b.brown)), add(filt(ctx, "lowpass", 520)), add(gain(ctx, 0.3)), out);
  // Babble: resonant filters whose centres jitter quickly, on each side.
  for (const p of [-0.5, 0.5]) {
    const src = add(loop(ctx, b.pink));
    const hp = add(filt(ctx, "highpass", 280));
    src.connect(hp);
    const pan = add(panner(ctx, p));
    pan.connect(out);
    for (const [lo, hi, q, v] of [
      [380, 900, 6, 0.5],
      [900, 1900, 7, 0.4],
      [1900, 3600, 8, 0.3],
      [3200, 6000, 6, 0.18],
    ]) {
      const f = add(filt(ctx, "bandpass", lo, q));
      hp.connect(f);
      f.connect(add(gain(ctx, v))).connect(pan);
      ticks.push(wander(f.frequency, lo, hi, 0.04, 0.13, 0.025, true));
    }
  }
  const pans = spread(ctx, add, out, 0.6, 5);
  ticks.push(poisson(() => 10, (t) => fire1(ctx, b.drops[(Math.random() * b.drops.length) | 0], pans[(Math.random() * pans.length) | 0], t, expRand(0.04, 0.14), rand(0.32, 0.55))));
  return { out, stop, tick: (n, u) => ticks.forEach((f) => f(n, u)) };
};

const thunder: Build = (ctx, b) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  let next = 0;
  const live = new Set<AudioScheduledSourceNode>();
  const strike = (t0: number) => {
    const D = rand(5, 10);
    const pts = 128;
    // Rolling rumble: a few overlapping bumps, the first with a fast attack.
    const bumps = Array.from({ length: 2 + ((Math.random() * 4) | 0) }, (_, i) => ({ at: i ? rand(0.1, 0.7) : rand(0.02, 0.08), w: rand(0.05, 0.18), a: i ? rand(0.3, 0.8) : 1 }));
    const g = new Float32Array(pts);
    const f = new Float32Array(pts);
    for (let i = 0; i < pts; i++) {
      const x = i / (pts - 1);
      let v = 0;
      for (const k of bumps) v += k.a * (x < k.at ? Math.exp(-(((x - k.at) / (k.w * 0.25)) ** 2)) : Math.exp(-(x - k.at) / k.w));
      g[i] = Math.min(1.4, v) * (1 - x) ** 0.6;
      f[i] = 90 + 700 * Math.exp(-x * 6) + 120 * v;
    }
    g[pts - 1] = 0;
    const src = ctx.createBufferSource();
    src.buffer = b.brown;
    src.loop = true; // strikes can outlast the 9 s noise loop
    const lp = filt(ctx, "lowpass", 300, 0.8);
    const env = gain(ctx, 0);
    const pan = panner(ctx, rand(-0.6, 0.6));
    chain(src, lp, env, pan, out);
    lp.frequency.setValueCurveAtTime(f, t0, D);
    env.gain.setValueCurveAtTime(g.map((v) => v * 2.2), t0, D);
    src.start(t0, Math.random() * b.brown.duration);
    src.stop(t0 + D + 0.05);
    live.add(src);
    src.onended = () => {
      live.delete(src);
      for (const n of [src, lp, env, pan]) n.disconnect();
    };
    // A close strike starts with a crack.
    if (Math.random() < 0.3) {
      const c = ctx.createBufferSource();
      c.buffer = b.white;
      const bp = filt(ctx, "bandpass", rand(900, 2200), 0.8);
      const cg = gain(ctx, 0);
      chain(c, bp, cg, pan);
      cg.gain.setValueAtTime(0, t0);
      cg.gain.linearRampToValueAtTime(0.5, t0 + 0.01);
      cg.gain.setTargetAtTime(0, t0 + 0.02, 0.12);
      c.start(t0, Math.random() * 5);
      c.stop(t0 + 1);
      live.add(c);
      c.onended = () => {
        live.delete(c);
        for (const n of [c, bp, cg]) n.disconnect();
      };
    }
  };
  return {
    out,
    stop() {
      for (const s of live) {
        try {
          s.stop();
        } catch {}
      }
      live.clear();
      stop();
    },
    tick(now, until) {
      // First rumble soon after switching on, then every 20-60 s.
      if (!next) next = now + rand(2, 5);
      while (next < until) {
        if (next >= now) strike(next);
        next += rand(20, 60);
      }
    },
  };
};

const heart: Build = (ctx) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 1));
  const lp = add(filt(ctx, "lowpass", 160, 0.7));
  lp.connect(out);
  let next = 0;
  const thump = (t: number, f0: number, amp: number, dec: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.62, t + dec);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
    o.connect(g).connect(lp);
    o.start(t);
    o.stop(t + dec + 0.02);
    o.onended = () => (o.disconnect(), g.disconnect());
  };
  return {
    out,
    stop,
    tick(now, until) {
      if (next < now) next = now + 0.05;
      while (next < until) {
        thump(next, 62, 0.9, 0.14); // lub
        thump(next + 0.26, 56, 0.55, 0.12); // dub
        next += 60 / rand(57, 63);
      }
    },
  };
};

const binaural: Build = (ctx) => {
  const { add, stop } = bag();
  const out = add(gain(ctx, 0.32));
  const base = 200;
  const l = add(ctx.createOscillator());
  const r = add(ctx.createOscillator());
  l.frequency.value = base;
  r.frequency.value = base + BANDS.alpha;
  l.connect(add(panner(ctx, -1))).connect(out);
  r.connect(add(panner(ctx, 1))).connect(out);
  l.start();
  r.start();
  return { out, stop, setBand: (bd) => r.frequency.setTargetAtTime(base + BANDS[bd], ctx.currentTime, 0.3) };
};

/** Synthesized voices. Recorded sounds listed here are also the offline fallback for their recording. */
const BUILD: Partial<Record<SoundId, Build>> = {
  white: noiseVoice("white"),
  pink: noiseVoice("pink"),
  brown: noiseVoice("brown"),
  rain: rain(false),
  heavyRain: rain(true),
  wind,
  ocean,
  fire,
  fan,
  stream,
  thunder,
  heart,
  binaural,
};

/* ---------- Recordings ---------- */

/** Pick the format once: WebM/Opus where the browser says it can play it, else MP3 (older Safari). */
let fmt: "webm" | "mp3" | null = null;
function format(): "webm" | "mp3" {
  if (!fmt) {
    try {
      fmt = document.createElement("audio").canPlayType('audio/webm; codecs="opus"') ? "webm" : "mp3";
    } catch {
      fmt = "mp3";
    }
  }
  return fmt;
}
const fetched = new Map<SoundId, Promise<ArrayBuffer>>();
const decoded = new Map<SoundId, AudioBuffer>();
async function get(url: string): Promise<ArrayBuffer> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.arrayBuffer();
}
/** Start downloading a recording (no AudioContext needed). Retries after a failure. */
function prefetch(id: SoundId): Promise<ArrayBuffer> | undefined {
  const smp = SAMPLES[id];
  if (!smp) return;
  let p = fetched.get(id);
  if (!p) {
    p = get(sampleUrl(smp, format()));
    p.catch(() => fetched.delete(id));
    fetched.set(id, p);
  }
  return p;
}
/** Fetch + decode. If the preferred format does not decode (Safari with partial Opus support), fall back to MP3. */
async function loadSample(ctx: AudioContext, id: SoundId, smp: Sample): Promise<AudioBuffer> {
  const hit = decoded.get(id);
  if (hit && hit.sampleRate === ctx.sampleRate) return hit;
  let buf: AudioBuffer;
  try {
    buf = await ctx.decodeAudioData(await prefetch(id)!);
  } catch (e) {
    if (format() !== "webm") throw e;
    buf = await ctx.decodeAudioData(await get(sampleUrl(smp, "mp3")));
  }
  decoded.set(id, buf);
  return buf;
}

/** A recorded loop. The file holds 0.5 s of the loop's tail, the loop, then 0.5 s of its head, so looping
 *  [start, end) is seamless even if the decoder adds or trims a little priming at the start. */
function sampleVoice(ctx: AudioContext, buf: AudioBuffer, smp: Sample): Voice {
  const s = ctx.createBufferSource();
  s.buffer = buf;
  s.loop = true;
  s.loopStart = smp.start;
  s.loopEnd = smp.end;
  const out = gain(ctx, SAMPLE_BASE * Math.pow(10, smp.trim / 20));
  s.connect(out);
  s.start(ctx.currentTime + 0.01, smp.start + Math.random() * (smp.end - smp.start));
  return {
    out,
    stop() {
      try {
        s.stop();
      } catch {}
      s.disconnect();
      out.disconnect();
    },
  };
}

/* ---------- Engine ---------- */

export type AmbientState = {
  playing: boolean;
  sleepEnd: number | null;
  /** Recordings being downloaded or decoded. */
  loading: SoundId[];
  /** Recordings that failed to load; the synth is used instead where one exists. */
  failed: SoundId[];
};

class Ambient {
  private master: GainNode | null = null;
  private slots = new Map<SoundId, Slot>();
  private levels: Levels = {};
  private vol = 0.7;
  private animate = false;
  private band: Band = "alpha";
  private timer: ReturnType<typeof setInterval> | null = null;
  private sleepTimer: ReturnType<typeof setTimeout> | null = null;
  private subs = new Set<() => void>();
  private title = "Ambient mix";
  private loading = new Set<SoundId>();
  private failed = new Set<SoundId>();
  state: AmbientState = { playing: false, sleepEnd: null, loading: [], failed: [] };

  subscribe = (cb: () => void) => {
    this.subs.add(cb);
    return () => void this.subs.delete(cb);
  };
  getState = () => this.state;
  private emit(patch: Partial<AmbientState>) {
    this.state = { ...this.state, ...patch };
    this.subs.forEach((f) => f());
    this.media();
  }

  private ensure(): AudioContext | null {
    const ctx = getCtx();
    if (!ctx) return null;
    if (!this.master) {
      // Gentle limiter so several loud sounds together never clip.
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -10;
      lim.knee.value = 8;
      lim.ratio.value = 6;
      lim.attack.value = 0.01;
      lim.release.value = 0.3;
      // The compressor is too slow for sharp transients (campfire snaps, tent raindrops at full volume), so a
      // soft clipper follows: linear up to 0.8, then a tanh knee toward 1.0, for inputs up to +12 dBFS.
      const pre = ctx.createGain();
      pre.gain.value = 0.25;
      const clip = ctx.createWaveShaper();
      const curve = new Float32Array(4096);
      for (let i = 0; i < curve.length; i++) {
        const x = 4 * ((i / (curve.length - 1)) * 2 - 1);
        const a = Math.abs(x);
        curve[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2));
      }
      clip.curve = curve;
      clip.oversample = "2x";
      lim.connect(pre).connect(clip).connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(lim);
    }
    return ctx;
  }

  /** Must be called from a user gesture (click / key). */
  play() {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    this.master.gain.cancelScheduledValues(ctx.currentTime);
    this.master.gain.setTargetAtTime(this.curve(this.vol), ctx.currentTime, 0.25);
    this.state.playing = true;
    this.sync();
    if (!this.timer) this.timer = setInterval(() => this.tick(), 250);
    this.tick();
    this.emit({ playing: true });
  }

  pause() {
    const ctx = peekCtx();
    if (ctx && this.master) {
      this.master.gain.cancelScheduledValues(ctx.currentTime);
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    }
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.clearSleep();
    this.state.playing = false;
    // Tear everything down after the fade.
    for (const id of [...this.slots.keys()]) this.drop(id, 600);
    this.emit({ playing: false, sleepEnd: null });
  }

  toggle() {
    if (this.state.playing) this.pause();
    else this.play();
  }

  setTitle(t: string) {
    this.title = t;
    this.media();
  }

  setLevels(l: Levels) {
    const prev = this.levels;
    this.levels = { ...l };
    // A recording turned on (even while paused) starts downloading now, so play is quick.
    for (const id of SOUNDS) if ((l[id] ?? 0) > 0 && !((prev[id] ?? 0) > 0) && this.seen) void prefetch(id)?.catch(() => {});
    this.seen = true;
    if (this.state.playing) this.sync();
  }
  /** False until the first setLevels (the stored mix): restoring a mix does not download anything. */
  private seen = false;
  setMaster(v: number) {
    this.vol = v / 100;
    const ctx = peekCtx();
    if (ctx && this.master && this.state.playing && !this.state.sleepEnd) this.master.gain.setTargetAtTime(this.curve(this.vol), ctx.currentTime, 0.08);
  }
  setAnimate(on: boolean) {
    this.animate = on;
    const ctx = peekCtx();
    if (!ctx) return;
    for (const s of this.slots.values()) {
      s.driftNext = 0;
      if (!on) s.drift.gain.setTargetAtTime(1, ctx.currentTime, 1.5);
    }
  }
  setBand(b: Band) {
    this.band = b;
    this.slots.get("binaural")?.voice.setBand?.(b);
  }

  /** Fade out and stop after `min` minutes (null cancels). The last 45 s are the fade. */
  sleep(min: number | null) {
    this.clearSleep();
    const ctx = peekCtx();
    if (ctx && this.master && this.state.playing) this.master.gain.setTargetAtTime(this.curve(this.vol), ctx.currentTime, 0.2);
    if (!min || !this.state.playing) return this.emit({ sleepEnd: null });
    const end = Date.now() + min * 60000;
    this.scheduleSleep(end);
    this.emit({ sleepEnd: end });
  }
  private scheduleSleep(end: number) {
    const fade = Math.min(45000, (end - Date.now()) / 2);
    const fadeAt = end - fade;
    this.sleepTimer = setTimeout(
      () => {
        const ctx = peekCtx();
        if (ctx && this.master) {
          this.master.gain.cancelScheduledValues(ctx.currentTime);
          this.master.gain.setValueAtTime(this.master.gain.value, ctx.currentTime);
          this.master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + Math.max(0.5, (end - Date.now()) / 1000));
        }
        this.sleepTimer = setTimeout(() => this.pause(), Math.max(0, end - Date.now()) + 200);
      },
      Math.max(0, fadeAt - Date.now()),
    );
  }
  private clearSleep() {
    if (this.sleepTimer) clearTimeout(this.sleepTimer);
    this.sleepTimer = null;
  }

  /** Perceptual volume: slider position squared. */
  private curve(v: number) {
    return v * v;
  }

  private sync() {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const b = getBank(ctx);
    for (const id of SOUNDS) {
      const v = (this.levels[id] ?? 0) / 100;
      const s = this.slots.get(id);
      if (v > 0) {
        if (s) {
          if (s.kill) clearTimeout(s.kill), (s.kill = undefined);
          s.level.gain.setTargetAtTime(this.curve(v), ctx.currentTime, 0.08);
        } else {
          const smp = SAMPLES[id];
          const buf = smp && decoded.get(id);
          let voice: Voice;
          if (smp && buf && buf.sampleRate === ctx.sampleRate) voice = sampleVoice(ctx, buf, smp);
          else if (smp && !this.failed.has(id)) {
            this.load(ctx, id, smp);
            continue;
          } else if (BUILD[id]) voice = BUILD[id]!(ctx, b);
          else continue;
          const drift = ctx.createGain();
          const level = ctx.createGain();
          level.gain.value = 0;
          voice.out.connect(drift).connect(level).connect(this.master);
          level.gain.setTargetAtTime(this.curve(v), ctx.currentTime, 0.35);
          if (id === "binaural") voice.setBand?.(this.band);
          this.slots.set(id, { id, voice, drift, level, driftNext: 0 });
        }
      } else if (s && !s.kill) this.drop(id, 700);
    }
    this.publishLoads();
  }

  /** Download + decode a recording, then build its voice if it is still wanted. A failure marks it failed
   *  (synth fallback where one exists); turning the sound off and on again retries. */
  private load(ctx: AudioContext, id: SoundId, smp: Sample) {
    if (this.loading.has(id)) return;
    this.loading.add(id);
    loadSample(ctx, id, smp)
      .catch(() => {
        this.failed.add(id);
      })
      .finally(() => {
        this.loading.delete(id);
        if (this.state.playing) this.sync();
        else this.publishLoads();
      });
  }
  private publishLoads() {
    // Forget failures for sounds that are off, so the next switch-on tries the recording again.
    for (const id of this.failed) if (!((this.levels[id] ?? 0) > 0)) this.failed.delete(id);
    const loading = SOUNDS.filter((id) => this.loading.has(id) && (this.levels[id] ?? 0) > 0);
    const failed = SOUNDS.filter((id) => this.failed.has(id));
    if (loading.join() !== this.state.loading.join() || failed.join() !== this.state.failed.join()) this.emit({ loading, failed });
  }

  private drop(id: SoundId, ms: number) {
    const s = this.slots.get(id);
    const ctx = peekCtx();
    if (!s || !ctx) return;
    s.level.gain.setTargetAtTime(0, ctx.currentTime, ms / 5000);
    if (s.kill) clearTimeout(s.kill);
    s.kill = setTimeout(() => {
      s.voice.stop();
      s.drift.disconnect();
      s.level.disconnect();
      if (this.slots.get(id) === s) this.slots.delete(id);
    }, ms);
  }

  private tick() {
    const ctx = peekCtx();
    if (!ctx || !this.state.playing) return;
    const now = ctx.currentTime;
    const until = now + HORIZON;
    for (const s of this.slots.values()) {
      if (s.kill) continue;
      s.voice.tick?.(now, until);
      if (this.animate && s.driftNext < now) {
        s.drift.gain.setTargetAtTime(rand(0.5, 1), now, rand(5, 10));
        s.driftNext = now + rand(15, 40);
      }
    }
  }

  private media() {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      if (typeof MediaMetadata !== "undefined") ms.metadata = new MediaMetadata({ title: this.title, artist: "Nifkit" });
      ms.playbackState = this.state.playing ? "playing" : "paused";
      ms.setActionHandler("play", () => this.play());
      ms.setActionHandler("pause", () => this.pause());
      ms.setActionHandler("stop", () => this.pause());
    } catch {}
  }
}

export const ambient = new Ambient();
