// Sample renderers for the audio kit's built-in instruments. They write one note into a Float32Array, so they run in
// node tests, workers or idle callbacks, and the result plays through a plain AudioBufferSourceNode (cheap
// polyphony, identical live and in offline WAV export). No sample files, so no licence or download.

/** Seconds of tail rendered for a piano note (low notes ring longer). */
export function pianoLength(midi: number): number {
  return Math.max(1.4, Math.min(5, 6 * Math.pow(2, -(midi - 21) / 30)));
}

/**
 * Modal piano tone: stretched (inharmonic) partials, a hammer position comb, two slightly detuned strings per
 * partial for the slow beating of a real unison, two-stage decay (fast prompt sound, slow aftersound), higher
 * partials dying sooner, and a short felt thump at the attack. Velocity-dependent brightness is applied later with
 * a filter, so one rendering serves every velocity.
 */
export function renderPiano(midi: number, sampleRate: number): Float32Array {
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  const len = Math.round(pianoLength(midi) * sampleRate);
  const out = new Float32Array(len);
  // Inharmonicity grows towards both ends of the keyboard (short treble strings, wound bass strings).
  const B = 0.00012 * Math.pow(2, (midi - 60) / 20) + 0.00004 * Math.pow(2, (40 - midi) / 12);
  const T = Math.max(0.7, Math.min(14, 16 * Math.pow(2, -(midi - 21) / 22))); // aftersound time constant (s)
  const strike = 1 / 7.5; // hammer strike point as a fraction of string length
  const nyq = sampleRate * 0.45;
  const maxF = Math.min(nyq, 10000);
  let norm = 0;
  for (let k = 1; k <= 48; k++) {
    // Divide out the fundamental's own stretch so it sits exactly on the key's pitch (what a tuner reads).
    const fk = (k * f0 * Math.sqrt(1 + B * k * k)) / Math.sqrt(1 + B);
    const comb = Math.abs(Math.sin(Math.PI * k * strike)) + 0.08;
    const amp = (comb / Math.pow(k, 1.1)) * (fk > 4000 ? Math.pow(4000 / fk, 1.5) : 1);
    norm += amp;
    const tau2 = T / (1 + Math.pow(fk / 900, 1.4)); // slower for low partials
    const tau1 = Math.min(tau2, 0.25 + 0.6 / k) * 0.35;
    const w1 = 0.6;
    // Two strings, detuned by a fraction of a cent, both as rotating phasors (no sin() per sample).
    for (const [detune, gain, phase] of [
      [-0.15, 0.72, 0.3 * k],
      [0.45, 0.28, 1.1 * k],
    ] as const) {
      const f = fk * Math.pow(2, detune / 1200);
      const w = (2 * Math.PI * f) / sampleRate;
      const c = Math.cos(w);
      const s = Math.sin(w);
      let re = Math.cos(phase);
      let im = Math.sin(phase);
      const d1 = Math.exp(-1 / (tau1 * sampleRate));
      const d2 = Math.exp(-1 / (tau2 * sampleRate));
      let e1 = w1;
      let e2 = 1 - w1;
      const a = amp * gain;
      for (let i = 0; i < len; i++) {
        out[i] += a * im * (e1 + e2);
        const nr = re * c - im * s;
        im = re * s + im * c;
        re = nr;
        e1 *= d1;
        e2 *= d2;
        if (e2 < 1e-5 && (i & 1023) === 0) break; // partial has died out
      }
    }
  }
  // Felt thump: low-passed noise, a few milliseconds.
  const thumpLen = Math.min(len, Math.round(0.012 * sampleRate));
  let lp = 0;
  let seed = midi * 9301 + 49297;
  const alpha = Math.min(0.9, (2 * Math.PI * Math.min(4000, f0 * 6)) / sampleRate);
  for (let i = 0; i < thumpLen; i++) {
    seed = (seed * 9301 + 49297) % 233280;
    const nz = seed / 233280 - 0.5;
    lp += alpha * (nz - lp);
    out[i] += lp * norm * 0.5 * (1 - i / thumpLen);
  }
  // Attack ramp (2 ms), then level every key to the same loudness over its first 200 ms, with a slight tilt down
  // in the deep bass (as on a real instrument, where it reads as weight rather than volume).
  const ramp = Math.round(0.002 * sampleRate);
  for (let i = 0; i < ramp; i++) out[i] *= i / ramp;
  const win = Math.min(len, Math.round(0.2 * sampleRate));
  let e = 0;
  for (let i = 0; i < win; i++) e += out[i] * out[i];
  const rmsNow = Math.sqrt(e / win) || 1;
  const level = (0.09 / rmsNow) * (midi < 36 ? 0.8 + (0.2 * (midi - 21)) / 15 : 1);
  for (let i = 0; i < len; i++) out[i] *= level;
  // Fade the very end so a full-length note never clicks.
  const fade = Math.round(0.05 * sampleRate);
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  return out;
}

/** Plucked string (Karplus-Strong with a decay-stretch factor), for tuner reference tones. */
export function renderPluck(freq: number, sampleRate: number, seconds = 2.5, brightness = 0.5): Float32Array {
  const len = Math.round(seconds * sampleRate);
  const out = new Float32Array(len);
  // Fractional delay through an all-pass keeps the pitch exact (a plain integer delay would be up to ~30 cents off).
  const period = sampleRate / freq - 0.5; // the averaging filter adds half a sample of delay
  const n = Math.max(2, Math.floor(period));
  const frac = period - n;
  const ap = (1 - frac) / (1 + frac);
  const line = new Float32Array(n);
  let seed = 12345;
  let prevNoise = 0;
  for (let i = 0; i < n; i++) {
    seed = (seed * 16807) % 2147483647;
    const nz = (seed / 2147483647) * 2 - 1;
    // Pre-filter the excitation: darker pluck = more low-pass.
    prevNoise = prevNoise + (0.3 + 0.7 * brightness) * (nz - prevNoise);
    line[i] = prevNoise;
  }
  const decay = Math.pow(0.001, 1 / (seconds * freq)); // reach -60 dB at `seconds`
  let idx = 0;
  let last = 0;
  let apX = 0;
  let apY = 0;
  for (let i = 0; i < len; i++) {
    const cur = line[idx];
    const avg = 0.5 * (cur + last) * decay;
    last = cur;
    // First-order all-pass for the fractional part of the delay.
    const y = ap * avg + apX - ap * apY;
    apX = avg;
    apY = y;
    line[idx] = y;
    out[i] = cur * 0.5;
    idx = (idx + 1) % n;
  }
  const fade = Math.round(0.03 * sampleRate);
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  return out;
}
