// Mirror PDF pages in place with pdf-lib: the page's content streams are wrapped in
// "q <matrix> cm ... Q", so text and vector art stay vectors. Pure (no DOM); the pdf-lib
// module is passed in so the browser can load it on demand and node tests can import it.
import type { PDFArray, PDFDocument, PDFNumber, PDFPage } from "pdf-lib";

export type FlipMode = "h" | "v" | "both";
type Lib = Pick<typeof import("pdf-lib"), "pushGraphicsState" | "popGraphicsState" | "concatTransformationMatrix" | "PDFArray" | "PDFName" | "PDFNumber">;
export type Matrix = [number, number, number, number, number, number];

/**
 * Matrix that mirrors a page as the reader sees it. "h" = left and right swap on screen.
 * With /Rotate 90 or 270 the screen's horizontal axis is the page's y axis, so the axes swap.
 * The mirror line is the centre of the crop box (x, y, w, h in user space).
 */
export function flipMatrix(mode: FlipMode, box: { x: number; y: number; width: number; height: number }, rotation = 0): Matrix {
  const rot = (((Math.round(rotation / 90) * 90) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  let fx = mode === "h" || mode === "both";
  let fy = mode === "v" || mode === "both";
  if (swap && mode !== "both") [fx, fy] = [fy, fx];
  return [fx ? -1 : 1, 0, 0, fy ? -1 : 1, fx ? 2 * box.x + box.width : 0, fy ? 2 * box.y + box.height : 0];
}

/** Apply a matrix to a point. */
export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Mirror one page. Annotation rectangles (links, notes, form fields) move with the content. */
export function flipPage(lib: Lib, doc: PDFDocument, page: PDFPage, mode: FlipMode) {
  const m = flipMatrix(mode, page.getCropBox(), page.getRotation().angle);
  const ctx = doc.context;
  page.node.normalize(); // Contents becomes an array (and is wrapped once in q/Q)
  const pre = ctx.register(ctx.contentStream([lib.pushGraphicsState(), lib.concatTransformationMatrix(...m)]));
  const post = ctx.register(ctx.contentStream([lib.popGraphicsState()]));
  if (!page.node.wrapContentStreams(pre, post)) return false; // no content at all
  const annots = page.node.Annots();
  if (annots)
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i);
      if (!a || !("lookup" in a)) continue;
      const dict = a as unknown as { lookup: (k: unknown, t?: unknown) => unknown; set: (k: unknown, v: unknown) => void };
      const rect = dict.lookup(lib.PDFName.of("Rect"), lib.PDFArray) as PDFArray | undefined;
      if (!rect || rect.size() < 4) continue;
      const n = (j: number) => (rect.lookup(j, lib.PDFNumber) as PDFNumber).asNumber();
      const [x1, y1] = apply(m, n(0), n(1));
      const [x2, y2] = apply(m, n(2), n(3));
      dict.set(lib.PDFName.of("Rect"), ctx.obj([Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]));
    }
  return true;
}

/** Mirror the pages at `indices` (0-based). Returns how many pages changed. */
export function flipPages(lib: Lib, doc: PDFDocument, indices: number[], mode: FlipMode) {
  const pages = doc.getPages();
  let n = 0;
  for (const i of indices) if (pages[i] && flipPage(lib, doc, pages[i], mode)) n++;
  return n;
}
