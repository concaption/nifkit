// Example audio made in code, for "Try a sample" buttons: a drum loop with a chord progression at a known tempo
// and key, so a visitor sees a correct result before using their own file.
import { encodeWav } from "./export";

/** A drum and chords loop (default 124 BPM, A minor: Am F C G) as 16-bit mono WAV bytes. */
export function demoLoopWav({ bpm = 124, seconds = 16, sampleRate = 22050 } = {}): Uint8Array<ArrayBuffer> {
  const sr = sampleRate;
  const n = Math.round(sr * seconds);
  const x = new Float32Array(n);
  const beat = (60 / bpm) * sr;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (let b = 0; b * beat < n; b++) {
    const s = Math.round(b * beat);
    const kick = b % 2 === 0;
    for (let k = 0; k < 4000 && s + k < n; k++) x[s + k] += kick ? Math.sin((2 * Math.PI * (50 + 80 * Math.exp(-k / 400)) * k) / sr) * Math.exp(-k / 2500) * 0.6 : rnd() * Math.exp(-k / 700) * 0.4;
    const h = Math.round((b + 0.5) * beat);
    for (let k = 0; k < 800 && h + k < n; k++) x[h + k] += rnd() * Math.exp(-k / 150) * 0.15;
  }
  const chords = [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ];
  const bar = beat * 4;
  for (let i = 0; i < n; i++) {
    const ch = chords[Math.floor(i / bar) % chords.length];
    const pos = (i % bar) / bar;
    let v = 0;
    for (const m of ch) {
      const f = 440 * Math.pow(2, (m - 69) / 12);
      v += Math.sin((2 * Math.PI * f * i) / sr) + 0.35 * Math.sin((4 * Math.PI * f * i) / sr);
    }
    x[i] += v * 0.045 * (0.6 + 0.4 * Math.exp(-pos * 3));
  }
  return encodeWav([x], sr);
}
