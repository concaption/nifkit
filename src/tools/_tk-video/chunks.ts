// Reverse (and boomerang) video without holding the whole clip in memory. ffmpeg's `reverse` filter buffers every
// decoded frame, which runs out of wasm memory after a few seconds of HD video. Instead the clip is cut into short
// pieces, each piece is reversed and encoded on its own, and the pieces are joined in reverse order with the concat
// demuxer (stream copy, no second encode). Sound is small, so it is reversed in one pass and muxed in at the end.
import { runFfmpeg, type Status } from "../_media/ffmpeg";
import { EVEN, encodeArgs, extOf } from "../_media/video";

export const CHUNK_S = 2;

export type Progress = { onStatus: (s: Status) => void; onProgress: (f: number) => void; cancelled: () => boolean };

const VIDEO_ARGS = (crf: number) => encodeArgs("mp4", crf, null);

/** Encode [start, start+len) of the input, optionally reversed. Same settings every time, so pieces can be joined by copy. */
async function piece(file: File, start: number, len: number, reverse: boolean, crf: number, p: Progress, from: number, span: number) {
  const inName = `input.${extOf(file.name)}`;
  return runFfmpeg({
    inputs: [{ name: inName, data: file }],
    args: ["-ss", start.toFixed(3), "-t", len.toFixed(3), "-i", `@in/${inName}`, "-an", "-vf", reverse ? `reverse,${EVEN}` : EVEN, ...VIDEO_ARGS(crf)],
    output: "piece.mp4",
    mime: "video/mp4",
    duration: len,
    onStatus: p.onStatus,
    onProgress: (f) => p.onProgress(from + f * span),
  });
}

/** The whole clip reversed, as a list of encoded pieces in playback order. */
export async function reversedPieces(file: File, dur: number, crf: number, p: Progress, from = 0, span = 1): Promise<Blob[]> {
  const n = Math.max(1, Math.ceil(dur / CHUNK_S - 1e-6));
  const out: Blob[] = [];
  for (let i = n - 1; i >= 0; i--) {
    if (p.cancelled()) throw new Error("cancelled");
    const start = i * CHUNK_S;
    const len = Math.min(CHUNK_S, dur - start);
    if (len < 0.04) continue;
    const done = n - 1 - i;
    out.push(await piece(file, start, len, true, crf, p, from + (done / n) * span, span / n));
  }
  return out;
}

/** The whole clip encoded forward with the same settings as the reversed pieces. */
export function forwardPiece(file: File, dur: number, crf: number, p: Progress, from = 0, span = 1) {
  return piece(file, 0, dur, false, crf, p, from, span);
}

/** The input's sound reversed (or forward), or null when it has none. */
export async function audioTrack(file: File, reverse: boolean, p: Progress): Promise<Blob | null> {
  const inName = `input.${extOf(file.name)}`;
  try {
    const b = await runFfmpeg({
      inputs: [{ name: inName, data: file }],
      args: ["-i", `@in/${inName}`, "-vn", ...(reverse ? ["-af", "areverse"] : []), "-c:a", "aac", "-b:a", "160k"],
      output: "sound.m4a",
      mime: "audio/mp4",
      onStatus: p.onStatus,
    });
    return b.size > 1000 ? b : null;
  } catch {
    // No audio stream (ffmpeg: "Output file does not contain any stream").
    return null;
  }
}

/** Join encoded pieces (listed in order, repeats allowed) by stream copy, with an optional sound track. */
export async function join(pieces: Blob[], order: number[], sound: Blob | null, p: Progress): Promise<Blob> {
  const list = order.map((i) => `file 'p${i}.mp4'`).join("\n") + "\n";
  const inputs = [
    ...pieces.map((b, i) => ({ name: `p${i}.mp4`, data: b })),
    { name: "list.txt", data: new Blob([list], { type: "text/plain" }) },
    ...(sound ? [{ name: "sound.m4a", data: sound }] : []),
  ];
  return runFfmpeg({
    inputs,
    args: ["-f", "concat", "-safe", "0", "-i", "@in/list.txt", ...(sound ? ["-i", "@in/sound.m4a", "-map", "0:v", "-map", "1:a", "-shortest"] : []), "-c", "copy", "-movflags", "+faststart"],
    output: "joined.mp4",
    mime: "video/mp4",
    onStatus: p.onStatus,
  });
}
