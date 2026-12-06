// Tempo maths for tap-tempo: tap statistics, onset envelope and autocorrelation BPM estimate.
// Research: memory/discovery/tool-research/tap-tempo.md.

export type TapStats = { taps: number; bpm: number | null; recent: number | null; msPerBeat: number | null; stability: number | null };

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * BPM from tap times (ms). Intervals near 2x or 3x the median (a missed tap) are split,
 * clear outliers (under 0.6x or over 1.5x after that) are dropped. bpm uses every kept interval,
 * recent the last four. stability is 100 minus the coefficient of variation in percent.
 */
export function tapStats(times: number[]): TapStats {
  const taps = times.length;
  if (taps < 2) return { taps, bpm: null, recent: null, msPerBeat: null, stability: null };
  const raw = times.slice(1).map((x, i) => x - times[i]).filter((d) => d > 0);
  if (!raw.length) return { taps, bpm: null, recent: null, msPerBeat: null, stability: null };
  const med = median(raw);
  const iv: number[] = [];
  for (const d of raw) {
    const k = Math.round(d / med);
    if (k >= 2 && k <= 3 && Math.abs(d / k - med) / med < 0.2) for (let j = 0; j < k; j++) iv.push(d / k);
    else if (d / med > 0.6 && d / med < 1.5) iv.push(d);
  }
  if (!iv.length) return { taps, bpm: null, recent: null, msPerBeat: null, stability: null };
  const mean = iv.reduce((a, b) => a + b, 0) / iv.length;
  const last = iv.slice(-4);
  const lastMean = last.reduce((a, b) => a + b, 0) / last.length;
  const sd = Math.sqrt(iv.reduce((a, b) => a + (b - mean) ** 2, 0) / iv.length);
  return { taps, bpm: 60000 / mean, recent: 60000 / lastMean, msPerBeat: mean, stability: iv.length < 3 ? null : Math.max(0, Math.min(100, 100 - (sd / mean) * 100)) };
}

/** Energy per hop from mono PCM, after a first-difference high-pass so bass rumble counts less. */
export function hopEnergies(pcm: Float32Array, hop: number): Float32Array {
  const n = Math.floor(pcm.length / hop);
  const out = new Float32Array(n);
  let prev = 0;
  for (let h = 0; h < n; h++) {
    let e = 0;
    for (let i = h * hop, end = i + hop; i < end; i++) {
      const v = pcm[i] - prev;
      prev = pcm[i];
      e += v * v;
    }
    out[h] = e / hop;
  }
  return out;
}

/** Onset strength: positive change of log energy, mean-removed. */
export function onsetEnvelope(energy: ArrayLike<number>): Float32Array {
  const n = energy.length;
  const out = new Float32Array(n);
  let prev = Math.log(1e-10 + energy[0]);
  for (let i = 1; i < n; i++) {
    const l = Math.log(1e-10 + energy[i]);
    out[i] = Math.max(0, l - prev);
    prev = l;
  }
  let m = 0;
  for (let i = 0; i < n; i++) m += out[i];
  m /= n || 1;
  for (let i = 0; i < n; i++) out[i] -= m;
  return out;
}

export type TempoGuess = { bpm: number; confidence: number; alternatives: number[] };

/**
 * Tempo from an onset envelope sampled at `rate` Hz, by autocorrelation weighted toward 120 BPM
 * (log-Gaussian prior, as in common beat trackers) with parabolic peak refinement.
 */
export function estimateTempo(env: Float32Array, rate: number, min = 60, max = 200): TempoGuess | null {
  const n = env.length;
  const lagMin = Math.max(1, Math.floor((60 * rate) / max));
  const lagMax = Math.min(n - 2, Math.ceil((60 * rate) / min));
  if (lagMax <= lagMin + 2 || n < rate * 3) return null;
  let e0 = 0;
  for (let i = 0; i < n; i++) e0 += env[i] * env[i];
  if (e0 <= 0) return null;
  const ac = new Float32Array(lagMax + 2);
  for (let lag = Math.max(1, lagMin - 1); lag <= lagMax + 1; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += env[i] * env[i + lag];
    ac[lag] = s / (n - lag);
  }
  const weighted = (lag: number) => {
    const bpm = (60 * rate) / lag;
    const w = Math.exp(-0.5 * (Math.log2(bpm / 120) / 1.0) ** 2);
    return ac[lag] * w;
  };
  let best = -1;
  let bestV = -Infinity;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    const v = weighted(lag);
    if (v > bestV && ac[lag] >= ac[lag - 1] && ac[lag] >= ac[lag + 1]) {
      bestV = v;
      best = lag;
    }
  }
  if (best < 0) return null;
  const a = ac[best - 1], b = ac[best], c = ac[best + 1];
  const den = a - 2 * b + c;
  const shift = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
  const bpm = (60 * rate) / (best + shift);
  const confidence = Math.max(0, Math.min(1, b / (e0 / n)));
  const alternatives = [bpm / 2, bpm * 2].filter((x) => x >= 40 && x <= 300);
  return { bpm, confidence, alternatives };
}

/** Tempo marking (Italian term) for a BPM. */
export function tempoMarking(bpm: number): string {
  const marks: [number, string][] = [[24, "Larghissimo"], [40, "Grave"], [60, "Largo"], [66, "Larghetto"], [76, "Adagio"], [108, "Andante"], [120, "Moderato"], [156, "Allegro"], [176, "Vivace"], [200, "Presto"]];
  for (const [lim, name] of marks) if (bpm < lim) return name;
  return "Prestissimo";
}

/** Mix an AudioBuffer down to mono. */
export function mono(buf: { numberOfChannels: number; length: number; getChannelData(i: number): Float32Array }): Float32Array {
  if (buf.numberOfChannels === 1) return buf.getChannelData(0);
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}
