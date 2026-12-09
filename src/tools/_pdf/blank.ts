// Blank page detection shared by delete-pdf-pages ("Select blank pages") and pdf-delete-blank.
import { nextFrame, renderPageWidth } from "./core";
import type { PdfjsDoc } from "./core";

/** Share of "ink" pixels on a page (0-1). Light-grey scanner noise below `level` is ignored. */
export function inkRatio(cv: HTMLCanvasElement, level = 235) {
  const { data } = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height);
  let ink = 0;
  // Ignore a 3% border where scanners leave edge shadows.
  const bx = Math.floor(cv.width * 0.03),
    by = Math.floor(cv.height * 0.03);
  let n = 0;
  for (let y = by; y < cv.height - by; y++)
    for (let x = bx; x < cv.width - bx; x++) {
      const i = (y * cv.width + x) * 4;
      n++;
      if (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] < level) ink++;
    }
  return n ? ink / n : 0;
}

/** Ink ratio of every page, rendered small. `onPage(i, n)` reports progress; `live()` false stops early. */
export async function pageInk(doc: PdfjsDoc, onPage?: (i: number, n: number) => void, live: () => boolean = () => true) {
  const out: number[] = [];
  for (let i = 1; i <= doc.numPages && live(); i++) {
    onPage?.(i, doc.numPages);
    const cv = await renderPageWidth(doc, i, 160);
    out.push(inkRatio(cv));
    cv.width = cv.height = 0;
    if (i % 3 === 0) await nextFrame();
  }
  return out;
}
