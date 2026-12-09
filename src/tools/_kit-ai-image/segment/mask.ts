// Mask maths for the segment-anything tool, kept free of DOM and model code so it can be unit tested
// (scripts/test/segment-mask.test.mjs). Masks are row-major bytes, 1 = selected.

/**
 * Turn one low-resolution logit map from the SAM mask decoder into a binary mask at the working resolution.
 * The decoder's map covers the model's square input frame; only the top-left `vw` x `vh` fraction of it is image
 * (SAM pads the resized photo to a square; SAM 2 stretches it, so its fractions are 1). Logits are sampled
 * bilinearly, which gives smooth edges instead of 4 px stairs, and thresholded at 0.
 */
export function upsampleLogits(logits: ArrayLike<number>, offset: number, lw: number, lh: number, vw: number, vh: number, outW: number, outH: number): Uint8Array {
  const out = new Uint8Array(outW * outH);
  const sx = (vw * lw) / outW;
  const sy = (vh * lh) / outH;
  // Never interpolate into the padding past the last row/column that is image.
  const mx = Math.max(0, Math.min(lw, vw * lw) - 1);
  const my = Math.max(0, Math.min(lh, vh * lh) - 1);
  const xi0 = new Int32Array(outW);
  const xi1 = new Int32Array(outW);
  const xf = new Float32Array(outW);
  for (let x = 0; x < outW; x++) {
    const fx = Math.min(mx, Math.max(0, (x + 0.5) * sx - 0.5));
    xi0[x] = Math.floor(fx);
    xi1[x] = Math.min(lw - 1, xi0[x] + 1);
    xf[x] = fx - xi0[x];
  }
  for (let y = 0; y < outH; y++) {
    const fy = Math.min(my, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(lh - 1, y0 + 1);
    const wy = fy - y0;
    const r0 = offset + y0 * lw;
    const r1 = offset + y1 * lw;
    const o = y * outW;
    for (let x = 0; x < outW; x++) {
      const a = logits[r0 + xi0[x]] + (logits[r0 + xi1[x]] - logits[r0 + xi0[x]]) * xf[x];
      const b = logits[r1 + xi0[x]] + (logits[r1 + xi1[x]] - logits[r1 + xi0[x]]) * xf[x];
      out[o + x] = a + (b - a) * wy > 0 ? 1 : 0;
    }
  }
  return out;
}

const INF = 1e20;
/** Felzenszwalb-Huttenlocher 1D squared distance transform of f (length n) into d, using scratch v and z. */
function edt1d(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** Exact squared Euclidean distance from every pixel to the nearest pixel where `target(i)` is true. */
function sqDist(w: number, h: number, target: (i: number) => boolean): Float64Array {
  const g = new Float64Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = target(i) ? 0 : INF;
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x];
    edt1d(f, h, d, v, z);
    for (let y = 0; y < h; y++) g[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) f[x] = g[o + x];
    edt1d(f, w, d, v, z);
    for (let x = 0; x < w; x++) g[o + x] = d[x];
  }
  return g;
}

/**
 * Signed distance to the mask edge in pixels: positive inside, negative outside, about +-0.5 on the two sides of
 * the boundary. An empty mask is "far outside" everywhere, a full one "far inside".
 */
export function signedDistance(mask: Uint8Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h);
  let any = 0;
  for (let i = 0; i < mask.length; i++) any += mask[i];
  if (!any || any === mask.length) {
    out.fill(any ? 1e6 : -1e6);
    return out;
  }
  const toOut = sqDist(w, h, (i) => !mask[i]);
  const toIn = sqDist(w, h, (i) => !!mask[i]);
  for (let i = 0; i < out.length; i++) out[i] = mask[i] ? Math.sqrt(toOut[i]) - 0.5 : 0.5 - Math.sqrt(toIn[i]);
  return out;
}

/**
 * Alpha (0-255) from a signed distance: grow (expand > 0) or shrink the edge by `expand` px and soften it over
 * `feather` px. Feather 0 still keeps a one-pixel anti-aliased edge.
 */
export function alphaFromDistance(sd: Float32Array, expand: number, feather: number, invert = false): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sd.length);
  const width = Math.max(1, feather);
  for (let i = 0; i < sd.length; i++) {
    let a = (sd[i] + expand) / width + 0.5;
    a = a < 0 ? 0 : a > 1 ? 1 : a;
    out[i] = Math.round((invert ? 1 - a : a) * 255);
  }
  return out;
}

/** Union of several masks (all w x h). */
export function union(masks: Uint8Array[], n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (const m of masks) for (let i = 0; i < n; i++) out[i] |= m[i];
  return out;
}

/** Keep only the part of the mask inside the box [x0, y0, x1, y1] (pixels, inclusive-exclusive). */
export function clipToBox(mask: Uint8Array, w: number, h: number, box: [number, number, number, number]): Uint8Array {
  const out = new Uint8Array(mask.length);
  const x0 = Math.max(0, Math.floor(Math.min(box[0], box[2])));
  const x1 = Math.min(w, Math.ceil(Math.max(box[0], box[2])));
  const y0 = Math.max(0, Math.floor(Math.min(box[1], box[3])));
  const y1 = Math.min(h, Math.ceil(Math.max(box[1], box[3])));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) out[y * w + x] = mask[y * w + x];
  return out;
}

/** Bounding box of the non-zero pixels of an alpha or mask array, or null when empty. */
export function bounds(a: ArrayLike<number>, w: number, h: number, min = 1): { x: number; y: number; w: number; h: number } | null {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++)
      if (a[o + x] >= min) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Pixel count of a mask. */
export function area(mask: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i];
  return n;
}

/** Index of the best of `n` candidate masks by predicted quality. */
export function best(scores: ArrayLike<number>, n: number): number {
  let b = 0;
  for (let i = 1; i < n; i++) if (scores[i] > scores[b]) b = i;
  return b;
}
