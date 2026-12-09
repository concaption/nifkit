"use client";
// Sim kit: PNG snapshots and short WebM (or MP4 on Safari) recordings of a sim canvas. All local: the file is made in
// the browser and saved with the kit's download helper.

/** PNG of a canvas. WebGL/WebGPU canvases must be read right after a frame is drawn, so the caller can pass a redraw. */
export async function snapshotPng(canvas: HTMLCanvasElement, redraw?: () => void): Promise<Blob | null> {
  redraw?.();
  return new Promise((res) => canvas.toBlob((b) => res(b), "image/png"));
}

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;
}

function pickMime(): { mime: string; ext: string } {
  const list = [
    ["video/webm;codecs=vp9", "webm"],
    ["video/webm;codecs=vp8", "webm"],
    ["video/webm", "webm"],
    ["video/mp4;codecs=avc1", "mp4"],
    ["video/mp4", "mp4"],
  ] as const;
  for (const [mime, ext] of list) if (MediaRecorder.isTypeSupported?.(mime)) return { mime, ext };
  return { mime: "", ext: "webm" };
}

export type Recording = { stop: () => Promise<{ blob: Blob; ext: string }>; startedAt: number };

/** Record a canvas at `fps` until stopped or `maxSeconds` pass (then `onAutoStop` gets the result). */
export function startRecording(canvas: HTMLCanvasElement, { fps = 30, maxSeconds = 20, onAutoStop }: { fps?: number; maxSeconds?: number; onAutoStop?: (r: { blob: Blob; ext: string }) => void } = {}): Recording {
  const stream = (canvas as HTMLCanvasElement & { captureStream(f?: number): MediaStream }).captureStream(fps);
  const { mime, ext } = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  let done: Promise<{ blob: Blob; ext: string }> | null = null;
  const finished = new Promise<{ blob: Blob; ext: string }>((res) => {
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      res({ blob: new Blob(chunks, { type: mime || "video/webm" }), ext });
    };
  });
  rec.start(250);
  const stop = () => {
    if (!done) {
      done = finished;
      if (rec.state !== "inactive") rec.stop();
    }
    return done;
  };
  const timer = window.setTimeout(() => stop().then((r) => onAutoStop?.(r)), maxSeconds * 1000);
  finished.then(() => window.clearTimeout(timer));
  return { stop, startedAt: performance.now() };
}
