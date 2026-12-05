// 10-band graphic equaliser on Web Audio biquads: low shelf, eight peaking bands, high shelf, plus a preamp.
// The same chain runs live (AudioContext) and for export (OfflineAudioContext), so what you hear is what you save.

export const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const Q = 1.41;

export type Gains = number[]; // dB per band

export const PRESETS: Record<string, Gains> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bassBoost: [7, 6, 5, 3, 1, 0, 0, 0, 0, 0],
  bassCut: [-7, -6, -4, -2, -1, 0, 0, 0, 0, 0],
  trebleBoost: [0, 0, 0, 0, 0, 1, 2, 4, 6, 7],
  trebleCut: [0, 0, 0, 0, 0, -1, -2, -4, -6, -7],
  vocal: [-3, -3, -2, 0, 2, 4, 4, 3, 1, 0],
  podcast: [-6, -4, -1, 1, 2, 3, 3, 2, 0, -2],
  loudness: [6, 4, 1, 0, -1, -1, 0, 2, 4, 5],
  rock: [5, 4, 2, 0, -1, -1, 1, 3, 4, 5],
  pop: [-1, 1, 3, 4, 3, 1, -1, -1, 1, 2],
  jazz: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  classical: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
  electronic: [5, 4, 1, 0, -2, 1, 0, 2, 4, 5],
  acoustic: [3, 3, 2, 1, 1, 1, 2, 3, 2, 1],
  hipHop: [6, 5, 2, 3, -1, -1, 1, -1, 2, 3],
  lofi: [3, 2, 1, 0, 0, -1, -2, -4, -7, -9],
};

export type Chain = { input: AudioNode; output: AudioNode; filters: BiquadFilterNode[]; pre: GainNode };

export function buildChain(ctx: BaseAudioContext, gains: Gains, preampDb: number): Chain {
  const pre = ctx.createGain();
  pre.gain.value = Math.pow(10, preampDb / 20);
  const filters = BANDS.map((f, i) => {
    const b = ctx.createBiquadFilter();
    b.type = i === 0 ? "lowshelf" : i === BANDS.length - 1 ? "highshelf" : "peaking";
    b.frequency.value = f;
    b.Q.value = Q;
    b.gain.value = gains[i] ?? 0;
    return b;
  });
  let node: AudioNode = pre;
  for (const f of filters) {
    node.connect(f);
    node = f;
  }
  return { input: pre, output: node, filters, pre };
}

export function setChain(ch: Chain, gains: Gains, preampDb: number, ctx: BaseAudioContext) {
  const t = ctx.currentTime;
  ch.pre.gain.setTargetAtTime(Math.pow(10, preampDb / 20), t, 0.02);
  ch.filters.forEach((f, i) => f.gain.setTargetAtTime(gains[i] ?? 0, t, 0.02));
}

/** Combined response in dB at `freqs` (log-spaced), using real filter nodes for exact curves. */
export function response(ctx: BaseAudioContext, gains: Gains, preampDb: number, freqs: Float32Array) {
  const ch = buildChain(ctx, gains, preampDb);
  const mag = new Float32Array(freqs.length);
  const phase = new Float32Array(freqs.length);
  const total = new Float32Array(freqs.length).fill(preampDb);
  for (const f of ch.filters) {
    f.getFrequencyResponse(freqs as Float32Array<ArrayBuffer>, mag as Float32Array<ArrayBuffer>, phase as Float32Array<ArrayBuffer>);
    for (let i = 0; i < mag.length; i++) total[i] += 20 * Math.log10(Math.max(1e-6, mag[i]));
  }
  return total;
}

/** Headroom suggestion: enough negative preamp that the biggest boost does not clip a full-scale signal. */
export function safePreamp(gains: Gains) {
  const mx = Math.max(0, ...gains);
  return -Math.round(mx * 0.8 * 2) / 2;
}
