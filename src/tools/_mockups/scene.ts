// Helpers for placing flat artwork (cards, posters) into a scene.
import { ctx2d, fitted, newCanvas, projector, roundRect, warp, type Img, type Pt, type V3 } from "./canvas";

/** A printed sheet: artwork cropped to the sheet, optional rounded corners, a faint paper sheen. */
export function sheet(img: Img, w: number, h: number, radius: number, fit: "cover" | "contain" = "cover", bg = "#ffffff") {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  x.save();
  roundRect(x, 0, 0, c.width, c.height, radius);
  x.clip();
  x.fillStyle = bg;
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(fitted(img, c.width, c.height, fit, bg), 0, 0);
  const g = x.createLinearGradient(0, 0, c.width, c.height);
  g.addColorStop(0, "rgba(255,255,255,0.10)");
  g.addColorStop(0.5, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(0,0,0,0.06)");
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  x.restore();
  return c;
}

export type Shadow = { blur: number; dy: number; dx?: number; alpha?: number };

/** Draws a canvas centred at (cx, cy), rotated by `deg`, with a drop shadow. */
export function placeFlat(x: CanvasRenderingContext2D, img: HTMLCanvasElement, cx: number, cy: number, deg: number, sh: Shadow) {
  x.save();
  x.translate(cx, cy);
  x.rotate((deg * Math.PI) / 180);
  x.shadowColor = `rgba(15,23,42,${sh.alpha ?? 0.35})`;
  x.shadowBlur = sh.blur;
  x.shadowOffsetX = sh.dx ?? 0;
  x.shadowOffsetY = sh.dy;
  x.drawImage(img, -img.width / 2, -img.height / 2);
  x.restore();
}

/** Projects a w x h rectangle lying on a table (rotated `deg` in its plane) and returns its screen quad. */
export function tableQuad(w: number, h: number, cx: number, cy: number, deg: number, pitch: number, dist: number): Pt[] {
  const a = (deg * Math.PI) / 180;
  const P = projector(0, pitch, dist);
  const pts: V3[] = [
    [-w / 2, -h / 2, 0],
    [w / 2, -h / 2, 0],
    [w / 2, h / 2, 0],
    [-w / 2, h / 2, 0],
  ].map(([px, py]) => [px * Math.cos(a) - py * Math.sin(a), px * Math.sin(a) + py * Math.cos(a), 0] as V3);
  // Lay it down: the card's y axis becomes depth.
  return pts.map(([px, py]) => {
    const [sx, sy] = P([px, 0, -py]);
    return [cx + sx, cy + sy] as Pt;
  });
}

/** Warps a canvas onto a quad on its own layer, then composites it with a shadow. */
export function placeQuad(x: CanvasRenderingContext2D, img: HTMLCanvasElement, q: Pt[], sh: Shadow, steps = 20) {
  const W = x.canvas.width,
    H = x.canvas.height;
  const layer = newCanvas(W, H);
  warp(ctx2d(layer), img, q, steps);
  x.save();
  x.shadowColor = `rgba(15,23,42,${sh.alpha ?? 0.35})`;
  x.shadowBlur = sh.blur;
  x.shadowOffsetX = sh.dx ?? 0;
  x.shadowOffsetY = sh.dy;
  x.drawImage(layer, 0, 0);
  x.restore();
}
