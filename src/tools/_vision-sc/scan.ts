// Document scanner maths, no DOM and no OpenCV: page-corner detection (Otsu threshold + largest bright region +
// extreme-point corners), perspective correction through a homography with bilinear sampling, and clean-up filters
// (grey, adaptive black-and-white, auto-contrast "enhance").

export type Img = { data: Uint8ClampedArray; width: number; height: number };
export type Pt = { x: number; y: number };
export type Quad = [Pt, Pt, Pt, Pt]; // top-left, top-right, bottom-right, bottom-left

export function gray(img: Img): Float32Array {
  const g = new Float32Array(img.width * img.height);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * img.data[j] + 0.587 * img.data[j + 1] + 0.114 * img.data[j + 2];
  return g;
}

/** Otsu's threshold on 0..255 values. */
export function otsu(g: Float32Array): number {
  const hist = new Float64Array(256);
  for (const v of g) hist[Math.max(0, Math.min(255, v | 0))]++;
  const total = g.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let th = 127;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) (best = between), (th = i);
  }
  return th;
}

function boxBlur(g: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(g.length);
  const out = new Float32Array(g.length);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += g[y * w + Math.max(0, Math.min(w - 1, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / (2 * r + 1);
      acc += g[y * w + Math.min(w - 1, x + r + 1)] - g[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / (2 * r + 1);
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Largest 4-connected region where mask[i] is true; returns its pixel indexes. */
function largest(mask: Uint8Array, w: number, h: number): Int32Array {
  const label = new Int32Array(mask.length);
  let bestStart = -1;
  let bestSize = 0;
  const stack = new Int32Array(mask.length);
  let id = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] || label[i]) continue;
    id++;
    let sp = 0;
    let size = 0;
    stack[sp++] = i;
    label[i] = id;
    while (sp) {
      const p = stack[--sp];
      size++;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0 && mask[p - 1] && !label[p - 1]) (label[p - 1] = id), (stack[sp++] = p - 1);
      if (x < w - 1 && mask[p + 1] && !label[p + 1]) (label[p + 1] = id), (stack[sp++] = p + 1);
      if (y > 0 && mask[p - w] && !label[p - w]) (label[p - w] = id), (stack[sp++] = p - w);
      if (y < h - 1 && mask[p + w] && !label[p + w]) (label[p + w] = id), (stack[sp++] = p + w);
    }
    if (size > bestSize) (bestSize = size), (bestStart = id);
  }
  const out = new Int32Array(bestSize);
  let k = 0;
  for (let i = 0; i < label.length; i++) if (label[i] === bestStart) out[k++] = i;
  return out;
}

/**
 * Find the page in an image (best on a downscaled copy, ~400 px). Returns null when no plausible page is found.
 * Corners are the region's extreme points along the two diagonals, which suits a page that is roughly upright.
 */
export function detect(img: Img): Quad | null {
  const { width: w, height: h } = img;
  const g = boxBlur(boxBlur(gray(img), w, h, 2), w, h, 2);
  const th = otsu(g);
  const mask = new Uint8Array(g.length);
  for (let i = 0; i < g.length; i++) mask[i] = g[i] > th ? 1 : 0;
  const region = largest(mask, w, h);
  const frac = region.length / (w * h);
  if (frac < 0.08 || frac > 0.97) return null;
  let tl = Infinity, br = -Infinity, tr = -Infinity, bl = Infinity;
  let TL: Pt = { x: 0, y: 0 }, BR: Pt = { x: 0, y: 0 }, TR: Pt = { x: 0, y: 0 }, BL: Pt = { x: 0, y: 0 };
  for (const p of region) {
    const x = p % w;
    const y = (p - x) / w;
    const s = x + y;
    const d = x - y;
    if (s < tl) (tl = s), (TL = { x, y });
    if (s > br) (br = s), (BR = { x, y });
    if (d > tr) (tr = d), (TR = { x, y });
    if (d < bl) (bl = d), (BL = { x, y });
  }
  const q: Quad = [TL, TR, BR, BL];
  return area(q) > w * h * 0.06 ? q : null;
}

export function area(q: Quad) {
  let a = 0;
  for (let i = 0; i < 4; i++) a += q[i].x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * q[i].y;
  return Math.abs(a) / 2;
}

/** Homography mapping the unit square corners (0,0),(1,0),(1,1),(0,1) to the quad. */
export function squareToQuad(q: Quad): number[] {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dx3 = p0.x - p1.x + p2.x - p3.x;
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, dy3 = p0.y - p1.y + p2.y - p3.y;
  let a13 = 0, a23 = 0;
  if (dx3 !== 0 || dy3 !== 0) {
    const den = dx1 * dy2 - dx2 * dy1;
    a13 = (dx3 * dy2 - dx2 * dy3) / den;
    a23 = (dx1 * dy3 - dx3 * dy1) / den;
  }
  return [p1.x - p0.x + a13 * p1.x, p3.x - p0.x + a23 * p3.x, p0.x, p1.y - p0.y + a13 * p1.y, p3.y - p0.y + a23 * p3.y, p0.y, a13, a23, 1];
}

export function apply(H: number[], u: number, v: number): Pt {
  const z = H[6] * u + H[7] * v + H[8];
  return { x: (H[0] * u + H[1] * v + H[2]) / z, y: (H[3] * u + H[4] * v + H[5]) / z };
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Output size for a quad: the longer of each pair of opposite edges. */
export function outSize(q: Quad, max = 2600) {
  let w = Math.max(dist(q[0], q[1]), dist(q[3], q[2]));
  let h = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const s = Math.min(1, max / Math.max(w, h));
  w = Math.max(1, Math.round(w * s));
  h = Math.max(1, Math.round(h * s));
  return { w, h };
}

/** Perspective-correct the quad of `src` into a w x h image (bilinear). */
export function warp(src: Img, q: Quad, w: number, h: number): Img {
  const H = squareToQuad(q);
  const out = new Uint8ClampedArray(w * h * 4);
  const sw = src.width;
  const sh = src.height;
  const d = src.data;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const z = H[6] * u + H[7] * v + H[8];
      let sx = (H[0] * u + H[1] * v + H[2]) / z - 0.5;
      let sy = (H[3] * u + H[4] * v + H[5]) / z - 0.5;
      sx = sx < 0 ? 0 : sx > sw - 1 ? sw - 1 : sx;
      sy = sy < 0 ? 0 : sy > sh - 1 ? sh - 1 : sy;
      const x0 = sx | 0;
      const y0 = sy | 0;
      const x1 = Math.min(sw - 1, x0 + 1);
      const y1 = Math.min(sh - 1, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4, i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
      const o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = d[i00 + c] + (d[i10 + c] - d[i00 + c]) * fx;
        const bot = d[i01 + c] + (d[i11 + c] - d[i01 + c]) * fx;
        out[o + c] = top + (bot - top) * fy;
      }
      out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

export type Filter = "original" | "enhance" | "gray" | "bw";

/** Clean-up filters, in place. `strength` 0..100 tunes contrast (enhance) or the threshold offset (bw). */
export function filter(img: Img, f: Filter, strength = 50) {
  const d = img.data;
  if (f === "original") return img;
  if (f === "gray" || f === "enhance") {
    // Auto levels: stretch the 1st..99th luminance percentile to full range, normalising the paper to white.
    const g = gray(img);
    const hist = new Uint32Array(256);
    for (const v of g) hist[v | 0]++;
    const pct = (p: number) => {
      let acc = 0;
      for (let i = 0; i < 256; i++) if ((acc += hist[i]) >= g.length * p) return i;
      return 255;
    };
    const lo = pct(0.01);
    const hi = Math.max(lo + 1, pct(0.97 - strength * 0.001));
    const k = 255 / (hi - lo);
    for (let i = 0, j = 0; j < d.length; i++, j += 4) {
      if (f === "gray") {
        const v = (g[i] - lo) * k;
        d[j] = d[j + 1] = d[j + 2] = v;
      } else for (let c = 0; c < 3; c++) d[j + c] = (d[j + c] - lo) * k;
    }
    return img;
  }
  // Adaptive threshold: a pixel is ink when darker than its neighbourhood mean by more than an offset.
  const { width: w, height: h } = img;
  const g = gray(img);
  const integ = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      integ[(y + 1) * (w + 1) + x + 1] = integ[y * (w + 1) + x + 1] + row;
    }
  }
  const r = Math.max(4, Math.round(Math.max(w, h) / 40));
  const off = 0.04 + (strength / 100) * 0.16;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const sum = integ[y1 * (w + 1) + x1] - integ[y0 * (w + 1) + x1] - integ[y1 * (w + 1) + x0] + integ[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const v = g[y * w + x] < mean * (1 - off) ? 0 : 255;
      const j = (y * w + x) * 4;
      d[j] = d[j + 1] = d[j + 2] = v;
    }
  }
  return img;
}

/** Rotate an image by a multiple of 90 degrees clockwise. */
export function rotate(img: Img, quarter: number): Img {
  const q = ((quarter % 4) + 4) % 4;
  if (!q) return img;
  const { width: w, height: h, data } = img;
  const W = q % 2 ? h : w;
  const H = q % 2 ? w : h;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [nx, ny] = q === 1 ? [h - 1 - y, x] : q === 2 ? [w - 1 - x, h - 1 - y] : [y, w - 1 - x];
      const s = (y * w + x) * 4;
      const t = (ny * W + nx) * 4;
      out[t] = data[s];
      out[t + 1] = data[s + 1];
      out[t + 2] = data[s + 2];
      out[t + 3] = data[s + 3];
    }
  return { data: out, width: W, height: H };
}
