// Export: clean / minified SVG, raster (PNG, JPG, WebP) at any scale, PDF (the drawing embedded as a high-resolution
// image via pdf-lib), data URI and JSX. Raster output draws the SVG into a canvas through an <img>, which is how
// every browser renders standalone SVG.
import { parseSvg, serialize, viewBox, type SerializeOpts } from "./svgdoc";
import type { Editor } from "./store";

export type Area = "page" | "selection";

/** Markup of the page or the selection with the chosen cleaning options. */
export function exportMarkup(ed: Editor, area: Area, o: SerializeOpts): string {
  if (!ed.root) return "";
  ed.flush();
  if (area === "selection" && ed.sel.length) {
    const m = ed.selectionMarkup();
    return serialize(parseSvg(m).root, o);
  }
  return serialize(ed.root, o);
}

/** Size of the exported area in user units. */
export function areaSize(ed: Editor, area: Area) {
  if (area === "selection" && ed.sel.length) {
    const b = ed.box();
    if (b) return { w: Math.max(1, b.w), h: Math.max(1, b.h) };
  }
  const p = ed.root ? viewBox(ed.root) : { w: 1, h: 1 };
  return { w: p.w, h: p.h };
}

export const MAX_SIDE = 16384;
export const MAX_PIXELS = 120_000_000;

/** Fit a requested size inside the browser canvas limits. */
export function clampSize(w: number, h: number) {
  let s = Math.min(1, MAX_SIDE / w, MAX_SIDE / h);
  if (w * h * s * s > MAX_PIXELS) s = Math.sqrt(MAX_PIXELS / (w * h));
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)), clamped: s < 1 };
}

/** Render SVG markup to a canvas at w x h. `bg` null keeps transparency. */
export async function renderCanvas(svg: string, w: number, h: number, bg: string | null): Promise<HTMLCanvasElement> {
  // Give the image an explicit pixel size so it rasterises crisply at the target size.
  const { root } = parseSvg(svg);
  root.setAttribute("width", String(w));
  root.setAttribute("height", String(h));
  root.setAttribute("preserveAspectRatio", "none");
  const text = new XMLSerializer().serializeToString(root);
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (!g) throw new Error("canvas");
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
    }
    g.drawImage(img, 0, 0, w, h);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function canvasBlob(cv: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, quality));
}

/** A one-page PDF the size of the drawing (1 user unit = 1 CSS px = 0.75 pt) with the art as a PNG. */
export async function makePdf(svg: string, w: number, h: number, pxScale: number): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const size = clampSize(w * pxScale, h * pxScale);
  const cv = await renderCanvas(svg, size.w, size.h, null);
  const png = new Uint8Array(await (await canvasBlob(cv, "image/png")).arrayBuffer());
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([w * 0.75, h * 0.75]);
  const img = await pdf.embedPng(png);
  page.drawImage(img, { x: 0, y: 0, width: w * 0.75, height: h * 0.75 });
  pdf.setProducer("Nifkit SVG editor");
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
