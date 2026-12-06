// Per-pixel image operations for the image-2 pack. All take a source canvas and return a new one.
import { ctx2d, newCanvas } from "./canvas";

function pixels(src: HTMLCanvasElement) {
  const out = newCanvas(src.width, src.height);
  const x = ctx2d(out);
  x.drawImage(src, 0, 0);
  const img = x.getImageData(0, 0, out.width, out.height);
  return { out, x, img, d: img.data };
}

// ---------- Hue / saturation / lightness ----------

export function hueShift(src: HTMLCanvasElement, o: { hue: number; sat: number; light: number; colorize: boolean }) {
  const { out, x, img, d } = pixels(src);
  const hs = (((o.hue % 360) + 360) % 360) / 360;
  const sm = 1 + o.sat / 100;
  const lm = o.light / 100;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255,
      g = d[i + 1] / 255,
      b = d[i + 2] / 255;
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    let h = 0,
      s = 0,
      l = (max + min) / 2;
    if (max !== min) {
      const dd = max - min;
      s = l > 0.5 ? dd / (2 - max - min) : dd / (max + min);
      h = max === r ? (g - b) / dd + (g < b ? 6 : 0) : max === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
      h /= 6;
    }
    if (o.colorize) {
      h = hs;
      s = Math.min(1, Math.max(0, 0.5 * sm));
    } else {
      h = (h + hs) % 1;
      s = Math.min(1, Math.max(0, s * sm));
    }
    l = lm >= 0 ? l + (1 - l) * lm : l * (1 + lm);
    let rr: number, gg: number, bb: number;
    if (s === 0) rr = gg = bb = l;
    else {
      const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      const p = 2 * l - q;
      rr = hue2rgb(p, q, h + 1 / 3);
      gg = hue2rgb(p, q, h);
      bb = hue2rgb(p, q, h - 1 / 3);
    }
    d[i] = rr * 255;
    d[i + 1] = gg * 255;
    d[i + 2] = bb * 255;
  }
  x.putImageData(img, 0, 0);
  return out;
}

function hue2rgb(p: number, q: number, t: number) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

// ---------- Solarize ----------

export function solarize(src: HTMLCanvasElement, o: { threshold: number; above: boolean; r: boolean; g: boolean; b: boolean; mix: number }) {
  const { out, x, img, d } = pixels(src);
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const flip = o.above ? v > o.threshold : v < o.threshold;
    const s = flip ? 255 - v : v;
    lut[v] = v + (s - v) * o.mix;
  }
  const ch = [o.r, o.g, o.b];
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) if (ch[k]) d[i + k] = lut[d[i + k]];
  x.putImageData(img, 0, 0);
  return out;
}

// ---------- Colour vision deficiency (Machado et al. 2009, severity 1.0, linear RGB) ----------

export type Cvd = "protanopia" | "deuteranopia" | "tritanopia" | "achromatopsia";
const M: Record<Cvd, number[]> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
  achromatopsia: [0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722, 0.2126, 0.7152, 0.0722],
};
let toLin: Float32Array | null = null;
let toSrgb: Uint8ClampedArray | null = null;
function luts() {
  if (!toLin) {
    toLin = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const v = i / 255;
      toLin[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    }
    toSrgb = new Uint8ClampedArray(4096);
    for (let i = 0; i < 4096; i++) {
      const v = i / 4095;
      toSrgb[i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
    }
  }
  return { L: toLin!, S: toSrgb! };
}

export function simulateCvd(src: HTMLCanvasElement, type: Cvd, severity = 1) {
  const { out, x, img, d } = pixels(src);
  const { L, S } = luts();
  const id = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const m = M[type].map((v, i) => id[i] + (v - id[i]) * severity);
  const cl = (v: number) => S[Math.max(0, Math.min(4095, Math.round(v * 4095)))];
  for (let i = 0; i < d.length; i += 4) {
    const r = L[d[i]],
      g = L[d[i + 1]],
      b = L[d[i + 2]];
    d[i] = cl(m[0] * r + m[1] * g + m[2] * b);
    d[i + 1] = cl(m[3] * r + m[4] * g + m[5] * b);
    d[i + 2] = cl(m[6] * r + m[7] * g + m[8] * b);
  }
  x.putImageData(img, 0, 0);
  return out;
}

// ---------- Background keying ----------

const smooth = (a: number, b: number, v: number) => (v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a));

/**
 * Make pixels close to `color` transparent. `tol` and `soft` are 0..100.
 * mode "edges" only removes background connected to the image border (keeps
 * matching colour inside the subject); "all" removes it everywhere.
 */
export function removeColor(src: HTMLCanvasElement, o: { color: [number, number, number]; tol: number; soft: number; mode: "edges" | "all"; decontaminate: boolean; seeds?: [number, number][] }) {
  const { out, x, img, d } = pixels(src);
  const W = out.width,
    H = out.height,
    n = W * H;
  const [kr, kg, kb] = o.color;
  const maxD = 441.7;
  const t0 = (o.tol / 100) * maxD;
  const t1 = t0 + (o.soft / 100) * maxD * 0.5 + 0.0001;
  const dist = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    const dr = d[i] - kr,
      dg = d[i + 1] - kg,
      db = d[i + 2] - kb;
    dist[p] = Math.sqrt(dr * dr + dg * dg + db * db);
  }
  let hit: Uint8Array | null = null;
  if (o.mode === "edges") {
    hit = new Uint8Array(n);
    const stack = new Int32Array(n);
    let sp = 0;
    const push = (p: number) => {
      if (!hit![p] && dist[p] < t1) {
        hit![p] = 1;
        stack[sp++] = p;
      }
    };
    for (let xx = 0; xx < W; xx++) push(xx), push((H - 1) * W + xx);
    for (let yy = 0; yy < H; yy++) push(yy * W), push(yy * W + W - 1);
    // Extra flood starts (fractions of width/height): enclosed areas the user clicked, like the hole in a mug handle.
    for (const [fx, fy] of o.seeds ?? []) push(Math.min(H - 1, Math.max(0, Math.floor(fy * H))) * W + Math.min(W - 1, Math.max(0, Math.floor(fx * W))));
    while (sp) {
      const p = stack[--sp];
      const px = p % W;
      if (px > 0) push(p - 1);
      if (px < W - 1) push(p + 1);
      if (p >= W) push(p - W);
      if (p < n - W) push(p + W);
    }
  }
  for (let p = 0, i = 0; p < n; p++, i += 4) {
    if (hit && !hit[p]) continue;
    const a = smooth(t0, t1, dist[p]);
    if (a >= 1) continue;
    if (o.decontaminate && a > 0) {
      d[i] = (d[i] - kr * (1 - a)) / a;
      d[i + 1] = (d[i + 1] - kg * (1 - a)) / a;
      d[i + 2] = (d[i + 2] - kb * (1 - a)) / a;
    }
    d[i + 3] = d[i + 3] * a;
  }
  x.putImageData(img, 0, 0);
  return out;
}

/**
 * White to transparent. "smooth" is colour-to-alpha (keeps anti-aliasing and
 * ink density, best for signatures and line art); "cut" removes pixels whose
 * channels are all above 255 - threshold.
 */
export function removeWhite(src: HTMLCanvasElement, o: { mode: "smooth" | "cut"; threshold: number; soft: number }) {
  const { out, x, img, d } = pixels(src);
  const th = 255 - o.threshold;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2];
    if (o.mode === "smooth") {
      // Treat everything above `th` as pure white, then colour-to-alpha.
      const st = (v: number) => Math.min(255, (v / Math.max(1, th)) * 255);
      const R = st(r),
        G = st(g),
        B = st(b);
      const a = Math.max(255 - R, 255 - G, 255 - B) / 255;
      if (a <= 0) {
        d[i + 3] = 0;
        continue;
      }
      d[i] = 255 - (255 - R) / a;
      d[i + 1] = 255 - (255 - G) / a;
      d[i + 2] = 255 - (255 - B) / a;
      d[i + 3] = d[i + 3] * a;
    } else {
      const m = Math.min(r, g, b);
      const a = 1 - smooth(th - o.soft, th, m);
      d[i + 3] = d[i + 3] * a;
    }
  }
  x.putImageData(img, 0, 0);
  return out;
}

/** Chroma key in YCbCr space with spill suppression. tol/soft/spill are 0..100. */
export function chromaKey(src: HTMLCanvasElement, o: { color: [number, number, number]; tol: number; soft: number; spill: number }) {
  const { out, x, img, d } = pixels(src);
  const cb = (r: number, g: number, b: number) => -0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = (r: number, g: number, b: number) => 0.5 * r - 0.418688 * g - 0.081312 * b;
  const [kr, kg, kb] = o.color;
  const kCb = cb(kr, kg, kb),
    kCr = cr(kr, kg, kb);
  const t0 = (o.tol / 100) * 180;
  const t1 = t0 + (o.soft / 100) * 120 + 0.0001;
  // Dominant channel of the key colour decides which channel spills.
  const dom = kg >= kr && kg >= kb ? 1 : kb >= kr ? 2 : 0;
  const sp = o.spill / 100;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i],
      g = d[i + 1],
      b = d[i + 2];
    const dc = Math.hypot(cb(r, g, b) - kCb, cr(r, g, b) - kCr);
    const a = smooth(t0, t1, dc);
    d[i + 3] = d[i + 3] * a;
    if (sp > 0 && a > 0) {
      const v = dom === 0 ? r : dom === 1 ? g : b;
      const lim = dom === 0 ? Math.max(g, b) : dom === 1 ? Math.max(r, b) : Math.max(r, g);
      if (v > lim) d[i + dom] = v - (v - lim) * sp;
    }
  }
  x.putImageData(img, 0, 0);
  return out;
}

/** Average colour of the four corners (a good guess for a solid background). */
export function cornerColor(src: HTMLCanvasElement): [number, number, number] {
  const x = ctx2d(src);
  const s = Math.max(1, Math.min(8, Math.floor(Math.min(src.width, src.height) / 10)));
  const pts = [
    [0, 0],
    [src.width - s, 0],
    [0, src.height - s],
    [src.width - s, src.height - s],
  ];
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (const [px, py] of pts) {
    const d = x.getImageData(px, py, s, s).data;
    for (let i = 0; i < d.length; i += 4) (r += d[i]), (g += d[i + 1]), (b += d[i + 2]), n++;
  }
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

export function pickColor(src: HTMLCanvasElement, fx: number, fy: number): [number, number, number] {
  const px = Math.min(src.width - 1, Math.max(0, Math.floor(fx * src.width)));
  const py = Math.min(src.height - 1, Math.max(0, Math.floor(fy * src.height)));
  const d = ctx2d(src).getImageData(px, py, 1, 1).data;
  return [d[0], d[1], d[2]];
}

/** Replace transparency with a colour (used for "new background" options). */
export function onBackground(src: HTMLCanvasElement, color: string | null) {
  if (!color) return src;
  const out = newCanvas(src.width, src.height);
  const x = ctx2d(out);
  x.fillStyle = color;
  x.fillRect(0, 0, out.width, out.height);
  x.drawImage(src, 0, 0);
  return out;
}
