// Invisible OCR text layer for a PDF page (what makes a scan searchable and selectable).
// The text uses a Type0 font with Identity-H encoding, where each 2-byte code is the character's Unicode
// code point (BMP), and a ToUnicode map that says exactly that, so copy and search return the real text.
// Render mode 3 means the glyphs are never painted, so the font is not embedded.
type PdfLib = typeof import("pdf-lib");
type Doc = import("pdf-lib").PDFDocument;
type Page = import("pdf-lib").PDFPage;
type Ref = import("pdf-lib").PDFRef;

/** OCR word: text and its box in rendered-image pixels (y down). */
export type OcrWord = { text: string; x0: number; y0: number; x1: number; y1: number };
/** Image pixel to PDF user-space point (pdf.js viewport.convertToPdfPoint). */
export type ToPdf = (x: number, y: number) => number[];

/** Advance width of every glyph, in 1/1000 of the font size. */
export const GLYPH_W = 500;

/** The ToUnicode CMap: code XXYY maps to U+XXYY for the whole BMP except surrogates. */
export function toUnicodeCMap() {
  const ranges: string[] = [];
  for (let hi = 0; hi < 256; hi++) {
    if (hi >= 0xd8 && hi <= 0xdf) continue;
    const h = hi.toString(16).padStart(2, "0").toUpperCase();
    ranges.push(`<${h}00> <${h}FF> <${h}00>`);
  }
  const blocks: string[] = [];
  for (let i = 0; i < ranges.length; i += 100) {
    const part = ranges.slice(i, i + 100);
    blocks.push(`${part.length} beginbfrange\n${part.join("\n")}\nendbfrange`);
  }
  return [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
    ...blocks,
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
  ].join("\n");
}

/** Hex string for Tj: one 2-byte code per character (characters outside the BMP become U+FFFD). */
export function hexText(s: string) {
  let out = "";
  for (const ch of s) {
    let cp = ch.codePointAt(0)!;
    if (cp > 0xffff || (cp >= 0xd800 && cp <= 0xdfff)) cp = 0xfffd;
    out += cp.toString(16).padStart(4, "0").toUpperCase();
  }
  return `<${out}>`;
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
/**
 * PDF content holds glyphs in visual order and viewers turn right-to-left runs back into logical order
 * when copying, so an all-RTL word (OCR gives logical order) is written reversed. Digit runs keep their order.
 */
export function visualOrder(s: string) {
  if (!RTL.test(s) || /[A-Za-z]/.test(s)) return s;
  const parts = s.match(/[0-9٠-٩۰-۹.,]+|[^0-9٠-٩۰-۹.,]/gu) ?? [];
  return parts.reverse().join("");
}

const n = (v: number) => (Math.abs(v) < 1e-6 ? "0" : String(Math.round(v * 1000) / 1000));

/**
 * Content-stream text for the words of one page. Each word is placed with its own text matrix: the
 * baseline runs along the bottom edge of its box, the font size is the box height, and the glyphs are
 * stretched so the word exactly spans its box (works on rotated pages too).
 */
export function textLayerOps(words: OcrWord[], toPdf: ToPdf, fontName: string) {
  const ops = [`BT`, `/${fontName} 1 Tf`, `3 Tr`];
  for (const w of words) {
    const s = w.text;
    const len = [...s].length;
    if (!len || w.x1 <= w.x0 || w.y1 <= w.y0) continue;
    const [bx, by] = toPdf(w.x0, w.y1); // bottom-left (baseline start)
    const [ex, ey] = toPdf(w.x1, w.y1); // bottom-right
    const [tx, ty] = toPdf(w.x0, w.y0); // top-left
    const ux = ex - bx,
      uy = ey - by;
    const vx = tx - bx,
      vy = ty - by;
    const width = Math.hypot(ux, uy);
    const size = Math.hypot(vx, vy);
    if (width < 0.01 || size < 0.01) continue;
    // Horizontal stretch so `len` glyphs of GLYPH_W fill the width.
    const hs = width / ((len * GLYPH_W) / 1000);
    const a = (ux / width) * hs,
      b = (uy / width) * hs;
    // The up vector carries the font size (Tf is 1).
    ops.push(`${n(a)} ${n(b)} ${n(vx)} ${n(vy)} ${n(bx)} ${n(by)} Tm`, `${hexText(visualOrder(s))} Tj`);
  }
  ops.push("ET");
  return ops.join("\n");
}

/** Register the OCR font once per document. */
export function ocrFont(doc: Doc, lib: PdfLib): Ref {
  const ctx = doc.context;
  const descriptor = ctx.register(
    ctx.obj({ Type: "FontDescriptor", FontName: "NifkitOCR", Flags: 4, FontBBox: [0, -200, GLYPH_W, 800], ItalicAngle: 0, Ascent: 800, Descent: -200, CapHeight: 700, StemV: 80 }),
  );
  const cid = ctx.register(
    ctx.obj({
      Type: "Font",
      Subtype: "CIDFontType2",
      BaseFont: "NifkitOCR",
      CIDSystemInfo: { Registry: lib.PDFString.of("Adobe"), Ordering: lib.PDFString.of("Identity"), Supplement: 0 },
      FontDescriptor: descriptor,
      DW: GLYPH_W,
      CIDToGIDMap: "Identity",
    }),
  );
  const toUni = ctx.register(ctx.flateStream(toUnicodeCMap()));
  return ctx.register(ctx.obj({ Type: "Font", Subtype: "Type0", BaseFont: "NifkitOCR", Encoding: "Identity-H", DescendantFonts: [cid], ToUnicode: toUni }));
}

/** Add the invisible text to a page, leaving its existing content untouched (wrapped in q/Q). */
export function addTextLayer(page: Page, fontRef: Ref, words: OcrWord[], toPdf: ToPdf) {
  const node = page.node;
  node.normalize();
  const name = node.newFontDictionary("FOcr", fontRef).asString().slice(1);
  const ctx = page.doc.context;
  const start = ctx.register(ctx.stream("q\n"));
  const end = ctx.register(ctx.stream("\nQ\n"));
  node.wrapContentStreams(start, end);
  node.addContentStream(ctx.register(ctx.flateStream(textLayerOps(words, toPdf, name))));
}
