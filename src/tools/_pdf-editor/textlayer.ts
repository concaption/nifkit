// Reading the text that is already on a page (pdf.js text content), in base visual coordinates,
// plus the helpers that make "edit existing text" look right: word boxes, font guess and
// colour sampling from the rendered page.
import type { PdfjsDoc } from "../_pdf/core";
import { ASCENT, CSS_FONT, rgbHex, type Box, type FontKey, type PageRef } from "./model";

export type Source = { name: string; bytes: Uint8Array; js: PdfjsDoc };

export type Run = Box & {
  str: string;
  size: number;
  /** Baseline y. */
  base: number;
  font: FontKey;
  bold: boolean;
  italic: boolean;
  /** Real font name if pdf.js knows it, for display only. */
  family: string;
};

const runCache = new Map<string, Promise<Run[]>>();
const key = (p: PageRef) => `${p.src}:${p.n}`;

export function clearTextCache() {
  runCache.clear();
  canvasCache.clear();
}

function guessFont(name: string, generic: string): { font: FontKey; bold: boolean; italic: boolean } {
  const n = name.replace(/^[A-Z]{6}\+/, "");
  const font: FontKey = /courier|mono|consol|menlo|typewriter|code/i.test(n) || generic === "monospace" ? "Courier" : /times|serif(?!.*sans)|roman|georgia|garamond|cambria|book|minion|palatino|caslon|baskerville/i.test(n) && !/sans|arial|helv/i.test(n) ? "Times" : generic === "serif" && !/sans|arial|helv|calibri|verdana/i.test(n) ? "Times" : "Helvetica";
  return { font, bold: /bold|black|heavy|semibold|demi|,b\b/i.test(n), italic: /italic|oblique|,i\b/i.test(n) };
}

/** Text runs of a page (lines or line fragments as the PDF stores them). */
export function pageRuns(src: Source | undefined, p: PageRef): Promise<Run[]> {
  if (!src || p.src < 0) return Promise.resolve([]);
  const k = key(p);
  let r = runCache.get(k);
  if (!r) {
    r = (async () => {
      const lib = await import("pdfjs-dist");
      const page = await src.js.getPage(p.n + 1);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      // Font objects are only known after the page has been parsed for drawing.
      await page.getOperatorList().catch(() => undefined);
      const out: Run[] = [];
      for (const it of tc.items as { str?: string; transform: number[]; width: number; height: number; fontName: string }[]) {
        if (!it.str || !it.str.trim()) continue;
        const tx = lib.Util.transform(vp.transform, it.transform);
        // Only horizontal text can be edited in place.
        if (Math.abs(tx[1]) > 0.01 * Math.abs(tx[0]) + 0.01) continue;
        const size = Math.hypot(tx[2], tx[3]);
        if (size < 1) continue;
        const st = (tc.styles as Record<string, { fontFamily: string; ascent: number; descent: number }>)[it.fontName];
        let real = "";
        try {
          if (page.commonObjs.has(it.fontName)) real = (page.commonObjs.get(it.fontName) as { name?: string })?.name ?? "";
        } catch {
          /* unknown */
        }
        const g = guessFont(real, st?.fontFamily ?? "sans-serif");
        const asc = st?.ascent && st.ascent > 0.4 && st.ascent < 1.2 ? st.ascent : ASCENT;
        const desc = st?.descent && st.descent < 0 && st.descent > -0.6 ? -st.descent : 0.2;
        const w = it.width * (tx[0] >= 0 ? 1 : -1) * Math.hypot(vp.transform[0], vp.transform[1]);
        const x = w >= 0 ? tx[4] : tx[4] + w;
        out.push({ str: it.str, x, y: tx[5] - size * asc, w: Math.abs(w), h: size * (asc + desc), size, base: tx[5], ...g, family: real.replace(/^[A-Z]{6}\+/, "") });
      }
      page.cleanup();
      return out;
    })().catch(() => []);
    runCache.set(k, r);
  }
  return r;
}

let mctx: CanvasRenderingContext2D | null = null;
/** Box of the substring [start, start+len) of a run, measured proportionally. */
export function subBox(r: Run, start: number, len: number): Box {
  mctx ??= document.createElement("canvas").getContext("2d")!;
  mctx.font = `${r.italic ? "italic " : ""}${r.bold ? "bold " : ""}${r.size}px ${CSS_FONT[r.font]}`;
  const full = mctx.measureText(r.str).width || 1;
  const k = r.w / full;
  const a = mctx.measureText(r.str.slice(0, start)).width * k;
  const b = mctx.measureText(r.str.slice(0, start + len)).width * k;
  return { x: r.x + a, y: r.y, w: Math.max(1, b - a), h: r.h };
}

/** Words of a run with their boxes. */
export function words(r: Run): { str: string; start: number; box: Box }[] {
  const out: { str: string; start: number; box: Box }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(r.str))) out.push({ str: m[0], start: m.index, box: subBox(r, m.index, m[0].length) });
  return out;
}

// ---- Colour sampling from a rendered page ----

const canvasCache = new Map<string, Promise<HTMLCanvasElement | null>>();
const SAMPLE_SCALE = 2;

function pageCanvas(src: Source, p: PageRef) {
  const k = key(p);
  let c = canvasCache.get(k);
  if (!c) {
    c = (async () => {
      const page = await src.js.getPage(p.n + 1);
      const vp = page.getViewport({ scale: SAMPLE_SCALE });
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(vp.width);
      cv.height = Math.ceil(vp.height);
      const ctx = cv.getContext("2d", { willReadFrequently: true })!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, cv.width, cv.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      page.cleanup();
      return cv;
    })().catch(() => null);
    canvasCache.set(k, c);
    // Keep only a few pages in memory.
    if (canvasCache.size > 4) {
      const first = canvasCache.keys().next().value!;
      canvasCache.get(first)?.then((cv) => cv && (cv.width = cv.height = 0));
      canvasCache.delete(first);
    }
  }
  return c;
}

/** Background colour and ink colour inside a box of the page. */
export async function sampleColors(src: Source | undefined, p: PageRef, b: Box): Promise<{ bg: string; ink: string }> {
  const fallback = { bg: "#ffffff", ink: "#000000" };
  if (!src || p.src < 0) return fallback;
  const cv = await pageCanvas(src, p);
  if (!cv) return fallback;
  const x = Math.max(0, Math.floor(b.x * SAMPLE_SCALE) - 1),
    y = Math.max(0, Math.floor(b.y * SAMPLE_SCALE) - 1);
  const w = Math.min(cv.width - x, Math.ceil(b.w * SAMPLE_SCALE) + 2),
    h = Math.min(cv.height - y, Math.ceil(b.h * SAMPLE_SCALE) + 2);
  if (w <= 0 || h <= 0) return fallback;
  const d = cv.getContext("2d", { willReadFrequently: true })!.getImageData(x, y, w, h).data;
  // Background = most frequent colour (quantised); ink = the pixels furthest from it.
  const counts = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    const q = ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3);
    const e = counts.get(q);
    if (e) {
      e.n++;
      e.r += d[i];
      e.g += d[i + 1];
      e.b += d[i + 2];
    } else counts.set(q, { n: 1, r: d[i], g: d[i + 1], b: d[i + 2] });
  }
  let best = { n: 0, r: 255, g: 255, b: 255 };
  for (const e of counts.values()) if (e.n > best.n) best = e;
  const br = best.r / best.n,
    bgc = best.g / best.n,
    bb = best.b / best.n;
  const dists: { d: number; i: number }[] = [];
  for (let i = 0; i < d.length; i += 4) dists.push({ d: (d[i] - br) ** 2 + (d[i + 1] - bgc) ** 2 + (d[i + 2] - bb) ** 2, i });
  dists.sort((a, z) => z.d - a.d);
  const top = dists.slice(0, Math.max(1, Math.floor(dists.length * 0.06)));
  if (!top.length || top[0].d < 900) return { bg: rgbHex(br, bgc, bb), ink: br + bgc + bb > 380 ? "#000000" : "#ffffff" };
  let r = 0,
    g = 0,
    bl = 0;
  for (const t of top) {
    r += d[t.i];
    g += d[t.i + 1];
    bl += d[t.i + 2];
  }
  return { bg: rgbHex(br, bgc, bb), ink: rgbHex(r / top.length, g / top.length, bl / top.length) };
}
