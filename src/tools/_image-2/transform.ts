// Geometry pipeline for the batch tools: rotate -> flip -> crop to ratio -> frame -> resize.
import { ctx2d, newCanvas, type OutType } from "./canvas";

export type Gravity = "center" | "start" | "end";
export type TransformOpts = {
  rotate?: number;
  flipH?: boolean;
  flipV?: boolean;
  ratio?: [number, number] | null;
  gravity?: Gravity;
  pad?: number; // % of the shorter side
  bg?: string | null; // fill for rotated corners and frame; null = transparent
  width?: number; // 0 = keep
};

export function transform(src: HTMLCanvasElement, o: TransformOpts) {
  let cv = src;
  const rot = o.rotate ?? 0;
  if (rot % 360 !== 0 || o.flipH || o.flipV) {
    const a = (rot * Math.PI) / 180;
    const cos = Math.abs(Math.cos(a)),
      sin = Math.abs(Math.sin(a));
    const w = Math.round(cv.width * cos + cv.height * sin),
      h = Math.round(cv.width * sin + cv.height * cos);
    const out = newCanvas(w, h);
    const x = ctx2d(out);
    if (o.bg && rot % 90 !== 0) {
      x.fillStyle = o.bg;
      x.fillRect(0, 0, w, h);
    }
    x.imageSmoothingQuality = "high";
    x.translate(w / 2, h / 2);
    x.rotate(a);
    x.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
    x.drawImage(cv, -cv.width / 2, -cv.height / 2);
    cv = out;
  }
  if (o.ratio) {
    const [rw, rh] = o.ratio;
    const target = rw / rh,
      cur = cv.width / cv.height;
    let cw = cv.width,
      ch = cv.height;
    if (cur > target) cw = Math.round(ch * target);
    else ch = Math.round(cw / target);
    const g = o.gravity ?? "center";
    const f = g === "start" ? 0 : g === "end" ? 1 : 0.5;
    const sx = Math.round((cv.width - cw) * f),
      sy = Math.round((cv.height - ch) * f);
    const out = newCanvas(cw, ch);
    ctx2d(out).drawImage(cv, sx, sy, cw, ch, 0, 0, cw, ch);
    cv = out;
  }
  if (o.pad) {
    const p = Math.round((Math.min(cv.width, cv.height) * o.pad) / 100);
    const out = newCanvas(cv.width + 2 * p, cv.height + 2 * p);
    const x = ctx2d(out);
    if (o.bg) {
      x.fillStyle = o.bg;
      x.fillRect(0, 0, out.width, out.height);
    }
    x.drawImage(cv, p, p);
    cv = out;
  }
  if (o.width && o.width !== cv.width) {
    const out = newCanvas(o.width, (cv.height * o.width) / cv.width);
    const x = ctx2d(out);
    x.imageSmoothingQuality = "high";
    x.drawImage(cv, 0, 0, out.width, out.height);
    cv = out;
  }
  return cv;
}

export const RATIOS = ["1:1", "4:5", "3:4", "2:3", "9:16", "16:9", "4:3", "3:2", "5:4", "21:9", "1.91:1"];
export const parseRatio = (s: string): [number, number] | null => {
  const m = s.match(/^\s*(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)\s*$/);
  return m && +m[1] > 0 && +m[2] > 0 ? [+m[1], +m[2]] : null;
};

/** "keep" maps PNG/JPG/WebP to themselves and anything else (AVIF, GIF, BMP) to PNG. */
export function pickType(file: File, sel: string): OutType {
  if (sel !== "keep") return sel as OutType;
  return (["image/png", "image/jpeg", "image/webp"].includes(file.type) ? file.type : "image/png") as OutType;
}
