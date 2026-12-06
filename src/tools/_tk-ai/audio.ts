// Audio for Gemini: mono 16 kHz PCM cut into WAV pieces small enough to send inline (about 9.6 MB per 5 minutes).
import { generate, filePart, parseJsonReply } from "./gemini";

export const PIECE_SECONDS = 300;
const RATE = 16000;

export function wav(samples: Float32Array, rate = RATE): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

export type Seg = { start: number; end: number; text: string };
const SCHEMA = {
  type: "object",
  properties: { segments: { type: "array", items: { type: "object", properties: { start: { type: "number" }, end: { type: "number" }, text: { type: "string" } }, required: ["start", "end", "text"] } } },
  required: ["segments"],
};

/**
 * Transcribe 16 kHz mono PCM with Gemini, piece by piece; `onPiece` gets every segment so far (times in seconds
 * from the start of the whole recording) and the share done.
 */
export async function geminiTranscribe(opts: {
  key: string;
  model: string;
  pcm: Float32Array;
  language: string;
  translate: boolean;
  signal: AbortSignal;
  onPiece: (segs: Seg[], done: number) => void;
}): Promise<Seg[]> {
  const per = PIECE_SECONDS * RATE;
  const n = Math.max(1, Math.ceil(opts.pcm.length / per));
  const all: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const piece = opts.pcm.subarray(i * per, Math.min(opts.pcm.length, (i + 1) * per));
    const dur = piece.length / RATE;
    const part = await filePart(wav(piece), "audio/wav");
    const text = await generate({
      key: opts.key,
      model: opts.model,
      system: `You are a precise transcriber. ${opts.translate ? "Translate the speech into English." : `Transcribe the speech verbatim in its spoken language (expected: ${opts.language}).`} Split it into subtitle-sized segments of one sentence or up to about 7 seconds, with start and end times in seconds from the start of this clip (0 to ${dur.toFixed(1)}). Leave out silence, music and noise. Reply in JSON.`,
      parts: [{ text: "Transcribe this audio." }, part],
      schema: SCHEMA,
      temperature: 0,
      signal: opts.signal,
    });
    const j = parseJsonReply<{ segments?: Seg[] }>(text);
    const off = i * PIECE_SECONDS;
    for (const s of j.segments ?? []) {
      if (!s || typeof s.text !== "string" || !s.text.trim()) continue;
      const st = Math.max(0, Math.min(dur, Number(s.start) || 0));
      const en = Math.max(st, Math.min(dur, Number(s.end) || st));
      all.push({ start: off + st, end: off + en, text: s.text.trim() });
    }
    opts.onPiece([...all], (i + 1) / n);
  }
  return all;
}
