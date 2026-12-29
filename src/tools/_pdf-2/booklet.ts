// Booklet page order (saddle stitch). Pure functions, no DOM: tested in scripts/test/booklet.test.mjs.
// Page numbers are zero-based; negative numbers are blanks and cover images (see below).

/** Slots that are not a page of the PDF. */
export const BLANK = -1;
export const FRONT_ART = -2;
export const BACK_ART = -3;

/** Where the blanks that round up to a multiple of four go. */
export type BlankPlace = "end" | "beforeLast" | "afterFirst" | "split" | "custom";
export type CoverOptions = {
  place?: BlankPlace;
  /** "custom": the blanks follow this page (1-based). */
  after?: number;
  /** Keep the inside front and inside back cover empty. */
  insideBlank?: boolean;
  /** Extra cover images added around the PDF. */
  front?: boolean;
  back?: boolean;
};

/** Everything in reading order, padded to a multiple of four. `pad` = blanks added only to round up. */
export function bookletPlan(pages: number, o: CoverOptions = {}): { order: number[]; pad: number } {
  if (pages < 1) return { order: [], pad: 0 };
  const seq = [...(o.front ? [FRONT_ART] : []), ...Array.from({ length: pages }, (_, i) => i), ...(o.back ? [BACK_ART] : [])];
  // A back cover image is always the back cover, so nothing may follow it.
  const place = o.back && (o.place ?? "end") === "end" ? "beforeLast" : (o.place ?? "end");
  const inside = !!o.insideBlank && seq.length > 1;
  const ends = place === "end";
  if (inside) {
    seq.splice(1, 0, BLANK);
    if (!ends) seq.splice(seq.length - 1, 0, BLANK);
  }
  let pad = (4 - (seq.length % 4)) % 4;
  // Blank back cover and blank inside back cover: the last two slots must both be empty.
  if (inside && ends && pad < 2) pad += 4;
  const fill = (n: number) => Array<number>(n).fill(BLANK);
  const before = seq.length > 1 ? seq.length - 1 : seq.length;
  if (ends) seq.push(...fill(pad));
  else if (place === "beforeLast") seq.splice(before, 0, ...fill(pad));
  else if (place === "afterFirst") seq.splice(1, 0, ...fill(pad));
  else if (place === "split") {
    const head = Math.floor(pad / 2);
    seq.splice(before, 0, ...fill(pad - head));
    seq.splice(1, 0, ...fill(head));
  } else {
    const n = Math.min(pages, Math.max(1, Math.round(o.after ?? 1)));
    seq.splice(seq.indexOf(n - 1) + 1, 0, ...fill(pad));
  }
  return { order: seq, pad };
}

export const bookletOrder = (pages: number, place: BlankPlace = "end") => bookletPlan(pages, { place }).order;

/** Sheet sides in print order (front, back, front, back...). Returns [left, right] per side. sheetsPerSig 0 = one booklet. */
export function bookletSides(order: number[], sheetsPerSig: number, rtl: boolean) {
  const total = order.length;
  const sigPages = sheetsPerSig > 0 ? sheetsPerSig * 4 : total;
  const sides: [number, number][] = [];
  for (let start = 0; start < total; start += sigPages) {
    const P = Math.min(sigPages, total - start);
    for (let i = 0; i < P / 4; i++) {
      const front: [number, number] = [P - 1 - 2 * i, 2 * i];
      const back: [number, number] = [2 * i + 1, P - 2 - 2 * i];
      for (const s of [front, back]) {
        const pair = s.map((k) => order[start + k]) as [number, number];
        sides.push(rtl ? [pair[1], pair[0]] : pair);
      }
    }
  }
  return sides;
}

/** The folded booklet as [left, right] views: the cover opened flat first (back | front), then each inside spread. */
export function bookletSpreads(order: number[], rtl: boolean): [number, number][] {
  if (!order.length) return [];
  const out: [number, number][] = [[order[order.length - 1], order[0]]];
  for (let i = 1; i < order.length - 1; i += 2) out.push([order[i], order[i + 1]]);
  return rtl ? out.map(([a, b]) => [b, a]) : out;
}

export type Rect = { x: number; y: number; w: number; h: number };
export type SheetLayout = { W: number; H: number; boxes: [Rect, Rect] };
/** Length of a printed fold mark, in points, from the top and bottom edge. */
export const FOLD_MARK = 12;

/**
 * One landscape sheet with a page on each half. The PDF and the preview both use this, so they cannot disagree.
 * All in points. `paper` null = exactly two of the first page side by side. `margin` is the outer edge, `gutter` the
 * whole gap at the fold.
 */
export function sheetLayout(paper: { w: number; h: number } | null, first: { w: number; h: number }, margin: number, gutter: number): SheetLayout {
  const p = paper ?? { w: first.h, h: first.w * 2 };
  const W = Math.max(p.w, p.h);
  const H = Math.min(p.w, p.h);
  const w = W / 2 - margin - gutter / 2;
  const h = H - 2 * margin;
  return { W, H, boxes: [{ x: margin, y: margin, w, h }, { x: W / 2 + gutter / 2, y: margin, w, h }] };
}
