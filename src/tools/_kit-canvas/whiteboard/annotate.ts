// Turns an image or a PDF into page images for an "annotate" board: each one is placed, locked, as the bottom layer
// so the user can draw over it. PDFs render with pdf.js (already a site dependency, its worker is self-hosted).
import { pdfjs } from "../../pdf";

export type PageImage = { dataURL: string; mime: string; width: number; height: number };

const MAX_SIDE = 2400; // stored pixels, long side
const SHOW_W = 1000; // width on the board, in scene units
export const MAX_PDF_PAGES = 30;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("image"));
    img.src = src;
  });
}

function readDataUrl(f: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });
}

function shown(w: number, h: number) {
  const s = Math.min(1, SHOW_W / w);
  return { width: Math.round(w * s), height: Math.round(h * s) };
}

async function imageFile(file: File): Promise<PageImage[]> {
  const url = await readDataUrl(file);
  const img = await loadImage(url);
  const w = img.naturalWidth || 800;
  const h = img.naturalHeight || 600;
  const mime = file.type || "image/png";
  // Vector and small images are kept as they are; big rasters are scaled down so the board stays light.
  if (mime === "image/svg+xml" || Math.max(w, h) <= MAX_SIDE) return [{ dataURL: url, mime, ...shown(w, h) }];
  const s = MAX_SIDE / Math.max(w, h);
  const cv = document.createElement("canvas");
  cv.width = Math.round(w * s);
  cv.height = Math.round(h * s);
  cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
  const out = mime === "image/jpeg" ? "image/jpeg" : "image/png";
  return [{ dataURL: cv.toDataURL(out, 0.9), mime: out, ...shown(w, h) }];
}

async function pdfFile(file: File, onPage?: (n: number, total: number) => void): Promise<PageImage[]> {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const total = Math.min(doc.numPages, MAX_PDF_PAGES);
  const out: PageImage[] = [];
  for (let i = 1; i <= total; i++) {
    onPage?.(i, total);
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, 1400 / base.width) });
    const cv = document.createElement("canvas");
    cv.width = Math.round(vp.width);
    cv.height = Math.round(vp.height);
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    out.push({ dataURL: cv.toDataURL("image/jpeg", 0.88), mime: "image/jpeg", ...shown(base.width, base.height) });
    page.cleanup();
  }
  await doc.destroy();
  return out;
}

/** Page images of an image or PDF file (empty for anything else). */
export async function fileToImages(file: File, onPage?: (n: number, total: number) => void): Promise<PageImage[]> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return pdfFile(file, onPage);
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i.test(file.name)) return imageFile(file);
  return [];
}
