// Photos -> PDF pages for jpg-to-pdf: decode with EXIF orientation, rotate, optionally shrink and
// grey, and lay out 1 to 9 images per page. The same layout drives the on-screen preview.
import { canvasBlob, loadPdfLib, pdfBlob } from "../_pdf/core";
import { fileBitmap } from "../kit-image";

export type Photo = { id: number; file: File; w: number; h: number; rot: number; thumb: string };
export type PageSize = "fit" | "a4" | "letter" | "legal" | "a5";
export type Quality = "original" | "high" | "medium" | "small";
export type Fit = "contain" | "cover";
export type PdfOpts = { size: PageSize; orient: "auto" | "portrait" | "landscape"; margin: number; perPage: number; fit: Fit; quality: Quality; gray: boolean };

export const SIZES: Record<Exclude<PageSize, "fit">, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792], legal: [612, 1008], a5: [419.53, 595.28] };
const QUALITY: Record<Exclude<Quality, "original">, { max: number; q: number }> = { high: { max: 2480, q: 0.85 }, medium: { max: 1754, q: 0.75 }, small: { max: 1240, q: 0.6 } };
export const GAP = 12; // points between images on a shared page

export async function decode(file: File) {
  return fileBitmap(file, { imageOrientation: "from-image" });
}

/** Draw a bitmap rotated (0/90/180/270) and scaled to fit `max` pixels on the long side. */
function draw(bmp: ImageBitmap, rot: number, max: number, gray: boolean) {
  const turned = rot % 180 !== 0;
  const w0 = turned ? bmp.height : bmp.width,
    h0 = turned ? bmp.width : bmp.height;
  const s = Math.min(1, max / Math.max(w0, h0));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w0 * s));
  cv.height = Math.max(1, Math.round(h0 * s));
  const g = cv.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, cv.width, cv.height);
  if (gray) g.filter = "grayscale(1)";
  g.translate(cv.width / 2, cv.height / 2);
  g.rotate((rot * Math.PI) / 180);
  const dw = (turned ? cv.height : cv.width),
    dh = (turned ? cv.width : cv.height);
  g.drawImage(bmp, -dw / 2, -dh / 2, dw, dh);
  return cv;
}

/** Small preview of a photo at its current rotation. */
export async function thumbOf(file: File, rot: number): Promise<{ url: string; w: number; h: number }> {
  const bmp = await decode(file);
  const cv = draw(bmp, rot, 480, false);
  const w = rot % 180 ? bmp.height : bmp.width,
    h = rot % 180 ? bmp.width : bmp.height;
  bmp.close();
  const b = await canvasBlob(cv, "image/jpeg", 0.8);
  cv.width = cv.height = 0;
  return { url: URL.createObjectURL(b), w, h };
}

/** Grid for n images per page: [columns, rows], wider pages get more columns. */
export function grid(n: number, landscape: boolean): [number, number] {
  const g: Record<number, [number, number]> = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 9: [3, 3] };
  const [c, r] = g[n] ?? [1, 1];
  return landscape ? [r, c] : [c, r];
}

export type Cell = { x: number; y: number; w: number; h: number };
export type PageLayout = { w: number; h: number; items: { photo: Photo; cell: Cell; img: Cell }[] };

/** Page sizes and image boxes (points, origin top-left) for every page. */
export function layoutPages(photos: Photo[], o: PdfOpts): PageLayout[] {
  const pages: PageLayout[] = [];
  const per = o.size === "fit" ? 1 : o.perPage;
  for (let i = 0; i < photos.length; i += per) {
    const group = photos.slice(i, i + per);
    const first = group[0];
    const wide = first.w > first.h;
    let pw: number, ph: number;
    if (o.size === "fit") {
      // Page is the photo at 72 dpi capped to A3-ish, plus margins.
      const s = Math.min(1, 1190 / Math.max(first.w, first.h));
      pw = first.w * s + o.margin * 2;
      ph = first.h * s + o.margin * 2;
    } else {
      const [a, b] = SIZES[o.size];
      const land = o.orient === "landscape" || (o.orient === "auto" && per === 1 && wide) || (o.orient === "auto" && per === 2 && wide);
      [pw, ph] = land ? [b, a] : [a, b];
    }
    const [cols, rows] = grid(per, pw > ph);
    const cw = (pw - o.margin * 2 - GAP * (cols - 1)) / cols;
    const chh = (ph - o.margin * 2 - GAP * (rows - 1)) / rows;
    const items = group.map((photo, k) => {
      const cell = { x: o.margin + (k % cols) * (cw + GAP), y: o.margin + Math.floor(k / cols) * (chh + GAP), w: cw, h: chh };
      const s = o.fit === "cover" ? Math.max(cell.w / photo.w, cell.h / photo.h) : Math.min(cell.w / photo.w, cell.h / photo.h);
      const w = photo.w * s,
        h = photo.h * s;
      return { photo, cell, img: { x: cell.x + (cell.w - w) / 2, y: cell.y + (cell.h - h) / 2, w, h } };
    });
    pages.push({ w: pw, h: ph, items });
  }
  return pages;
}

/** Bytes of a photo ready to embed: untouched when possible, else re-encoded as JPEG. */
async function prepared(p: Photo, o: PdfOpts): Promise<{ bytes: Uint8Array; png: boolean }> {
  const raw = p.file.type === "image/jpeg" || p.file.type === "image/png";
  if (o.quality === "original" && raw && p.rot === 0 && !o.gray) return { bytes: new Uint8Array(await p.file.arrayBuffer()), png: p.file.type === "image/png" };
  const bmp = await decode(p.file);
  const q = o.quality === "original" ? { max: 10000, q: 0.92 } : QUALITY[o.quality];
  const cv = draw(bmp, p.rot, q.max, o.gray);
  bmp.close();
  const b = await canvasBlob(cv, "image/jpeg", q.q);
  cv.width = cv.height = 0;
  return { bytes: new Uint8Array(await b.arrayBuffer()), png: false };
}

/** Build PDFs: one for everything, or one per page group. */
export async function buildPdfs(photos: Photo[], o: PdfOpts, split: boolean, onProgress: (n: number, total: number) => void): Promise<Blob[]> {
  const lib = await loadPdfLib();
  const { PDFDocument, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } = lib;
  const pages = layoutPages(photos, o);
  const out: Blob[] = [];
  let doc = await PDFDocument.create();
  let done = 0;
  for (const pg of pages) {
    const page = doc.addPage([pg.w, pg.h]);
    for (const it of pg.items) {
      const { bytes, png } = await prepared(it.photo, o);
      const img = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      if (o.fit === "cover") {
        // Clip to the cell so the cropped overflow is hidden.
        page.pushOperators(pushGraphicsState(), rectangle(it.cell.x, pg.h - it.cell.y - it.cell.h, it.cell.w, it.cell.h), clip(), endPath());
        page.drawImage(img, { x: it.img.x, y: pg.h - it.img.y - it.img.h, width: it.img.w, height: it.img.h });
        page.pushOperators(popGraphicsState());
      } else page.drawImage(img, { x: it.img.x, y: pg.h - it.img.y - it.img.h, width: it.img.w, height: it.img.h });
      onProgress(++done, photos.length);
    }
    if (split) {
      out.push(pdfBlob(await doc.save()));
      doc = await PDFDocument.create();
    }
  }
  if (!split) out.push(pdfBlob(await doc.save()));
  return out;
}
