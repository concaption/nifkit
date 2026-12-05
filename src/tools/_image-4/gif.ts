// GIF decode (frame compositing) and encode (single or animated) for the image-4 pack.
// No DOM: frames are plain RGBA buffers, so this is tested in Node. gifenc and gifuct-js load on demand.
import { mapToPalette, type Rgba } from "./codecs";

export type GifFrame = { data: Uint8ClampedArray; delay: number };
type GifEnc = typeof import("gifenc");
type GifUct = typeof import("gifuct-js");

const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Decode every frame of a GIF into full-size RGBA snapshots, applying each frame's disposal method
 * (1 keep, 2 clear to transparent, 3 restore previous), which is what viewers show.
 */
export async function decodeGif(buf: ArrayBuffer, onProgress?: (p: number) => void, lib?: GifUct): Promise<{ w: number; h: number; frames: GifFrame[] }> {
  const { parseGIF, decompressFrames } = lib ?? (await import("gifuct-js"));
  const gif = parseGIF(buf);
  const raw = decompressFrames(gif, true);
  const w = gif.lsd.width,
    h = gif.lsd.height;
  if (!w || !h || !raw.length) throw new Error("Empty GIF");
  const screen = new Uint8ClampedArray(w * h * 4);
  const frames: GifFrame[] = [];
  for (let i = 0; i < raw.length; i++) {
    const f = raw[i];
    const { width, height, top, left } = f.dims;
    const saved = f.disposalType === 3 ? screen.slice() : null;
    const p = f.patch;
    for (let y = 0; y < height; y++) {
      const sy = top + y;
      if (sy >= h) break;
      for (let x = 0; x < width; x++) {
        const sx = left + x;
        if (sx >= w) break;
        const s = (y * width + x) * 4;
        if (!p[s + 3]) continue;
        const d = (sy * w + sx) * 4;
        screen[d] = p[s];
        screen[d + 1] = p[s + 1];
        screen[d + 2] = p[s + 2];
        screen[d + 3] = 255;
      }
    }
    // Browsers play 0 or 10 ms delays at about 100 ms; keep that so the output plays the same.
    frames.push({ data: screen.slice(), delay: f.delay && f.delay > 10 ? f.delay : 100 });
    if (f.disposalType === 2) {
      for (let y = top; y < Math.min(h, top + height); y++) screen.fill(0, (y * w + left) * 4, (y * w + Math.min(w, left + width)) * 4);
    } else if (saved) screen.set(saved);
    if (i % 8 === 7) {
      onProgress?.((i + 1) / raw.length);
      await yieldNow();
    }
  }
  return { w, h, frames };
}

export type GifOptions = {
  /** Palette size, 2 to 256 (one slot goes to transparency when needed). */
  colors: number;
  dither: boolean;
  /** Keep alpha (pixels under 50% opacity become the transparent colour). */
  keepAlpha: boolean;
  /**
   * Animated only: reuse pixels from the previous frame when they did not change. -1 = off,
   * 0 = only identical pixels (lossless), higher = also pixels whose colour moved by at most this much (0-255).
   */
  reuse?: number;
  onProgress?: (p: number) => void;
};

const hasAlphaPx = (d: Uint8ClampedArray) => {
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) return true;
  return false;
};

/** Collect opaque pixels from the frames (evenly subsampled to about `cap` pixels) for palette building. */
function samplePixels(frames: Uint8ClampedArray[], cap = 400_000): Uint8Array {
  const total = frames.reduce((a, f) => a + f.length / 4, 0);
  const step = Math.max(1, Math.floor(total / cap));
  const out: number[] = [];
  for (const f of frames)
    for (let i = 0; i < f.length; i += 4 * step) if (f[i + 3] >= 128) out.push(f[i], f[i + 1], f[i + 2], 255);
  if (!out.length) out.push(0, 0, 0, 255);
  return new Uint8Array(out);
}

/** Encode one or more full-size RGBA frames as a GIF with one global palette. */
export async function encodeGif(frames: GifFrame[], w: number, h: number, o: GifOptions, lib?: GifEnc): Promise<Uint8Array> {
  const { GIFEncoder, quantize } = lib ?? (await import("gifenc"));
  const alpha = o.keepAlpha && frames.some((f) => hasAlphaPx(f.data));
  const animated = frames.length > 1;
  // Reusing unchanged pixels needs a transparent slot too; with real transparency it cannot be used,
  // because "transparent" would then mean both "clear" and "keep the previous pixel".
  const reuse = animated && !alpha && (o.reuse ?? -1) >= 0 ? (o.reuse as number) : -1;
  const needSlot = alpha || reuse >= 0;
  const maxColors = Math.max(2, Math.min(256, Math.round(o.colors)));
  const palette = quantize(samplePixels(frames.map((f) => f.data)), needSlot ? maxColors - 1 : maxColors, { format: "rgb565" }).map((p) => p.slice(0, 3));
  const tIdx = needSlot ? palette.length : -1;
  if (needSlot) palette.push([0, 0, 0]);
  const enc = GIFEncoder();
  let shown: Uint8Array | null = null;
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const img: Rgba = { w, h, data: f.data };
    // Without kept alpha, semi-transparent pixels were already flattened by the caller; treat any left as opaque.
    // The reserved slot is last, so mapping against the palette without it keeps every index valid.
    const idx = alpha ? mapToPalette(img, palette, o.dither, tIdx) : mapToPalette(img, needSlot ? palette.slice(0, -1) : palette, o.dither);
    let usedReuse = false;
    if (reuse >= 0 && shown) {
      const d = f.data;
      for (let p = 0; p < idx.length; p++) {
        const s = shown[p];
        if (idx[p] === s) {
          idx[p] = tIdx;
          usedReuse = true;
        } else if (reuse > 0) {
          const c = palette[s],
            q = p * 4;
          if (Math.abs(d[q] - c[0]) <= reuse && Math.abs(d[q + 1] - c[1]) <= reuse && Math.abs(d[q + 2] - c[2]) <= reuse) {
            idx[p] = tIdx;
            usedReuse = true;
          } else shown[p] = idx[p];
        } else shown[p] = idx[p];
      }
    } else if (reuse >= 0) shown = idx.slice();
    enc.writeFrame(idx, w, h, {
      palette: i === 0 ? palette : undefined,
      delay: animated ? f.delay : 0,
      repeat: animated ? 0 : -1,
      transparent: alpha || usedReuse,
      transparentIndex: Math.max(0, tIdx),
      // 1 = leave the frame on screen (needed for pixel reuse), 2 = clear it (needed for real transparency).
      dispose: alpha ? 2 : 1,
    });
    if (animated) {
      o.onProgress?.((i + 1) / frames.length);
      if (i % 4 === 3) await yieldNow();
    }
  }
  enc.finish();
  return enc.bytes();
}
