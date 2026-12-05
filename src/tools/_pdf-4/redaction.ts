// Finds text that is still in a PDF but hidden under filled boxes, images or annotations (bad redaction),
// plus text that is invisible on the page (white on white, invisible OCR layers without a scan).
// Two checks: geometry (text box overlaps a filled shape from the operator list or an annotation) and
// pixels (the rendered page is a flat colour where the text should be, so nobody can see it).
import { pdfjs } from "../pdf";

type M = [number, number, number, number, number, number];
type Box = [number, number, number, number]; // x0, y0, x1, y1 in PDF user space

export type CoverKind = "box" | "image" | "mask" | "annotation" | "redact";
export type Cover = { box: Box; kind: CoverKind; color?: [number, number, number]; annot?: string };
export type Finding = { page: number; text: string; cover: Cover | null; crop?: string; kind: "covered" | "invisible" | "unapplied" };
export type ScanOptions = { lightBoxes: boolean; invisible: boolean; onProgress?: (page: number, total: number) => void; cancelled?: () => boolean; maxCrops?: number };
export type ScanResult = { pages: number; findings: Finding[]; textItems: number; scanned: boolean[] };

const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const apply = (m: M, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function bboxOf(points: [number, number][]): Box {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
const area = (b: Box) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
function inter(a: Box, b: Box): number {
  return area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
}
const lum = (c: [number, number, number]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** Filled shapes and images painted on a page, in user space. */
function coversFromOps(fnArray: number[], argsArray: unknown[][], OPS: Record<string, number>): Cover[] {
  const covers: Cover[] = [];
  let ctm: M = [1, 0, 0, 1, 0, 0];
  let fill: [number, number, number] | null = [0, 0, 0];
  let alpha = 1;
  const stack: { ctm: M; fill: [number, number, number] | null; alpha: number }[] = [];
  let pending: Box[] = [];
  const FILL = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const DROP = new Set([OPS.endPath, OPS.stroke, OPS.closeStroke]);
  const IMAGES = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat, OPS.paintInlineImageXObjectGroup]);
  for (let i = 0; i < fnArray.length; i++) {
    const fn = fnArray[i],
      args = argsArray[i] ?? [];
    if (fn === OPS.save) stack.push({ ctm, fill, alpha });
    else if (fn === OPS.restore) {
      const s = stack.pop();
      if (s) ({ ctm, fill, alpha } = s);
    } else if (fn === OPS.transform) ctm = mul(ctm, args as unknown as M);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push({ ctm, fill, alpha });
      const m = args[0] as number[] | null;
      if (m && m.length === 6) ctm = mul(ctm, m as unknown as M);
    } else if (fn === OPS.paintFormXObjectEnd) {
      const s = stack.pop();
      if (s) ({ ctm, fill, alpha } = s);
    } else if (fn === OPS.setFillRGBColor) {
      const a = args as unknown as ArrayLike<number> | [string];
      if (typeof a[0] === "string") {
        const h = (a[0] as string).replace("#", "");
        fill = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      } else fill = [Number(a[0]), Number(a[1]), Number(a[2])];
    } else if (fn === OPS.setFillTransparent || fn === OPS.shadingFill) fill = fn === OPS.shadingFill ? fill : null;
    else if (fn === OPS.setGState) {
      for (const [k, v] of (args[0] as [string, unknown][]) ?? []) if (k === "ca") alpha = Number(v);
    } else if (fn === OPS.constructPath) {
      const ops = args[0] as number[],
        coords = args[1] as number[];
      let j = 0;
      let poly: [number, number][] = [];
      const flushPoly = () => {
        if (poly.length >= 3) pending.push(bboxOf(poly.map(([x, y]) => apply(ctm, x, y))));
        poly = [];
      };
      for (const op of ops) {
        if (op === OPS.rectangle) {
          const [x, y, w, h] = coords.slice(j, j + 4);
          j += 4;
          pending.push(bboxOf([apply(ctm, x, y), apply(ctm, x + w, y), apply(ctm, x, y + h), apply(ctm, x + w, y + h)]));
        } else if (op === OPS.moveTo) {
          flushPoly();
          poly.push([coords[j], coords[j + 1]]);
          j += 2;
        } else if (op === OPS.lineTo) {
          poly.push([coords[j], coords[j + 1]]);
          j += 2;
        } else if (op === OPS.curveTo) {
          poly.push([coords[j + 4], coords[j + 5]]);
          j += 6;
        } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
          poly.push([coords[j + 2], coords[j + 3]]);
          j += 4;
        }
      }
      flushPoly();
    } else if (FILL.has(fn)) {
      if (fill && alpha > 0.9) for (const b of pending) if (area(b) > 4) covers.push({ box: b, kind: "box", color: fill });
      pending = [];
    } else if (DROP.has(fn)) pending = [];
    else if (IMAGES.has(fn) || fn === OPS.paintImageMaskXObject || fn === OPS.paintSolidColorImageMask) {
      const b = bboxOf([apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)]);
      if (area(b) > 4) covers.push({ box: b, kind: IMAGES.has(fn) ? "image" : "mask", color: IMAGES.has(fn) ? undefined : fill ?? undefined });
    }
  }
  return covers;
}

type TextBox = { str: string; box: Box; y: number; x: number };

type Measure = (s: string) => number;

/** One box per word: character offsets come from the browser's text metrics for a similar font, scaled to the item's real width. */
export function wordBoxes(it: { str: string; transform: number[]; width: number; height: number }, measure: Measure): TextBox[] {
  const [a, b, c, d, e, f] = it.transform;
  const ul = Math.hypot(a, b) || 1;
  const vl = Math.hypot(c, d) || 1;
  const u: [number, number] = [a / ul, b / ul];
  const v: [number, number] = [c / vl, d / vl];
  const h = it.height || vl;
  const total = measure(it.str) || it.str.length;
  const k = it.width / total;
  const out: TextBox[] = [];
  for (const m of it.str.matchAll(/\S+/g)) {
    const s0 = measure(it.str.slice(0, m.index)) * k;
    const s1 = s0 + measure(m[0]) * k;
    const pts: [number, number][] = [];
    for (const s of [s0, s1]) for (const t of [-0.2 * h, 0.8 * h]) pts.push([e + u[0] * s + v[0] * t, f + u[1] * s + v[1] * t]);
    out.push({ str: m[0], box: bboxOf(pts), y: f, x: e + u[0] * s0 });
  }
  return out;
}

/** True when the canvas area is one flat colour (nothing readable is visible there). */
function flat(ctx: CanvasRenderingContext2D, r: [number, number, number, number], inset: boolean): boolean | null {
  let [x0, y0, x1, y1] = r;
  const iw = inset ? (x1 - x0) * 0.12 : 0,
    ih = inset ? (y1 - y0) * 0.15 : 0;
  x0 = Math.floor(x0 + iw);
  x1 = Math.ceil(x1 - iw);
  y0 = Math.floor(y0 + ih);
  y1 = Math.ceil(y1 - ih);
  x0 = Math.max(0, x0);
  y0 = Math.max(0, y0);
  x1 = Math.min(ctx.canvas.width, x1);
  y1 = Math.min(ctx.canvas.height, y1);
  if (x1 - x0 < 2 || y1 - y0 < 2) return null;
  const d = ctx.getImageData(x0, y0, x1 - x0, y1 - y0).data;
  let sum = 0,
    sq = 0,
    n = 0;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    sum += l;
    sq += l * l;
    n++;
  }
  const mean = sum / n;
  return Math.sqrt(Math.max(0, sq / n - mean * mean)) < 7;
}

export async function scanPdf(bytes: Uint8Array, o: ScanOptions, password?: string): Promise<ScanResult> {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: bytes.slice(), password, isEvalSupported: false }).promise;
  const OPS = lib.OPS as unknown as Record<string, number>;
  const findings: Finding[] = [];
  const scanned: boolean[] = [];
  let textItems = 0;
  let crops = 0;
  const maxCrops = o.maxCrops ?? 150;
  const mctx = document.createElement("canvas").getContext("2d")!;
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      if (o.cancelled?.()) break;
      o.onProgress?.(p, doc.numPages);
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const styles = tc.styles as Record<string, { fontFamily?: string }>;
      const texts = (tc.items as { str: string; transform: number[]; width: number; height: number; fontName?: string }[])
        .filter((it) => "str" in it && it.str.trim())
        .flatMap((it) => {
          const fam = styles[it.fontName ?? ""]?.fontFamily ?? "sans-serif";
          mctx.font = `40px ${/mono/i.test(fam) ? "monospace" : /serif/i.test(fam) && !/sans/i.test(fam) ? "serif" : "sans-serif"}`;
          return wordBoxes(it, (s) => mctx.measureText(s).width);
        });
      textItems += texts.length;
      scanned.push(true);
      if (!texts.length) {
        page.cleanup();
        continue;
      }
      const ol = await page.getOperatorList();
      let covers = coversFromOps(ol.fnArray, ol.argsArray, OPS);
      const annots = await page.getAnnotations();
      for (const a of annots as { subtype: string; rect: number[]; color?: ArrayLike<number> | null }[]) {
        if (!a.rect || ["Link", "Widget", "Popup"].includes(a.subtype)) continue;
        const box: Box = [Math.min(a.rect[0], a.rect[2]), Math.min(a.rect[1], a.rect[3]), Math.max(a.rect[0], a.rect[2]), Math.max(a.rect[1], a.rect[3])];
        covers.push({ box, kind: a.subtype === "Redact" ? "redact" : "annotation", annot: a.subtype, color: a.color ? [a.color[0], a.color[1], a.color[2]] : undefined });
      }
      // Dark shapes always count; light ones (white-out) only when asked. Images and annotations are judged by the pixels.
      covers = covers.filter((cv) => cv.kind !== "box" || !cv.color || o.lightBoxes || lum(cv.color) < 90);
      const hits = texts.map((tb) => {
        const ta = area(tb.box) || 1;
        let best: Cover | null = null,
          bestOv = 0;
        for (const cv of covers) {
          const ov = inter(tb.box, cv.box) / ta;
          if (ov > bestOv) ((bestOv = ov), (best = cv));
        }
        return bestOv >= 0.5 ? best : null;
      });
      const needPixels = hits.some((h) => h && h.kind !== "redact") || o.invisible;
      let ctx: CanvasRenderingContext2D | null = null;
      let vp: { convertToViewportRectangle: (r: number[]) => number[]; width: number; height: number } | null = null;
      if (needPixels) {
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2, Math.max(1, 2400 / Math.max(base.width, base.height)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (ctx) {
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport, annotationMode: lib.AnnotationMode.ENABLE }).promise;
          vp = viewport;
        }
      }
      const toPx = (b: Box): [number, number, number, number] => {
        const r = vp!.convertToViewportRectangle(b);
        return [Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3])];
      };
      // Group hidden words by the box that hides them.
      const groups = new Map<Cover | "invisible", TextBox[]>();
      texts.forEach((tb, i) => {
        const cv = hits[i];
        if (cv?.kind === "redact") return void (groups.get(cv) ?? groups.set(cv, []).get(cv)!).push(tb);
        if (!ctx || !vp) return;
        // Under a cover the box edge is trimmed off; for open text the whole word must be blank, and it must be a real word.
        if (!cv && !/[\p{L}\p{N}]{2,}/u.test(tb.str)) return;
        const isFlat = flat(ctx, toPx(tb.box), !!cv);
        if (!isFlat) return;
        const key = cv ?? (o.invisible ? "invisible" : null);
        if (!key) return;
        (groups.get(key) ?? groups.set(key, []).get(key)!).push(tb);
      });
      for (const [key, list] of groups) {
        list.sort((a, b) => b.y - a.y || a.x - b.x);
        let text = "";
        let lastY = NaN;
        for (const tb of list) {
          text += Number.isNaN(lastY) ? tb.str : Math.abs(tb.y - lastY) > 2 ? "\n" + tb.str : " " + tb.str;
          lastY = tb.y;
        }
        const cover = key === "invisible" ? null : key;
        let crop: string | undefined;
        if (ctx && vp && crops < maxCrops) {
          const region = cover ? cover.box : bboxOf(list.flatMap((tb) => [[tb.box[0], tb.box[1]], [tb.box[2], tb.box[3]]] as [number, number][]));
          const [x0, y0, x1, y1] = toPx(region);
          const pad = 12;
          const cx = Math.max(0, Math.floor(x0 - pad)),
            cy = Math.max(0, Math.floor(y0 - pad));
          const cw = Math.min(ctx.canvas.width - cx, Math.ceil(x1 - x0 + pad * 2)),
            ch = Math.min(ctx.canvas.height - cy, Math.ceil(y1 - y0 + pad * 2));
          if (cw > 2 && ch > 2) {
            const c2 = document.createElement("canvas");
            const k = Math.min(1, 480 / cw, 160 / ch);
            c2.width = Math.max(1, Math.round(cw * k));
            c2.height = Math.max(1, Math.round(ch * k));
            c2.getContext("2d")!.drawImage(ctx.canvas, cx, cy, cw, ch, 0, 0, c2.width, c2.height);
            crop = c2.toDataURL("image/png");
            crops++;
          }
        }
        findings.push({ page: p, text: text.trim(), cover, crop, kind: cover?.kind === "redact" ? "unapplied" : cover ? "covered" : "invisible" });
      }
      page.cleanup();
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    doc.destroy();
  }
  return { pages: doc.numPages, findings, textItems, scanned };
}

export const hex = (c?: [number, number, number]) => (c ? "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("") : "");
