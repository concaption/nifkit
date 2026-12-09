// Pure pieces of the live-captions engine (no DOM, no React), so they can be unit-tested with plain Node:
// the speech models on offer, a streaming resampler (any input rate to 16 kHz), the speech segmenter that turns
// voice-activity probabilities into utterances, a filter for Whisper's well-known silence phrases, and the
// TXT / SRT / VTT writers. Research and spec: memory/discovery/tool-research/live-captions.md (private repo).

export const RATE = 16000;
/** Silero VAD looks at 512 samples (32 ms) at a time. */
export const FRAME = 512;

export type CaptionModelId = "moonshine-tiny" | "moonshine-base" | "whisper-base" | "whisper-small";
export type CaptionModel = {
  id: CaptionModelId;
  repo: string;
  /** Pinned commit, so cached files stay valid. */
  rev: string;
  name: string;
  licence: "MIT" | "Apache-2.0";
  /** Download size in MB on the GPU (WebGPU) and on the processor (WebAssembly); null = not offered there. */
  mb: { webgpu: number; wasm: number | null };
  /** Only English, or about 100 languages. */
  multilingual: boolean;
  /** Longest stretch of speech sent at once, in seconds (Whisper reads at most 30 s). */
  maxSec: number;
};

export const CAPTION_MODELS: CaptionModel[] = [
  // Moonshine (Useful Sensors), MIT. English only; the non-English Moonshine models use a different licence.
  { id: "moonshine-tiny", repo: "onnx-community/moonshine-tiny-ONNX", rev: "a6da1241cd305dcd64eab1edbd615f2bb9aabb95", name: "Moonshine Tiny", licence: "MIT", mb: { webgpu: 76, wasm: 28 }, multilingual: false, maxSec: 12 },
  { id: "moonshine-base", repo: "onnx-community/moonshine-base-ONNX", rev: "b1e9b6aae3c3c7298f10c3798393fdf38e8fbbad", name: "Moonshine Base", licence: "MIT", mb: { webgpu: 154, wasm: 63 }, multilingual: false, maxSec: 12 },
  // OpenAI Whisper in ONNX, Apache-2.0 (the conversion's card; OpenAI's original release is MIT).
  { id: "whisper-base", repo: "onnx-community/whisper-base", rev: "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c", name: "Whisper Base", licence: "Apache-2.0", mb: { webgpu: 206, wasm: 77 }, multilingual: true, maxSec: 15 },
  // Too slow for live use on the processor, so WebGPU only. Base model card (openai/whisper-small): Apache-2.0.
  { id: "whisper-small", repo: "onnx-community/whisper-small", rev: "36050c46d777d46dc4b5f43f6d90574fc38f8732", name: "Whisper Small", licence: "Apache-2.0", mb: { webgpu: 586, wasm: null }, multilingual: true, maxSec: 15 },
];
export const VAD = { repo: "onnx-community/silero-vad", rev: "e71cae966052b992a7eca6b17738916ce0eca4ec", mb: 2.2, licence: "MIT" as const };
export const captionModel = (id: string | null | undefined) => CAPTION_MODELS.find((m) => m.id === id);

/** Whisper's language codes offered in the picker (the model knows about 100; these cover most visitors). */
export const CAPTION_LANGS = ["en", "es", "fr", "de", "it", "pt", "nl", "pl", "ru", "uk", "tr", "ar", "fa", "ur", "hi", "bn", "ta", "te", "kn", "zh", "ja", "ko", "vi", "id", "ms", "th", "he", "el", "sv", "no", "da", "fi", "cs", "ro", "hu"] as const;

/** Streaming linear resampler: feed blocks at `from` Hz, get blocks at `to` Hz, with no clicks at block edges. */
export class Resampler {
  private pos = 0;
  private last = 0;
  private readonly step: number;
  constructor(from: number, to = RATE) {
    this.step = from / to;
  }
  push(x: Float32Array): Float32Array {
    if (this.step === 1) return x.slice();
    const out: number[] = [];
    // `pos` is the next output position in input samples, relative to the start of `x` (-1 = the carried sample).
    while (this.pos < x.length - 1) {
      const i = Math.floor(this.pos);
      const f = this.pos - i;
      const a = i < 0 ? this.last : x[i];
      const b = x[i + 1];
      out.push(a + (b - a) * f);
      this.pos += this.step;
    }
    this.pos -= x.length;
    this.last = x[x.length - 1] ?? this.last;
    return Float32Array.from(out);
  }
}

export type SegOpts = {
  /** Probability that starts speech. */
  on: number;
  /** Probability below which speech may end (hysteresis). */
  off: number;
  /** Quiet needed to end an utterance, in seconds. */
  silence: number;
  /** Audio kept from before speech started, in seconds (so first syllables are not clipped). */
  pad: number;
  /** Utterances shorter than this are dropped (clicks, coughs), in seconds. */
  minSpeech: number;
  /** Longest utterance; a longer one is cut and continues as the next. */
  maxSpeech: number;
};
export const SEG_DEFAULTS: SegOpts = { on: 0.5, off: 0.35, silence: 0.5, pad: 0.25, minSpeech: 0.3, maxSpeech: 15 };

export type SegEvent = { kind: "start"; start: number } | { kind: "end"; start: number; end: number; audio: Float32Array; cut: boolean };

/**
 * Turns 512-sample frames plus their speech probability into utterances. Times are seconds of audio since the
 * segmenter started (a pause in capture is not counted).
 */
export class Segmenter {
  private o: SegOpts;
  private t = 0; // samples seen
  private pre: Float32Array[] = []; // frames before speech, for padding
  private cur: Float32Array[] = [];
  private curLen = 0;
  private startAt = 0;
  private quiet = 0; // samples of quiet inside speech
  private padLen = 0; // padding samples at the start of `cur`
  speaking = false;
  constructor(o: Partial<SegOpts> = {}) {
    this.o = { ...SEG_DEFAULTS, ...o };
  }
  set(o: Partial<SegOpts>) {
    this.o = { ...this.o, ...o };
  }
  /** The utterance so far (for an interim caption), or null when nobody is speaking. */
  current(): { start: number; audio: Float32Array } | null {
    return this.speaking ? { start: this.startAt / RATE, audio: concat(this.cur, this.curLen) } : null;
  }
  push(frame: Float32Array, prob: number): SegEvent[] {
    const ev: SegEvent[] = [];
    const n = frame.length;
    if (!this.speaking) {
      if (prob >= this.o.on) {
        this.speaking = true;
        this.cur = this.pre;
        this.curLen = this.pre.reduce((s, f) => s + f.length, 0);
        this.startAt = this.t - this.curLen;
        this.padLen = this.curLen;
        this.pre = [];
        this.quiet = 0;
        ev.push({ kind: "start", start: this.startAt / RATE });
      } else {
        this.pre.push(frame);
        let len = this.pre.reduce((s, f) => s + f.length, 0);
        while (this.pre.length && len - this.pre[0].length >= this.o.pad * RATE) len -= this.pre.shift()!.length;
      }
    }
    if (this.speaking) {
      this.cur.push(frame);
      this.curLen += n;
      this.quiet = prob < this.o.off ? this.quiet + n : 0;
      const tooLong = this.curLen >= this.o.maxSpeech * RATE;
      if (this.quiet >= this.o.silence * RATE || tooLong) {
        const e = this.finish(tooLong);
        if (e) ev.push(e);
        if (tooLong) {
          // Carry on straight into the next utterance.
          this.speaking = true;
          this.cur = [];
          this.curLen = 0;
          this.startAt = this.t + n;
          this.padLen = 0;
          this.quiet = 0;
          ev.push({ kind: "start", start: this.startAt / RATE });
        }
      }
    }
    this.t += n;
    return ev;
  }
  /** End the current utterance now (pause or stop). */
  flush(): SegEvent | null {
    return this.speaking ? this.finish(false) : null;
  }
  private finish(cut: boolean): Extract<SegEvent, { kind: "end" }> | null {
    // Drop the trailing quiet, but keep a little of it as padding.
    const keepQuiet = Math.min(this.quiet, this.o.pad * RATE);
    const len = Math.max(0, this.curLen - (cut ? 0 : this.quiet - keepQuiet));
    const audio = concat(this.cur, this.curLen).subarray(0, len);
    const start = this.startAt / RATE;
    const end = (this.startAt + len) / RATE;
    this.speaking = false;
    this.cur = [];
    this.curLen = 0;
    this.quiet = 0;
    if (len - keepQuiet - this.padLen < this.o.minSpeech * RATE && !cut) return null;
    return { kind: "end", start, end, audio, cut };
  }
}

function concat(parts: Float32Array[], len: number): Float32Array {
  const out = new Float32Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p.subarray(0, Math.min(p.length, len - o)), o);
    o += p.length;
    if (o >= len) break;
  }
  return out;
}

/** Phrases Whisper invents for near-silent or very short audio. Only dropped when the utterance is short. */
const PHANTOM = /^[\s.!?,]*(\[[^\]]*\]|\([^)]*\)|♪+|thank you( (so much|very much))?|thanks( for watching)?|bye|you|subtitles by [\w.]+|\.+)[\s.!?,]*$/i;
export function cleanCaption(text: string, seconds: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (/^(\[[^\]]*\]|\([^)]*\)|♪+)$/.test(s)) return "";
  if (seconds < 2 && PHANTOM.test(s)) return "";
  return s;
}

export type Caption = { start: number; end: number; text: string; at: number };

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");
/** 3725.5 -> "01:02:05,500" (SRT) or "01:02:05.500" (VTT). */
export function stamp(sec: number, sep: "," | "." = ","): string {
  const ms = Math.round(Math.max(0, sec) * 1000);
  return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)}${sep}${pad(ms % 1000, 3)}`;
}
/** Wall-clock time for the plain-text transcript, 24-hour. */
export function clock(at: number): string {
  const d = new Date(at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function toSrt(caps: Caption[]): string {
  return caps.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(Math.max(c.end, c.start + 0.5))}\n${c.text}\n`).join("\n");
}
export function toVtt(caps: Caption[]): string {
  return `WEBVTT\n\n${caps.map((c) => `${stamp(c.start, ".")} --> ${stamp(Math.max(c.end, c.start + 0.5), ".")}\n${c.text}\n`).join("\n")}`;
}
export function toTxt(caps: Caption[], times: boolean): string {
  return caps.map((c) => (times ? `[${clock(c.at)}] ${c.text}` : c.text)).join("\n") + (caps.length ? "\n" : "");
}
