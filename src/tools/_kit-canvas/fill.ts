// Flood fill (paint bucket) for raster tools. The pure part works on any { data, width, height } (ImageData or a
// plain object), so it runs in node tests and workers: floodMask finds the region, dilateMask grows it under soft
// line edges. maskToImageData turns the mask into fill pixels that the caller draws "behind" existing pixels
// (destination-over), so anti-aliased outlines keep their smooth edge instead of leaving a light halo.

export type Pixels = { data: Uint8ClampedArray; width: number; height: number };
export type Box = { x: number; y: number; w: number; h: number };

/** Parse "#rgb", "#rrggbb" or "#rrggbbaa" to [r, g, b, a]. */
export function hexToRgba(hex: string): [number, number, number, number] {
  let h = hex.replace("#", "").trim();
  if (h.length === 3 || h.length === 4) h = h.split("").map((ch) => ch + ch).join("");
  const n = parseInt(h.slice(0, 6), 16) || 0;
  const a = h.length >= 8 ? parseInt(h.slice(6, 8), 16) : 255;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

/**
 * The region connected to (x, y) whose colour is within `tolerance` (0-255, largest channel difference, alpha
 * included) of the start pixel. Fully transparent starts match any pixel with alpha <= tolerance. Returns a 0/1 mask
 * the size of the image, the pixel count, the bounding box and the start pixel's alpha.
 */
export function floodMask(img: Pixels, x: number, y: number, tolerance = 32): { mask: Uint8Array; count: number; box: Box | null; startAlpha: number } {
  const { width: W, height: H, data: d } = img;
  const mask = new Uint8Array(W * H);
  x = Math.floor(x);
  y = Math.floor(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return { mask, count: 0, box: null, startAlpha: 0 };
  const i0 = (y * W + x) * 4;
  const sr = d[i0],
    sg = d[i0 + 1],
    sb = d[i0 + 2],
    sa = d[i0 + 3];
  const match = (p: number) => {
    const i = p * 4;
    if (sa === 0) return d[i + 3] <= tolerance;
    return Math.abs(d[i] - sr) <= tolerance && Math.abs(d[i + 1] - sg) <= tolerance && Math.abs(d[i + 2] - sb) <= tolerance && Math.abs(d[i + 3] - sa) <= tolerance;
  };
  const stack: number[] = [x, y];
  let count = 0;
  let minX = W,
    minY = H,
    maxX = -1,
    maxY = -1;
  while (stack.length) {
    const cy = stack.pop()!;
    const cx = stack.pop()!;
    const row = cy * W;
    if (mask[row + cx] || !match(row + cx)) continue;
    let lx = cx;
    while (lx > 0 && !mask[row + lx - 1] && match(row + lx - 1)) lx--;
    let rx = cx;
    while (rx < W - 1 && !mask[row + rx + 1] && match(row + rx + 1)) rx++;
    for (let px = lx; px <= rx; px++) mask[row + px] = 1;
    count += rx - lx + 1;
    if (lx < minX) minX = lx;
    if (rx > maxX) maxX = rx;
    if (cy < minY) minY = cy;
    if (cy > maxY) maxY = cy;
    for (const ny of [cy - 1, cy + 1]) {
      if (ny < 0 || ny >= H) continue;
      const nrow = ny * W;
      let px = lx;
      while (px <= rx) {
        while (px <= rx && (mask[nrow + px] || !match(nrow + px))) px++;
        if (px > rx) break;
        stack.push(px, ny); // one seed per run
        while (px <= rx && !mask[nrow + px] && match(nrow + px)) px++;
      }
    }
  }
  return { mask, count, box: count ? { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 } : null, startAlpha: sa };
}

/** Grow a mask by `px` pixels (4-neighbour steps). Returns a new mask and the grown box. */
export function dilateMask(mask: Uint8Array, W: number, H: number, px: number, box: Box): { mask: Uint8Array; box: Box } {
  let cur = mask;
  let b = box;
  for (let k = 0; k < px; k++) {
    const next = cur.slice();
    const x0 = Math.max(0, b.x - 1),
      y0 = Math.max(0, b.y - 1),
      x1 = Math.min(W - 1, b.x + b.w),
      y1 = Math.min(H - 1, b.y + b.h);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const p = y * W + x;
        if (cur[p]) continue;
        if ((x > 0 && cur[p - 1]) || (x < W - 1 && cur[p + 1]) || (y > 0 && cur[p - W]) || (y < H - 1 && cur[p + W])) next[p] = 1;
      }
    cur = next;
    b = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  return { mask: cur, box: b };
}

/** Fill pixels for the masked part of `box` (an RGBA buffer box.w x box.h). */
export function maskToPixels(mask: Uint8Array, W: number, box: Box, color: readonly [number, number, number, number]): Uint8ClampedArray {
  const out = new Uint8ClampedArray(box.w * box.h * 4);
  for (let y = 0; y < box.h; y++)
    for (let x = 0; x < box.w; x++) {
      if (!mask[(box.y + y) * W + box.x + x]) continue;
      const i = (y * box.w + x) * 4;
      out[i] = color[0];
      out[i + 1] = color[1];
      out[i + 2] = color[2];
      out[i + 3] = color[3];
    }
  return out;
}
