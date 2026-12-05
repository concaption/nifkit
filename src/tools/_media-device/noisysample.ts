// A synthetic "voice in a noisy room" clip for the noise reduction tool: vowel-like syllables made with a
// pulse source and formant resonators, over fan noise and mains hum. Deterministic (seeded), no files.
import type { Pcm } from "../_media/audio";

const VOWELS: [number, number, number][] = [
  [730, 1090, 2440], // a
  [530, 1840, 2480], // e
  [270, 2290, 3010], // i
  [570, 840, 2410], // o
  [300, 870, 2240], // u
];

/** Two-pole resonator (constant peak gain), the classic formant filter. */
function resonator(freq: number, bw: number, rate: number) {
  const r = Math.exp((-Math.PI * bw) / rate);
  const a1 = 2 * r * Math.cos((2 * Math.PI * freq) / rate);
  const a2 = -r * r;
  const g = 1 - r;
  let y1 = 0,
    y2 = 0;
  return (x: number) => {
    const y = g * x + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    return y;
  };
}

export function noisySpeechPcm(rate = 48000, seconds = 7): Pcm {
  const n = Math.round(rate * seconds);
  const voice = new Float32Array(n);
  let seed = 0x2545f491;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) * 2 - 1;
  // Words of 2 to 4 syllables with pauses between them.
  let t = 0.5;
  let v = 0;
  while (t < seconds - 0.6) {
    const syl = 2 + ((v * 7) % 3);
    for (let s = 0; s < syl && t < seconds - 0.4; s++) {
      const [f1, f2, f3] = VOWELS[(v++ * 3) % VOWELS.length];
      const len = 0.16 + ((v * 13) % 5) * 0.02;
      const a = Math.round(t * rate),
        b = Math.min(n, Math.round((t + len) * rate));
      const rs = [resonator(f1, 90, rate), resonator(f2, 110, rate), resonator(f3, 170, rate)];
      let phase = 0;
      for (let i = a; i < b; i++) {
        const u = (i - a) / (b - a);
        const f0 = 125 + 35 * Math.sin(Math.PI * u) + 10 * Math.sin(t * 3);
        phase += f0 / rate;
        // Glottal-like pulse: a sharp sawtooth with a little breath noise.
        const src = (phase % 1) * 2 - 1 + 0.08 * rnd();
        const env = Math.sin(Math.PI * Math.min(1, u * 1.2)) ** 0.6;
        voice[i] += env * (rs[0](src) * 1.0 + rs[1](src) * 0.6 + rs[2](src) * 0.3);
      }
      t += len + 0.04;
    }
    t += 0.35 + ((v * 5) % 3) * 0.1;
  }
  // Normalise the voice, then add noise.
  let pk = 0;
  for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(voice[i]));
  const L = new Float32Array(n),
    R = new Float32Array(n);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    lp = 0;
  for (let i = 0; i < n; i++) {
    const w = rnd();
    // Pink-ish fan noise, low passed a little, plus 50 Hz hum with harmonics.
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    const pink = (b0 + b1 + b2 + w * 0.1848) * 0.05;
    lp += 0.35 * (pink - lp);
    const tt = i / rate;
    const hum = 0.012 * Math.sin(2 * Math.PI * 50 * tt) + 0.006 * Math.sin(2 * Math.PI * 150 * tt);
    const x = (voice[i] / (pk || 1)) * 0.5 + lp * 0.9 + hum;
    L[i] = x;
    R[i] = x;
  }
  return { ch: [L, R], rate };
}
