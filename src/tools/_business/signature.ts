// Signature extraction on canvas pixels: lighting correction, Otsu threshold, soft edges, speck removal, crop.

export type SigOpts = { threshold: number; soft: number; flatten: boolean; specks: number; color: "ink" | string; crop: boolean; pad: number };

/** Luminance 0..255 for each pixel. */
export function gray(d: Uint8ClampedArray): Float32Array {
  const g = new Float32Array(d.length / 4);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return g;
}

/** Divide by a heavily blurred copy so shadows and uneven paper become white. */
export function flatten(g: Float32Array, w: number, h: number): Float32Array {
  const r = Math.max(8, Math.round(Math.min(w, h) / 12));
  // Integral image box blur.
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Float32Array(g.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r),
      y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r),
        x1 = Math.min(w, x + r + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      const bg = sum / ((x1 - x0) * (y1 - y0));
      // Paper is brighter than ink, so the local mean sits a little under the paper level: lift it.
      out[y * w + x] = Math.min(255, (g[y * w + x] / Math.max(1, bg * 1.08)) * 255);
    }
  }
  return out;
}

/** Otsu's threshold on a 0..255 image. */
export function otsu(g: Float32Array): number {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < g.length; i++) hist[Math.min(255, Math.max(0, Math.round(g[i])))]++;
  const total = g.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0,
    wB = 0,
    best = 0,
    thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB,
      mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) {
      best = v;
      thr = t;
    }
  }
  return thr;
}

/** Remove connected ink blobs smaller than `min` pixels (4-connected). Mutates alpha. */
function despeck(alpha: Uint8ClampedArray, w: number, h: number, min: number) {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const blob: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || alpha[s] < 64) continue;
    stack.push(s);
    seen[s] = 1;
    blob.length = 0;
    while (stack.length) {
      const p = stack.pop()!;
      blob.push(p);
      const x = p % w,
        y = (p - x) / w;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && !seen[q] && alpha[q] >= 64) {
        seen[q] = 1;
        stack.push(q);
      }
    }
    if (blob.length < min) for (const p of blob) alpha[p] = 0;
  }
}

function hexRgb(h: string): [number, number, number] {
  const n = parseInt(h.replace("#", ""), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Returns a new ImageData (cropped if asked) with transparent paper. */
export function extract(src: ImageData, g: Float32Array, o: SigOpts): ImageData | null {
  const { width: w, height: h, data } = src;
  const alpha = new Uint8ClampedArray(w * h);
  const soft = Math.max(1, o.soft);
  for (let i = 0; i < alpha.length; i++) {
    // Fully opaque well below the threshold, fading to clear across `soft` levels above it.
    const a = (o.threshold + soft / 2 - g[i]) / soft;
    alpha[i] = a <= 0 ? 0 : a >= 1 ? 255 : Math.round(a * 255);
  }
  if (o.specks > 0) despeck(alpha, w, h, o.specks);
  let x0 = 0,
    y0 = 0,
    x1 = w - 1,
    y1 = h - 1;
  if (o.crop) {
    x0 = w;
    y0 = h;
    x1 = -1;
    y1 = -1;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (alpha[y * w + x] > 24) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (x1 < 0) return null;
    x0 = Math.max(0, x0 - o.pad);
    y0 = Math.max(0, y0 - o.pad);
    x1 = Math.min(w - 1, x1 + o.pad);
    y1 = Math.min(h - 1, y1 + o.pad);
  }
  const ow = x1 - x0 + 1,
    oh = y1 - y0 + 1;
  const out = new ImageData(ow, oh);
  const solid = o.color === "ink" ? null : hexRgb(o.color);
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const si = (y + y0) * w + (x + x0),
        di = (y * ow + x) * 4;
      const a = alpha[si];
      if (!a) continue;
      if (solid) {
        out.data[di] = solid[0];
        out.data[di + 1] = solid[1];
        out.data[di + 2] = solid[2];
      } else {
        // Keep the pen color but deepen it a little, since the paper tint is gone.
        out.data[di] = data[si * 4] * 0.85;
        out.data[di + 1] = data[si * 4 + 1] * 0.85;
        out.data[di + 2] = data[si * 4 + 2] * 0.85;
      }
      out.data[di + 3] = a;
    }
  return out;
}
