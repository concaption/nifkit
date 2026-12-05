// Canvas helpers for the mockups pack: images, rounded shapes, perspective warps, textures.

export type Pt = [number, number];

export function newCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement) {
  const x = c.getContext("2d");
  if (!x) throw new Error("Canvas unavailable");
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  return x;
}

export type Img = HTMLImageElement | HTMLCanvasElement;
export const iw = (i: Img) => (i instanceof HTMLImageElement ? i.naturalWidth : i.width);
export const ih = (i: Img) => (i instanceof HTMLImageElement ? i.naturalHeight : i.height);

export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // Decoded pixels stay available after the URL is revoked.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

export function roundRect(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number | number[]) {
  const [a, b, c, d] = Array.isArray(r) ? r : [r, r, r, r];
  const m = Math.min(w, h) / 2;
  const tl = Math.min(a, m),
    tr = Math.min(b, m),
    br = Math.min(c, m),
    bl = Math.min(d, m);
  x.beginPath();
  x.moveTo(l + tl, t);
  x.lineTo(l + w - tr, t);
  x.quadraticCurveTo(l + w, t, l + w, t + tr);
  x.lineTo(l + w, t + h - br);
  x.quadraticCurveTo(l + w, t + h, l + w - br, t + h);
  x.lineTo(l + bl, t + h);
  x.quadraticCurveTo(l, t + h, l, t + h - bl);
  x.lineTo(l, t + tl);
  x.quadraticCurveTo(l, t, l + tl, t);
  x.closePath();
}

/** Draws an image into a box, either filling it (cover) or fitting it (contain). */
export function drawFit(x: CanvasRenderingContext2D, img: Img, l: number, t: number, w: number, h: number, mode: "cover" | "contain" = "cover", alignTop = false) {
  const s = mode === "cover" ? Math.max(w / iw(img), h / ih(img)) : Math.min(w / iw(img), h / ih(img));
  const dw = iw(img) * s,
    dh = ih(img) * s;
  x.drawImage(img, l + (w - dw) / 2, t + (alignTop && mode === "cover" ? 0 : (h - dh) / 2), dw, dh);
}

/** Renders an image cropped/fitted to an exact pixel size (used as a texture for warps). */
export function fitted(img: Img, w: number, h: number, mode: "cover" | "contain" = "cover", bg?: string, alignTop = false) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  if (bg) {
    x.fillStyle = bg;
    x.fillRect(0, 0, c.width, c.height);
  }
  drawFit(x, img, 0, 0, c.width, c.height, mode, alignTop);
  return c;
}

// ---------- Perspective ----------

/** 3x3 homography mapping the unit square to the quad p0 (top-left), p1 (top-right), p2 (bottom-right), p3 (bottom-left). */
export function squareToQuad(q: Pt[]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2,
    dx2 = x3 - x2,
    dy1 = y1 - y2,
    dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3,
    sy = y0 - y1 + y2 - y3;
  let g = 0,
    h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  const a = x1 - x0 + g * x1,
    b = x3 - x0 + h * x3,
    c = x0;
  const d = y1 - y0 + g * y1,
    e = y3 - y0 + h * y3,
    f = y0;
  return (u: number, v: number): Pt => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
  };
}

function affine(x: CanvasRenderingContext2D, s: Pt[], d: Pt[]) {
  const [[sx0, sy0], [sx1, sy1], [sx2, sy2]] = s;
  const [[dx0, dy0], [dx1, dy1], [dx2, dy2]] = d;
  const den = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
  if (Math.abs(den) < 1e-12) return false;
  const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / den;
  const b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / den;
  const c = ((dx2 - dx0) * (sx1 - sx0) - (dx1 - dx0) * (sx2 - sx0)) / den;
  const dd = ((dy2 - dy0) * (sx1 - sx0) - (dy1 - dy0) * (sx2 - sx0)) / den;
  const e = dx0 - a * sx0 - c * sy0;
  const f = dy0 - b * sx0 - dd * sy0;
  x.transform(a, b, c, dd, e, f);
  return true;
}

/** Draws `img` (or a canvas) onto a quad with true perspective, by splitting it into small affine triangles. */
export function warp(x: CanvasRenderingContext2D, img: Img, q: Pt[], steps = 20) {
  const H = squareToQuad(q);
  const W = iw(img),
    Hh = ih(img);
  const grid: Pt[][] = [];
  for (let j = 0; j <= steps; j++) {
    const row: Pt[] = [];
    for (let i = 0; i <= steps; i++) row.push(H(i / steps, j / steps));
    grid.push(row);
  }
  // Expand each triangle a little so neighbours overlap and no hairline seams show.
  const grow = (tri: Pt[], by: number): Pt[] => {
    const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3,
      cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
    return tri.map(([px, py]) => {
      const dx = px - cx,
        dy = py - cy;
      const l = Math.hypot(dx, dy) || 1;
      return [px + (dx / l) * by, py + (dy / l) * by] as Pt;
    });
  };
  const m = x.getTransform();
  const by = 1.6 / Math.max(1e-6, Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)));
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++) {
      const s00: Pt = [(i / steps) * W, (j / steps) * Hh],
        s10: Pt = [((i + 1) / steps) * W, (j / steps) * Hh],
        s01: Pt = [(i / steps) * W, ((j + 1) / steps) * Hh],
        s11: Pt = [((i + 1) / steps) * W, ((j + 1) / steps) * Hh];
      const d00 = grid[j][i],
        d10 = grid[j][i + 1],
        d01 = grid[j + 1][i],
        d11 = grid[j + 1][i + 1];
      for (const [s, d] of [
        [
          [s00, s10, s11],
          [d00, d10, d11],
        ],
        [
          [s00, s11, s01],
          [d00, d11, d01],
        ],
      ] as [Pt[], Pt[]][]) {
        const g = grow(d, by);
        x.save();
        x.beginPath();
        x.moveTo(g[0][0], g[0][1]);
        x.lineTo(g[1][0], g[1][1]);
        x.lineTo(g[2][0], g[2][1]);
        x.closePath();
        x.clip();
        if (affine(x, s, d)) x.drawImage(img, 0, 0);
        x.restore();
      }
    }
  }
}

export function quadPath(x: CanvasRenderingContext2D, q: Pt[]) {
  x.beginPath();
  x.moveTo(q[0][0], q[0][1]);
  for (let i = 1; i < q.length; i++) x.lineTo(q[i][0], q[i][1]);
  x.closePath();
}

// ---------- 3D projection (for boxes such as books) ----------

export type V3 = [number, number, number];
export function projector(yaw: number, pitch: number, dist: number) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  return ([px, py, pz]: V3): Pt => {
    // Rotate around Y, then around X, then perspective-divide.
    const x1 = px * cy + pz * sy;
    const z1 = -px * sy + pz * cy;
    const y2 = py * cp - z1 * sp;
    const z2 = py * sp + z1 * cp;
    const k = dist / (dist + z2);
    return [x1 * k, y2 * k];
  };
}

// ---------- Colours and textures ----------

export function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h.padEnd(6, "0").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function shade(hex: string, amt: number) {
  const [r, g, b] = hexRgb(hex);
  const f = (v: number) => Math.round(Math.max(0, Math.min(255, amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}
export const lum = (hex: string) => {
  const [r, g, b] = hexRgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

/** Deterministic PRNG so the preview and the 2x export draw identical textures. */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Adds fine grain noise over a rectangle (cheap: a small tile repeated). */
export function grain(x: CanvasRenderingContext2D, w: number, h: number, alpha = 0.06, seed = 7) {
  const tile = newCanvas(160, 160);
  const tx = ctx2d(tile);
  const id = tx.createImageData(160, 160);
  const r = seeded(seed);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = r() * 255;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 255 * alpha;
  }
  tx.putImageData(id, 0, 0);
  const p = x.createPattern(tile, "repeat");
  if (!p) return;
  x.save();
  x.fillStyle = p;
  x.fillRect(0, 0, w, h);
  x.restore();
}

export type Surface = "wood" | "marble" | "concrete" | "linen" | "solid";

/** Paints a desk / table surface into the whole canvas. Sizes are in design units times `s`. */
export function surface(x: CanvasRenderingContext2D, w: number, h: number, kind: Surface, color: string, s: number) {
  const r = seeded(11);
  x.save();
  if (kind === "wood") {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    const plank = 180 * s;
    for (let y0 = 0; y0 < h; y0 += plank) {
      const tone = (r() - 0.5) * 0.16;
      x.fillStyle = shade(color, tone);
      x.fillRect(0, y0, w, plank);
      // Grain lines.
      x.lineWidth = Math.max(0.6, 1.2 * s);
      for (let k = 0; k < 22; k++) {
        const yy = y0 + r() * plank;
        const amp = (2 + r() * 6) * s,
          freq = 0.002 + r() * 0.004;
        x.strokeStyle = shade(color, -0.12 - r() * 0.12).replace("rgb", "rgba").replace(")", `,${0.25 + r() * 0.3})`);
        x.beginPath();
        for (let xx = 0; xx <= w; xx += 12 * s) {
          const yv = yy + Math.sin(xx * freq / s + k) * amp;
          if (xx === 0) x.moveTo(xx, yv);
          else x.lineTo(xx, yv);
        }
        x.stroke();
      }
      x.fillStyle = "rgba(0,0,0,0.18)";
      x.fillRect(0, y0, w, Math.max(1, 1.5 * s));
    }
    grain(x, w, h, 0.05, 3);
  } else if (kind === "marble") {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    const g = x.createRadialGradient(w * 0.3, h * 0.2, 0, w * 0.5, h * 0.5, Math.max(w, h));
    g.addColorStop(0, "rgba(255,255,255,0.35)");
    g.addColorStop(1, "rgba(0,0,0,0.06)");
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
    x.lineCap = "round";
    for (let v = 0; v < 14; v++) {
      let px = r() * w,
        py = r() * h;
      const ang0 = r() * Math.PI;
      x.strokeStyle = `rgba(90,90,100,${0.08 + r() * 0.18})`;
      x.lineWidth = (0.6 + r() * 2.4) * s;
      x.beginPath();
      x.moveTo(px, py);
      let ang = ang0;
      for (let k = 0; k < 60; k++) {
        ang += (r() - 0.5) * 0.7;
        px += Math.cos(ang) * 22 * s;
        py += Math.sin(ang) * 22 * s;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    grain(x, w, h, 0.03, 5);
  } else if (kind === "concrete") {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    for (let k = 0; k < 60; k++) {
      const cx = r() * w,
        cy = r() * h,
        rad = (40 + r() * 160) * s;
      const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const d = r() > 0.5;
      g.addColorStop(0, d ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }
    grain(x, w, h, 0.12, 9);
  } else if (kind === "linen") {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
    const step = Math.max(1.5, 3 * s);
    x.lineWidth = Math.max(0.5, 0.8 * s);
    for (let y0 = 0; y0 < h; y0 += step) {
      x.strokeStyle = `rgba(0,0,0,${0.03 + r() * 0.04})`;
      x.beginPath();
      x.moveTo(0, y0);
      x.lineTo(w, y0);
      x.stroke();
    }
    for (let x0 = 0; x0 < w; x0 += step) {
      x.strokeStyle = `rgba(255,255,255,${0.03 + r() * 0.05})`;
      x.beginPath();
      x.moveTo(x0, 0);
      x.lineTo(x0, h);
      x.stroke();
    }
    grain(x, w, h, 0.05, 13);
  } else {
    x.fillStyle = color;
    x.fillRect(0, 0, w, h);
  }
  // Soft vignette like a real photo.
  const v = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.22)");
  x.fillStyle = v;
  x.fillRect(0, 0, w, h);
  x.restore();
}

export type Backdrop = { mode: "none" | "solid" | "gradient"; c1: string; c2: string };
export function paintBackdrop(x: CanvasRenderingContext2D, w: number, h: number, b: Backdrop) {
  if (b.mode === "solid") {
    x.fillStyle = b.c1;
    x.fillRect(0, 0, w, h);
  } else if (b.mode === "gradient") {
    const g = x.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, b.c1);
    g.addColorStop(1, b.c2);
    x.fillStyle = g;
    x.fillRect(0, 0, w, h);
  }
}

export function encodePng(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/png"));
}
