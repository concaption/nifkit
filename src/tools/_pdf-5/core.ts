// Page operations for the pdf-5 pack. Pure pdf-lib code with no DOM and no relative imports,
// so the same file is exercised by the node test script. pdf-lib is loaded lazily.
import type { PDFDocument, PDFPage, PDFEmbeddedPage, PDFDict, PDFRef } from "pdf-lib";
import type { PDFArray as TArr, PDFDict as TDict, PDFNumber as TNum, PDFRef as TRef, PDFRawStream as TRaw } from "pdf-lib";

type Lib = typeof import("pdf-lib");
let libP: Promise<Lib> | null = null;
export const lib = () => (libP ??= import("pdf-lib"));

export async function open(bytes: Uint8Array) {
  const { PDFDocument } = await lib();
  return PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
}

export async function save(doc: PDFDocument) {
  return doc.save({ useObjectStreams: true });
}

/* ------------------------------------------------------------------ geometry */

/** Affine matrix [a b c d e f] in PDF row-vector convention: p' = p x M. */
export type M = [number, number, number, number, number, number];
export const I: M = [1, 0, 0, 1, 0, 0];
/** Apply A first, then B. */
export const mul = (A: M, B: M): M => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
export const chain = (...ms: M[]) => ms.reduce(mul, I);
export const tr = (x: number, y: number): M => [1, 0, 0, 1, x, y];
export const sc = (x: number, y = x): M => [x, 0, 0, y, 0, 0];
/** Clockwise rotation by `deg` (y axis up). */
export function rot(deg: number): M {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r),
    s = Math.sin(r);
  return [c, -s, s, c, 0, 0];
}
export function inv(m: M): M {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
export const apply = (m: M, x: number, y: number): [number, number] => [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];

export const normAngle = (a: number) => (((Math.round(a / 90) * 90) % 360) + 360) % 360;

/** Box-local coords (0..w, 0..h) -> upright visual coords (y up) for a page with /Rotate r. */
export function rotM(r: number, w: number, h: number): M {
  switch (normAngle(r)) {
    case 90:
      return [0, -1, 1, 0, 0, w];
    case 180:
      return [-1, 0, 0, -1, w, h];
    case 270:
      return [0, 1, -1, 0, h, 0];
    default:
      return I;
  }
}

export type Box = { x: number; y: number; w: number; h: number };

export function cropBox(page: PDFPage): Box {
  const b = page.getCropBox();
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

/** The page as the reader sees it: crop box, /Rotate and upright size. */
export function visual(page: PDFPage) {
  const box = cropBox(page);
  const r = normAngle(page.getRotation().angle);
  const W = r % 180 ? box.h : box.w,
    H = r % 180 ? box.w : box.h;
  /** page user space -> visual (origin bottom-left of what the reader sees). */
  const toVisual = mul(tr(-box.x, -box.y), rotM(r, box.w, box.h));
  return { box, r, W, H, toVisual };
}

/** Rectangle given in visual fractions (from the top-left) -> rectangle in page user space. */
export function visualRectToBox(box: Box, r: number, f: { l: number; t: number; w: number; h: number }): Box {
  switch (normAngle(r)) {
    case 90:
      return { x: box.x + f.t * box.w, y: box.y + f.l * box.h, w: f.h * box.w, h: f.w * box.h };
    case 180:
      return { x: box.x + (1 - f.l - f.w) * box.w, y: box.y + f.t * box.h, w: f.w * box.w, h: f.h * box.h };
    case 270:
      return { x: box.x + (1 - f.t - f.h) * box.w, y: box.y + (1 - f.l - f.w) * box.h, w: f.h * box.w, h: f.w * box.h };
    default:
      return { x: box.x + f.l * box.w, y: box.y + (1 - f.t - f.h) * box.h, w: f.w * box.w, h: f.h * box.h };
  }
}

const n = (v: number) => (Math.abs(v) < 1e-9 ? "0" : String(+v.toFixed(5)));
export const cm = (m: M) => `${m.map(n).join(" ")} cm`;

/* ------------------------------------------------------------- content edits */

const isolated = new WeakSet<object>();

/** Wrap a page's existing content in q/Q once, so content we add starts from a clean graphics state. */
export function isolate(doc: PDFDocument, page: PDFPage) {
  if (isolated.has(page.node)) return;
  isolated.add(page.node);
  page.node.normalize();
  const start = doc.context.register(doc.context.flateStream("q\n"));
  const end = doc.context.register(doc.context.flateStream("\nQ\n"));
  if (!page.node.wrapContentStreams(start, end)) {
    // No content array yet (empty page): nothing to protect.
  }
}

/** Add a self-contained content stream under (first) or over (last) the page content. */
export function addContent(doc: PDFDocument, page: PDFPage, ops: string, where: "under" | "over") {
  isolate(doc, page);
  const ref = doc.context.register(doc.context.flateStream(`q\n${ops}\nQ\n`));
  page.node.addContentStream(ref);
  if (where === "under") {
    const arr = page.node.Contents();
    if (arr && "size" in arr) {
      const a = arr as unknown as { size(): number; remove(i: number): void; insert(i: number, v: PDFRef): void };
      a.remove(a.size() - 1);
      a.insert(0, ref);
    }
  }
}

export async function extGState(doc: PDFDocument, page: PDFPage, o: { ca?: number; CA?: number; BM?: string }) {
  const { PDFName, PDFNumber } = await lib();
  const d = doc.context.obj({ Type: "ExtGState" }) as PDFDict;
  if (o.ca !== undefined) d.set(PDFName.of("ca"), PDFNumber.of(o.ca));
  if (o.CA !== undefined) d.set(PDFName.of("CA"), PDFNumber.of(o.CA));
  if (o.BM) d.set(PDFName.of("BM"), PDFName.of(o.BM));
  return page.node.newExtGState("G5", doc.context.register(d)).toString();
}

export function xobject(page: PDFPage, ref: PDFRef) {
  return page.node.newXObject("P5", ref).toString();
}

/**
 * Matrix that draws an embedded page (form space 0..ew x 0..eh, source /Rotate `er`) upright
 * into `rect` given in the target page's visual coordinates.
 */
export function placeMatrix(emb: { width: number; height: number }, er: number, target: ReturnType<typeof visual>, rect: Box, mode: "fit" | "stretch" | "fill" | "original" = "fit") {
  const R = rotM(er, emb.width, emb.height);
  const vw = er % 180 ? emb.height : emb.width,
    vh = er % 180 ? emb.width : emb.height;
  let sx = rect.w / vw,
    sy = rect.h / vh;
  if (mode === "fit") sx = sy = Math.min(sx, sy);
  else if (mode === "fill") sx = sy = Math.max(sx, sy);
  else if (mode === "original") sx = sy = 1;
  const dx = rect.x + (rect.w - vw * sx) / 2,
    dy = rect.y + (rect.h - vh * sy) / 2;
  return chain(R, sc(sx, sy), tr(dx, dy), inv(target.toVisual));
}

/**
 * Transform a page's content (and annotation rectangles) by `m` in place, then make the page
 * `w` x `h` with no /Rotate. Keeps text, links and form fields.
 */
export async function transformInPlace(doc: PDFDocument, page: PDFPage, m: M, w: number, h: number, opts: { clip?: boolean; background?: [number, number, number] | null } = {}) {
  const { PDFName, PDFArray, PDFNumber, PDFDict, degrees } = await lib();
  page.node.normalize();
  const bg = opts.background ? `q ${opts.background.map(n).join(" ")} rg 0 0 ${n(w)} ${n(h)} re f Q\n` : "";
  const clip = opts.clip ? `0 0 ${n(w)} ${n(h)} re W n\n` : "";
  const start = doc.context.register(doc.context.flateStream(`${bg}q ${clip}${cm(m)}\n`));
  const end = doc.context.register(doc.context.flateStream("\nQ\n"));
  if (!page.node.wrapContentStreams(start, end)) {
    page.node.addContentStream(start);
    page.node.addContentStream(end);
  }
  isolated.add(page.node);
  const annots = page.node.Annots();
  if (annots) {
    for (let i = 0; i < annots.size(); i++) {
      const a = annots.lookup(i);
      if (!(a instanceof PDFDict)) continue;
      const rect = a.lookup(PDFName.of("Rect"));
      if (rect instanceof PDFArray && rect.size() === 4) {
        const v = [0, 1, 2, 3].map((k) => (rect.lookup(k) as TNum).asNumber?.() ?? 0);
        const pts = [apply(m, v[0], v[1]), apply(m, v[2], v[1]), apply(m, v[0], v[3]), apply(m, v[2], v[3])];
        const xs = pts.map((p) => p[0]),
          ys = pts.map((p) => p[1]);
        a.set(PDFName.of("Rect"), doc.context.obj([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]));
      }
      for (const key of ["QuadPoints", "Vertices", "L", "CL"]) {
        const arr = a.lookup(PDFName.of(key));
        if (!(arr instanceof PDFArray)) continue;
        for (let k = 0; k + 1 < arr.size(); k += 2) {
          const x = arr.lookup(k),
            y = arr.lookup(k + 1);
          if (x instanceof PDFNumber && y instanceof PDFNumber) {
            const [px, py] = apply(m, x.asNumber(), y.asNumber());
            arr.set(k, PDFNumber.of(px));
            arr.set(k + 1, PDFNumber.of(py));
          }
        }
      }
    }
  }
  page.setRotation(degrees(0));
  page.setMediaBox(0, 0, w, h);
  page.setCropBox(0, 0, w, h);
  for (const k of ["TrimBox", "BleedBox", "ArtBox"]) page.node.delete(PDFName.of(k));
}

/** Embed the visible (crop box) area of pages, remembering each page's /Rotate. */
export async function embedVisible(target: PDFDocument, pages: PDFPage[]) {
  const boxes = pages.map((p) => {
    const b = p.getCropBox();
    return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height };
  });
  const emb = await target.embedPages(pages, boxes);
  return emb.map((e, i) => ({ emb: e, r: normAngle(pages[i].getRotation().angle) }));
}

export type Emb = { emb: PDFEmbeddedPage; r: number };
export const embSize = (e: Emb) => (e.r % 180 ? { w: e.emb.height, h: e.emb.width } : { w: e.emb.width, h: e.emb.height });

/* ------------------------------------------------------------ alternate mix */

export type MixOpts = { takeA: number; takeB: number; reverseA: boolean; reverseB: boolean; startB: boolean; leftover: "append" | "drop" };

/** Order of [source 0|1, page index] for alternating two documents in chunks. */
export function mixOrder(na: number, nb: number, o: MixOpts): [0 | 1, number][] {
  const a = Array.from({ length: na }, (_, i) => i);
  const b = Array.from({ length: nb }, (_, i) => i);
  if (o.reverseA) a.reverse();
  if (o.reverseB) b.reverse();
  const ta = Math.max(1, o.takeA | 0),
    tb = Math.max(1, o.takeB | 0);
  const out: [0 | 1, number][] = [];
  let ia = 0,
    ib = 0;
  const first: 0 | 1 = o.startB ? 1 : 0;
  while (ia < na || ib < nb) {
    const restA = na - ia,
      restB = nb - ib;
    if (o.leftover === "drop" && (restA === 0 || restB === 0)) break;
    for (const s of first === 0 ? ([0, 1] as const) : ([1, 0] as const)) {
      if (s === 0) for (let k = 0; k < ta && ia < na; k++) out.push([0, a[ia++]]);
      else for (let k = 0; k < tb && ib < nb; k++) out.push([1, b[ib++]]);
    }
  }
  return out;
}

export async function alternateMix(aBytes: Uint8Array, bBytes: Uint8Array, o: MixOpts) {
  const { PDFDocument } = await lib();
  const a = await open(aBytes),
    b = await open(bBytes);
  const order = mixOrder(a.getPageCount(), b.getPageCount(), o);
  const doc = await PDFDocument.create();
  const pa = await doc.copyPages(a, order.filter(([s]) => s === 0).map(([, i]) => i));
  const pb = await doc.copyPages(b, order.filter(([s]) => s === 1).map(([, i]) => i));
  let ia = 0,
    ib = 0;
  for (const [s] of order) doc.addPage(s === 0 ? pa[ia++] : pb[ib++]);
  return { bytes: await save(doc), order };
}

/* ------------------------------------------------------------- split halves */

export type SplitOpts = { dir: "vertical" | "horizontal"; ratio: number; reverse: boolean; pages: number[] | null; skipFirst?: boolean; skipLast?: boolean };

export async function splitHalves(bytes: Uint8Array, o: SplitOpts) {
  const { PDFDocument, PDFName, PDFArray, PDFDict, PDFNumber } = await lib();
  const src = await open(bytes);
  const total = src.getPageCount();
  const want = new Set(o.pages ?? Array.from({ length: total }, (_, i) => i));
  if (o.skipFirst) want.delete(0);
  if (o.skipLast) want.delete(total - 1);
  const list: number[] = [];
  for (let i = 0; i < total; i++) {
    list.push(i);
    if (want.has(i)) list.push(i);
  }
  const doc = await PDFDocument.create();
  const copies = await doc.copyPages(src, list);
  const f = Math.min(0.95, Math.max(0.05, o.ratio));
  let k = 0,
    made = 0;
  for (let i = 0; i < total; i++) {
    const p1 = copies[k++];
    if (!want.has(i)) {
      doc.addPage(p1);
      continue;
    }
    const p2 = copies[k++];
    const v = visual(p1);
    const halves =
      o.dir === "vertical"
        ? [
            { l: 0, t: 0, w: f, h: 1 },
            { l: f, t: 0, w: 1 - f, h: 1 },
          ]
        : [
            { l: 0, t: 0, w: 1, h: f },
            { l: 0, t: f, w: 1, h: 1 - f },
          ];
    if (o.reverse) halves.reverse();
    [p1, p2].forEach((p, j) => {
      const b = visualRectToBox(v.box, v.r, halves[j]);
      p.setMediaBox(b.x, b.y, b.w, b.h);
      p.setCropBox(b.x, b.y, b.w, b.h);
      for (const key of ["TrimBox", "BleedBox", "ArtBox"]) p.node.delete(PDFName.of(key));
      // Keep only the annotations whose centre falls on this half.
      const annots = p.node.Annots();
      if (annots) {
        const keep = [];
        for (let a = 0; a < annots.size(); a++) {
          const d = annots.lookup(a);
          const r = d instanceof PDFDict ? d.lookup(PDFName.of("Rect")) : null;
          if (r instanceof PDFArray && r.size() === 4) {
            const num = (q: number) => (r.lookup(q) as TNum).asNumber?.() ?? 0;
            const cx = (num(0) + num(2)) / 2,
              cy = (num(1) + num(3)) / 2;
            if (cx < b.x || cx > b.x + b.w || cy < b.y || cy > b.y + b.h) continue;
          }
          keep.push(annots.get(a));
        }
        p.node.set(PDFName.of("Annots"), doc.context.obj(keep));
      }
      doc.addPage(p);
    });
    made++;
  }
  return { bytes: await save(doc), split: made, pages: doc.getPageCount() };
}

/* ------------------------------------------------------------------- poster */

export type PosterOpts = {
  page: number;
  paper: { w: number; h: number };
  margin: number;
  overlap: number;
  mode: "grid" | "scale";
  cols: number;
  rows: number;
  scale: number;
  marks: boolean;
  labels: boolean;
};

/** Grid and scale a poster will use. */
export function posterPlan(vw: number, vh: number, o: PosterOpts) {
  const pw = Math.max(10, o.paper.w - 2 * o.margin),
    ph = Math.max(10, o.paper.h - 2 * o.margin);
  const ov = Math.min(o.overlap, pw / 2, ph / 2);
  let cols: number, rows: number, s: number;
  if (o.mode === "scale") {
    s = Math.max(0.01, o.scale);
    cols = Math.max(1, Math.ceil((vw * s - ov) / (pw - ov) - 1e-6));
    rows = Math.max(1, Math.ceil((vh * s - ov) / (ph - ov) - 1e-6));
  } else {
    cols = Math.max(1, Math.round(o.cols));
    rows = Math.max(1, Math.round(o.rows));
    s = Math.min((cols * pw - (cols - 1) * ov) / vw, (rows * ph - (rows - 1) * ov) / vh);
  }
  const EW = cols * pw - (cols - 1) * ov,
    EH = rows * ph - (rows - 1) * ov;
  return { cols, rows, s, pw, ph, ov, EW, EH, DW: vw * s, DH: vh * s };
}

export async function poster(bytes: Uint8Array, o: PosterOpts) {
  const { PDFDocument, StandardFonts, rgb } = await lib();
  const src = await open(bytes);
  const page = src.getPage(Math.min(Math.max(0, o.page), src.getPageCount() - 1));
  const doc = await PDFDocument.create();
  const [e] = await embedVisible(doc, [page]);
  const size = embSize(e);
  const P = posterPlan(size.w, size.h, o);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const { w: W, h: H } = o.paper;
  const m = o.margin;
  const offX = (P.EW - P.DW) / 2,
    offY = (P.EH - P.DH) / 2;
  for (let r = 0; r < P.rows; r++)
    for (let c = 0; c < P.cols; c++) {
      const sheet = doc.addPage([W, H]);
      const sv = visual(sheet);
      // Poster coords (from top-left) -> sheet coords.
      const x0 = m + offX - c * (P.pw - P.ov);
      const yTop = H - m + r * (P.ph - P.ov) - offY;
      const rect = { x: x0, y: yTop - P.DH, w: P.DW, h: P.DH };
      const mat = placeMatrix(e.emb, e.r, sv, rect, "stretch");
      const name = xobject(sheet, e.emb.ref);
      const lines: string[] = [];
      lines.push(`q ${n(m)} ${n(m)} ${n(P.pw)} ${n(P.ph)} re W n ${cm(mat)} ${name} Do Q`);
      if (o.marks) {
        const L = Math.min(m * 0.7, 18);
        const g = 0.25;
        lines.push(`q 0.4 w 0 G`);
        const corners: [number, number][] = [
          [m, m],
          [m + P.pw, m],
          [m, m + P.ph],
          [m + P.pw, m + P.ph],
        ];
        for (const [cx, cy] of corners) {
          const sx = cx === m ? -1 : 1,
            sy = cy === m ? -1 : 1;
          lines.push(`${n(cx + sx * g)} ${n(cy)} m ${n(cx + sx * (g + L))} ${n(cy)} l S`);
          lines.push(`${n(cx)} ${n(cy + sy * g)} m ${n(cx)} ${n(cy + sy * (g + L))} l S`);
        }
        // Overlap guides: where the next sheet should be laid.
        lines.push(`[3 3] 0 d 0.5 G`);
        if (P.ov > 0 && c < P.cols - 1) lines.push(`${n(m + P.pw - P.ov)} ${n(m)} m ${n(m + P.pw - P.ov)} ${n(m + P.ph)} l S`);
        if (P.ov > 0 && r < P.rows - 1) lines.push(`${n(m)} ${n(m + P.ov)} m ${n(m + P.pw)} ${n(m + P.ov)} l S`);
        lines.push(`Q`);
      }
      addContent(doc, sheet, lines.join("\n"), "over");
      if (o.labels && m >= 8) {
        const label = `${String.fromCharCode(65 + (r % 26))}${c + 1}  (${r * P.cols + c + 1}/${P.rows * P.cols})`;
        const fs = Math.min(8, m * 0.45);
        sheet.drawText(label, { x: m, y: Math.max(2, m / 2 - fs / 2), size: fs, font, color: rgb(0.35, 0.35, 0.35) });
      }
    }
  return { bytes: await save(doc), plan: P };
}

/* ------------------------------------------------------------------ overlay */

export type OverlayOpts = {
  where: "under" | "over";
  pick: "first" | "cycle" | "firstRest" | "same";
  fit: "stretch" | "fit" | "original";
  opacity: number;
  pages: number[] | null;
};

export async function overlay(bytes: Uint8Array, stampBytes: Uint8Array, o: OverlayOpts) {
  const doc = await open(bytes);
  const stamp = await open(stampBytes);
  const embs = await embedVisible(doc, stamp.getPages());
  const pages = doc.getPages();
  const want = new Set(o.pages ?? pages.map((_, i) => i));
  let done = 0;
  for (let i = 0; i < pages.length; i++) {
    if (!want.has(i)) continue;
    let si = 0;
    if (o.pick === "cycle" || o.pick === "same") si = i % embs.length;
    if (o.pick === "same" && i >= embs.length) continue;
    if (o.pick === "firstRest") si = i === 0 ? 0 : Math.min(1, embs.length - 1);
    const e = embs[si];
    const page = pages[i];
    const v = visual(page);
    const mat = placeMatrix(e.emb, e.r, v, { x: 0, y: 0, w: v.W, h: v.H }, o.fit);
    const name = xobject(page, e.emb.ref);
    const gs = o.opacity < 1 ? `${await extGState(doc, page, { ca: o.opacity, CA: o.opacity })} gs ` : "";
    addContent(doc, page, `${gs}${cm(mat)} ${name} Do`, o.where);
    done++;
  }
  return { bytes: await save(doc), done };
}

/* ---------------------------------------------------------------- normalize */

export type NormOpts = {
  size: { w: number; h: number };
  orient: "auto" | "portrait" | "landscape";
  mode: "fit" | "fill" | "stretch";
  margin: number;
  onlyDifferent: boolean;
  background: [number, number, number] | null;
};

export function targetSize(W: number, H: number, o: NormOpts) {
  const a = Math.min(o.size.w, o.size.h),
    b = Math.max(o.size.w, o.size.h);
  const land = o.orient === "landscape" || (o.orient === "auto" && W > H);
  return land ? { w: b, h: a } : { w: a, h: b };
}

export async function normalize(bytes: Uint8Array, o: NormOpts) {
  const doc = await open(bytes);
  let changed = 0;
  for (const page of doc.getPages()) {
    const v = visual(page);
    const t = targetSize(v.W, v.H, o);
    if (o.onlyDifferent && Math.abs(v.W - t.w) < 1 && Math.abs(v.H - t.h) < 1) continue;
    const m = Math.min(o.margin, t.w / 3, t.h / 3);
    const aw = t.w - 2 * m,
      ah = t.h - 2 * m;
    let sx = aw / v.W,
      sy = ah / v.H;
    if (o.mode === "fit") sx = sy = Math.min(sx, sy);
    if (o.mode === "fill") sx = sy = Math.max(sx, sy);
    const mat = chain(v.toVisual, sc(sx, sy), tr(m + (aw - v.W * sx) / 2, m + (ah - v.H * sy) / 2));
    await transformInPlace(doc, page, mat, t.w, t.h, { clip: o.mode === "fill" || m > 0, background: o.background });
    changed++;
  }
  return { bytes: await save(doc), changed, total: doc.getPageCount() };
}

/* ------------------------------------------------------------------- stitch */

export type StitchOpts = {
  dir: "vertical" | "horizontal";
  group: number; // 0 = all pages on one sheet
  gap: number;
  margin: number;
  align: "start" | "center" | "end";
  sameWidth: boolean;
  background: [number, number, number] | null;
  pages: number[] | null;
};

export const MAX_PAGE_PT = 14400;

export async function stitch(bytes: Uint8Array, o: StitchOpts) {
  const { PDFDocument } = await lib();
  const src = await open(bytes);
  const idx = o.pages ?? src.getPages().map((_, i) => i);
  const doc = await PDFDocument.create();
  const embs = await embedVisible(
    doc,
    idx.map((i) => src.getPage(i)),
  );
  const groups: Emb[][] = [];
  const g = o.group > 0 ? o.group : embs.length;
  for (let i = 0; i < embs.length; i += g) groups.push(embs.slice(i, i + g));
  const sizes: { w: number; h: number }[] = [];
  for (const grp of groups) {
    const dims = grp.map(embSize);
    const vert = o.dir === "vertical";
    const cross = Math.max(...dims.map((d) => (vert ? d.w : d.h)));
    const items = dims.map((d) => {
      const s = o.sameWidth ? cross / (vert ? d.w : d.h) : 1;
      return { w: d.w * s, h: d.h * s };
    });
    const along = items.reduce((t, d) => t + (vert ? d.h : d.w), 0) + o.gap * (items.length - 1);
    const W = (vert ? cross : along) + 2 * o.margin,
      H = (vert ? along : cross) + 2 * o.margin;
    const sheet = doc.addPage([W, H]);
    const sv = visual(sheet);
    const parts: string[] = [];
    if (o.background) parts.push(`q ${o.background.map(n).join(" ")} rg 0 0 ${n(W)} ${n(H)} re f Q`);
    let pos = vert ? H - o.margin : o.margin;
    grp.forEach((e, k) => {
      const d = items[k];
      const free = cross - (vert ? d.w : d.h);
      const off = o.align === "start" ? 0 : o.align === "end" ? free : free / 2;
      const rect = vert ? { x: o.margin + off, y: pos - d.h, w: d.w, h: d.h } : { x: pos, y: H - o.margin - off - d.h, w: d.w, h: d.h };
      parts.push(`q ${cm(placeMatrix(e.emb, e.r, sv, rect, "stretch"))} ${xobject(sheet, e.emb.ref)} Do Q`);
      pos = vert ? pos - d.h - o.gap : pos + d.w + o.gap;
    });
    addContent(doc, sheet, parts.join("\n"), "over");
    sizes.push({ w: W, h: H });
  }
  return { bytes: await save(doc), sizes, tooBig: sizes.some((s) => s.w > MAX_PAGE_PT || s.h > MAX_PAGE_PT) };
}

/* -------------------------------------------------------- invert / background */

export type InvertOpts = { strength: number; keepHue: boolean; pages: number[] | null };

/** Dark mode by drawing a light rectangle in Difference blend mode over each page (text stays text). */
export async function invertVector(bytes: Uint8Array, o: InvertOpts) {
  const doc = await open(bytes);
  const pages = doc.getPages();
  const want = new Set(o.pages ?? pages.map((_, i) => i));
  const sel = pages.filter((_, i) => want.has(i));
  const forms = o.keepHue && sel.length ? await doc.embedPages(sel, sel.map((p) => { const b = p.getMediaBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }; })) : [];
  // Embed now (pdf-lib embeds lazily at save, which would capture our own overlay) and give
  // each form its own copy of the resources, so adding the form to the page cannot recurse.
  const { PDFName, PDFDict } = await lib();
  for (const f of forms) {
    await f.embed();
    const form = doc.context.lookup(f.ref) as unknown as { dict: TDict };
    const res = form.dict.lookup(PDFName.of("Resources"));
    if (res instanceof PDFDict) {
      const copy = res.clone(doc.context);
      for (const key of ["XObject", "ExtGState"]) {
        const sub = copy.lookup(PDFName.of(key));
        if (sub instanceof PDFDict) copy.set(PDFName.of(key), sub.clone(doc.context));
      }
      form.dict.set(PDFName.of("Resources"), copy);
    }
  }
  let k = 0;
  for (const page of sel) {
    const b = page.getMediaBox();
    const g = Math.max(0.5, Math.min(1, o.strength));
    const diff = await extGState(doc, page, { BM: "Difference" });
    let ops = `${diff} gs ${n(g)} ${n(g)} ${n(g)} rg ${n(b.x)} ${n(b.y)} ${n(b.width)} ${n(b.height)} re f`;
    if (o.keepHue) {
      const f = forms[k];
      const hue = await extGState(doc, page, { BM: "Hue" });
      ops += `\nQ q ${hue} gs ${cm(tr(b.x, b.y))} ${xobject(page, f.ref)} Do`;
    }
    k++;
    addContent(doc, page, ops, "over");
  }
  return { bytes: await save(doc), done: sel.length };
}

export type BgOpts = { color: [number, number, number]; mode: "behind" | "tint"; pages: number[] | null };

export async function backgroundColor(bytes: Uint8Array, o: BgOpts) {
  const doc = await open(bytes);
  const pages = doc.getPages();
  const want = new Set(o.pages ?? pages.map((_, i) => i));
  let done = 0;
  for (let i = 0; i < pages.length; i++) {
    if (!want.has(i)) continue;
    const page = pages[i];
    const b = page.getMediaBox();
    const fill = `${o.color.map(n).join(" ")} rg ${n(b.x)} ${n(b.y)} ${n(b.width)} ${n(b.height)} re f`;
    if (o.mode === "behind") addContent(doc, page, fill, "under");
    else addContent(doc, page, `${await extGState(doc, page, { BM: "Multiply" })} gs ${fill}`, "over");
    done++;
  }
  return { bytes: await save(doc), done };
}

/* --------------------------------------------------------- custom rotation */

export type RotateOpts = { angle: number; fit: "expand" | "shrink" | "crop"; background: [number, number, number] | null; pages: number[] | null };

export function rotatedSize(W: number, H: number, angle: number) {
  const r = (angle * Math.PI) / 180;
  const c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r));
  return { w: W * c + H * s, h: W * s + H * c };
}

export async function rotateCustom(bytes: Uint8Array, o: RotateOpts, perPage?: number[]) {
  const doc = await open(bytes);
  const pages = doc.getPages();
  const want = new Set(o.pages ?? pages.map((_, i) => i));
  let done = 0;
  for (let i = 0; i < pages.length; i++) {
    const angle = perPage ? perPage[i] ?? 0 : want.has(i) ? o.angle : 0;
    if (!angle || Math.abs(angle % 360) < 1e-9) continue;
    const page = pages[i];
    const v = visual(page);
    const bb = rotatedSize(v.W, v.H, angle);
    let w = v.W,
      h = v.H,
      s = 1;
    if (o.fit === "expand") (w = bb.w), (h = bb.h);
    else if (o.fit === "shrink") s = Math.min(v.W / bb.w, v.H / bb.h);
    const mat = chain(v.toVisual, tr(-v.W / 2, -v.H / 2), rot(angle), sc(s), tr(w / 2, h / 2));
    await transformInPlace(doc, page, mat, w, h, { clip: o.fit === "crop", background: o.background });
    done++;
  }
  return { bytes: await save(doc), done };
}

/* -------------------------------------------------------------- page labels */

export type LabelStyle = "D" | "r" | "R" | "a" | "A" | "none";
export type LabelRule = { start: number; style: LabelStyle; prefix: string; first: number };

export function toRoman(num: number) {
  if (num <= 0 || num >= 4000) return String(num);
  const t: [number, string][] = [
    [1000, "m"],
    [900, "cm"],
    [500, "d"],
    [400, "cd"],
    [100, "c"],
    [90, "xc"],
    [50, "l"],
    [40, "xl"],
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let s = "";
  for (const [v, r] of t) while (num >= v) (s += r), (num -= v);
  return s;
}

/** PDF letter labels: a..z, then aa..zz, aaa... */
export function toLetters(num: number) {
  if (num <= 0) return "";
  const ch = String.fromCharCode(97 + ((num - 1) % 26));
  return ch.repeat(Math.floor((num - 1) / 26) + 1);
}

export function labelFor(index: number, rules: LabelRule[]) {
  const sorted = [...rules].sort((a, b) => a.start - b.start);
  let rule: LabelRule | null = null;
  for (const r of sorted) if (r.start <= index) rule = r;
  if (!rule) return String(index + 1);
  const k = rule.first + index - rule.start;
  const num = rule.style === "D" ? String(k) : rule.style === "r" ? toRoman(k) : rule.style === "R" ? toRoman(k).toUpperCase() : rule.style === "a" ? toLetters(k) : rule.style === "A" ? toLetters(k).toUpperCase() : "";
  return rule.prefix + num;
}

/** Read /PageLabels (number tree) from a document. */
export async function readLabels(doc: PDFDocument): Promise<LabelRule[]> {
  const { PDFName, PDFDict, PDFArray, PDFNumber, PDFString, PDFHexString } = await lib();
  const root = doc.catalog.lookup(PDFName.of("PageLabels"));
  if (!(root instanceof PDFDict)) return [];
  const out: LabelRule[] = [];
  const walk = (node: PDFDict, depth: number) => {
    if (depth > 20) return;
    const nums = node.lookup(PDFName.of("Nums"));
    if (nums instanceof PDFArray)
      for (let i = 0; i + 1 < nums.size(); i += 2) {
        const k = nums.lookup(i),
          d = nums.lookup(i + 1);
        if (!(k instanceof PDFNumber) || !(d instanceof PDFDict)) continue;
        const s = d.lookup(PDFName.of("S"));
        const p = d.lookup(PDFName.of("P"));
        const st = d.lookup(PDFName.of("St"));
        const style = (s instanceof PDFName ? s.decodeText() : "none") as LabelStyle;
        out.push({
          start: k.asNumber(),
          style: ["D", "r", "R", "a", "A"].includes(style) ? style : "none",
          prefix: p instanceof PDFString || p instanceof PDFHexString ? p.decodeText() : "",
          first: st instanceof PDFNumber ? st.asNumber() : 1,
        });
      }
    const kids = node.lookup(PDFName.of("Kids"));
    if (kids instanceof PDFArray)
      for (let i = 0; i < kids.size(); i++) {
        const kid = kids.lookup(i);
        if (kid instanceof PDFDict) walk(kid, depth + 1);
      }
  };
  walk(root, 0);
  return out.sort((a, b) => a.start - b.start);
}

export async function writeLabels(bytes: Uint8Array, rules: LabelRule[] | null) {
  const { PDFName, PDFHexString } = await lib();
  const doc = await open(bytes);
  if (!rules || !rules.length) doc.catalog.delete(PDFName.of("PageLabels"));
  else {
    const total = doc.getPageCount();
    const seen = new Set<number>();
    const sorted = [...rules].filter((r) => r.start >= 0 && r.start < total && !seen.has(r.start) && seen.add(r.start)).sort((a, b) => a.start - b.start);
    if (!sorted.length || sorted[0].start !== 0) sorted.unshift({ start: 0, style: "D", prefix: "", first: 1 });
    const nums: unknown[] = [];
    for (const r of sorted) {
      const d = doc.context.obj({ Type: "PageLabel" });
      if (r.style !== "none") d.set(PDFName.of("S"), PDFName.of(r.style));
      if (r.prefix) d.set(PDFName.of("P"), PDFHexString.fromText(r.prefix));
      if (r.first !== 1) d.set(PDFName.of("St"), doc.context.obj(Math.max(1, Math.round(r.first))));
      nums.push(r.start, d);
    }
    doc.catalog.set(PDFName.of("PageLabels"), doc.context.obj({ Nums: nums as never }));
  }
  return save(doc);
}

/* -------------------------------------------------------------- annotations */

export type AnnotSummary = { byType: Record<string, number>; perPage: number[]; total: number };

export async function annotSummary(bytes: Uint8Array): Promise<AnnotSummary> {
  const { PDFName, PDFDict } = await lib();
  const doc = await open(bytes);
  const byType: Record<string, number> = {};
  const perPage: number[] = [];
  let total = 0;
  for (const page of doc.getPages()) {
    const a = page.node.Annots();
    let c = 0;
    if (a)
      for (let i = 0; i < a.size(); i++) {
        const d = a.lookup(i);
        if (!(d instanceof PDFDict)) continue;
        const st = d.lookup(PDFName.of("Subtype"));
        const name = st instanceof PDFName ? st.decodeText() : "Unknown";
        byType[name] = (byType[name] ?? 0) + 1;
        c++;
      }
    perPage.push(c);
    total += c;
  }
  return { byType, perPage, total };
}

export type RemoveAnnotOpts = { types: string[] | null; pages: number[] | null };

export async function removeAnnots(bytes: Uint8Array, o: RemoveAnnotOpts) {
  const { PDFName, PDFDict, PDFArray, PDFRef } = await lib();
  const doc = await open(bytes);
  const pages = doc.getPages();
  const want = new Set(o.pages ?? pages.map((_, i) => i));
  const types = o.types ? new Set(o.types) : null;
  const removedRefs = new Set<string>();
  let removed = 0;
  const removedByType: Record<string, number> = {};
  for (let i = 0; i < pages.length; i++) {
    if (!want.has(i)) continue;
    const arr = pages[i].node.Annots();
    if (!arr) continue;
    const typeOf = (d: unknown) => {
      if (!(d instanceof PDFDict)) return "Unknown";
      const st = d.lookup(PDFName.of("Subtype"));
      return st instanceof PDFName ? st.decodeText() : "Unknown";
    };
    const drop = new Set<number>();
    for (let k = 0; k < arr.size(); k++) if (!types || types.has(typeOf(arr.lookup(k)))) drop.add(k);
    // Popups follow their parent; a parent's popup goes with it.
    for (let k = 0; k < arr.size(); k++) {
      const d = arr.lookup(k);
      if (!(d instanceof PDFDict) || typeOf(d) !== "Popup") continue;
      const parent = d.get(PDFName.of("Parent"));
      for (const j of drop) if (parent instanceof PDFRef && arr.get(j) instanceof PDFRef && (arr.get(j) as TRef).toString() === parent.toString()) drop.add(k);
    }
    const keep = [];
    for (let k = 0; k < arr.size(); k++) {
      if (drop.has(k)) {
        const ref = arr.get(k);
        if (ref instanceof PDFRef) removedRefs.add(ref.toString());
        const t = typeOf(arr.lookup(k));
        removedByType[t] = (removedByType[t] ?? 0) + 1;
        removed++;
      } else keep.push(arr.get(k));
    }
    if (keep.length) pages[i].node.set(PDFName.of("Annots"), doc.context.obj(keep));
    else pages[i].node.delete(PDFName.of("Annots"));
  }
  // Drop form fields whose widgets are gone.
  const acro = doc.catalog.lookup(PDFName.of("AcroForm"));
  if (acro instanceof PDFDict && removedByType.Widget) {
    const prune = (list: TArr, depth: number): number => {
      const keep = [];
      for (let k = 0; k < list.size(); k++) {
        const ref = list.get(k);
        if (ref instanceof PDFRef && removedRefs.has(ref.toString())) continue;
        const d = list.lookup(k);
        if (d instanceof PDFDict && depth < 30) {
          const kids = d.lookup(PDFName.of("Kids"));
          if (kids instanceof PDFArray && kids.size()) {
            const left = prune(kids, depth + 1);
            if (!left) continue;
          }
        }
        keep.push(ref);
      }
      while (list.size()) list.remove(0);
      for (const x of keep) list.push(x);
      return keep.length;
    };
    const fields = acro.lookup(PDFName.of("Fields"));
    if (fields instanceof PDFArray) {
      const left = prune(fields, 0);
      if (!left) doc.catalog.delete(PDFName.of("AcroForm"));
    }
  }
  return { bytes: await save(doc), removed, removedByType };
}

/* ------------------------------------------------------------------- repair */

export type Finding = { key: string; vars?: Record<string, string | number> };

/** Byte-level checks that explain what is wrong with a file. */
export function diagnose(bytes: Uint8Array) {
  const head = latin1(bytes.subarray(0, Math.min(bytes.length, 2048)));
  const tail = latin1(bytes.subarray(Math.max(0, bytes.length - 4096)));
  const found: Finding[] = [];
  const hdr = head.indexOf("%PDF-");
  if (hdr < 0) found.push({ key: "noHeader" });
  else if (hdr > 0) found.push({ key: "junkBefore", vars: { n: hdr } });
  if (!/%%EOF/.test(tail)) found.push({ key: "noEof" });
  const sx = /startxref\s+(\d+)/g;
  let m: RegExpExecArray | null,
    last: number | null = null;
  while ((m = sx.exec(tail))) last = +m[1];
  if (last === null) found.push({ key: "noStartxref" });
  else {
    const at = last + Math.max(0, hdr);
    const peek = latin1(bytes.subarray(at, at + 20));
    const peekRaw = latin1(bytes.subarray(last, last + 20));
    if (!/^\s*(xref|\d+\s+\d+\s+obj)/.test(peek) && !/^\s*(xref|\d+\s+\d+\s+obj)/.test(peekRaw)) found.push({ key: "badXref" });
  }
  if (!/trailer/.test(tail) && !/\/Type\s*\/XRef/.test(latin1(bytes.subarray(Math.max(0, bytes.length - 65536))))) found.push({ key: "noTrailer" });
  return { header: hdr, findings: found };
}

function latin1(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
}

/** Re-save through pdf-lib, recovering the page tree when the catalog is broken. */
export async function repairWithPdfLib(bytes: Uint8Array) {
  const { PDFDocument, PDFName, PDFDict, PDFPageLeaf, PDFArray } = await lib();
  const dx = diagnose(bytes);
  const fixed: Finding[] = [];
  let input = bytes;
  if (dx.header > 0) {
    input = bytes.subarray(dx.header);
    fixed.push({ key: "fixJunk" });
  }
  const warnings: string[] = [];
  const ow = console.warn,
    ol = console.log;
  console.warn = (...a: unknown[]) => warnings.push(a.map(String).join(" "));
  console.log = (...a: unknown[]) => warnings.push(a.map(String).join(" "));
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(input, { updateMetadata: false, ignoreEncryption: true, throwOnInvalidObject: false });
  } finally {
    console.warn = ow;
    console.log = ol;
  }
  const invalid = warnings.filter((w) => /invalid object|Trying to parse/i.test(w)).length;
  if (invalid) fixed.push({ key: "fixInvalid", vars: { n: invalid } });
  let count = 0;
  try {
    count = doc.getPageCount();
  } catch {
    count = 0;
  }
  // Rebuild the page tree from loose /Page objects if it is missing or empty.
  const loose: TDict[] = [];
  const looseRefs: unknown[] = [];
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict && obj.lookup(PDFName.of("Type")) === PDFName.of("Page")) {
      loose.push(obj);
      looseRefs.push(ref);
    }
  }
  if (count === 0 && loose.length) {
    const pagesDict = doc.context.obj({ Type: "Pages", Kids: looseRefs as never, Count: loose.length });
    const pagesRef = doc.context.register(pagesDict);
    for (const p of loose) {
      p.set(PDFName.of("Parent"), pagesRef);
      if (!p.lookup(PDFName.of("MediaBox"))) p.set(PDFName.of("MediaBox"), doc.context.obj([0, 0, 612, 792]));
    }
    doc.catalog.set(PDFName.of("Pages"), pagesRef);
    // Force pdf-lib to re-read the tree.
    (doc as unknown as { pageCache: { invalidate(): void } }).pageCache?.invalidate?.();
    count = doc.getPageCount();
    fixed.push({ key: "fixPageTree", vars: { n: count } });
  } else if (loose.length > count) fixed.push({ key: "orphanPages", vars: { n: loose.length - count } });
  void PDFPageLeaf;
  void PDFArray;
  if (dx.findings.some((f) => f.key === "badXref" || f.key === "noStartxref")) fixed.push({ key: "fixXref" });
  if (dx.findings.some((f) => f.key === "noEof" || f.key === "noTrailer")) fixed.push({ key: "fixTrailer" });
  if (count === 0) throw new Error("no pages");
  const out = await doc.save({ useObjectStreams: false });
  return { bytes: out, pages: count, findings: dx.findings, fixed };
}

/* ----------------------------------------------------------- image listing */

export type RawImage = {
  key: string;
  pages: number[];
  w: number;
  h: number;
  filter: string;
  cs: string;
  bpc: number;
  smask: boolean;
  /** Original encoded bytes (DCT -> .jpg, JPX -> .jp2), extracted without re-encoding. */
  raw?: Uint8Array;
  ext?: "jpg" | "jp2";
  /** Decoded 8-bit samples for simple Gray/RGB images (lossless). */
  pixels?: Uint8Array;
  channels?: 1 | 3;
};

/** Walk every page (and nested forms) for image XObjects; dedupes shared images. */
export async function listImages(bytes: Uint8Array, opts: { decode?: boolean } = {}) {
  const { PDFName, PDFDict, PDFArray, PDFRawStream, PDFNumber, PDFRef, decodePDFRawStream } = await lib();
  const doc = await open(bytes);
  const found = new Map<string, RawImage>();
  const seenForms = new Set<string>();
  const nameOf = (v: unknown): string => (v instanceof PDFName ? v.decodeText() : v instanceof PDFArray && v.size() ? nameOf(v.lookup(0)) : "");
  const csName = (v: unknown): string => {
    if (v instanceof PDFName) return v.decodeText();
    if (v instanceof PDFArray && v.size()) {
      const head = nameOf(v.lookup(0));
      if (head === "ICCBased") {
        const s = v.lookup(1);
        const nn = s instanceof PDFRawStream ? s.dict.lookup(PDFName.of("N")) : null;
        return nn instanceof PDFNumber ? (nn.asNumber() === 1 ? "DeviceGray" : nn.asNumber() === 3 ? "DeviceRGB" : "DeviceCMYK") : "ICCBased";
      }
      return head;
    }
    return "";
  };
  const walk = (res: unknown, page: number, depth: number) => {
    if (!(res instanceof PDFDict) || depth > 12) return;
    const xo = res.lookup(PDFName.of("XObject"));
    if (!(xo instanceof PDFDict)) return;
    for (const [, val] of xo.entries()) {
      const ref = val instanceof PDFRef ? val.toString() : "";
      const obj = val instanceof PDFRef ? doc.context.lookup(val) : val;
      if (!(obj instanceof PDFRawStream)) continue;
      const st = nameOf(obj.dict.lookup(PDFName.of("Subtype")));
      if (st === "Form") {
        if (ref && seenForms.has(ref)) continue;
        if (ref) seenForms.add(ref);
        walk(obj.dict.lookup(PDFName.of("Resources")), page, depth + 1);
        continue;
      }
      if (st !== "Image") continue;
      const key = ref || `inline-${page}-${found.size}`;
      const prev = found.get(key);
      if (prev) {
        if (!prev.pages.includes(page)) prev.pages.push(page);
        continue;
      }
      const d = obj.dict;
      const num = (k: string) => {
        const v = d.lookup(PDFName.of(k));
        return v instanceof PDFNumber ? v.asNumber() : 0;
      };
      const filters = (() => {
        const f = d.lookup(PDFName.of("Filter"));
        if (f instanceof PDFName) return [f.decodeText()];
        if (f instanceof PDFArray) return Array.from({ length: f.size() }, (_, i) => nameOf(f.lookup(i)));
        return [];
      })();
      const img: RawImage = {
        key,
        pages: [page],
        w: num("Width"),
        h: num("Height"),
        filter: filters.join("+") || "None",
        cs: d.lookup(PDFName.of("ImageMask")) ? "Mask" : csName(d.lookup(PDFName.of("ColorSpace"))),
        bpc: num("BitsPerComponent") || 8,
        smask: !!d.lookup(PDFName.of("SMask")),
      };
      const last = filters[filters.length - 1];
      if (filters.length === 1 && (last === "DCTDecode" || last === "JPXDecode")) {
        img.raw = obj.contents;
        img.ext = last === "DCTDecode" ? "jpg" : "jp2";
      } else if (opts.decode !== false && img.bpc === 8 && (img.cs === "DeviceRGB" || img.cs === "DeviceGray") && filters.every((f) => ["FlateDecode", "LZWDecode", "ASCII85Decode", "ASCIIHexDecode", "RunLengthDecode"].includes(f)) && !d.lookup(PDFName.of("DecodeParms"))) {
        try {
          const data = decodePDFRawStream(obj).decode();
          const ch = img.cs === "DeviceRGB" ? 3 : 1;
          if (data.length >= img.w * img.h * ch) {
            img.pixels = data;
            img.channels = ch;
          }
        } catch {
          /* left for the pdf.js pass */
        }
      }
      found.set(key, img);
    }
  };
  doc.getPages().forEach((p, i) => walk(p.node.Resources(), i + 1, 0));
  return { images: [...found.values()], pages: doc.getPageCount() };
}
