"use client";
// Speech noise reduction with RNNoise (a small recurrent neural network from Xiph, BSD licence), compiled
// to WebAssembly by @shiguredo/rnnoise-wasm (Apache-2.0). The module embeds its wasm and is about 4.8 MB, so
// it is fetched from a pinned CDN URL the first time it is needed and then cached by the browser.
import { resample, yieldNow, type Pcm } from "../_media/audio";

const URL_RNNOISE = "https://cdn.jsdelivr.net/npm/@shiguredo/rnnoise-wasm@2025.1.5/dist/rnnoise.js";
export const RNNOISE_MB = 4.8;
const RATE = 48000;
const FRAME = 480;
/** Output lags input by two frames (960 samples, 20 ms). Measured by cross-correlation in node against this exact build. */
export const RNN_DELAY = 960;

type DenoiseState = { processFrame(f: Float32Array): number; destroy(): void };
export type Rnnoise = { frameSize: number; createDenoiseState(): DenoiseState };

let mod: Promise<Rnnoise> | null = null;
export function loadRnnoise(): Promise<Rnnoise> {
  if (!mod)
    mod = import(/* webpackIgnore: true */ URL_RNNOISE as string)
      .then((m: { Rnnoise: { load(): Promise<Rnnoise> } }) => m.Rnnoise.load())
      .catch((e) => {
        mod = null;
        throw e;
      });
  return mod;
}

/** Clean 48 kHz channels with a loaded RNNoise module. Pure apart from the module, so it is tested in node. */
export async function denoiseChannels(rnn: Rnnoise, chans: Float32Array[], strength: number, onProgress?: (f: number) => void): Promise<Float32Array[]> {
  const len = chans[0]?.length ?? 0;
  const s = Math.max(0, Math.min(1, strength));
  const total = Math.ceil((len + RNN_DELAY) / FRAME) * chans.length;
  let done = 0;
  const out: Float32Array[] = [];
  for (const ch of chans) {
    const st = rnn.createDenoiseState();
    const y = new Float32Array(len);
    const f = new Float32Array(FRAME);
    try {
      // Feed extra frames of silence at the end so the delayed output covers the whole input.
      for (let o = 0; o < len + RNN_DELAY; o += FRAME) {
        for (let i = 0; i < FRAME; i++) {
          const k = o + i;
          f[i] = k < len ? ch[k] * 32768 : 0; // RNNoise expects 16-bit sample scale
        }
        st.processFrame(f);
        for (let i = 0; i < FRAME; i++) {
          const k = o + i - RNN_DELAY;
          if (k >= 0 && k < len) y[k] = (f[i] / 32768) * s + ch[k] * (1 - s);
        }
        if (++done % 200 === 0) {
          onProgress?.(done / total);
          await yieldNow();
        }
      }
    } finally {
      st.destroy();
    }
    out.push(y);
  }
  onProgress?.(1);
  return out;
}

/**
 * Remove background noise from every channel. `strength` 0..1 mixes the cleaned signal with the original
 * (1 = fully cleaned). Returns audio at the input's sample rate.
 */
export async function denoise(p: Pcm, strength: number, onProgress?: (f: number) => void): Promise<Pcm> {
  const rnn = await loadRnnoise();
  const src = p.rate === RATE ? p : await resample(p, RATE);
  const res: Pcm = { ch: await denoiseChannels(rnn, src.ch, strength, onProgress), rate: RATE };
  return p.rate === RATE ? res : resample(res, p.rate);
}
