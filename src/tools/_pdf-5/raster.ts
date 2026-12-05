// Browser-only helpers: render pages with pdf.js, change their pixels, and rebuild a PDF from
// the images (exact look, text no longer selectable). Also a canvas JPEG decoder.
import { openPdfjs } from "../_pdf/core";
import { lib } from "./core";

export type PixelFn = (d: Uint8ClampedArray) => void;

const MAX_AREA = 16_777_216; // Safari canvas limit

function toBlob(cv: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

export const pixel = {
  gray(d: Uint8ClampedArray) {
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      d[i] = d[i + 1] = d[i + 2] = g;
    }
  },
  /** Invert towards `floor` (0..255) dark and `ceil` light; keepHue rotates hue back by 180 degrees. */
  invert(floor: number, keepHue: boolean): PixelFn {
    const span = 255 - 2 * floor;
    return (d) => {
      for (let i = 0; i < d.length; i += 4) {
        let r = 255 - d[i],
          g = 255 - d[i + 1],
          b = 255 - d[i + 2];
        if (keepHue) {
          const nr = -0.574 * r + 1.43 * g + 0.144 * b,
            ng = 0.426 * r + 0.43 * g + 0.144 * b,
            nb = 0.426 * r + 1.43 * g - 0.856 * b;
          r = nr;
          g = ng;
          b = nb;
        }
        d[i] = floor + (r * span) / 255;
        d[i + 1] = floor + (g * span) / 255;
        d[i + 2] = floor + (b * span) / 255;
      }
    };
  },
};

/** Rasterize pages (all, or `only`) and rebuild the PDF; other pages are copied unchanged. */
export async function rasterize(bytes: Uint8Array, o: { dpi: number; quality: number; fn?: PixelFn; only?: Set<number> | null; onProgress?: (n: number, total: number) => void; cancelled?: () => boolean }) {
  const { PDFDocument } = await lib();
  const js = await openPdfjs(bytes);
  const src = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }).catch(() => null);
  const out = await PDFDocument.create();
  try {
    for (let i = 0; i < js.numPages; i++) {
      if (o.cancelled?.()) throw new Error("cancelled");
      o.onProgress?.(i + 1, js.numPages);
      if (o.only && !o.only.has(i) && src) {
        const [p] = await out.copyPages(src, [i]);
        out.addPage(p);
        continue;
      }
      const page = await js.getPage(i + 1);
      const vp1 = page.getViewport({ scale: 1 });
      let scale = o.dpi / 72;
      if (vp1.width * vp1.height * scale * scale > MAX_AREA) scale = Math.sqrt(MAX_AREA / (vp1.width * vp1.height));
      const vp = page.getViewport({ scale });
      const cv = document.createElement("canvas");
      cv.width = Math.max(1, Math.floor(vp.width));
      cv.height = Math.max(1, Math.floor(vp.height));
      const ctx = cv.getContext("2d", { willReadFrequently: !!o.fn })!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp, annotationMode: 2 }).promise;
      page.cleanup();
      if (o.fn) {
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        o.fn(img.data);
        ctx.putImageData(img, 0, 0);
      }
      const blob = await toBlob(cv, "image/jpeg", o.quality);
      cv.width = cv.height = 0;
      const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const p = out.addPage([vp1.width, vp1.height]);
      p.drawImage(jpg, { x: 0, y: 0, width: vp1.width, height: vp1.height });
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    await js.destroy();
  }
  return out.save({ useObjectStreams: true });
}

/** Decode a JPEG with the browser (for vector grayscale of DCT images). */
export async function decodeJpeg(jpeg: Uint8Array) {
  try {
    const bmp = await createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" }));
    const cv = document.createElement("canvas");
    cv.width = bmp.width;
    cv.height = bmp.height;
    const ctx = cv.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const w = bmp.width,
      h = bmp.height;
    bmp.close();
    const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
    cv.width = cv.height = 0;
    return { w, h, rgba: data };
  } catch {
    return null;
  }
}
