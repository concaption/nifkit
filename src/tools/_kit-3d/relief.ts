// Image to relief (height map) solids and lithophanes, built on heightfield.ts. Pure: no DOM, no three.js.
import { adjust, blur, circleOutline, heartOutline, joinParts, outlineSheet, ring, sample, sheetSolid, type Gray } from "./heightfield";
import type { MeshPart, ModelData } from "./types";

/** Most vertices on the front surface; finer requests are coarsened to stay fast and printable. */
export const MAX_VERTS = 640_000;

function gridFor(w: number, h: number, step: number) {
  let s = Math.max(0.05, step);
  let nu = Math.round(w / s) + 1, nv = Math.round(h / s) + 1;
  while (nu * nv > MAX_VERTS) {
    s *= 1.1;
    nu = Math.round(w / s) + 1;
    nv = Math.round(h / s) + 1;
  }
  return { nu: Math.max(2, nu), nv: Math.max(2, nv), step: s };
}

/** Pre-filtered grey levels: smoothing, then tone. */
export function prepare(g: Gray, o: { smooth: number; contrast?: number; gamma?: number; brightness?: number; invert?: boolean; levels?: number }, pxPerStep = 1) {
  const r = o.smooth > 0 ? Math.max(1, o.smooth * Math.max(0.5, pxPerStep) * 0.6) : 0;
  return adjust(r ? blur(g, r, 2) : g, o);
}

/** u, v (0..1 over the image) for a point inside a box of size bw x bh centred at 0, image fitted to cover it. */
function coverUv(g: Gray, x: number, y: number, bw: number, bh: number) {
  const ia = g.w / g.h, ba = bw / bh;
  let sx = 1, sy = 1;
  if (ia > ba) sx = ba / ia;
  else sy = ia / ba;
  const u = 0.5 + (x / bw) * sx;
  const v = 0.5 - (y / bh) * sy;
  return [u, v] as const;
}

export type ReliefOptions = {
  shape: "rect" | "circle" | "keychain";
  /** Width in mm (diameter for a circle). */
  width: number;
  /** Relief height above the base, mm. */
  maxHeight: number;
  /** Solid base under the relief, mm. */
  base: number;
  /** Dark areas become high instead of light ones. */
  darkHigh: boolean;
  /** 0..10 */
  smooth: number;
  /** Mesh spacing in mm. */
  step: number;
  /** Raised border width in mm (0 = none). */
  border: number;
  contrast: number;
  gamma: number;
  /** Posterize into this many height steps (0 = smooth). */
  levels: number;
  /** Keyring hole diameter, mm. */
  hole: number;
};

export const RELIEF_DEFAULTS: ReliefOptions = {
  shape: "rect",
  width: 100,
  maxHeight: 4,
  base: 1.5,
  darkHigh: false,
  smooth: 1,
  step: 0.4,
  border: 0,
  contrast: 0,
  gamma: 1,
  levels: 0,
  hole: 5,
};

export function buildRelief(gray: Gray, o: ReliefOptions): { model: ModelData; step: number; size: [number, number] } {
  const W = Math.max(5, o.width);
  const base = Math.max(0.2, o.base);
  const H = o.shape === "circle" ? W : (W * gray.h) / gray.w;
  const g0 = prepare(gray, { smooth: o.smooth, contrast: o.contrast, gamma: o.gamma, invert: o.darkHigh, levels: o.levels }, (gray.w / W) * o.step);
  const parts: MeshPart[] = [];
  let step = o.step;
  if (o.shape === "circle") {
    const R = W / 2;
    const target = gridFor(Math.PI * W, R, o.step);
    step = target.step;
    const seg = Math.max(24, target.nu);
    const rings = Math.max(3, target.nv);
    const height = (x: number, y: number) => {
      if (o.border > 0 && Math.hypot(x, y) >= R - o.border - 1e-6) return o.maxHeight;
      const [u, v] = coverUv(g0, x, y, W, W);
      return sample(g0, u, v) * o.maxHeight;
    };
    parts.push(outlineSheet(circleOutline(R, seg), rings, height, base, "relief"));
  } else {
    const { nu, nv, step: s } = gridFor(W, H, o.step);
    step = s;
    const height = (x: number, y: number) => {
      if (o.border > 0 && (x < -W / 2 + o.border - 1e-6 || x > W / 2 - o.border + 1e-6 || y < -H / 2 + o.border - 1e-6 || y > H / 2 - o.border + 1e-6)) return o.maxHeight;
      const [u, v] = coverUv(g0, x, y, W, H);
      return sample(g0, u, v) * o.maxHeight;
    };
    parts.push(
      sheetSolid({
        nu,
        nv,
        top: (i, j) => {
          const x = -W / 2 + (i / (nu - 1)) * W, y = -H / 2 + (j / (nv - 1)) * H;
          return [x, y, base + height(x, y)];
        },
        flatBack: { z: 0, center: [0, 0] },
        name: "relief",
      }),
    );
    if (o.shape === "keychain") {
      const rIn = Math.max(1, o.hole / 2);
      const rOut = rIn + Math.max(2, Math.min(W, H) * 0.06);
      parts.push(ring(-W / 2 - rIn * 0.9, 0, rIn, rOut, 0, base));
    }
  }
  const part = parts.length > 1 ? joinParts(parts, "relief") : parts[0];
  return { model: { parts: [part], unit: "mm", up: "z" }, step, size: [W, H] };
}

/* ---------------------------------------------------------------- lithophanes */

export type LithoShape = "flat" | "arc" | "cylinder" | "lamp" | "heart";

export type LithoOptions = {
  shape: LithoShape;
  /** Image width in mm (arc length for curved shapes; circumference for cylinder and lamp). */
  width: number;
  /** Thinnest (brightest) and thickest (darkest) wall, mm. */
  minT: number;
  maxT: number;
  /** Positive (dark = thick, the normal lithophane) or negative. */
  negative: boolean;
  contrast: number;
  gamma: number;
  brightness: number;
  smooth: number;
  /** Mesh spacing in mm. */
  step: number;
  /** Frame width in mm (0 = none) and its thickness. */
  frame: number;
  frameT: number;
  /** Arc angle in degrees (arc shape). */
  arc: number;
  /** Lamp shade: top radius as a share of the bottom radius (0.4..1). */
  taper: number;
  /** Hanger loop on top (flat and heart). */
  hanger: boolean;
};

export const LITHO_DEFAULTS: LithoOptions = {
  shape: "flat",
  width: 100,
  minT: 0.8,
  maxT: 3,
  negative: false,
  contrast: 0,
  gamma: 1,
  brightness: 0,
  smooth: 0,
  step: 0.3,
  frame: 3,
  frameT: 4,
  arc: 120,
  taper: 0.75,
  hanger: false,
};

/** Light passing through `t` mm of white plastic, 0..1 (simple exponential attenuation, PLA-like). */
export const transmission = (t: number) => Math.exp(-1.35 * t);

export function buildLithophane(gray: Gray, o: LithoOptions): { model: ModelData; step: number; size: [number, number, number] } {
  const minT = Math.max(0.2, o.minT);
  const maxT = Math.max(minT + 0.1, o.maxT);
  const frame = Math.max(0, o.frame);
  const frameT = Math.max(maxT, o.frameT);
  // Image area plus frame on every side (frame only above and below for wrapped shapes).
  const iw = Math.max(10, o.width);
  const ih = (iw * gray.h) / gray.w;
  const wrapped = o.shape === "cylinder" || o.shape === "lamp";
  const W = wrapped ? iw : iw + 2 * frame;
  const Ht = ih + 2 * frame;
  const g = prepare(gray, { smooth: o.smooth, contrast: o.contrast, gamma: o.gamma, brightness: o.brightness }, (gray.w / iw) * o.step);
  // Thickness at a point of the sheet in image-plane mm (x from the left edge of W, y from the top of Ht).
  const thick = (x: number, y: number) => {
    const ix = wrapped ? x : x - frame, iy = y - frame;
    if (iy < -1e-6 || iy > ih + 1e-6 || ix < -1e-6 || ix > iw + 1e-6) return frameT;
    const lum = sample(g, ix / iw, iy / ih);
    const dark = o.negative ? lum : 1 - lum;
    return minT + dark * (maxT - minT);
  };
  const { nu, nv, step } = gridFor(W, Ht, o.step);
  const xs = (i: number) => (i / (wrapped ? nu : nu - 1)) * W;
  const ys = (j: number) => (j / (nv - 1)) * Ht;
  const parts: MeshPart[] = [];
  let size: [number, number, number];

  if (o.shape === "flat" || o.shape === "heart") {
    if (o.shape === "flat") {
      parts.push(
        sheetSolid({
          nu,
          nv,
          top: (i, j) => {
            const x = xs(i), y = ys(j);
            return [x - W / 2, Ht / 2 - y, thick(x, y)];
          },
          flatBack: { z: 0, center: [0, 0] },
          name: "lithophane",
        }),
      );
      size = [W, Ht, frameT];
    } else {
      const ol = heartOutline(iw, Math.max(120, Math.round((iw * 3.2) / step)));
      let minY = Infinity, maxY = -Infinity;
      for (const p of ol.points) {
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
      }
      const hh = maxY - minY;
      const rings = Math.max(3, Math.round(iw / 2 / step));
      // Distance to the outline approximated by the polar fraction (good enough for a frame band).
      const t2 = (x: number, y: number, f: number) => {
        if (frame > 0 && f >= 1 - frame / (iw / 2) - 1e-6) return frameT;
        const u = 0.5 + x / iw, v = (maxY - y) / hh;
        const lum = sample(g, u, v);
        return minT + (o.negative ? lum : 1 - lum) * (maxT - minT);
      };
      const n = ol.points.length;
      parts.push(
        sheetSolid({
          nu: n,
          nv: rings,
          wrapU: true,
          poleV0: true,
          top: (i, j) => {
            const f = j / (rings - 1);
            const p = ol.points[i % n];
            const x = p[0] * f, y = p[1] * f;
            return [x, y, t2(x, y, f)];
          },
          flatBack: { z: 0, center: [0, 0] },
          name: "lithophane",
        }),
      );
      size = [iw, hh, frameT];
    }
    if (o.hanger) {
      const topY = o.shape === "flat" ? Ht / 2 : size[1] / 2 + 2;
      const rIn = 2.5, rOut = 5;
      parts.push(ring(0, topY + rIn * 0.8, rIn, rOut, 0, Math.min(frameT, 3)));
    }
  } else if (o.shape === "arc") {
    const A = (Math.max(30, Math.min(300, o.arc)) * Math.PI) / 180;
    const R = W / A;
    const at = (x: number, y: number, d: number): [number, number, number] => {
      const phi = (x / W - 0.5) * A;
      const r = R + d;
      return [r * Math.sin(phi), R - r * Math.cos(phi), Ht - y];
    };
    parts.push(
      sheetSolid({
        nu,
        nv,
        top: (i, j) => at(xs(i), ys(j), thick(xs(i), ys(j))),
        bottom: (i, j) => at(xs(i), ys(j), 0),
        name: "lithophane",
      }),
    );
    size = [2 * (R + frameT) * Math.sin(Math.min(A, Math.PI) / 2), R, Ht];
  } else {
    // Cylinder or lamp shade: the image wraps all the way round; the radius may taper towards the top.
    const R0 = W / (2 * Math.PI);
    const taper = o.shape === "lamp" ? Math.min(1, Math.max(0.4, o.taper)) : 1;
    const at = (x: number, y: number, d: number): [number, number, number] => {
      const phi = (x / W) * Math.PI * 2;
      const r = R0 * (taper + (1 - taper) * (y / Ht)) + d;
      return [-r * Math.sin(phi), -r * Math.cos(phi), Ht - y];
    };
    parts.push(
      sheetSolid({
        nu,
        nv,
        wrapU: true,
        top: (i, j) => at(xs(i), ys(j), thick(xs(i), ys(j))),
        bottom: (i, j) => at(xs(i), ys(j), 0),
        name: "lithophane",
      }),
    );
    size = [2 * (R0 + frameT), 2 * (R0 + frameT), Ht];
  }
  const part = parts.length > 1 ? joinParts(parts, "lithophane") : parts[0];
  return { model: { parts: [part], unit: "mm", up: "z" }, step, size };
}

/**
 * Back-light colours per vertex for the preview: warm light dimmed by the wall thickness. Needs the solid built by
 * buildLithophane (thickness is the distance along z for flat shapes, radial for curved ones).
 */
export function backlightColors(m: ModelData, shape: LithoShape, o: LithoOptions): Float32Array {
  const p = m.parts[0];
  const pos = p.position;
  const out = new Float32Array(pos.length);
  const warm = [1, 0.86, 0.62];
  const iw = Math.max(10, o.width);
  const wrapped = shape === "cylinder" || shape === "lamp";
  const W = wrapped ? iw : iw + 2 * Math.max(0, o.frame);
  let R0 = 0, A = 0, Rarc = 0;
  if (wrapped) R0 = W / (2 * Math.PI);
  if (shape === "arc") {
    A = (Math.max(30, Math.min(300, o.arc)) * Math.PI) / 180;
    Rarc = W / A;
  }
  let maxZ = 0;
  for (let i = 2; i < pos.length; i += 3) maxZ = Math.max(maxZ, pos[i]);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    let t: number;
    if (shape === "flat" || shape === "heart") t = z;
    else if (shape === "arc") t = Math.hypot(x, y - Rarc) - Rarc;
    else {
      const taper = shape === "lamp" ? Math.min(1, Math.max(0.4, o.taper)) : 1;
      const yy = maxZ ? (maxZ - z) / maxZ : 0;
      const r = R0 * (taper + (1 - taper) * yy);
      t = Math.hypot(x, y) - r;
    }
    // Faces at the back surface (t ~ 0) take the colour of the front above them; using the local thickness for
    // every vertex makes the back and the front agree closely enough for a preview.
    const k = transmission(Math.max(0, t));
    out[i] = warm[0] * k;
    out[i + 1] = warm[1] * k;
    out[i + 2] = warm[2] * k;
  }
  return out;
}
