// Importing files into the media bin: kind, duration, size, thumbnails and audio peaks. Nothing leaves the browser.
import { uid, type MediaKind, type MediaMeta } from "./model";

export type Runtime = {
  file: File;
  url: string;
  /** Images: decoded element for drawing. */
  img?: HTMLImageElement;
  /** Evenly spaced frames: [time, dataURL]. */
  thumbs: [number, string][];
  /** Audio peaks, PEAKS_PER_SEC values per second (0..1). */
  peaks?: Float32Array;
};

export const PEAKS_PER_SEC = 40;

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|ogv|avi|3gp|ts|mts|flv|wmv)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|flac|weba|aif|aiff|caf|amr|wma)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;

export const MEDIA_ACCEPT = "video/*,audio/*,image/*,.mp4,.mov,.m4v,.webm,.mkv,.mp3,.wav,.m4a,.ogg,.flac,.png,.jpg,.jpeg,.webp,.gif,.json";

export function kindOf(f: File): MediaKind | null {
  if (f.type.startsWith("video/")) return "video";
  if (f.type.startsWith("audio/")) return "audio";
  if (f.type.startsWith("image/")) return "image";
  if (VIDEO_EXT.test(f.name)) return "video";
  if (AUDIO_EXT.test(f.name)) return "audio";
  if (IMAGE_EXT.test(f.name)) return "image";
  return null;
}

export const isProjectFile = (f: File) => /\.json$/i.test(f.name) || f.type === "application/json";

function loadMedia(el: HTMLMediaElement, url: string): Promise<number> {
  return new Promise((res, rej) => {
    const to = setTimeout(() => rej(new Error("timeout")), 20000);
    el.preload = "metadata";
    el.muted = true;
    el.onloadedmetadata = () => {
      const fin = () => {
        clearTimeout(to);
        res(el.duration);
      };
      // WebM from MediaRecorder reports Infinity until you seek to the end.
      if (!isFinite(el.duration)) {
        el.currentTime = 1e9;
        el.ontimeupdate = () => {
          el.ontimeupdate = null;
          el.currentTime = 0;
          fin();
        };
      } else fin();
    };
    el.onerror = () => {
      clearTimeout(to);
      rej(new Error("decode"));
    };
    el.src = url;
  });
}

/** Read a file's metadata. Throws when the browser cannot play it. */
export async function importFile(f: File, id = uid("m")): Promise<{ meta: MediaMeta; rt: Runtime }> {
  const kind = kindOf(f);
  if (!kind) throw new Error("type");
  const url = URL.createObjectURL(f);
  try {
    if (kind === "image") {
      const img = new Image();
      img.decoding = "async";
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = () => rej(new Error("decode"));
        img.src = url;
      });
      const w = img.naturalWidth || 512;
      const h = img.naturalHeight || 512;
      return { meta: { id, name: f.name, kind, size: f.size, duration: 0, width: w, height: h }, rt: { file: f, url, img, thumbs: [[0, url]] } };
    }
    const el = document.createElement(kind === "video" ? "video" : "audio");
    const duration = await loadMedia(el, url);
    const v = el as HTMLVideoElement;
    const width = kind === "video" ? v.videoWidth : 0;
    const height = kind === "video" ? v.videoHeight : 0;
    el.removeAttribute("src");
    el.load();
    // A "video" with no picture is treated as audio (some .webm/.mp4 files are audio only).
    const k: MediaKind = kind === "video" && !width ? "audio" : kind;
    return { meta: { id, name: f.name, kind: k, size: f.size, duration: isFinite(duration) ? duration : 0, width, height }, rt: { file: f, url, thumbs: [] } };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

const idle = () => new Promise<void>((r) => setTimeout(r, 0));

/** Frames for the bin and the timeline strip: about one every 2 s, 4 to 24 of them, 160 px wide JPEGs. */
export async function makeThumbs(url: string, duration: number, onEach?: (list: [number, string][]) => void): Promise<[number, string][]> {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  await new Promise<void>((res, rej) => {
    v.onloadeddata = () => res();
    v.onerror = () => rej(new Error("decode"));
    v.src = url;
  });
  const n = Math.max(4, Math.min(24, Math.ceil(duration / 2)));
  const w = 160;
  const h = Math.max(1, Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16)));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  const out: [number, string][] = [];
  for (let i = 0; i < n; i++) {
    const t = Math.min(duration - 0.05, ((i + 0.5) / n) * duration);
    await new Promise<void>((res) => {
      const done = () => {
        v.removeEventListener("seeked", done);
        res();
      };
      v.addEventListener("seeked", done);
      setTimeout(done, 1500);
      v.currentTime = Math.max(0, t);
    });
    try {
      g.drawImage(v, 0, 0, w, h);
      out.push([t, cv.toDataURL("image/jpeg", 0.6)]);
      onEach?.([...out]);
    } catch {
      /* skip */
    }
    await idle();
  }
  v.removeAttribute("src");
  v.load();
  return out;
}

/** Peaks for an audio file, decoded with Web Audio (skipped for files over 150 MB). */
export async function makePeaks(file: File): Promise<Float32Array | undefined> {
  if (file.size > 150e6) return undefined;
  const { decodeAudio } = await import("../_media/audio");
  const pcm = await decodeAudio(file);
  const ch = pcm.ch[0];
  const per = Math.max(1, Math.floor(pcm.rate / PEAKS_PER_SEC));
  const n = Math.ceil(ch.length / per);
  const out = new Float32Array(n);
  let max = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    const a = i * per;
    const b = Math.min(ch.length, a + per);
    for (let k = a; k < b; k += 4) {
      let v = Math.abs(ch[k]);
      if (pcm.ch[1]) v = Math.max(v, Math.abs(pcm.ch[1][k]));
      if (v > m) m = v;
    }
    out[i] = m;
    if (m > max) max = m;
    if (i % 4000 === 0) await idle();
  }
  if (max > 0) for (let i = 0; i < n; i++) out[i] /= max;
  return out;
}

/** Nearest thumbnail to a source time. */
export function thumbAt(thumbs: [number, string][], t: number) {
  let best: string | undefined;
  let bd = Infinity;
  for (const [x, u] of thumbs) {
    const d = Math.abs(x - t);
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}
