// Lay an opened EPUB out onto paginated PDF pages with pdf-lib: own line breaker (justified, CJK-aware),
// headings kept with the next lines, images scaled to the page, cover page, printed contents page with page
// numbers and links, footnote / cross-reference links, and the table of contents as the PDF outline.
// Latin-1 books use the built-in Times/Helvetica/Courier (nothing downloaded); anything else uses the shared
// Noto + HarfBuzz text engine of the business documents (fonts fetched once from a pinned CDN, then cached).
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFString,
  StandardFonts,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFDict,
  type PDFFont,
  type PDFImage,
  type PDFObject,
  type PDFPage,
  type PDFRef,
} from "pdf-lib";
import { fontPlan, type FontPlan, type FontSource } from "../../_business/doc/fonts";
import { unicodeEngine } from "../../_business/doc/text";
import type { Block, Para, Run } from "./blocks";
import { cssLinks, inlineCss, parseCss, toBlocks, type Css } from "./blocks";
import type { Book, TocItem } from "./epub";
import { parseXml } from "./xml";

export type PageSize = { id: string; w: number; h: number };
const MM = 72 / 25.4;
export const PAGE_SIZES: PageSize[] = [
  { id: "a4", w: 210 * MM, h: 297 * MM },
  { id: "letter", w: 612, h: 792 },
  { id: "a5", w: 148 * MM, h: 210 * MM },
  { id: "6x9", w: 432, h: 648 },
  { id: "5x8", w: 360, h: 576 },
  { id: "a6", w: 105 * MM, h: 148 * MM },
];

export type Options = {
  page: string;
  /** Margin in millimetres. */
  margin: number;
  /** Body font size in points. */
  size: number;
  lineHeight: number;
  font: "serif" | "sans";
  justify: boolean;
  images: boolean;
  cover: boolean;
  contents: boolean;
  pageNumbers: boolean;
  chapterBreak: boolean;
};
export const DEFAULTS: Options = { page: "a5", margin: 15, size: 11, lineHeight: 1.45, font: "serif", justify: true, images: true, cover: true, contents: true, pageNumbers: true, chapterBreak: true };

export type Deps = {
  /** Turns GIF/WebP/SVG/BMP bytes into PNG bytes (browser canvas). Missing or null result = image skipped. */
  decodeImage?: (bytes: Uint8Array, mime: string) => Promise<Uint8Array | null>;
  fontSource?: FontSource;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  /** Translated "Contents" heading and the fallback title. */
  strings: { contents: string; untitled: string };
};
export type Prepared = { book: Book; files: { path: string; blocks: Block[] }[]; plan: FontPlan | null; entries: Entry[]; words: number };
export type Output = { bytes: Uint8Array; pages: number; lossy: boolean; degraded: boolean; skippedImages: number; outline: number };
type Entry = { title: string; key: string; level: number; children: Entry[] };

const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));
const abortIf = (s?: AbortSignal) => {
  if (s?.aborted) throw new DOMException("Aborted", "AbortError");
};

/** Normalise characters that have a plain equivalent so Latin books stay on the built-in fonts. */
export function normText(s: string): string {
  return s
    .replace(/[­​﻿⁠]/g, "")
    .replace(/[ -   ]/g, " ")
    .replace(/[\u2028\u2029]/g, " ")
    .replace(/[‐‑−]/g, "-")
    .replace(/′/g, "'")
    .replace(/″/g, '"')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, "");
}

const MIME: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif" };

/** Pass 1: read every spine document into blocks; decide fonts; collect contents entries. */
export async function prepare(book: Book, deps: Pick<Deps, "onProgress" | "signal">): Promise<Prepared> {
  const cssCache = new Map<string, Css>();
  const files: Prepared["files"] = [];
  let all = book.title + book.author;
  let words = 0;
  const headings: Entry[] = [];
  let hn = 0;
  for (let k = 0; k < book.spine.length; k++) {
    abortIf(deps.signal);
    const path = book.spine[k];
    const src = await book.zip.file(path)!.async("string");
    const doc = parseXml(src);
    const css: Css = [];
    for (const href of cssLinks(doc, path)) {
      let c = cssCache.get(href);
      if (!c) {
        const f = book.zip.file(href);
        c = f ? parseCss(await f.async("string")) : [];
        cssCache.set(href, c);
      }
      for (const r of c) css.push({ ...r, order: css.length });
    }
    parseCss(inlineCss(doc), css);
    const blocks = toBlocks(doc, path, css);
    // A cover document that only shows the cover image is replaced by our own cover page.
    if (book.cover && blocks.length && blocks.every((b) => (b.k === "img" && b.src === book.cover) || (b.k === "p" && !b.runs.some((r) => r.text.trim())))) {
      if (blocks.some((b) => b.k === "img")) {
        files.push({ path, blocks: [] });
        continue;
      }
    }
    for (const b of blocks) {
      if (b.k !== "p") continue;
      for (const r of b.runs) {
        r.text = normText(r.text);
        all += r.text;
        if (!b.pre) words += r.text.split(/\s+/).filter(Boolean).length;
      }
      if (b.heading && b.heading <= 2) {
        const title = b.runs
          .map((r) => (r.text === "\n" ? " " : r.text))
          .join("")
          .replace(/\s+/g, " ")
          .trim();
        if (title) {
          const id = `__h${hn++}`;
          b.ids.push(id);
          headings.push({ title, key: `${path}#${id}`, level: b.heading, children: [] });
        }
      }
    }
    files.push({ path, blocks });
    deps.onProgress?.((k + 1) / book.spine.length);
    if (k % 4 === 3) await yieldUi();
  }
  // Contents: the book's own TOC, else its h1/h2 headings.
  const fromToc = (items: TocItem[], level: number): Entry[] => items.map((t) => ({ title: normText(t.title), key: t.href, level, children: fromToc(t.children, level + 1) }));
  let entries = fromToc(book.toc, 1);
  if (!entries.length) {
    const top: Entry[] = [];
    for (const h of headings) {
      if (h.level === 1 || !top.length) top.push(h);
      else top[top.length - 1].children.push({ ...h, level: 2 });
    }
    entries = top.length === 1 && top[0].children.length > 1 ? top[0].children.map((c) => ({ ...c, level: 1 })) : top;
  }
  const walkTitles = (es: Entry[]): string => es.map((e) => e.title + walkTitles(e.children)).join("");
  all += walkTitles(entries);
  return { book, files, plan: fontPlan(normText(all)), entries, words };
}

// ---- text engines ----------------------------------------------------------------------------------

type Sty = { b: boolean; i: boolean; mono: boolean };
type Eng = { lossy: boolean; degraded: boolean; prep(s: string): string; w(s: string, size: number, st: Sty): number; draw(page: PDFPage, s: string, x: number, y: number, size: number, st: Sty, rtl?: boolean): void };
const INK = rgb(0.08, 0.08, 0.09);

async function standard(doc: PDFDocument, font: Options["font"]): Promise<Eng> {
  const F = StandardFonts;
  const names = font === "serif" ? [F.TimesRoman, F.TimesRomanBold, F.TimesRomanItalic, F.TimesRomanBoldItalic] : [F.Helvetica, F.HelveticaBold, F.HelveticaOblique, F.HelveticaBoldOblique];
  const mono = [F.Courier, F.CourierBold, F.CourierOblique, F.CourierBoldOblique];
  const fonts: PDFFont[] = [];
  for (const n of [...names, ...mono]) fonts.push(await doc.embedFont(n));
  const pick = (st: Sty) => fonts[(st.mono ? 4 : 0) + (st.b ? 1 : 0) + (st.i ? 2 : 0)];
  const eng: Eng = {
    lossy: false,
    degraded: false,
    prep: (s) =>
      s.replace(/[^ -~ -ÿ€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ\n\t]/g, () => {
        eng.lossy = true;
        return "?";
      }),
    w: (s, size, st) => pick(st).widthOfTextAtSize(s, size),
    draw: (page, s, x, y, size, st) => page.drawText(s, { x, y, size, font: pick(st), color: INK }),
  };
  return eng;
}

async function unicode(doc: PDFDocument, plan: FontPlan, src: FontSource): Promise<Eng> {
  const e = await unicodeEngine(doc, plan, src);
  const SK = 0.2;
  return {
    get lossy() {
      return e.lossy;
    },
    get degraded() {
      return e.degraded;
    },
    prep: (s) => e.prepare(s),
    w: (s, size, st) => e.width(s, size, st.b),
    draw(page, s, x, y, size, st, rtl) {
      if (st.i) page.pushOperators(pushGraphicsState(), concatTransformationMatrix(1, 0, SK, 1, -SK * y, 0));
      e.draw(page, s, x, y, { bold: st.b, size, color: INK, dir: rtl ? "rtl" : "ltr", align: rtl ? "right" : "left" });
      if (st.i) page.pushOperators(popGraphicsState());
    },
  } as Eng;
}

// ---- line breaking ---------------------------------------------------------------------------------

type Piece = { text: string; st: Sty; size: number; w: number; sup?: 1 | -1; link?: string };
type Word = { pieces: Piece[]; w: number; space: number; brk?: boolean; gap?: number };
export type Line = { words: Word[]; w: number; spaces: number; height: number; max: number; last: boolean };

const CJK = /[⺀-⿿、-ヿ㐀-䶿一-鿿가-힯豈-﫿＀-￯]/;
const RTL_CH = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const STRONG = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ֐-ࣿיִ-﷿ﹰ-﻿ऀ-෿฀-๿぀-鿿가-힯]/;
export const isRtl = (text: string) => {
  const m = STRONG.exec(text);
  return !!m && RTL_CH.test(m[0]);
};

/** Words (break units) of a paragraph's runs. */
export function words(runs: Run[], base: number, eng: Pick<Eng, "w" | "prep">): Word[] {
  const out: Word[] = [];
  let cur = null as Word | null;
  const push = (p: Piece) => {
    if (!cur) out.push((cur = { pieces: [], w: 0, space: 0 }));
    cur.pieces.push(p);
    cur.w += p.w;
  };
  for (const r of runs) {
    const st: Sty = { b: r.b, i: r.i, mono: r.mono };
    const size = base * r.scale;
    if (r.text === "\n") {
      cur = null;
      out.push({ pieces: [], w: 0, space: 0, brk: true });
      continue;
    }
    if (r.text === "\t") {
      cur = null;
      out.push({ pieces: [], w: base * 1.5, space: 0, gap: base * 1.5 });
      continue;
    }
    const parts = r.text.split(/( +)/);
    for (const part of parts) {
      if (!part) continue;
      if (part[0] === " ") {
        if (cur) (cur as Word).space = eng.w(" ", size, st);
        else if (out.length && !out[out.length - 1].brk) out[out.length - 1].space ||= eng.w(" ", size, st);
        cur = null;
        continue;
      }
      // Split CJK into one break unit per character (no spaces between them).
      let buf = "";
      const flush = () => {
        if (!buf) return;
        const t = eng.prep(buf);
        push({ text: t, st, size, w: eng.w(t, size, st), sup: r.sup, link: r.link });
        buf = "";
      };
      for (const ch of part) {
        if (CJK.test(ch)) {
          flush();
          const t = eng.prep(ch);
          push({ text: t, st, size, w: eng.w(t, size, st), sup: r.sup, link: r.link });
          cur = null;
        } else buf += ch;
      }
      flush();
    }
  }
  return out;
}

/** Break a word that is wider than the line into pieces that fit (long URLs, unspaced text). */
function splitWide(word: Word, max: number, eng: Pick<Eng, "w">): Word[] {
  const out: Word[] = [];
  let cur: Word = { pieces: [], w: 0, space: 0 };
  for (const p of word.pieces) {
    let buf = "";
    for (const ch of p.text) {
      const w = eng.w(buf + ch, p.size, p.st);
      if (cur.w + w > max && (buf || cur.pieces.length)) {
        if (buf) cur.pieces.push({ ...p, text: buf, w: eng.w(buf, p.size, p.st) });
        cur.w = cur.pieces.reduce((a, x) => a + x.w, 0);
        out.push(cur);
        cur = { pieces: [], w: 0, space: 0 };
        buf = ch;
      } else buf += ch;
    }
    if (buf) {
      const pw = eng.w(buf, p.size, p.st);
      cur.pieces.push({ ...p, text: buf, w: pw });
      cur.w += pw;
    }
  }
  cur.space = word.space;
  out.push(cur);
  return out;
}

/** Greedy line breaking. `widthOf(i)` gives the available width of line i (first-line indent). */
export function breakLines(ws: Word[], widthOf: (i: number) => number, base: number, lh: number, eng: Pick<Eng, "w">): Line[] {
  const lines: Line[] = [];
  let line: Word[] = [];
  let w = 0;
  const end = (last: boolean) => {
    while (line.length && !line[line.length - 1].pieces.length && !line[line.length - 1].gap && !line[line.length - 1].brk) line.pop();
    const max = Math.max(base, ...line.flatMap((x) => x.pieces.map((p) => (p.sup ? p.size / 0.7 : p.size))));
    const spaces = line.slice(0, -1).reduce((a, x) => a + (x.space ? 1 : 0), 0);
    const lw = line.reduce((a, x, i) => a + x.w + (i < line.length - 1 ? x.space : 0), 0);
    lines.push({ words: line, w: lw, spaces, height: max * lh, max, last });
    line = [];
    w = 0;
  };
  const queue = [...ws];
  while (queue.length) {
    const word = queue.shift()!;
    if (word.brk) {
      end(true);
      continue;
    }
    const avail = widthOf(lines.length);
    const prevSpace = line.length ? line[line.length - 1].space : 0;
    if (line.length && w + prevSpace + word.w > avail + 0.01) {
      end(false);
      queue.unshift(word);
      continue;
    }
    if (!line.length && word.w > avail) {
      const parts = splitWide(word, avail, eng);
      if (parts.length > 1) {
        queue.unshift(...parts);
        continue;
      }
    }
    w += prevSpace + word.w;
    line.push(word);
  }
  if (line.length || !lines.length) end(true);
  return lines;
}

// ---- PDF helpers -----------------------------------------------------------------------------------

type Anchor = { page: number; y: number };
type PendingLink = { page: number; rect: [number, number, number, number]; target: string };

function dest(doc: PDFDocument, pages: PDFPage[], a: Anchor): PDFObject {
  return doc.context.obj([pages[a.page].ref, PDFName.of("XYZ"), PDFNull, PDFNumber.of(Math.round(a.y + 2)), PDFNull]);
}
function addLink(doc: PDFDocument, page: PDFPage, rect: [number, number, number, number], action: { dest?: PDFObject; uri?: string }) {
  const ctx = doc.context;
  const d: Record<string, PDFObject> = {
    Type: PDFName.of("Annot"),
    Subtype: PDFName.of("Link"),
    Rect: ctx.obj(rect.map((n) => Math.round(n * 100) / 100)),
    Border: ctx.obj([0, 0, 0]),
  };
  if (action.dest) d.Dest = action.dest;
  else if (action.uri) d.A = ctx.obj({ Type: PDFName.of("Action"), S: PDFName.of("URI"), URI: PDFString.of(action.uri) });
  page.node.addAnnot(ctx.register(ctx.obj(d)));
}

function outline(doc: PDFDocument, pages: PDFPage[], entries: Entry[], resolveKey: (k: string) => Anchor | null): number {
  const ctx = doc.context;
  let count = 0;
  const build = (items: Entry[], parent: PDFRef): { first: PDFRef; last: PDFRef; n: number } | null => {
    const live = items.map((e) => ({ e, a: resolveKey(e.key) })).filter((x) => x.a || x.e.children.length);
    if (!live.length) return null;
    const refs = live.map(() => ctx.nextRef());
    live.forEach(({ e, a }, i) => {
      count++;
      const d = ctx.obj({}) as PDFDict;
      d.set(PDFName.of("Title"), PDFHexString.fromText(e.title.slice(0, 200)));
      d.set(PDFName.of("Parent"), parent);
      if (i > 0) d.set(PDFName.of("Prev"), refs[i - 1]);
      if (i < refs.length - 1) d.set(PDFName.of("Next"), refs[i + 1]);
      const anchor = a ?? (e.children.length ? resolveKey(e.children[0].key) : null);
      if (anchor) d.set(PDFName.of("Dest"), dest(doc, pages, anchor));
      const sub = build(e.children, refs[i]);
      if (sub) {
        d.set(PDFName.of("First"), sub.first);
        d.set(PDFName.of("Last"), sub.last);
        // Negative count: children start collapsed, except the top level stays readable.
        d.set(PDFName.of("Count"), PDFNumber.of(-sub.n));
      }
      ctx.assign(refs[i], d);
    });
    return { first: refs[0], last: refs[refs.length - 1], n: live.length };
  };
  const rootRef = ctx.nextRef();
  const top = build(entries, rootRef);
  if (!top) return 0;
  ctx.assign(rootRef, ctx.obj({ Type: PDFName.of("Outlines"), First: top.first, Last: top.last, Count: PDFNumber.of(top.n) }));
  doc.catalog.set(PDFName.of("Outlines"), rootRef);
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
  return count;
}

const flat = (es: Entry[], depth = 2): Entry[] => es.flatMap((e) => [e, ...(e.level < depth ? flat(e.children, depth) : [])]);

// ---- pass 2: render --------------------------------------------------------------------------------

export async function render(prep: Prepared, o: Options, deps: Deps): Promise<Output> {
  const { book, files, plan } = prep;
  const doc = await PDFDocument.create();
  doc.setTitle(book.title || deps.strings.untitled, { showInWindowTitleBar: true });
  if (book.author) doc.setAuthor(book.author);
  if (book.lang) doc.setLanguage(book.lang);
  doc.setCreator("Nifkit EPUB to PDF");
  doc.setProducer("Nifkit (nifkit.com)");

  if (plan && !deps.fontSource) throw new Error("fontSource");
  const eng = plan ? await unicode(doc, plan, deps.fontSource!) : await standard(doc, o.font);
  const ps = PAGE_SIZES.find((p) => p.id === o.page) ?? PAGE_SIZES[0];
  const W = ps.w,
    H = ps.h;
  const M = Math.max(4, Math.min(40, o.margin)) * MM;
  const S = o.size;
  const LH = o.lineHeight;
  const footer = o.pageNumbers ? S * 2 : 0;
  const top = H - M;
  const bottom = M + footer;
  const CW = W - 2 * M;
  const reg: Sty = { b: false, i: false, mono: false };

  const pages: PDFPage[] = [];
  const anchors = new Map<string, Anchor>();
  const links: PendingLink[] = [];
  let skipped = 0;
  let page = null as unknown as PDFPage;
  let y = top;
  const imgCache = new Map<string, PDFImage | null>();
  let fresh = true;
  const newPage = () => {
    page = doc.addPage([W, H]);
    pages.push(page);
    y = top;
    fresh = true;
  };

  // Cover.
  let coverPages = 0;
  if (o.cover) {
    newPage();
    coverPages = 1;
    let drawn = false;
    if (book.cover) {
      const img = await embedImage(book.cover);
      if (img) {
        const s = Math.min(W / img.width, H / img.height);
        page.drawImage(img, { x: (W - img.width * s) / 2, y: (H - img.height * s) / 2, width: img.width * s, height: img.height * s });
        drawn = true;
      }
    }
    if (!drawn) {
      const title = eng.prep(normText(book.title || deps.strings.untitled));
      const tsz = Math.min(S * 2.4, (CW / Math.max(1, eng.w(title, 1, { ...reg, b: true }))) * 0.98);
      const lines = breakLines(words([{ text: title, b: true, i: false, mono: false, scale: 1 }], Math.max(S * 1.4, tsz), eng), () => CW, Math.max(S * 1.4, tsz), 1.25, eng);
      let ty = H * 0.62;
      for (const l of lines) {
        drawLine(l, M, ty - l.max, CW, "center", false, false);
        ty -= l.height;
      }
      if (book.author) {
        const a = eng.prep(normText(book.author));
        const aw = eng.w(a, S * 1.2, { ...reg, i: true });
        eng.draw(page, a, (W - Math.min(aw, CW)) / 2, ty - S * 2.5, S * 1.2, { ...reg, i: true });
      }
    }
  }

  // Contents pages are reserved now (their size is known) and filled once page numbers exist.
  const tocEntries = o.contents ? flat(prep.entries) : [];
  const tocLine = S * 1.65;
  const tocTitleH = S * 4.5;
  const perPage = Math.max(1, Math.floor((top - bottom) / tocLine));
  const tocPageCount = tocEntries.length > 1 ? Math.ceil((tocEntries.length + Math.ceil(tocTitleH / tocLine)) / perPage) : 0;
  const tocStart = pages.length;
  for (let k = 0; k < tocPageCount; k++) newPage();
  // The body always starts on its own page after the cover and contents.
  fresh = !pages.length;

  // Body.
  async function embedImage(src: string): Promise<PDFImage | null> {
    if (imgCache.has(src)) return imgCache.get(src)!;
    let out: PDFImage | null = null;
    try {
      const f = book.zip.file(src);
      if (f) {
        const bytes = await f.async("uint8array");
        const ext = (/\.([a-z0-9]+)$/i.exec(src)?.[1] ?? "").toLowerCase();
        const mime = [...book.manifest.values()].find((m) => m.href === src)?.type || MIME[ext] || "";
        const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
        const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
        if (isJpg) out = await doc.embedJpg(bytes);
        else if (isPng) out = await doc.embedPng(bytes);
        else if (deps.decodeImage) {
          const png = await deps.decodeImage(bytes, mime);
          if (png) out = await doc.embedPng(png);
        }
      }
    } catch {
      out = null;
    }
    imgCache.set(src, out);
    return out;
  }

  function drawLine(l: Line, x0: number, baseY: number, width: number, align: "left" | "center" | "right" | "justify", rtl: boolean, isLast: boolean) {
    if (rtl) {
      // Right-to-left: the shared engine orders and shapes the whole line itself.
      const text = l.words.map((w) => w.pieces.map((p) => p.text).join("") + (w.space ? " " : "")).join("").trimEnd();
      const st = l.words.find((w) => w.pieces.length)?.pieces[0]?.st ?? reg;
      const size = l.words.find((w) => w.pieces.length)?.pieces[0]?.size ?? S;
      const right = align === "center" ? x0 + (width + l.w) / 2 : align === "left" ? x0 + l.w : x0 + width;
      if (text) eng.draw(page, text, right, baseY, size, st, true);
      return;
    }
    let x = x0;
    let extra = 0;
    if (align === "center") x += (width - l.w) / 2;
    else if (align === "right") x += width - l.w;
    else if (align === "justify" && !isLast && l.spaces > 0 && width - l.w < width * 0.35) extra = (width - l.w) / l.spaces;
    for (let k = 0; k < l.words.length; k++) {
      const w = l.words[k];
      if (w.gap) x += w.gap;
      for (const p of w.pieces) {
        const yy = baseY + (p.sup === 1 ? p.size * 0.55 : p.sup === -1 ? -p.size * 0.2 : 0);
        if (p.text) eng.draw(page, p.text, x, yy, p.size, p.st);
        if (p.link) {
          const rect: [number, number, number, number] = [x, yy - p.size * 0.25, x + p.w, yy + p.size * 0.85];
          if (/^[a-z][a-z0-9+.-]*:/i.test(p.link)) {
            if (/^(https?|mailto):/i.test(p.link)) addLink(doc, page, rect, { uri: p.link });
          } else links.push({ page: pages.length - 1, rect, target: p.link });
        }
        x += p.w;
      }
      if (k < l.words.length - 1 && w.space) x += w.space + extra;
    }
  }

  const placeAnchor = (key: string) => {
    if (!anchors.has(key)) anchors.set(key, { page: pages.length - 1, y });
  };

  let blocksDone = 0;
  const blocksTotal = files.reduce((a, f) => a + f.blocks.length, 0) || 1;
  for (let fi = 0; fi < files.length; fi++) {
    abortIf(deps.signal);
    const { path, blocks } = files[fi];
    if (!pages.length || (!fresh && blocks.length && (o.chapterBreak || fi === 0))) newPage();
    if (!blocks.length) {
      anchors.set(path, { page: pages.length - 1, y });
      continue;
    }
    anchors.set(path, { page: pages.length - 1, y });
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi];
      if (b.k === "break") {
        if (!fresh) newPage();
        continue;
      }
      if (b.k === "hr") {
        y -= fresh ? 0 : b.before * S;
        if (y - S < bottom) newPage();
        for (const id of b.ids) placeAnchor(`${path}#${id}`);
        const w = Math.min(CW * 0.3, S * 8);
        page.drawLine({ start: { x: M + (CW - w) / 2, y: y - S * 0.6 }, end: { x: M + (CW + w) / 2, y: y - S * 0.6 }, thickness: 0.6, color: rgb(0.55, 0.55, 0.58) });
        y -= S * 1.2;
        fresh = false;
        continue;
      }
      if (b.k === "img") {
        const img = o.images ? await embedImage(b.src) : null;
        if (!img) {
          if (o.images) skipped++;
          for (const id of b.ids) placeAnchor(`${path}#${id}`);
          continue;
        }
        let w = img.width * 0.75,
          h = img.height * 0.75;
        const maxW = b.widthPct ? (CW * b.widthPct) / 100 : CW;
        if (b.widthPct || w > maxW) {
          const s = maxW / w;
          w *= s;
          h *= s;
        }
        const maxH = top - bottom;
        if (h > maxH) {
          const s = maxH / h;
          w *= s;
          h *= s;
        }
        const gap = fresh ? 0 : b.before * S;
        if (y - gap - h < bottom) newPage();
        else y -= gap;
        for (const id of b.ids) placeAnchor(`${path}#${id}`);
        page.drawImage(img, { x: M + (CW - w) / 2, y: y - h, width: w, height: h });
        y -= h + S * 0.3;
        fresh = false;
        continue;
      }
      // Paragraph.
      const p = b as Para;
      const base = S * p.scale;
      const indent = Math.min(CW * 0.5, p.indent * S);
      const firstIndent = p.first * S;
      const width = CW - indent;
      const rtl = p.dir === "rtl" || (p.dir !== "ltr" && (book.dir === "rtl" || !!plan) && isRtl(p.runs.map((r) => r.text).join("")));
      if (!p.runs.length) {
        for (const id of p.ids) placeAnchor(`${path}#${id}`);
        continue;
      }
      const runs = p.pre ? p.runs.flatMap((r) => (r.text === "\n" ? [r] : r.text.split("\n").flatMap((t, i) => (i ? [{ ...r, text: "\n" }, { ...r, text: t.replace(/ /g, " ") }] : [{ ...r, text: t.replace(/ /g, " ") }])))) : trimRuns(p.runs);
      const ws = words(runs, S, eng);
      if (!ws.length) {
        for (const id of p.ids) placeAnchor(`${path}#${id}`);
        continue;
      }
      const lines = breakLines(ws, (i) => width - (i === 0 ? Math.max(0, firstIndent) : 0), base, LH, eng);
      const before = fresh ? 0 : p.before * S;
      const firstH = lines[0].height;
      // Keep a heading with at least two lines of what follows it; never strand a lone first line.
      const need = before + (p.heading ? lines.reduce((a, l) => a + l.height, 0) + S * LH * 2.5 : firstH * Math.min(2, lines.length));
      if (y - need < bottom && !fresh) newPage();
      else y -= before;
      for (const id of p.ids) placeAnchor(`${path}#${id}`);
      let align: "left" | "center" | "right" | "justify" = p.align === "start" ? (o.justify && !p.heading && !p.pre ? "justify" : rtl ? "right" : "left") : p.align;
      if (rtl && align === "left") align = "right";
      for (let li = 0; li < lines.length; li++) {
        const l = lines[li];
        if (y - l.height < bottom) {
          newPage();
        }
        const x0 = M + (rtl ? 0 : indent) + (li === 0 && !rtl ? Math.max(0, firstIndent) : 0);
        const lw = width - (li === 0 ? Math.max(0, firstIndent) : 0);
        const baseY = y - l.max * (0.8 + (LH - 1) / 2);
        if (li === 0 && p.marker) {
          const mw = eng.w(p.marker, base, reg);
          eng.draw(page, eng.prep(p.marker), rtl ? M + width + S * 0.4 : M + indent - mw - S * 0.4, baseY, base, reg);
        }
        drawLine(l, rtl ? M : x0, baseY, rtl ? lw : lw, align, rtl, l.last || li === lines.length - 1);
        y -= l.height;
        fresh = false;
      }
      blocksDone++;
      if (blocksDone % 400 === 0) {
        deps.onProgress?.(blocksDone / blocksTotal);
        await yieldUi();
      }
    }
    deps.onProgress?.(Math.min(1, blocksDone / blocksTotal));
  }

  const resolveKey = (key: string): Anchor | null => anchors.get(key) ?? anchors.get(key.split("#")[0]) ?? null;

  // Internal links.
  for (const l of links) {
    const a = resolveKey(l.target);
    if (a) addLink(doc, pages[l.page], l.rect, { dest: dest(doc, pages, a) });
  }

  // Contents pages.
  if (tocPageCount) {
    let tp = tocStart;
    let ty = top;
    const pg = () => pages[tp];
    const title = eng.prep(normText(deps.strings.contents));
    eng.draw(pg(), title, M, ty - S * 1.8, S * 1.8, { ...reg, b: true });
    ty -= tocTitleH;
    for (const e of tocEntries) {
      if (ty - tocLine < bottom) {
        tp++;
        ty = top;
        if (tp >= tocStart + tocPageCount) break;
      }
      const a = resolveKey(e.key);
      const num = a ? String(a.page + 1) : "";
      const ind = (e.level - 1) * S * 1.5;
      const st: Sty = { ...reg, b: e.level === 1 && tocEntries.some((x) => x.level > 1) };
      const nw = eng.w(num, S, reg);
      const room = CW - ind - nw - S * 1.5;
      let t = eng.prep(e.title);
      if (eng.w(t, S, st) > room) {
        while (t.length > 1 && eng.w(t + "...", S, st) > room) t = t.slice(0, -1);
        t = t.trimEnd() + "...";
      }
      const baseY = ty - S * 1.15;
      eng.draw(pg(), t, M + ind, baseY, S, st);
      if (num) {
        eng.draw(pg(), num, M + CW - nw, baseY, S, reg);
        // Dot leader.
        const from = M + ind + eng.w(t, S, st) + S * 0.5;
        const to = M + CW - nw - S * 0.5;
        if (to - from > S) {
          const dw = eng.w(".", S, reg) + S * 0.25;
          let dots = "";
          for (let x = 0; x < to - from - dw; x += dw) dots += ".";
          const dx = to - eng.w(dots, S, reg) - (dots.length - 1) * S * 0.25;
          for (let k = 0; k < dots.length; k++) eng.draw(pg(), ".", dx + k * dw, baseY, S, reg);
        }
        addLink(doc, pg(), [M + ind, baseY - S * 0.3, M + CW, baseY + S], { dest: dest(doc, pages, a!) });
      }
      ty -= tocLine;
    }
  }

  // Page numbers (physical page numbers, the same ones the contents page shows).
  if (o.pageNumbers) {
    for (let k = coverPages; k < pages.length; k++) {
      const n = String(k + 1);
      const sz = S * 0.8;
      const w = eng.w(n, sz, reg);
      eng.draw(pages[k], n, (W - w) / 2, M + footer / 2 - sz * 0.3, sz, reg);
    }
  }

  const outlined = outline(doc, pages, prep.entries, resolveKey);
  const bytes = await doc.save({ useObjectStreams: true });
  deps.onProgress?.(1);
  return { bytes, pages: pages.length, lossy: eng.lossy, degraded: eng.degraded, skippedImages: skipped, outline: outlined };
}

/** Trim leading/trailing spaces of a paragraph (HTML whitespace collapsing at block edges). */
function trimRuns(runs: Run[]): Run[] {
  const out = runs.map((r) => ({ ...r }));
  while (out.length && out[0].text !== "\n" && !out[0].text.trimStart()) out.shift();
  if (out.length) out[0].text = out[0].text === "\n" || out[0].text === "\t" ? out[0].text : out[0].text.trimStart();
  while (out.length && out[out.length - 1].text !== "\t" && !out[out.length - 1].text.trim()) out.pop();
  if (out.length) {
    const l = out[out.length - 1];
    if (l.text !== "\t") l.text = l.text.trimEnd();
  }
  return out;
}
