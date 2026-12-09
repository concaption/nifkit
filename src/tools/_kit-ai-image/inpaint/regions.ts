// Mask geometry for the object remover (own code, MIT): connected regions of the brushed mask, the crop of
// surrounding context each region is inpainted in (so a 48-megapixel photo is never pushed through the model
// whole), and a feathered alpha for blending the result back at full resolution.

export type Box = { x: number; y: number; w: number; h: number };

/** Bounding boxes of the 8-connected mask regions (mask: 1 = remove), merged when their padded boxes touch. */
export function regions(mask: Uint8Array, w: number, h: number, mergePad = 24): Box[] {
  const seen = new Uint8Array(w * h);
  const boxes: Box[] = [];
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!mask[i] || seen[i]) continue;
    let x0 = w,
      y0 = h,
      x1 = -1,
      y1 = -1;
    stack.push(i);
    seen[i] = 1;
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w,
        y = (p - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const q = yy * w + xx;
          if (mask[q] && !seen[q]) {
            seen[q] = 1;
            stack.push(q);
          }
        }
      }
    }
    boxes.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
  }
  return mergeBoxes(boxes, mergePad);
}

const touch = (a: Box, b: Box, pad: number) => a.x - pad < b.x + b.w && b.x - pad < a.x + a.w && a.y - pad < b.y + b.h && b.y - pad < a.y + a.h;
export function mergeBoxes(input: Box[], pad: number): Box[] {
  const boxes = input.map((b) => ({ ...b }));
  for (let changed = true; changed; ) {
    changed = false;
    outer: for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        if (!touch(boxes[i], boxes[j], pad)) continue;
        const a = boxes[i],
          b = boxes[j];
        const x = Math.min(a.x, b.x),
          y = Math.min(a.y, b.y);
        boxes[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
        boxes.splice(j, 1);
        changed = true;
        break outer;
      }
    }
  }
  return boxes;
}

/**
 * The context crop for one region: the box grown by its own size (at least `minSide` across when the image allows,
 * so small objects keep enough surroundings at the model's 512 px), clamped to the image.
 */
export function cropFor(b: Box, W: number, H: number, minSide = 512): Box {
  const grow = Math.max(b.w, b.h) * 0.6 + 32;
  let x0 = b.x - grow,
    y0 = b.y - grow,
    x1 = b.x + b.w + grow,
    y1 = b.y + b.h + grow;
  const want = Math.max(minSide, x1 - x0, y1 - y0);
  // Square it up around the centre, then clamp (shifting before cutting, so it keeps its size when possible).
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  const sw = Math.min(W, want),
    sh = Math.min(H, want);
  x0 = Math.round(Math.min(Math.max(0, cx - sw / 2), W - sw));
  y0 = Math.round(Math.min(Math.max(0, cy - sh / 2), H - sh));
  x1 = Math.min(W, x0 + Math.round(sw));
  y1 = Math.min(H, y0 + Math.round(sh));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Dilate a binary mask by r pixels (square structuring element, separable). */
export function dilate(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  if (r <= 0) return m.slice();
  const tmp = new Uint8Array(w * h);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    // Two passes: distance to the nearest set pixel on the left and on the right.
    let prev = -1e9;
    const row = y * w;
    const left = new Int32Array(w);
    for (let x = 0; x < w; x++) {
      if (m[row + x]) prev = x;
      left[x] = prev;
    }
    prev = 1e9;
    for (let x = w - 1; x >= 0; x--) {
      if (m[row + x]) prev = x;
      tmp[row + x] = x - left[x] <= r || prev - x <= r ? 1 : 0;
    }
  }
  for (let x = 0; x < w; x++) {
    let prev = -1e9;
    const up = new Int32Array(h);
    for (let y = 0; y < h; y++) {
      if (tmp[y * w + x]) prev = y;
      up[y] = prev;
    }
    prev = 1e9;
    for (let y = h - 1; y >= 0; y--) {
      if (tmp[y * w + x]) prev = y;
      out[y * w + x] = y - up[y] <= r || prev - y <= r ? 1 : 0;
    }
  }
  return out;
}

/** Feathered blend weights 0..1: the mask grown by `grow` px, then box-blurred by `soft` px (twice, near-Gaussian). */
export function feather(m: Uint8Array, w: number, h: number, grow: number, soft: number): Float32Array {
  const d = dilate(m, w, h, grow);
  let a: Float32Array = Float32Array.from(d);
  if (soft > 0) for (let k = 0; k < 2; k++) a = boxBlur(a, w, h, soft);
  // Never let the blend fall below 1 inside the brushed area itself.
  for (let i = 0; i < a.length; i++) if (m[i]) a[i] = 1;
  return a;
}
function boxBlur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) s += src[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s / n;
      s += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Blend `fill` over `base` (both RGBA, same size) with weights `a`. Writes into base. */
export function blend(base: Uint8ClampedArray, fill: Uint8ClampedArray, a: Float32Array) {
  for (let i = 0, p = 0; i < a.length; i++, p += 4) {
    const t = a[i];
    if (t <= 0) continue;
    if (t >= 1) {
      base[p] = fill[p];
      base[p + 1] = fill[p + 1];
      base[p + 2] = fill[p + 2];
    } else {
      base[p] = base[p] + (fill[p] - base[p]) * t;
      base[p + 1] = base[p + 1] + (fill[p + 1] - base[p + 1]) * t;
      base[p + 2] = base[p + 2] + (fill[p + 2] - base[p + 2]) * t;
    }
  }
}

/** Fit a crop of cw x ch into a size x size square without distortion; returns the scaled size. */
export function fitSquare(cw: number, ch: number, size = 512) {
  const s = size / Math.max(cw, ch);
  return { s, w: Math.max(1, Math.round(cw * s)), h: Math.max(1, Math.round(ch * s)) };
}

/** Symmetric reflection of index i into [0, n) (numpy 'symmetric'). */
function refl(i: number, n: number): number {
  const p = 2 * n;
  const k = ((i % p) + p) % p;
  return k < n ? k : p - 1 - k;
}

/** Pad an RGB float planar image (3 x ih x iw inside size x size) by mirroring, so the model sees no black borders. */
export function mirrorPad(planes: Float32Array, size: number, iw: number, ih: number, channels: number) {
  for (let c = 0; c < channels; c++) {
    const o = c * size * size;
    for (let y = 0; y < size; y++) {
      const sy = y < ih ? y : refl(y, ih);
      for (let x = 0; x < size; x++) {
        if (y < ih && x < iw) continue;
        const sx = x < iw ? x : refl(x, iw);
        planes[o + y * size + x] = planes[o + sy * size + sx];
      }
    }
  }
}
