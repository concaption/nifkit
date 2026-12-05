// Pure pixel effects on ImageData. No DOM access, so the same code runs on the main thread
// (live preview at reduced size) and in fx.worker.ts (full-size export).
// `s` is the scale of the working image relative to the original: spatial parameters
// (blur radius, dot size, ...) are multiplied by it so the preview looks like the export.

export type Param =
  | { key: string; kind: "range"; min: number; max: number; step?: number; def: number; spatial?: boolean; unit?: string }
  | { key: string; kind: "color"; def: string }
  | { key: string; kind: "select"; options: string[]; def: string }
  | { key: string; kind: "bool"; def: boolean };

export type Values = Record<string, number | string | boolean>;
export type Step = { id: string; v: Values };

export type Effect = {
  id: string;
  params: Param[];
  apply: (d: ImageData, v: Values, s: number) => ImageData | void;
};

const clamp = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : x);
const num = (v: Values, k: string) => Number(v[k]);
const str = (v: Values, k: string) => String(v[k]);
const bool = (v: Values, k: string) => Boolean(v[k]);

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((x) => x + x).join("") : h.padEnd(6, "0");
  return [parseInt(f.slice(0, 2), 16) || 0, parseInt(f.slice(2, 4), 16) || 0, parseInt(f.slice(4, 6), 16) || 0];
}

export const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Mix the processed pixels back with the original by `amount` (0..1). */
function mixWith(orig: Uint8ClampedArray, d: Uint8ClampedArray, amount: number) {
  if (amount >= 1) return;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = orig[i] + (d[i] - orig[i]) * amount;
    d[i + 1] = orig[i + 1] + (d[i + 1] - orig[i + 1]) * amount;
    d[i + 2] = orig[i + 2] + (d[i + 2] - orig[i + 2]) * amount;
  }
}

/** One horizontal + vertical box blur pass over RGBA (sliding window, O(n)). */
function boxPass(src: Uint8ClampedArray, dst: Uint8ClampedArray, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length);
  const div = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k)) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[row + x * 4 + c] = acc / div;
        const add = Math.min(w - 1, x + r + 1),
          sub = Math.max(0, x - r);
        acc += src[row + add * 4 + c] - src[row + sub * 4 + c];
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 4; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w * 4 + x * 4 + c];
      for (let y = 0; y < h; y++) {
        dst[y * w * 4 + x * 4 + c] = acc / div;
        const add = Math.min(h - 1, y + r + 1),
          sub = Math.max(0, y - r);
        acc += tmp[add * w * 4 + x * 4 + c] - tmp[sub * w * 4 + x * 4 + c];
      }
    }
  }
}

/** Gaussian-like blur: three box passes. Returns a new array. */
export function blurRGBA(src: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  if (radius < 0.5) return out;
  // Box sizes that approximate a gaussian of sigma = radius / 2 (Kovesi).
  const sigma = Math.max(0.5, radius / 2);
  const wIdeal = Math.sqrt((12 * sigma * sigma) / 3 + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  const buf = new Uint8ClampedArray(src.length);
  let a = out,
    b = buf;
  for (let i = 0; i < 3; i++) {
    const size = i < m ? wl : wl + 2;
    boxPass(a, b, w, h, Math.max(0, (size - 1) / 2));
    [a, b] = [b, a];
  }
  return a;
}

function convolve(d: ImageData, k: number[], bias = 0, keepAlpha = true) {
  const { width: w, height: h, data: src } = d;
  const out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0,
        g = 0,
        b = 0;
      for (let ky = -1; ky <= 1; ky++) {
        const yy = Math.min(h - 1, Math.max(0, y + ky));
        for (let kx = -1; kx <= 1; kx++) {
          const xx = Math.min(w - 1, Math.max(0, x + kx));
          const i = (yy * w + xx) * 4,
            kv = k[(ky + 1) * 3 + kx + 1];
          r += src[i] * kv;
          g += src[i + 1] * kv;
          b += src[i + 2] * kv;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = r + bias;
      out[o + 1] = g + bias;
      out[o + 2] = b + bias;
      out[o + 3] = keepAlpha ? src[o + 3] : 255;
    }
  }
  src.set(out);
}

/** Small deterministic PRNG so grain looks the same in preview and export. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
    p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

// ---------- adjustments (photo editor + film filters) ----------

/**
 * All tonal/colour adjustments in one pass. Every value is 0 when neutral.
 * brightness, contrast, exposure, saturation, vibrance, warmth, tint, highlights, shadows,
 * fade, hue: -100..100 (hue in degrees -180..180).
 */
export function adjustPixels(d: ImageData, v: Values) {
  const br = num(v, "brightness") || 0,
    ct = num(v, "contrast") || 0,
    ex = num(v, "exposure") || 0,
    sat = num(v, "saturation") || 0,
    vib = num(v, "vibrance") || 0,
    warm = num(v, "warmth") || 0,
    tint = num(v, "tint") || 0,
    hi = num(v, "highlights") || 0,
    sh = num(v, "shadows") || 0,
    fade = num(v, "fade") || 0,
    hue = num(v, "hue") || 0;
  // Build a per-channel tone lookup for the parts that do not mix channels.
  const lut = new Float32Array(256);
  const expF = Math.pow(2, ex / 50);
  const cf = ct >= 0 ? 1 + ct / 50 : 1 + ct / 100;
  for (let i = 0; i < 256; i++) {
    let x = i / 255;
    x *= expF;
    x += br / 200;
    x = (x - 0.5) * cf + 0.5;
    // Shadows lift / highlights pull, weighted toward each end.
    const lo = (1 - x) * (1 - x),
      up = x * x;
    x += (sh / 200) * lo * (x < 0.5 ? 1 : 0.5);
    x += (hi / 200) * up * (x > 0.5 ? 1 : 0.5);
    // Fade raises the black point and lowers the white point.
    if (fade) x = (fade / 100) * 0.18 + x * (1 - (fade / 100) * 0.28);
    lut[i] = clamp(x * 255);
  }
  const a = d.data;
  const s = 1 + sat / 100,
    vb = vib / 100;
  const wr = warm * 0.35,
    wb = -warm * 0.35,
    tg = -tint * 0.3,
    trb = tint * 0.15;
  const hueTurn = hue / 360;
  for (let i = 0; i < a.length; i += 4) {
    let r = lut[a[i]],
      g = lut[a[i + 1]],
      b = lut[a[i + 2]];
    r += wr + trb;
    g += tg;
    b += wb + trb;
    if (s !== 1 || vb) {
      const l = luma(r, g, b);
      let k = s;
      if (vb) {
        const mx = Math.max(r, g, b),
          mn = Math.min(r, g, b);
        const curSat = mx === 0 ? 0 : (mx - mn) / mx;
        k *= 1 + vb * (1 - curSat);
      }
      r = l + (r - l) * k;
      g = l + (g - l) * k;
      b = l + (b - l) * k;
    }
    if (hueTurn) {
      const [h, ss, l] = rgbToHsl(clamp(r), clamp(g), clamp(b));
      [r, g, b] = hslToRgb((h + hueTurn + 1) % 1, ss, l);
    }
    a[i] = r;
    a[i + 1] = g;
    a[i + 2] = b;
  }
}

// ---------- effects ----------

function grayscale(d: ImageData, v: Values) {
  const a = d.data,
    orig = new Uint8ClampedArray(a);
  const m = str(v, "method");
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i],
      g = a[i + 1],
      b = a[i + 2];
    const y =
      m === "average" ? (r + g + b) / 3 : m === "lightness" ? (Math.max(r, g, b) + Math.min(r, g, b)) / 2 : m === "red" ? r : m === "green" ? g : m === "blue" ? b : 0.2126 * r + 0.7152 * g + 0.0722 * b;
    a[i] = a[i + 1] = a[i + 2] = y;
  }
  mixWith(orig, a, num(v, "amount") / 100);
}

function sepia(d: ImageData, v: Values) {
  const a = d.data,
    orig = new Uint8ClampedArray(a);
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i],
      g = a[i + 1],
      b = a[i + 2];
    a[i] = 0.393 * r + 0.769 * g + 0.189 * b;
    a[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b;
    a[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
  }
  mixWith(orig, a, num(v, "amount") / 100);
}

function invert(d: ImageData, v: Values) {
  const a = d.data,
    orig = new Uint8ClampedArray(a);
  for (let i = 0; i < a.length; i += 4) {
    a[i] = 255 - a[i];
    a[i + 1] = 255 - a[i + 1];
    a[i + 2] = 255 - a[i + 2];
  }
  mixWith(orig, a, num(v, "amount") / 100);
}

function duotone(d: ImageData, v: Values) {
  const a = d.data,
    orig = new Uint8ClampedArray(a);
  const [dr, dg, db] = hexToRgb(str(v, "dark")),
    [lr, lg, lb] = hexToRgb(str(v, "light"));
  const ct = 1 + num(v, "contrast") / 100;
  for (let i = 0; i < a.length; i += 4) {
    let t = luma(a[i], a[i + 1], a[i + 2]) / 255;
    t = Math.min(1, Math.max(0, (t - 0.5) * ct + 0.5));
    a[i] = dr + (lr - dr) * t;
    a[i + 1] = dg + (lg - dg) * t;
    a[i + 2] = db + (lb - db) * t;
  }
  mixWith(orig, a, num(v, "amount") / 100);
}

function posterize(d: ImageData, v: Values) {
  const n = Math.max(2, Math.round(num(v, "levels")));
  const a = d.data,
    step = 255 / (n - 1);
  const gray = bool(v, "mono");
  for (let i = 0; i < a.length; i += 4) {
    if (gray) {
      const y = Math.round(luma(a[i], a[i + 1], a[i + 2]) / step) * step;
      a[i] = a[i + 1] = a[i + 2] = y;
    } else {
      a[i] = Math.round(a[i] / step) * step;
      a[i + 1] = Math.round(a[i + 1] / step) * step;
      a[i + 2] = Math.round(a[i + 2] / step) * step;
    }
  }
}

function threshold(d: ImageData, v: Values) {
  const a = d.data,
    th = num(v, "threshold");
  const [dr, dg, db] = hexToRgb(str(v, "dark")),
    [lr, lg, lb] = hexToRgb(str(v, "light"));
  const inv = bool(v, "invert");
  for (let i = 0; i < a.length; i += 4) {
    const on = luma(a[i], a[i + 1], a[i + 2]) >= th !== inv;
    a[i] = on ? lr : dr;
    a[i + 1] = on ? lg : dg;
    a[i + 2] = on ? lb : db;
  }
}

function emboss(d: ImageData, v: Values) {
  const s = num(v, "strength");
  const dir = str(v, "direction");
  const base: Record<string, number[]> = {
    tl: [-2, -1, 0, -1, 1, 1, 0, 1, 2],
    t: [-1, -2, -1, 0, 1, 0, 1, 2, 1],
    l: [-1, 0, 1, -2, 1, 2, -1, 0, 1],
  };
  const k = (base[dir] ?? base.tl).map((x, i) => (i === 4 ? 0 : x * s));
  convolve(d, k, 128);
  if (!bool(v, "color")) {
    const a = d.data;
    for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = luma(a[i], a[i + 1], a[i + 2]);
  }
}

function sobelMag(d: ImageData): Float32Array {
  const { width: w, height: h, data: a } = d;
  const g = new Float32Array(w * h);
  for (let i = 0, p = 0; i < a.length; i += 4, p++) g[p] = luma(a[i], a[i + 1], a[i + 2]);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1) * w,
      yc = y * w,
      yp = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const xm = Math.max(0, x - 1),
        xp = Math.min(w - 1, x + 1);
      const gx = -g[ym + xm] - 2 * g[yc + xm] - g[yp + xm] + g[ym + xp] + 2 * g[yc + xp] + g[yp + xp];
      const gy = -g[ym + xm] - 2 * g[ym + x] - g[ym + xp] + g[yp + xm] + 2 * g[yp + x] + g[yp + xp];
      out[yc + x] = Math.sqrt(gx * gx + gy * gy);
    }
  }
  return out;
}

function edges(d: ImageData, v: Values) {
  const mag = sobelMag(d);
  const a = d.data,
    gain = num(v, "strength") / 100,
    inv = bool(v, "invert"),
    color = bool(v, "color");
  const th = num(v, "threshold");
  for (let i = 0, p = 0; i < a.length; i += 4, p++) {
    let m = clamp(mag[p] * gain);
    if (m < th) m = 0;
    if (color) {
      const k = m / 255;
      a[i] = inv ? 255 - (255 - a[i]) * k : a[i] * k;
      a[i + 1] = inv ? 255 - (255 - a[i + 1]) * k : a[i + 1] * k;
      a[i + 2] = inv ? 255 - (255 - a[i + 2]) * k : a[i + 2] * k;
    } else {
      const y = inv ? 255 - m : m;
      a[i] = a[i + 1] = a[i + 2] = y;
    }
  }
}

function sketch(d: ImageData, v: Values, s: number) {
  const { width: w, height: h, data: a } = d;
  const color = bool(v, "color");
  const base = new Uint8ClampedArray(a);
  if (!color) for (let i = 0; i < base.length; i += 4) base[i] = base[i + 1] = base[i + 2] = luma(base[i], base[i + 1], base[i + 2]);
  const inv = new Uint8ClampedArray(base);
  for (let i = 0; i < inv.length; i += 4) {
    inv[i] = 255 - inv[i];
    inv[i + 1] = 255 - inv[i + 1];
    inv[i + 2] = 255 - inv[i + 2];
  }
  const bl = blurRGBA(inv, w, h, Math.max(1, num(v, "radius") * s));
  const darkness = num(v, "darkness") / 50; // 1 = neutral
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const b0 = base[i + c],
        top = bl[i + c];
      let x = top >= 255 ? 255 : Math.min(255, (b0 * 255) / (255 - top));
      x = 255 * Math.pow(x / 255, darkness);
      a[i + c] = x;
    }
  }
}

function halftone(d: ImageData, v: Values, s: number) {
  const { width: w, height: h, data: a } = d;
  const size = Math.max(2, num(v, "size") * s);
  const ang = (num(v, "angle") * Math.PI) / 180;
  const cos = Math.cos(ang),
    sin = Math.sin(ang);
  const shape = str(v, "shape");
  const colorDots = str(v, "mode") === "color";
  const [ir, ig, ib] = hexToRgb(str(v, "ink")),
    [pr, pg, pb] = hexToRgb(str(v, "paper"));
  const src = blurRGBA(a, w, h, size / 2);
  const half = size / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Rotate into the screen's grid.
      const u = x * cos + y * sin,
        vv = -x * sin + y * cos;
      const cu = (Math.floor(u / size) + 0.5) * size,
        cv = (Math.floor(vv / size) + 0.5) * size;
      // Cell centre back in image space, clamped, sampled from the blurred copy.
      const sx = Math.min(w - 1, Math.max(0, Math.round(cu * cos - cv * sin))),
        sy = Math.min(h - 1, Math.max(0, Math.round(cu * sin + cv * cos)));
      const si = (sy * w + sx) * 4;
      const dark = 1 - luma(src[si], src[si + 1], src[si + 2]) / 255;
      const du = u - cu,
        dv = vv - cv;
      let dist: number, rad: number;
      if (shape === "square") {
        dist = Math.max(Math.abs(du), Math.abs(dv));
        rad = half * Math.sqrt(dark);
      } else if (shape === "line") {
        dist = Math.abs(dv);
        rad = half * dark;
      } else {
        dist = Math.sqrt(du * du + dv * dv);
        rad = half * Math.SQRT2 * Math.sqrt(dark);
      }
      const cov = Math.min(1, Math.max(0, rad - dist + 0.5));
      const o = (y * w + x) * 4;
      const cr = colorDots ? src[si] : ir,
        cg = colorDots ? src[si + 1] : ig,
        cb = colorDots ? src[si + 2] : ib;
      a[o] = pr + (cr - pr) * cov;
      a[o + 1] = pg + (cg - pg) * cov;
      a[o + 2] = pb + (cb - pb) * cov;
    }
  }
}

/** Pixelate a rectangle of the image in place (used by the region tools too). */
export function pixelateRect(d: ImageData, x0: number, y0: number, x1: number, y1: number, size: number) {
  const { width: w, data: a } = d;
  size = Math.max(1, Math.round(size));
  for (let by = y0; by < y1; by += size) {
    for (let bx = x0; bx < x1; bx += size) {
      const ex = Math.min(x1, bx + size),
        ey = Math.min(y1, by + size);
      let r = 0,
        g = 0,
        b = 0,
        al = 0,
        n = 0;
      for (let y = by; y < ey; y++)
        for (let x = bx; x < ex; x++) {
          const i = (y * w + x) * 4;
          r += a[i];
          g += a[i + 1];
          b += a[i + 2];
          al += a[i + 3];
          n++;
        }
      r /= n;
      g /= n;
      b /= n;
      al /= n;
      for (let y = by; y < ey; y++)
        for (let x = bx; x < ex; x++) {
          const i = (y * w + x) * 4;
          a[i] = r;
          a[i + 1] = g;
          a[i + 2] = b;
          a[i + 3] = al;
        }
    }
  }
}

function pixelate(d: ImageData, v: Values, s: number) {
  const size = Math.max(1, num(v, "size") * s);
  pixelateRect(d, 0, 0, d.width, d.height, size);
  const levels = num(v, "levels");
  if (levels >= 2) posterize(d, { levels, mono: false });
  if (bool(v, "grid") && size >= 4) {
    const a = d.data,
      w = d.width,
      st = Math.max(1, Math.round(size));
    for (let y = 0; y < d.height; y++)
      for (let x = 0; x < w; x++)
        if (x % st === 0 || y % st === 0) {
          const i = (y * w + x) * 4;
          a[i] *= 0.75;
          a[i + 1] *= 0.75;
          a[i + 2] *= 0.75;
        }
  }
}

function colorize(d: ImageData, v: Values) {
  const a = d.data,
    orig = new Uint8ClampedArray(a);
  const [cr, cg, cb] = hexToRgb(str(v, "color"));
  const mode = str(v, "mode");
  for (let i = 0; i < a.length; i += 4) {
    if (mode === "wash") {
      a[i] = cr;
      a[i + 1] = cg;
      a[i + 2] = cb;
    } else {
      // Tint: keep luminance, take the hue of the colour (multiply onto grey, then lift).
      const y = luma(a[i], a[i + 1], a[i + 2]) / 255;
      a[i] = y < 0.5 ? 2 * y * cr : 255 - 2 * (1 - y) * (255 - cr);
      a[i + 1] = y < 0.5 ? 2 * y * cg : 255 - 2 * (1 - y) * (255 - cg);
      a[i + 2] = y < 0.5 ? 2 * y * cb : 255 - 2 * (1 - y) * (255 - cb);
    }
  }
  mixWith(orig, a, num(v, "amount") / 100);
}

function vignette(d: ImageData, v: Values) {
  const { width: w, height: h, data: a } = d;
  const amt = num(v, "amount") / 100;
  const size = num(v, "size") / 100; // where the darkening starts (0 = centre, 1 = corners)
  const soft = Math.max(0.01, num(v, "softness") / 100);
  const [vr, vg, vb] = hexToRgb(str(v, "color") || "#000000");
  const cx = w / 2,
    cy = h / 2,
    maxD = Math.sqrt(cx * cx + cy * cy);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x - cx) / cx,
        dy = (y - cy) / cy;
      const dist = Math.sqrt(dx * dx * cx * cx + dy * dy * cy * cy) / maxD;
      let t = (dist - size * 0.9) / soft;
      t = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
      const k = t * amt;
      if (!k) continue;
      const i = (y * w + x) * 4;
      a[i] += (vr - a[i]) * k;
      a[i + 1] += (vg - a[i + 1]) * k;
      a[i + 2] += (vb - a[i + 2]) * k;
    }
}

function grain(d: ImageData, v: Values, s: number) {
  const { width: w, height: h, data: a } = d;
  const amt = num(v, "amount") * 1.2;
  const cell = Math.max(1, num(v, "size") * s);
  const mono = bool(v, "mono");
  const rand = rng(1337);
  const gw = Math.ceil(w / cell) + 1,
    gh = Math.ceil(h / cell) + 1;
  const n = mono ? 1 : 3;
  const noise = new Float32Array(gw * gh * n);
  for (let i = 0; i < noise.length; i++) noise[i] = (rand() + rand() - 1) * amt;
  for (let y = 0; y < h; y++) {
    const gy = Math.floor(y / cell);
    for (let x = 0; x < w; x++) {
      const gi = (gy * gw + Math.floor(x / cell)) * n;
      const i = (y * w + x) * 4;
      const l = luma(a[i], a[i + 1], a[i + 2]) / 255;
      const k = 1 - Math.abs(l - 0.5); // film grain shows most in midtones
      a[i] += noise[gi] * k;
      a[i + 1] += noise[gi + (n - 1 ? 1 : 0)] * k;
      a[i + 2] += noise[gi + (n - 1 ? 2 : 0)] * k;
    }
  }
}

function blur(d: ImageData, v: Values, s: number) {
  d.data.set(blurRGBA(d.data, d.width, d.height, num(v, "radius") * s));
}

function sharpen(d: ImageData, v: Values, s: number) {
  const { width: w, height: h, data: a } = d;
  const bl = blurRGBA(a, w, h, Math.max(0.5, num(v, "radius") * s));
  const amt = num(v, "amount") / 100,
    th = num(v, "threshold");
  for (let i = 0; i < a.length; i += 4)
    for (let c = 0; c < 3; c++) {
      const diff = a[i + c] - bl[i + c];
      if (Math.abs(diff) >= th) a[i + c] = a[i + c] + diff * amt;
    }
}

function gamma(d: ImageData, v: Values) {
  const g = Math.max(0.05, num(v, "gamma"));
  const ch = str(v, "channel");
  const lut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(i / 255, 1 / g);
  const a = d.data;
  for (let i = 0; i < a.length; i += 4) {
    if (ch === "all" || ch === "red") a[i] = lut[a[i]];
    if (ch === "all" || ch === "green") a[i + 1] = lut[a[i + 1]];
    if (ch === "all" || ch === "blue") a[i + 2] = lut[a[i + 2]];
  }
}

function solarize(d: ImageData, v: Values) {
  const th = num(v, "threshold"),
    a = d.data;
  for (let i = 0; i < a.length; i += 4)
    for (let c = 0; c < 3; c++) if (a[i + c] > th) a[i + c] = 255 - a[i + c];
}

function hueShift(d: ImageData, v: Values) {
  adjustPixels(d, { hue: num(v, "hue"), saturation: num(v, "saturation") - 100 });
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function dither(d: ImageData, v: Values) {
  const { width: w, height: h, data: a } = d;
  const method = str(v, "method");
  const color = str(v, "palette") === "color";
  const levels = color ? 2 : Math.max(2, num(v, "levels") || 2);
  const q = (x: number) => Math.round((x / 255) * (levels - 1)) * (255 / (levels - 1));
  if (!color) for (let i = 0; i < a.length; i += 4) a[i] = a[i + 1] = a[i + 2] = luma(a[i], a[i + 1], a[i + 2]);
  if (method === "bayer") {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const t = (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * (255 / (levels - 1));
        const i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) a[i + c] = q(clamp(a[i + c] + t));
      }
    return;
  }
  const buf = new Float32Array(w * h * 3);
  for (let p = 0, i = 0; p < buf.length; p += 3, i += 4) {
    buf[p] = a[i];
    buf[p + 1] = a[i + 1];
    buf[p + 2] = a[i + 2];
  }
  const kernel: [number, number, number][] =
    method === "atkinson"
      ? [
          [1, 0, 1 / 8],
          [2, 0, 1 / 8],
          [-1, 1, 1 / 8],
          [0, 1, 1 / 8],
          [1, 1, 1 / 8],
          [0, 2, 1 / 8],
        ]
      : [
          [1, 0, 7 / 16],
          [-1, 1, 3 / 16],
          [0, 1, 5 / 16],
          [1, 1, 1 / 16],
        ];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) {
        const old = buf[p + c],
          nw = q(clamp(old)),
          err = old - nw;
        buf[p + c] = nw;
        for (const [dx, dy, f] of kernel) {
          const xx = x + dx,
            yy = y + dy;
          if (xx >= 0 && xx < w && yy < h) buf[(yy * w + xx) * 3 + c] += err * f;
        }
      }
    }
  for (let p = 0, i = 0; p < buf.length; p += 3, i += 4) {
    a[i] = buf[p];
    a[i + 1] = buf[p + 1];
    a[i + 2] = buf[p + 2];
  }
}

function rgbSplit(d: ImageData, v: Values, s: number) {
  const { width: w, height: h, data: a } = d;
  const off = num(v, "offset") * s,
    ang = (num(v, "angle") * Math.PI) / 180;
  const dx = Math.round(Math.cos(ang) * off),
    dy = Math.round(Math.sin(ang) * off);
  const src = new Uint8ClampedArray(a);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const rx = Math.min(w - 1, Math.max(0, x - dx)),
        ry = Math.min(h - 1, Math.max(0, y - dy));
      const bx = Math.min(w - 1, Math.max(0, x + dx)),
        by = Math.min(h - 1, Math.max(0, y + dy));
      a[i] = src[(ry * w + rx) * 4];
      a[i + 2] = src[(by * w + bx) * 4 + 2];
    }
}

// ---------- film presets (image-filters) ----------

export const FILM_PRESETS: Record<string, Step[]> = {
  noir: [
    { id: "adjust", v: { contrast: 35, saturation: -100, shadows: -10, exposure: -5 } },
    { id: "vignette", v: { amount: 45, size: 55, softness: 60, color: "#000000" } },
    { id: "grain", v: { amount: 12, size: 1, mono: true } },
  ],
  warm: [{ id: "adjust", v: { warmth: 35, saturation: 10, contrast: 8, tint: 5 } }],
  cool: [{ id: "adjust", v: { warmth: -35, saturation: 5, contrast: 8 } }],
  matte: [{ id: "adjust", v: { fade: 45, contrast: -12, saturation: -15, warmth: 6 } }],
  vintage: [
    { id: "adjust", v: { fade: 30, warmth: 30, saturation: -25, contrast: 10, tint: 8 } },
    { id: "vignette", v: { amount: 35, size: 60, softness: 70, color: "#2b1a0a" } },
    { id: "grain", v: { amount: 14, size: 1, mono: true } },
  ],
  fade: [{ id: "adjust", v: { fade: 60, saturation: -30, brightness: 6 } }],
  vivid: [{ id: "adjust", v: { vibrance: 45, saturation: 15, contrast: 18 } }],
  chrome: [{ id: "adjust", v: { contrast: 25, saturation: 20, highlights: -15, shadows: 15, warmth: -6 } }],
  lomo: [
    { id: "adjust", v: { contrast: 40, saturation: 35, warmth: 10 } },
    { id: "vignette", v: { amount: 70, size: 45, softness: 55, color: "#000000" } },
  ],
  golden: [{ id: "adjust", v: { warmth: 50, exposure: 6, highlights: 10, saturation: 12, tint: 10 } }],
  teal: [{ id: "adjust", v: { warmth: -20, tint: -15, contrast: 20, saturation: 10, shadows: 10 } }],
  silver: [
    { id: "adjust", v: { saturation: -100, fade: 25, contrast: 10, brightness: 6 } },
    { id: "grain", v: { amount: 8, size: 1, mono: true } },
  ],
};

// ---------- registry ----------

const R = (key: string, min: number, max: number, def: number, extra: Partial<{ step: number; spatial: boolean; unit: string }> = {}): Param => ({ key, kind: "range", min, max, def, ...extra });
const C = (key: string, def: string): Param => ({ key, kind: "color", def });
const S = (key: string, options: string[], def = options[0]): Param => ({ key, kind: "select", options, def });
const B = (key: string, def: boolean): Param => ({ key, kind: "bool", def });

export const EFFECTS: Record<string, Effect> = {
  grayscale: { id: "grayscale", params: [S("method", ["luminance", "average", "lightness", "red", "green", "blue"]), R("amount", 0, 100, 100, { unit: "%" })], apply: grayscale },
  sepia: { id: "sepia", params: [R("amount", 0, 100, 100, { unit: "%" })], apply: sepia },
  invert: { id: "invert", params: [R("amount", 0, 100, 100, { unit: "%" })], apply: invert },
  duotone: { id: "duotone", params: [C("dark", "#1e1b4b"), C("light", "#fb7185"), R("contrast", -50, 100, 10), R("amount", 0, 100, 100, { unit: "%" })], apply: duotone },
  posterize: { id: "posterize", params: [R("levels", 2, 16, 4), B("mono", false)], apply: posterize },
  threshold: { id: "threshold", params: [R("threshold", 0, 255, 128), C("dark", "#000000"), C("light", "#ffffff"), B("invert", false)], apply: threshold },
  emboss: { id: "emboss", params: [R("strength", 1, 5, 2, { step: 0.5 }), S("direction", ["tl", "t", "l"]), B("color", false)], apply: emboss },
  edges: { id: "edges", params: [R("strength", 25, 400, 100, { unit: "%" }), R("threshold", 0, 200, 0), B("invert", true), B("color", false)], apply: edges },
  sketch: { id: "sketch", params: [R("radius", 1, 40, 10, { spatial: true, unit: "px" }), R("darkness", 25, 150, 60), B("color", false)], apply: sketch },
  halftone: {
    id: "halftone",
    params: [R("size", 3, 40, 10, { spatial: true, unit: "px" }), R("angle", 0, 90, 45, { unit: "°" }), S("shape", ["circle", "square", "line"]), S("mode", ["mono", "color"]), C("ink", "#111111"), C("paper", "#ffffff")],
    apply: halftone,
  },
  pixelate: { id: "pixelate", params: [R("size", 2, 100, 12, { spatial: true, unit: "px" }), R("levels", 0, 16, 0), B("grid", false)], apply: pixelate },
  colorize: { id: "colorize", params: [C("color", "#ea580c"), S("mode", ["tint", "wash"]), R("amount", 0, 100, 70, { unit: "%" })], apply: colorize },
  vignette: { id: "vignette", params: [R("amount", 0, 100, 60, { unit: "%" }), R("size", 0, 100, 50), R("softness", 5, 100, 60), C("color", "#000000")], apply: vignette },
  grain: { id: "grain", params: [R("amount", 0, 100, 25), R("size", 1, 6, 1, { step: 0.5, spatial: true, unit: "px" }), B("mono", true)], apply: grain },
  blur: { id: "blur", params: [R("radius", 0, 100, 8, { step: 0.5, spatial: true, unit: "px" })], apply: blur },
  sharpen: { id: "sharpen", params: [R("amount", 0, 300, 80, { unit: "%" }), R("radius", 0.5, 5, 1, { step: 0.5, spatial: true, unit: "px" }), R("threshold", 0, 50, 2)], apply: sharpen },
  gamma: { id: "gamma", params: [R("gamma", 0.1, 4, 1.4, { step: 0.05 }), S("channel", ["all", "red", "green", "blue"])], apply: gamma },
  solarize: { id: "solarize", params: [R("threshold", 0, 255, 128)], apply: solarize },
  hueShift: { id: "hueShift", params: [R("hue", -180, 180, 90, { unit: "°" }), R("saturation", 0, 200, 100, { unit: "%" })], apply: hueShift },
  dither: { id: "dither", params: [S("method", ["floyd", "atkinson", "bayer"]), S("palette", ["mono", "color"]), R("levels", 2, 8, 2)], apply: dither },
  rgbSplit: { id: "rgbSplit", params: [R("offset", 0, 60, 8, { spatial: true, unit: "px" }), R("angle", 0, 360, 0, { unit: "°" })], apply: rgbSplit },
  adjust: { id: "adjust", params: [], apply: (d, v) => adjustPixels(d, v) },
};

export const EFFECT_IDS = Object.keys(EFFECTS).filter((k) => k !== "adjust");

export function defaults(fx: Effect): Values {
  return Object.fromEntries(fx.params.map((p) => [p.key, p.def]));
}

/** Apply steps in order. Returns the (possibly replaced) ImageData. */
export function runSteps(d: ImageData, steps: Step[], s: number): ImageData {
  for (const st of steps) {
    const fx = EFFECTS[st.id];
    if (!fx) continue;
    const r = fx.apply(d, st.v, s);
    if (r) d = r;
  }
  return d;
}
