// Image helpers for the design pack (group B).
import { cvdFn, type CVD } from "./color";
import { fileBitmap } from "./ui";

export const CVD_TYPES: CVD[] = ["protanopia", "deuteranopia", "tritanopia", "achromatopsia", "protanomaly", "deuteranomaly", "tritanomaly"];

const yieldTick = () => new Promise((r) => setTimeout(r, 0));

/** Apply a CVD simulation to ImageData in place, yielding every ~250k pixels. */
export async function simulate(img: ImageData, kind: CVD) {
  const f = cvdFn(kind);
  const d = img.data;
  const cache = new Map<number, number>();
  for (let i = 0; i < d.length; i += 4) {
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    let v = cache.get(key);
    if (v === undefined) {
      const [r, g, b] = f(d[i], d[i + 1], d[i + 2]);
      v = (r << 16) | (g << 8) | b;
      if (cache.size < 500_000) cache.set(key, v);
    }
    d[i] = v >> 16;
    d[i + 1] = (v >> 8) & 255;
    d[i + 2] = v & 255;
    if ((i & 0xfffff) === 0) await yieldTick();
  }
  return img;
}

/** Draw a file to a canvas, scaled so the long side <= max (0 = original). */
export async function fileToCanvas(file: Blob, max = 0) {
  const bmp = await fileBitmap(file);
  const s = max ? Math.min(1, max / Math.max(bmp.width, bmp.height)) : 1;
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(bmp.width * s));
  cv.height = Math.max(1, Math.round(bmp.height * s));
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return cv;
}

/** Save a blob via a temporary link. */
export function saveBlob(blob: Blob, name: string) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}
