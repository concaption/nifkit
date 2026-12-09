// ffmpeg.wasm for canvas-kit video export (MP4 H.264, WebM VP9), loaded only when the user exports a video.
// Single-thread core from a version-pinned jsDelivr URL (the site is not cross-origin isolated), kept as blob URLs for
// the session; the service worker caches pinned jsDelivr files, so it works offline after the first export.
// Same approach as src/tools/_media/ffmpeg.ts, kept separate so this pack does not depend on another pack's helper.
import type { FFmpeg } from "@ffmpeg/ffmpeg";

const CORE = "https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd";
export const FFMPEG_MB = 32;
const WASM_BYTES = 32_232_419;

let urls: Promise<{ coreURL: string; wasmURL: string }> | null = null;
let instance: Promise<FFmpeg> | null = null;

async function blobUrl(url: string, type: string, onBytes?: (got: number, total: number) => void) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const total = res.headers.get("content-encoding") ? 0 : Number(res.headers.get("content-length")) || 0;
  let blob: Blob;
  if (res.body && onBytes) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      onBytes(got, total);
    }
    blob = new Blob(chunks as BlobPart[], { type });
  } else blob = new Blob([await res.arrayBuffer()], { type });
  return URL.createObjectURL(blob);
}

/** Load (or reuse) ffmpeg. `onDownload` gets 0-1 while the core downloads. */
export function getFfmpeg(onDownload?: (f: number) => void): Promise<FFmpeg> {
  if (!instance)
    instance = (async () => {
      if (!urls)
        urls = (async () => ({
          coreURL: await blobUrl(`${CORE}/ffmpeg-core.js`, "text/javascript"),
          wasmURL: await blobUrl(`${CORE}/ffmpeg-core.wasm`, "application/wasm", (g, t) => onDownload?.(Math.min(0.99, g / (t || WASM_BYTES)))),
        }))().catch((e) => {
          urls = null;
          throw e;
        });
      const u = await urls;
      onDownload?.(1);
      const { FFmpeg } = await import("@ffmpeg/ffmpeg");
      const ff = new FFmpeg();
      await ff.load(u);
      return ff;
    })().catch((e) => {
      instance = null;
      throw e;
    });
  return instance;
}

/**
 * Encode numbered PNG frames to a video. `frames` are PNG blobs in play order (holds already expanded).
 * `kind` mp4 = H.264 yuv420p (plays everywhere), webm = VP9 (keeps transparency when `alpha`).
 */
export async function framesToVideo(
  frames: Blob[],
  fps: number,
  kind: "mp4" | "webm",
  opts: { alpha?: boolean; onDownload?: (f: number) => void; onProgress?: (f: number) => void } = {},
): Promise<Blob> {
  const ff = await getFfmpeg(opts.onDownload);
  const dir = `/kc${Date.now().toString(36)}`;
  await ff.createDir(dir);
  const names: string[] = [];
  try {
    for (let i = 0; i < frames.length; i++) {
      const n = `${dir}/f${String(i).padStart(5, "0")}.png`;
      await ff.writeFile(n, new Uint8Array(await frames[i].arrayBuffer()));
      names.push(n);
      opts.onProgress?.((0.3 * (i + 1)) / frames.length);
    }
    const out = `${dir}/out.${kind}`;
    const total = frames.length;
    const onLog = ({ message }: { message: string }) => {
      const m = /frame=\s*(\d+)/.exec(message);
      if (m) opts.onProgress?.(0.3 + 0.7 * Math.min(1, +m[1] / total));
    };
    ff.on("log", onLog);
    // Even dimensions for yuv420p; pad by one pixel if needed.
    const even = "pad=ceil(iw/2)*2:ceil(ih/2)*2";
    const args =
      kind === "mp4"
        ? ["-framerate", String(fps), "-i", `${dir}/f%05d.png`, "-vf", `${even},format=yuv420p`, "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart", out]
        : ["-framerate", String(fps), "-i", `${dir}/f%05d.png`, "-vf", even, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "30", "-deadline", "realtime", "-pix_fmt", opts.alpha ? "yuva420p" : "yuv420p", out];
    const code = await ff.exec(["-hide_banner", "-nostdin", "-y", ...args]);
    ff.off("log", onLog);
    if (code !== 0) throw new Error("ffmpeg");
    const data = (await ff.readFile(out)) as Uint8Array;
    await ff.deleteFile(out).catch(() => undefined);
    opts.onProgress?.(1);
    return new Blob([data as BlobPart], { type: kind === "mp4" ? "video/mp4" : "video/webm" });
  } finally {
    for (const n of names) await ff.deleteFile(n).catch(() => undefined);
    await ff.deleteDir(dir).catch(() => undefined);
  }
}
