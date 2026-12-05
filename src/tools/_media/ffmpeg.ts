// ffmpeg.wasm, loaded only when a job starts. Single-thread core (the site is not
// cross-origin isolated), fetched once from a pinned CDN URL and kept as blob URLs.
import type { FFmpeg } from "@ffmpeg/ffmpeg";

// UMD build: webpack bundles @ffmpeg/ffmpeg's worker as a classic worker, which loads the
// core with importScripts (the ESM fallback uses a dynamic import webpack cannot leave alone).
const CORE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
export const CORE_SIZE_MB = 32;

let urls: Promise<{ coreURL: string; wasmURL: string }> | null = null;
let instance: Promise<FFmpeg> | null = null;
let current: FFmpeg | null = null;

export type Status = { phase: "download" | "load"; progress: number };

/**
 * Download to a blob URL, reporting progress. Replaces @ffmpeg/util's toBlobURL for the wasm: that one treats
 * Content-Length as the exact body size, which fails when the CDN compresses the response (the header counts
 * compressed bytes), then retries on the already-read body ("body stream already read").
 */
async function blobUrl(url: string, type: string, onBytes?: (received: number, total: number) => void) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not download the converter (HTTP ${res.status}).`);
  // Only trust the header as a total when the body is not content-encoded.
  const total = res.headers.get("content-encoding") ? 0 : Number(res.headers.get("content-length")) || 0;
  let blob: Blob;
  if (res.body && onBytes) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onBytes(received, total);
    }
    blob = new Blob(chunks as BlobPart[], { type });
  } else {
    blob = new Blob([await res.arrayBuffer()], { type });
  }
  return URL.createObjectURL(blob);
}

// Uncompressed size of ffmpeg-core.wasm 0.12.10, for progress when the CDN sends no usable length.
const WASM_BYTES = 32_232_419;

function coreUrls(onStatus?: (s: Status) => void) {
  if (!urls)
    urls = (async () => {
      const coreURL = await blobUrl(`${CORE}/ffmpeg-core.js`, "text/javascript");
      const wasmURL = await blobUrl(`${CORE}/ffmpeg-core.wasm`, "application/wasm", (got, total) =>
        onStatus?.({ phase: "download", progress: Math.min(0.99, got / (total || WASM_BYTES)) }),
      );
      return { coreURL, wasmURL };
    })().catch((e) => {
      urls = null;
      throw e;
    });
  return urls;
}

/** Load (or reuse) the converter. */
export function getFfmpeg(onStatus?: (s: Status) => void): Promise<FFmpeg> {
  if (!instance)
    instance = (async () => {
      onStatus?.({ phase: "download", progress: 0 });
      const u = await coreUrls(onStatus);
      onStatus?.({ phase: "load", progress: 1 });
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const ff = new FFmpeg();
      await ff.load(u);
      current = ff;
      return ff;
    })().catch((e) => {
      instance = null;
      throw e;
    });
  return instance;
}

/** Stop the running job. The converter is reloaded (from the cached blob URLs) next time. */
export function cancelFfmpeg() {
  if (current) {
    try {
      current.terminate();
    } catch {
      /* already gone */
    }
  }
  current = null;
  instance = null;
}

export type FfInput = { name: string; data: Blob };
export type FfJob = {
  inputs: FfInput[];
  args: string[];
  output: string;
  mime: string;
  /** Known output duration in seconds, used to turn ffmpeg's time into a fraction. */
  duration?: number;
  onProgress?: (f: number) => void;
  onStatus?: (s: Status) => void;
};

let job = 0;

/**
 * Run one ffmpeg command. Inputs are mounted read-only from the File/Blob (WORKERFS),
 * so large videos are not copied into wasm memory. Input paths are /in<job>/<name>.
 */
export async function runFfmpeg({ inputs, args, output, mime, duration, onProgress, onStatus }: FfJob): Promise<Blob> {
  const ff = await getFfmpeg(onStatus);
  const id = ++job;
  const dir = `/in${id}`;
  const logs: string[] = [];
  let total = duration;
  const onLog = ({ message }: { message: string }) => {
    logs.push(message);
    if (!total) {
      const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
      if (d) total = +d[1] * 3600 + +d[2] * 60 + +d[3];
    }
    if (logs.length > 60) logs.shift();
    const m = /time=\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(message);
    if (m && total) onProgress?.(Math.min(1, (+m[1] * 3600 + +m[2] * 60 + +m[3]) / total));
  };
  ff.on("log", onLog);
  await ff.createDir(dir);
  await ff.mount("WORKERFS" as never, { blobs: inputs.map((i) => ({ name: i.name, data: i.data })) } as never, dir);
  try {
    const full = args.map((a) => a.replace(/^@in\//, `${dir}/`));
    const code = await ff.exec(["-hide_banner", "-nostdin", "-y", ...full, output]);
    if (code !== 0) throw new Error(lastError(logs));
    const data = (await ff.readFile(output)) as Uint8Array;
    await ff.deleteFile(output).catch(() => undefined);
    onProgress?.(1);
    return new Blob([data as BlobPart], { type: mime });
  } finally {
    ff.off("log", onLog);
    await ff.unmount(dir).catch(() => undefined);
    await ff.deleteDir(dir).catch(() => undefined);
  }
}

function lastError(logs: string[]) {
  const l = [...logs].reverse().find((s) => /error|invalid|not|unable|failed/i.test(s));
  return (l ?? logs[logs.length - 1] ?? "ffmpeg failed").trim().slice(0, 300);
}
