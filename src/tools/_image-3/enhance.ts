// Photo enhancement maths: per-channel levels, white balance, exposure, tone curve, contrast,
// saturation/vibrance and an unsharp mask. Tone + colour run through 256-entry LUTs per channel,
// so a 12 MP photo takes a fraction of a second. Work is chunked by rows with yields.

export type Params = {
  auto: boolean;
  exposure: number; // -100..100  (+-1 EV)
  contrast: number; // -100..100
  highlights: number; // -100..100
  shadows: number; // -100..100
  saturation: number; // -100..100
  vibrance: number; // -100..100
  warmth: number; // -100..100
  tint: number; // -100..100
  sharpen: number; // 0..100
};

export const NEUTRAL: Params = { auto: false, exposure: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, vibrance: 0, warmth: 0, tint: 0, sharpen: 0 };

/** What auto levels measured: black and white points per channel (0..255). */
export type Analysis = { bp: [number, number, number]; wp: [number, number, number]; mean: number };

const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));

export function analyze(d: ImageData): Analysis {
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const px = d.data;
  const step = Math.max(1, Math.floor(px.length / 4 / 400_000)) * 4;
  let n = 0,
    sum = 0;
  for (let i = 0; i < px.length; i += step) {
    if (px[i + 3] < 8) continue;
    hist[0][px[i]]++;
    hist[1][px[i + 1]]++;
    hist[2][px[i + 2]]++;
    sum += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    n++;
  }
  const pct = (h: Uint32Array, p: number) => {
    const want = n * p;
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += h[v];
      if (acc >= want) return v;
    }
    return 255;
  };
  const bp = hist.map((h) => Math.min(60, pct(h, 0.004))) as [number, number, number];
  const wp = hist.map((h) => Math.max(190, pct(h, 0.996))) as [number, number, number];
  return { bp, wp, mean: n ? sum / n / 255 : 0.5 };
}

/** One-click settings: levels plus gentle contrast, colour and sharpening, brighter for dark photos. */
export function autoParams(a: Analysis): Params {
  // Mean brightness after the levels stretch, roughly.
  const lo = (a.bp[0] + a.bp[1] + a.bp[2]) / 3;
  const hi = (a.wp[0] + a.wp[1] + a.wp[2]) / 3;
  const m = Math.min(1, Math.max(0, (a.mean * 255 - lo) / Math.max(1, hi - lo)));
  const exposure = m < 0.42 ? Math.round(Math.min(45, (0.46 - m) * 160)) : m > 0.62 ? -Math.round(Math.min(30, (m - 0.58) * 120)) : 0;
  return { auto: true, exposure, contrast: 12, highlights: -15, shadows: m < 0.45 ? 25 : 12, saturation: 5, vibrance: 22, warmth: 0, tint: 0, sharpen: 30 };
}

function luts(p: Params, a: Analysis | null) {
  const out = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
  const ev = Math.pow(2, p.exposure / 100);
  const k = p.contrast / 100;
  const sh = p.shadows / 100;
  const hl = p.highlights / 100;
  // Warmth moves red/blue apart, tint moves green against magenta.
  const gain = [1 + p.warmth * 0.0018 + p.tint * 0.0006, 1 - p.tint * 0.0016, 1 - p.warmth * 0.0018 + p.tint * 0.0006];
  for (let c = 0; c < 3; c++) {
    const bp = p.auto && a ? a.bp[c] : 0;
    const wp = p.auto && a ? a.wp[c] : 255;
    for (let x = 0; x < 256; x++) {
      let v = (x - bp) / Math.max(1, wp - bp);
      v = Math.min(1, Math.max(0, v));
      v *= gain[c] * ev;
      v = Math.min(1, Math.max(0, v));
      v += sh * 1.1 * v * (1 - v) * (1 - v);
      v += hl * 1.1 * v * v * (1 - v);
      v = Math.min(1, Math.max(0, v));
      // More contrast: smooth S-curve that keeps 0 and 1 in place. Less: pull towards mid grey.
      if (k > 0) v = v < 0.5 ? 0.5 * Math.pow(2 * v, 1 + k) : 1 - 0.5 * Math.pow(2 * (1 - v), 1 + k);
      else if (k < 0) v = 0.5 + (v - 0.5) * (1 + k * 0.6);
      out[c][x] = Math.round(v * 255);
    }
  }
  return out;
}

/** Apply everything to a copy of `src`. */
export async function enhance(src: ImageData, p: Params, a: Analysis | null, onProgress?: (f: number) => void, chunked = true): Promise<ImageData> {
  const { width: w, height: h } = src;
  const out = new ImageData(new Uint8ClampedArray(src.data), w, h);
  const d = out.data;
  const [lr, lg, lb] = luts(p, a);
  const sat = 1 + p.saturation / 100;
  const vib = p.vibrance / 100;
  const rowsPer = Math.max(1, Math.floor(600_000 / w));
  for (let y0 = 0; y0 < h; y0 += rowsPer) {
    const end = Math.min(h, y0 + rowsPer) * w * 4;
    for (let i = y0 * w * 4; i < end; i += 4) {
      let r = lr[d[i]],
        g = lg[d[i + 1]],
        b = lb[d[i + 2]];
      if (sat !== 1 || vib) {
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        const mx = Math.max(r, g, b),
          mn = Math.min(r, g, b);
        const cur = mx ? (mx - mn) / mx : 0;
        const f = sat * (1 + vib * (1 - cur) * (vib > 0 ? 1 : 0.6));
        r = l + (r - l) * f;
        g = l + (g - l) * f;
        b = l + (b - l) * f;
      }
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
    onProgress?.((p.sharpen ? 0.6 : 1) * (Math.min(h, y0 + rowsPer) / h));
    if (chunked) await yieldUI();
  }
  if (p.sharpen > 0) await sharpen(out, p.sharpen / 100, Math.max(1, Math.round(Math.max(w, h) / 1600)), (f) => onProgress?.(0.6 + 0.4 * f), chunked);
  return out;
}

/** Unsharp mask: out = v + amount * (v - boxblur(v)), radius r, on RGB. */
async function sharpen(img: ImageData, amount: number, r: number, onProgress: (f: number) => void, chunked: boolean) {
  const { width: w, height: h, data: d } = img;
  // 8-bit buffers keep a 24 MP photo at ~150 MB instead of 600 MB.
  const tmp = new Uint8ClampedArray(w * h * 3);
  const blur = new Uint8ClampedArray(w * h * 3);
  const win = 2 * r + 1;
  // Horizontal pass
  for (let y = 0; y < h; y++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += d[(y * w + Math.min(w - 1, Math.max(0, k))) * 4 + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * 3 + c] = acc / win;
        const add = Math.min(w - 1, x + r + 1),
          sub = Math.max(0, x - r);
        acc += d[(y * w + add) * 4 + c] - d[(y * w + sub) * 4 + c];
      }
    }
    if (chunked && y % 256 === 255) {
      onProgress((y / h) * 0.5);
      await yieldUI();
    }
  }
  // Vertical pass
  for (let x = 0; x < w; x++) {
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      for (let k = -r; k <= r; k++) acc += tmp[(Math.min(h - 1, Math.max(0, k)) * w + x) * 3 + c];
      for (let y = 0; y < h; y++) {
        blur[(y * w + x) * 3 + c] = acc / win;
        const add = Math.min(h - 1, y + r + 1),
          sub = Math.max(0, y - r);
        acc += tmp[(add * w + x) * 3 + c] - tmp[(sub * w + x) * 3 + c];
      }
    }
    if (chunked && x % 256 === 255) {
      onProgress(0.5 + (x / w) * 0.4);
      await yieldUI();
    }
  }
  const k = amount * 1.6;
  for (let i = 0, j = 0; i < d.length; i += 4, j += 3) {
    d[i] = d[i] + k * (d[i] - blur[j]);
    d[i + 1] = d[i + 1] + k * (d[i + 1] - blur[j + 1]);
    d[i + 2] = d[i + 2] + k * (d[i + 2] - blur[j + 2]);
  }
  onProgress(1);
}
