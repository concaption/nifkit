// Passport / ID photo geometry, rendering, background cleanup and print sheets.
import { makeCanvas } from "./img";

export type Preset = {
  id: string;
  w: number; // mm
  h: number; // mm
  headMin: number; // crown to chin, mm
  headMax: number;
  top: number; // top edge to crown, mm (typical)
};

// Sizes from each issuer's published photo rules (head = crown to chin). Always check the current rules.
export const PRESETS: Preset[] = [
  { id: "us", w: 51, h: 51, headMin: 25, headMax: 35, top: 5 },
  { id: "uk", w: 35, h: 45, headMin: 29, headMax: 34, top: 4 },
  { id: "eu", w: 35, h: 45, headMin: 32, headMax: 36, top: 4 },
  { id: "in", w: 35, h: 45, headMin: 25, headMax: 35, top: 5 },
  { id: "inVisa", w: 51, h: 51, headMin: 25, headMax: 35, top: 5 },
  { id: "cn", w: 33, h: 48, headMin: 28, headMax: 33, top: 4 },
  { id: "ca", w: 50, h: 70, headMin: 31, headMax: 36, top: 11 },
  { id: "au", w: 35, h: 45, headMin: 32, headMax: 36, top: 4 },
  { id: "jp", w: 35, h: 45, headMin: 32, headMax: 36, top: 4 },
  { id: "pk", w: 35, h: 45, headMin: 28, headMax: 35, top: 4 },
];

export type Xf = { zoom: number; dx: number; dy: number; rot: number };
export const XF0: Xf = { zoom: 1, dx: 0, dy: 0, rot: 0 };

/** Draw the source into a frame of W x H pixels: cover-fit times zoom, shifted by (dx, dy) frame widths/heights, rotated. */
export function renderFrame(src: CanvasImageSource, sw: number, sh: number, W: number, H: number, xf: Xf, fill = "#ffffff") {
  const cv = makeCanvas(W, H);
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = fill;
  g.fillRect(0, 0, W, H);
  const k = Math.max(W / sw, H / sh) * xf.zoom;
  g.imageSmoothingQuality = "high";
  g.translate(W / 2 + xf.dx * W, H / 2 + xf.dy * H);
  g.rotate((xf.rot * Math.PI) / 180);
  g.drawImage(src, (-sw * k) / 2, (-sh * k) / 2, sw * k, sh * k);
  return cv;
}

/**
 * Replace a plain background with `color`: grow a region from the top and upper side edges over pixels close to the
 * wall colour (and to their neighbour, so soft gradients follow), then feather the mask and blend.
 */
export function replaceBackground(cv: HTMLCanvasElement, color: string, tolerance: number) {
  const W = cv.width,
    H = cv.height;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  // Reference colour: median-ish (mean) of the top row and the upper halves of both sides.
  const seeds: number[] = [];
  for (let x = 0; x < W; x += 2) seeds.push(x);
  for (let y = 0; y < H * 0.55; y += 2) seeds.push(y * W, y * W + W - 1);
  let r = 0,
    gg = 0,
    b = 0;
  for (const p of seeds) {
    r += d[p * 4];
    gg += d[p * 4 + 1];
    b += d[p * 4 + 2];
  }
  r /= seeds.length;
  gg /= seeds.length;
  b /= seeds.length;
  const tol = tolerance * tolerance;
  const dist2 = (i: number, R: number, G: number, B: number) => {
    const a = d[i] - R,
      c = d[i + 1] - G,
      e = d[i + 2] - B;
    return a * a + c * c + e * e;
  };
  const mask = new Uint8Array(W * H);
  const stack: number[] = [];
  for (const p of seeds)
    if (!mask[p] && dist2(p * 4, r, gg, b) < tol * 1.6) {
      mask[p] = 1;
      stack.push(p);
    }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % W,
      y = (p - x) / W;
    const pi = p * 4;
    const nbs = [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1];
    for (const q of nbs) {
      if (q < 0 || mask[q]) continue;
      const qi = q * 4;
      const toRef = dist2(qi, r, gg, b);
      const toCur = dist2(qi, d[pi], d[pi + 1], d[pi + 2]);
      if (toRef < tol || (toCur < tol * 0.06 && toRef < tol * 2.2)) {
        mask[q] = 1;
        stack.push(q);
      }
    }
  }
  // Feather: box-blur the mask.
  const rad = Math.max(1, Math.round(W / 400));
  const soft = new Float32Array(W * H);
  const tmp = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    let acc = 0;
    for (let x = -rad; x <= rad; x++) acc += mask[y * W + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) {
      tmp[y * W + x] = acc / (2 * rad + 1);
      acc += mask[y * W + Math.min(W - 1, x + rad + 1)] - mask[y * W + Math.max(0, x - rad)];
    }
  }
  for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let y = -rad; y <= rad; y++) acc += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) {
      soft[y * W + x] = acc / (2 * rad + 1);
      acc += tmp[Math.min(H - 1, y + rad + 1) * W + x] - tmp[Math.max(0, y - rad) * W + x];
    }
  }
  const C = parseInt(color.slice(1), 16);
  const cr = (C >> 16) & 255,
    cg = (C >> 8) & 255,
    cb = C & 255;
  for (let p = 0; p < W * H; p++) {
    const m = soft[p];
    if (!m) continue;
    const i = p * 4;
    d[i] = d[i] * (1 - m) + cr * m;
    d[i + 1] = d[i + 1] * (1 - m) + cg * m;
    d[i + 2] = d[i + 2] * (1 - m) + cb * m;
  }
  g.putImageData(img, 0, 0);
  return cv;
}

export type Paper = { id: string; w: number; h: number }; // inches, landscape where it fits more
export const PAPERS: Paper[] = [
  { id: "4x6", w: 6, h: 4 },
  { id: "5x7", w: 7, h: 5 },
  { id: "a4", w: 8.27, h: 11.69 },
  { id: "letter", w: 8.5, h: 11 },
];

/** Tile as many copies as fit (or `max`) on the paper, with cut lines. Returns the sheet and the count. */
export function printSheet(photo: HTMLCanvasElement, paper: Paper, dpi: number, max: number, cutLines: boolean) {
  const gap = Math.round(0.08 * dpi);
  const margin = Math.round(0.15 * dpi);
  const pw = photo.width,
    ph = photo.height;
  const fit = (W: number, H: number) => {
    const cols = Math.max(0, Math.floor((W - 2 * margin + gap) / (pw + gap)));
    const rows = Math.max(0, Math.floor((H - 2 * margin + gap) / (ph + gap)));
    return { cols, rows, W, H };
  };
  const a = fit(Math.round(paper.w * dpi), Math.round(paper.h * dpi));
  const b = fit(Math.round(paper.h * dpi), Math.round(paper.w * dpi));
  const best = a.cols * a.rows >= b.cols * b.rows ? a : b;
  const n = Math.min(max || Infinity, best.cols * best.rows);
  const cv = makeCanvas(best.W, best.H);
  const g = cv.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, cv.width, cv.height);
  const cols = Math.min(best.cols, n);
  const rows = Math.ceil(n / Math.max(1, cols));
  const gridW = cols * pw + (cols - 1) * gap;
  const gridH = rows * ph + (rows - 1) * gap;
  const ox = Math.round((best.W - gridW) / 2),
    oy = Math.round((best.H - gridH) / 2);
  for (let i = 0; i < n; i++) {
    const x = ox + (i % cols) * (pw + gap);
    const y = oy + Math.floor(i / cols) * (ph + gap);
    g.drawImage(photo, x, y);
    if (cutLines) {
      g.strokeStyle = "#b0b0b0";
      g.lineWidth = Math.max(1, Math.round(dpi / 300));
      g.strokeRect(x - 0.5, y - 0.5, pw + 1, ph + 1);
    }
  }
  return { sheet: cv, count: n };
}

export const mmToPx = (mm: number, dpi: number) => Math.round((mm / 25.4) * dpi);
