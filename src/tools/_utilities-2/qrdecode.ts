// QR decoding: native BarcodeDetector when present (Chrome/Android), jsQR otherwise.
import { fileBitmap } from "../kit-image";

type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string; format: string }[]> };
let native: Detector | null | undefined;

async function getNative(): Promise<Detector | null> {
  if (native !== undefined) return native;
  native = null;
  const BD = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (BD) {
    try {
      const f = await BD.getSupportedFormats();
      if (f.includes("qr_code")) native = new BD({ formats: f });
    } catch {
      native = null;
    }
  }
  return native;
}

export type Hit = { text: string; format: string };

let jsqr: typeof import("jsqr").default | null = null;

/** Decode from a canvas. Tries native first, then jsQR at a couple of scales. */
export async function decodeCanvas(cv: HTMLCanvasElement, thorough = true): Promise<Hit[]> {
  const n = await getNative();
  if (n) {
    try {
      const r = await n.detect(cv);
      if (r.length) return r.map((x) => ({ text: x.rawValue, format: x.format }));
    } catch {
      /* fall through to jsQR */
    }
  }
  jsqr ??= (await import("jsqr")).default;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  const tryAt = (w: number, h: number) => {
    let data: ImageData;
    if (w === cv.width) data = g.getImageData(0, 0, w, h);
    else {
      const t = document.createElement("canvas");
      t.width = w;
      t.height = h;
      const tg = t.getContext("2d", { willReadFrequently: true })!;
      tg.drawImage(cv, 0, 0, w, h);
      data = tg.getImageData(0, 0, w, h);
    }
    return jsqr!(data.data, w, h, { inversionAttempts: thorough ? "attemptBoth" : "dontInvert" });
  };
  const scales = thorough ? [1, 0.5, 0.25, 1.5] : [1];
  for (const s of scales) {
    const w = Math.round(cv.width * s), h = Math.round(cv.height * s);
    if (w < 40 || h < 40 || w * h > 16e6) continue;
    const r = tryAt(w, h);
    if (r) return [{ text: r.data, format: "qr_code" }];
  }
  return [];
}

export async function decodeFile(f: Blob): Promise<Hit[]> {
  const bmp = await fileBitmap(f);
  const max = 2400;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * s);
  cv.height = Math.round(bmp.height * s);
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return decodeCanvas(cv);
}
