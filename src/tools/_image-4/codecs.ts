// Pure byte-level codecs for the image-4 pack: BMP encoder, ICO reader/writer, palette dithering and
// edge trimming. No DOM, so these run (and are tested) in Node too.

export type Rgba = { w: number; h: number; data: Uint8ClampedArray };

/* ------------------------------------------------------------------ BMP */

/**
 * Encode RGBA pixels as a Windows BMP.
 * 24-bit: classic BITMAPINFOHEADER (40 bytes), BGR rows padded to 4 bytes, bottom-up. Alpha is dropped,
 * so flatten first if the image has transparency.
 * 32-bit: BITMAPV4HEADER (108 bytes) with BI_BITFIELDS and an alpha mask, so viewers that read alpha keep it.
 */
export function encodeBmp(img: Rgba, bits: 24 | 32 = 24): Uint8Array {
  const { w, h, data } = img;
  const headerSize = bits === 32 ? 108 : 40;
  const offset = 14 + headerSize;
  const row = bits === 32 ? w * 4 : Math.ceil((w * 3) / 4) * 4;
  const imageSize = row * h;
  const size = offset + imageSize;
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  out[0] = 0x42; // "B"
  out[1] = 0x4d; // "M"
  v.setUint32(2, size, true);
  v.setUint32(10, offset, true);
  v.setUint32(14, headerSize, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true); // positive = bottom-up rows
  v.setUint16(26, 1, true); // planes
  v.setUint16(28, bits, true);
  v.setUint32(30, bits === 32 ? 3 : 0, true); // BI_BITFIELDS or BI_RGB
  v.setUint32(34, imageSize, true);
  v.setInt32(38, 2835, true); // 72 dpi in pixels per metre
  v.setInt32(42, 2835, true);
  if (bits === 32) {
    v.setUint32(54, 0x00ff0000, true); // red mask
    v.setUint32(58, 0x0000ff00, true); // green mask
    v.setUint32(62, 0x000000ff, true); // blue mask
    v.setUint32(66, 0xff000000, true); // alpha mask
    v.setUint32(70, 0x73524742, true); // "sRGB" colour space
  }
  for (let y = 0; y < h; y++) {
    let o = offset + (h - 1 - y) * row;
    let i = y * w * 4;
    for (let x = 0; x < w; x++, i += 4) {
      out[o++] = data[i + 2];
      out[o++] = data[i + 1];
      out[o++] = data[i];
      if (bits === 32) out[o++] = data[i + 3];
    }
  }
  return out;
}

/**
 * Decode an uncompressed DIB (a BMP without its 14-byte file header), as found inside ICO files.
 * Handles 1, 4, 8, 24 and 32 bpp, the palette, and the 1-bit AND (transparency) mask that ICOs append.
 * `icon` = true halves the stored height (ICO stores XOR + AND mask height).
 */
export function decodeDib(bytes: Uint8Array, icon = true): Rgba {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const hdr = v.getUint32(0, true);
  const w = v.getInt32(4, true);
  const rawH = v.getInt32(8, true);
  const bpp = v.getUint16(14, true);
  const compression = v.getUint32(16, true);
  let colors = v.getUint32(32, true);
  if (compression !== 0 && compression !== 3) throw new Error("Compressed icon bitmaps are not supported");
  const topDown = rawH < 0;
  const h = Math.abs(rawH) / (icon ? 2 : 1);
  if (!w || !h || w > 4096 || h > 4096) throw new Error("Bad icon size");
  if (bpp <= 8 && !colors) colors = 1 << bpp;
  const palOff = hdr + (compression === 3 && hdr === 40 ? 12 : 0);
  const pal: number[][] = [];
  for (let i = 0; i < (bpp <= 8 ? colors : 0); i++) {
    const p = palOff + i * 4;
    pal.push([bytes[p + 2], bytes[p + 1], bytes[p]]);
  }
  const pix = palOff + pal.length * 4;
  const stride = Math.ceil((w * bpp) / 32) * 4;
  const maskStride = Math.ceil(w / 32) * 4;
  const maskOff = pix + stride * h;
  const hasMask = icon && maskOff + maskStride * h <= bytes.length;
  const data = new Uint8ClampedArray(w * h * 4);
  let anyAlpha = false;
  for (let y = 0; y < h; y++) {
    const sy = topDown ? y : h - 1 - y;
    const r = pix + sy * stride;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      let rgb: number[];
      let a = 255;
      if (bpp === 32) {
        rgb = [bytes[r + x * 4 + 2], bytes[r + x * 4 + 1], bytes[r + x * 4]];
        a = bytes[r + x * 4 + 3];
        if (a) anyAlpha = true;
      } else if (bpp === 24) {
        rgb = [bytes[r + x * 3 + 2], bytes[r + x * 3 + 1], bytes[r + x * 3]];
      } else if (bpp === 16) {
        const n = bytes[r + x * 2] | (bytes[r + x * 2 + 1] << 8);
        rgb = [((n >> 10) & 31) * 8.226, ((n >> 5) & 31) * 8.226, (n & 31) * 8.226].map(Math.round);
      } else {
        const bit = x * bpp;
        const byte = bytes[r + (bit >> 3)];
        const idx = (byte >> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
        rgb = pal[idx] ?? [0, 0, 0];
      }
      data[o] = rgb[0];
      data[o + 1] = rgb[1];
      data[o + 2] = rgb[2];
      data[o + 3] = a;
    }
  }
  // 32-bit icons carry alpha in the pixels; an all-zero alpha channel means "use the AND mask instead".
  const useMask = hasMask && !(bpp === 32 && anyAlpha);
  for (let y = 0; y < h; y++) {
    const sy = topDown ? y : h - 1 - y;
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4 + 3;
      if (useMask) {
        const m = bytes[maskOff + sy * maskStride + (x >> 3)];
        data[o] = (m >> (7 - (x & 7))) & 1 ? 0 : 255;
      } else if (bpp !== 32 || !anyAlpha) data[o] = 255;
    }
  }
  return { w, h, data };
}

/* ------------------------------------------------------------------ ICO */

export type IcoEntry = { w: number; h: number; bpp: number; kind: "png" | "bmp"; bytes: Uint8Array };

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47];

export function isIco(b: Uint8Array) {
  return b.length > 6 && b[0] === 0 && b[1] === 0 && (b[2] === 1 || b[2] === 2) && b[3] === 0 && b[4] + b[5] > 0;
}

/** List the images inside an .ico (or .cur) file, largest first. */
export function parseIco(buf: ArrayBuffer | Uint8Array): IcoEntry[] {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  if (!isIco(b)) throw new Error("Not an ICO file");
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = v.getUint16(4, true);
  const out: IcoEntry[] = [];
  for (let i = 0; i < n; i++) {
    const e = 6 + i * 16;
    if (e + 16 > b.length) break;
    const size = v.getUint32(e + 8, true);
    const off = v.getUint32(e + 12, true);
    if (off + size > b.length || size < 8) continue;
    const bytes = b.subarray(off, off + size);
    const png = PNG_SIG.every((s, k) => bytes[k] === s);
    let w = b[e] || 256,
      h = b[e + 1] || 256,
      bpp = v.getUint16(e + 6, true);
    if (png) {
      const pv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      w = pv.getUint32(16);
      h = pv.getUint32(20);
      bpp = bpp || bytes[24] * ([0, 0, 3, 1, 2, 0, 4][bytes[25]] || 1);
    } else {
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      w = Math.abs(dv.getInt32(4, true)) || w;
      h = Math.abs(dv.getInt32(8, true)) / 2 || h;
      bpp = dv.getUint16(14, true) || bpp;
    }
    out.push({ w, h, bpp, kind: png ? "png" : "bmp", bytes });
  }
  return out.sort((a, z) => z.w * z.h - a.w * a.h || z.bpp - a.bpp);
}

/** Write an .ico from PNG payloads or 32-bit DIB payloads (see dibIconPayload). */
export function encodeIco(entries: { w: number; h: number; data: Uint8Array }[]): Uint8Array {
  const total = 6 + entries.length * 16 + entries.reduce((a, e) => a + e.data.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(2, 1, true);
  v.setUint16(4, entries.length, true);
  let off = 6 + entries.length * 16;
  entries.forEach((e, i) => {
    const d = 6 + i * 16;
    out[d] = e.w >= 256 ? 0 : e.w;
    out[d + 1] = e.h >= 256 ? 0 : e.h;
    v.setUint16(d + 4, 1, true);
    v.setUint16(d + 6, 32, true);
    v.setUint32(d + 8, e.data.length, true);
    v.setUint32(d + 12, off, true);
    out.set(e.data, off);
    off += e.data.length;
  });
  return out;
}

/** Wrap RGBA as a 32-bit BMP icon entry payload (DIB with doubled height and an AND mask). */
export function dibIconPayload(img: Rgba): Uint8Array {
  const { w, h, data } = img;
  const maskStride = Math.ceil(w / 32) * 4;
  const out = new Uint8Array(40 + w * h * 4 + maskStride * h);
  const v = new DataView(out.buffer);
  v.setUint32(0, 40, true);
  v.setInt32(4, w, true);
  v.setInt32(8, h * 2, true);
  v.setUint16(12, 1, true);
  v.setUint16(14, 32, true);
  v.setUint32(20, w * h * 4, true);
  for (let y = 0; y < h; y++) {
    const o = 40 + (h - 1 - y) * w * 4;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out[o + x * 4] = data[i + 2];
      out[o + x * 4 + 1] = data[i + 1];
      out[o + x * 4 + 2] = data[i];
      out[o + x * 4 + 3] = data[i + 3];
      if (data[i + 3] < 128) out[40 + w * h * 4 + (h - 1 - y) * maskStride + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ Palette mapping */

/**
 * Map RGBA pixels to palette indices, optionally with Floyd-Steinberg error diffusion.
 * Pixels with alpha below 128 get `transparentIndex` when it is set (>= 0).
 */
export function mapToPalette(img: Rgba, palette: number[][], dither: boolean, transparentIndex = -1): Uint8Array {
  const { w, h, data } = img;
  const n = w * h;
  const out = new Uint8Array(n);
  const solid = transparentIndex >= 0 ? palette.filter((_, i) => i !== transparentIndex) : palette;
  const ids = palette.map((_, i) => i).filter((i) => i !== transparentIndex);
  const cache = new Map<number, number>();
  const nearest = (r: number, g: number, b: number) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let best = 0,
      bd = Infinity;
    for (let k = 0; k < solid.length; k++) {
      const p = solid[k];
      const dr = r - p[0],
        dg = g - p[1],
        db = b - p[2];
      const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (d < bd) {
        bd = d;
        best = k;
        if (!d) break;
      }
    }
    cache.set(key, ids[best]);
    return ids[best];
  };
  if (!dither) {
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      out[i] = transparentIndex >= 0 && data[o + 3] < 128 ? transparentIndex : nearest(data[o], data[o + 1], data[o + 2]);
    }
    return out;
  }
  // Error buffers for this row and the next (3 channels each, one pixel of slack at both ends).
  let cur = new Float32Array((w + 2) * 3);
  let next = new Float32Array((w + 2) * 3);
  for (let y = 0; y < h; y++) {
    next.fill(0);
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        o = i * 4,
        e = (x + 1) * 3;
      if (transparentIndex >= 0 && data[o + 3] < 128) {
        out[i] = transparentIndex;
        continue;
      }
      const r = clamp(data[o] + cur[e]),
        g = clamp(data[o + 1] + cur[e + 1]),
        b = clamp(data[o + 2] + cur[e + 2]);
      const k = nearest(r, g, b);
      out[i] = k;
      const p = palette[k];
      const er = r - p[0],
        eg = g - p[1],
        eb = b - p[2];
      cur[e + 3] += (er * 7) / 16;
      cur[e + 4] += (eg * 7) / 16;
      cur[e + 5] += (eb * 7) / 16;
      next[e - 3] += (er * 3) / 16;
      next[e - 2] += (eg * 3) / 16;
      next[e - 1] += (eb * 3) / 16;
      next[e] += (er * 5) / 16;
      next[e + 1] += (eg * 5) / 16;
      next[e + 2] += (eb * 5) / 16;
      next[e + 3] += er / 16;
      next[e + 4] += eg / 16;
      next[e + 5] += eb / 16;
    }
    [cur, next] = [next, cur];
  }
  return out;
}

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/* ------------------------------------------------------------------ Trim */

export type Box = { x: number; y: number; w: number; h: number };

/**
 * Find the content box inside a uniform border. A pixel counts as border when it is within `tol`
 * (0-255, max channel difference) of `bg`; fully transparent pixels always count as border when
 * `bg` is transparent (bg[3] === 0). Returns null when the whole image is border.
 */
export function contentBox(img: Rgba, bg: [number, number, number, number], tol: number): Box | null {
  const { w, h, data } = img;
  const clear = bg[3] < 128;
  const isBg = (i: number) => {
    const a = data[i + 3];
    if (clear) return a <= tol;
    if (a < 128) return false;
    return Math.abs(data[i] - bg[0]) <= tol && Math.abs(data[i + 1] - bg[1]) <= tol && Math.abs(data[i + 2] - bg[2]) <= tol;
  };
  let top = -1,
    bottom = -1,
    left = w,
    right = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isBg((y * w + x) * 4)) {
        if (top < 0) top = y;
        bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  if (top < 0) return null;
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

/** The most common colour among the four corners (ties go to the top-left). */
export function cornerColor(img: Rgba): [number, number, number, number] {
  const { w, h, data } = img;
  const px = [0, w - 1, (h - 1) * w, h * w - 1].map((i) => Array.from(data.subarray(i * 4, i * 4 + 4)) as [number, number, number, number]);
  const key = (p: number[]) => (p[3] < 128 ? "t" : p.slice(0, 3).join(","));
  let best = px[0],
    bc = 0;
  for (const p of px) {
    const n = px.filter((q) => key(q) === key(p)).length;
    if (n > bc) {
      bc = n;
      best = p;
    }
  }
  return best[3] < 128 ? [0, 0, 0, 0] : best;
}
