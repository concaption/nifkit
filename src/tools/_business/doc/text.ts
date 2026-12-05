// Text drawing for the business PDFs. Two engines behind one interface:
// - standard: pdf-lib's built-in Helvetica (Latin-1 only, nothing downloaded);
// - unicode: Noto fonts embedded (subset) with @pdf-lib/fontkit, text split into font runs, bidi-ordered with
//   bidi-js and shaped with HarfBuzz (Arabic joining, Indic reordering, marks). Glyphs are drawn by id with
//   our own TJ operators, and each font gets a ToUnicode map built from HarfBuzz clusters so text can be
//   copied/searched. Without HarfBuzz (offline), fontkit's own simpler shaper is used.
import type { PDFContext, PDFDocument, PDFFont, PDFName, PDFPage, PDFRef, RGB } from "pdf-lib";
import {
  PDFArray,
  PDFHexString,
  PDFName as Name,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames as Ops,
  StandardFonts,
  TextRenderingMode,
  appendBezierCurve,
  beginText,
  closePath,
  concatTransformationMatrix,
  fill,
  fillAndStroke,
  lineTo,
  moveTo,
  endText,
  popGraphicsState,
  pushGraphicsState,
  setFillingColor,
  setFontAndSize,
  setLineWidth,
  setStrokingColor,
  setTextMatrix,
  setTextRenderingMode,
  setTextRise,
} from "pdf-lib";
import { COMPLEX, familyOf, hasBold, hasKana, latin1, type Family, type FontPlan, type FontSource, type HarfBuzz, type HbFont } from "./fonts";

export type Dir = "ltr" | "rtl";
export type DrawOpts = { bold?: boolean; size: number; color: RGB; align?: "left" | "right"; dir: Dir };

export interface TextEngine {
  /** Some characters had no font and were drawn as "?". */
  lossy: boolean;
  /** Complex scripts were present but HarfBuzz could not load; fontkit's simpler shaper was used. */
  degraded: boolean;
  /** Normalize a string (tabs, no-break spaces) and replace undrawable characters. Call before width/draw. */
  prepare(text: string): string;
  width(text: string, size: number, bold?: boolean, dir?: Dir): number;
  draw(page: PDFPage, text: string, x: number, y: number, o: DrawOpts): void;
}

const norm = (x: string) => x.replace(/\t/g, "    ").replace(/[   ]/g, " ").replace(/\r/g, "");

/** pdf-lib's Helvetica: anything outside Latin-1/WinAnsi becomes "?". */
export async function standardEngine(doc: PDFDocument): Promise<TextEngine> {
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const eng: TextEngine = {
    lossy: false,
    degraded: false,
    prepare: (x) =>
      [...norm(x)]
        .map((ch) => {
          if (latin1(ch)) return ch;
          eng.lossy = true;
          return "?";
        })
        .join(""),
    width: (txt, size, b) => (b ? bold : reg).widthOfTextAtSize(txt, size),
    draw: (page, txt, x, y, o) => {
      const f = o.bold ? bold : reg;
      const xx = o.align === "right" ? x - f.widthOfTextAtSize(txt, o.size) : x;
      page.drawText(txt, { x: xx, y, size: o.size, font: f, color: o.color });
    },
  };
  return eng;
}

// ---- unicode engine -------------------------------------------------------------------------------

type FkGlyph = { id: number; codePoints: number[]; advanceWidth: number };
type FkFont = {
  unitsPerEm: number;
  hasGlyphForCodePoint(cp: number): boolean;
  getGlyph(id: number): FkGlyph;
  layout(text: string): { glyphs: FkGlyph[]; positions: { xAdvance: number; xOffset: number; yOffset: number }[] };
  glyphForCodePoint(cp: number): FkGlyph;
};
/** pdf-lib's CustomFontSubsetEmbedder internals (stable in pdf-lib 1.17). */
type Embedder = {
  font: FkFont;
  subset: { includeGlyph(g: FkGlyph): number };
  glyphs: FkGlyph[];
  glyphIdMap: Map<number, number>;
  glyphCache: { invalidate(): void };
  embedUnicodeCmap(ctx: PDFContext): PDFRef;
};
type Face = { fam: Family; pdf: PDFFont; emb: Embedder; fk: FkFont; hb: HbFont | null; upem: number; uni: Map<number, string>; has: Map<number, boolean>; sids: Map<string, number>; used: Set<number>; paths: Map<number, PDFOperator[]> };
type Glyph = { gid: number; ax: number; dx: number; dy: number; cl: number; cps?: number[] };
type Run = { face: Face; faux: boolean; text: string; rtl: boolean; glyphs: Glyph[]; em: number };

const IGNORABLE = /[​-‏‪-‮⁠-⁯︀-️﻿؜]/;
const BIDI_CTRL = /[‎‏؜‪-‮⁦-⁩]/g;
const JOINER = /[‌‍︀-️]|\p{M}/u;

function toUnicodeCmap(entries: [number, string][]): string {
  const hex = (n: number) => n.toString(16).padStart(4, "0");
  const u16 = (s: string) => [...s].map((ch) => {
    const c = ch.codePointAt(0)!;
    if (c < 0x10000) return hex(c);
    const v = c - 0x10000;
    return hex(0xd800 + (v >> 10)) + hex(0xdc00 + (v & 0x3ff));
  }).join("");
  const blocks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const chunk = entries.slice(i, i + 100);
    blocks.push(`${chunk.length} beginbfchar\n${chunk.map(([cid, s]) => `<${hex(cid)}> <${u16(s)}>`).join("\n")}\nendbfchar`);
  }
  return `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${blocks.join("\n")}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
}

/**
 * fontkit 1.x (used by pdf-lib) writes subset glyphs unpadded but may pick the short loca format, whose
 * offsets must be even: glyphs after an odd-length one then decode as garbage (letters vanish in viewers).
 * Pad every glyph to 4 bytes, as the spec recommends.
 */
function padSubset(emb: Embedder) {
  type Buf = Uint8Array & { constructor: { alloc?: (n: number) => Uint8Array } };
  const sub = emb.subset as unknown as { _addGlyph(gid: number): number; glyf: Buf[]; offset: number };
  const add = sub._addGlyph;
  sub._addGlyph = function (this: typeof sub, gid: number) {
    const r = add.call(this, gid);
    const i = this.glyf.length - 1;
    const b = this.glyf[i];
    const pad = (4 - (b.length % 4)) % 4;
    if (pad) {
      const nb = (typeof b.constructor.alloc === "function" ? b.constructor.alloc(b.length + pad) : new Uint8Array(b.length + pad)) as Buf;
      nb.set(b, 0);
      this.glyf[i] = nb;
      this.offset += pad;
    }
    return r;
  };
}

export async function unicodeEngine(doc: PDFDocument, plan: FontPlan, src: FontSource, onStep?: (done: number, total: number) => void): Promise<TextEngine> {
  const [{ default: fontkit }, { default: bidiFactory }, hb] = await Promise.all([
    import("@pdf-lib/fontkit"),
    import("bidi-js"),
    plan.complex ? src.harfbuzz() : Promise.resolve(null),
  ]);
  doc.registerFontkit(fontkit);
  const bidi = bidiFactory();
  const H = hb as HarfBuzz | null;

  const jobs = plan.families.flatMap((f) => (hasBold(f) ? [[f, "reg"], [f, "bold"]] : [[f, "reg"]]) as [Family, "reg" | "bold"][]);
  let done = 0;
  const loaded = await Promise.all(
    jobs.map(async ([f, w]) => {
      const bytes = await src.font(f, w);
      onStep?.(++done, jobs.length);
      return [f, w, bytes] as const;
    }),
  );
  const faces = new Map<string, Face>();
  for (const [f, w, bytes] of loaded) {
    const pdf = await doc.embedFont(bytes, { subset: true });
    const emb = (pdf as unknown as { embedder: Embedder }).embedder;
    padSubset(emb);
    const face: Face = { fam: f, pdf, emb, fk: emb.font, hb: null, upem: emb.font.unitsPerEm, uni: new Map(), has: new Map(), sids: new Map(), used: new Set(), paths: new Map() };
    if (H) {
      try {
        face.hb = new H.Font(new H.Face(new H.Blob(bytes), 0));
      } catch {
        face.hb = null;
      }
    }
    // Our own ToUnicode map (pdf-lib's would use the cmap of each glyph, which shaped glyphs lack).
    emb.embedUnicodeCmap = (ctx) => ctx.register(ctx.flateStream(toUnicodeCmap([...face.uni].sort((a, b) => a[0] - b[0]))));
    faces.set(`${f}:${w}`, face);
  }
  const fams = plan.families;
  const faceOf = (f: Family, bold: boolean) => faces.get(`${f}:${bold && hasBold(f) ? "bold" : "reg"}`)!;
  const has = (f: Family, cp: number) => {
    const face = faceOf(f, false);
    let v = face.has.get(cp);
    if (v === undefined) face.has.set(cp, (v = face.fk.hasGlyphForCodePoint(cp)));
    return v;
  };
  const anyHas = (cp: number) => fams.find((f) => has(f, cp)) ?? null;

  const eng: TextEngine = {
    lossy: false,
    degraded: !!(plan.complex && !H),
    prepare(x) {
      return [...norm(x)]
        .map((ch) => {
          const cp = ch.codePointAt(0)!;
          if (cp === 10) return ch;
          if (cp < 32) return "";
          if (IGNORABLE.test(ch) || anyHas(cp)) return ch;
          eng.lossy = true;
          return "?";
        })
        .join("");
    },
    width: (txt, size, bold = false, dir = "ltr") => layout(txt, bold, dir).em * size,
    draw(page, txt, x, y, o) {
      const l = layout(txt, !!o.bold, o.dir);
      let xx = o.align === "right" ? x - l.em * o.size : x;
      for (const r of l.runs) {
        drawRun(page, r, xx, y, o.size, o.color);
        xx += r.em * o.size;
      }
    },
  };

  /** Family per UTF-16 index: script fonts for letters, neighbours' font for neutrals and marks. */
  function assign(text: string): Family[] {
    const kana = hasKana(text);
    const out: (Family | null)[] = new Array(text.length).fill(null);
    const cps: [number, number][] = [];
    for (let i = 0; i < text.length; ) {
      const cp = text.codePointAt(i)!;
      cps.push([i, cp]);
      i += cp > 0xffff ? 2 : 1;
    }
    const strong: (Family | null)[] = cps.map(([, cp]) => {
      const f = familyOf(cp, kana);
      if (!f) return null;
      return fams.includes(f) && has(f, cp) ? f : anyHas(cp);
    });
    for (let k = 0; k < cps.length; k++) {
      let f = strong[k];
      if (!f) {
        const [, cp] = cps[k];
        const ch = String.fromCodePoint(cp);
        const prev = k > 0 ? out[cps[k - 1][0]] : null;
        if (prev && (JOINER.test(ch) || IGNORABLE.test(ch) || has(prev, cp))) f = prev;
        else {
          let next: Family | null = null;
          for (let j = k + 1; j < cps.length && !next; j++) next = strong[j];
          f = next && has(next, cp) ? next : has("base", cp) ? "base" : anyHas(cp) ?? "base";
        }
      }
      out[cps[k][0]] = f;
      if (cps[k][1] > 0xffff) out[cps[k][0] + 1] = f;
    }
    return out as Family[];
  }

  const cache = new Map<string, { runs: Run[]; em: number }>();
  function layout(text: string, bold: boolean, dir: Dir) {
    const key = `${bold ? 1 : 0}${dir}${text}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const runs: (Run & { level: number })[] = [];
    if (text) {
      const { levels } = bidi.getEmbeddingLevels(text, dir);
      const fam = assign(text);
      let start = 0;
      for (let i = 1; i <= text.length; i++) {
        if (i < text.length && levels[i] === levels[start] && fam[i] === fam[start]) continue;
        // Never split a surrogate pair.
        if (i < text.length && text.charCodeAt(i) >= 0xdc00 && text.charCodeAt(i) <= 0xdfff) continue;
        const f = fam[start];
        const face = faceOf(f, bold);
        const rtl = (levels[start] & 1) === 1;
        const t = text.slice(start, i);
        const glyphs = shape(face, t, rtl);
        const em = glyphs.reduce((a, g) => a + g.ax, 0) / face.upem;
        runs.push({ face, faux: bold && !hasBold(f), text: t, rtl, glyphs, em, level: levels[start] });
        start = i;
      }
      // UAX #9 L2 on runs: reverse every maximal sequence at level >= n, from the highest level down to 1.
      const maxL = Math.max(...runs.map((r) => r.level));
      const minOdd = Math.min(...runs.map((r) => (r.level & 1 ? r.level : r.level + 1)));
      for (let n = maxL; n >= minOdd; n--) {
        for (let i = 0; i < runs.length; ) {
          if (runs[i].level < n) {
            i++;
            continue;
          }
          let j = i;
          while (j < runs.length && runs[j].level >= n) j++;
          runs.splice(i, j - i, ...runs.slice(i, j).reverse());
          i = j;
        }
      }
    }
    const v = { runs, em: runs.reduce((a, r) => a + r.em, 0) };
    if (cache.size > 4000) cache.clear();
    cache.set(key, v);
    return v;
  }

  /** Glyphs of one run in visual (left to right) order, in font units. */
  function shape(face: Face, text: string, rtl: boolean): Glyph[] {
    if (H && face.hb) {
      const buf = new H.Buffer();
      buf.addText(text);
      buf.setDirection(rtl ? H.Direction.RTL : H.Direction.LTR);
      buf.guessSegmentProperties();
      H.shape(face.hb, buf);
      const pos = buf.getGlyphPositions();
      return buf.getGlyphInfos().map((g, i) => ({ gid: g.codepoint, cl: g.cluster, ax: pos[i].xAdvance, dx: pos[i].xOffset, dy: pos[i].yOffset }));
    }
    // Fallback: fontkit's shaper (no bidi; mirror brackets ourselves, drop bidi controls, reverse RTL runs).
    let t = text.replace(BIDI_CTRL, "");
    if (rtl) t = [...t].map((ch) => bidi.getMirroredCharacter(ch) ?? ch).join("");
    let r: ReturnType<FkFont["layout"]>;
    try {
      r = face.fk.layout(t);
    } catch {
      // fontkit's Indic shaper needs a regenerator runtime that bundles lack: draw unshaped glyphs.
      const glyphs = [...t].map((ch) => {
        const g = face.fk.glyphForCodePoint(ch.codePointAt(0)!);
        return { id: g.id, codePoints: [ch.codePointAt(0)!], advanceWidth: g.advanceWidth };
      });
      r = { glyphs, positions: glyphs.map((g) => ({ xAdvance: g.advanceWidth, xOffset: 0, yOffset: 0 })) };
    }
    const gl = r.glyphs.map((g, i) => ({ gid: g.id, cl: -1, cps: g.codePoints, ax: r.positions[i].xAdvance, dx: r.positions[i].xOffset, dy: r.positions[i].yOffset }));
    return rtl && isLogical(r.glyphs, t) ? gl.reverse() : gl;
  }
  /** fontkit reverses RTL scripts itself; detect whether it did. */
  function isLogical(glyphs: FkGlyph[], t: string) {
    const first = glyphs.find((g) => g.codePoints.length)?.codePoints[0];
    return first !== undefined && first === t.codePointAt(0);
  }

  /**
   * Subset id (CID) for a glyph drawn as `uni`. The same glyph can stand for different text (a shared Arabic
   * base shape, an Indic vowel sign carrying its cluster), so each (glyph, text) pair gets its own CID: the
   * glyph is listed again in the subset. That keeps the ToUnicode map exact for copy and search.
   */
  function sid(face: Face, gid: number, uni: string): number {
    const key = `${gid}\u0000${uni}`;
    let id = face.sids.get(key);
    if (id !== undefined) return id;
    const e = face.emb;
    const sub = e.subset as unknown as { glyphs: number[] };
    if (!face.used.has(gid)) {
      id = e.subset.includeGlyph(face.fk.getGlyph(gid));
      face.used.add(gid);
    } else {
      sub.glyphs.push(gid);
      id = sub.glyphs.length - 1;
    }
    // pdf-lib writes /W from e.glyphs keyed through glyphIdMap; use a synthetic id per CID.
    const synth = 0x1000000 + id;
    e.glyphs[id - 1] = { id: synth, codePoints: [], advanceWidth: face.fk.getGlyph(gid).advanceWidth };
    e.glyphIdMap.set(synth, id);
    e.glyphCache.invalidate();
    face.uni.set(id, uni);
    face.sids.set(key, id);
    return id;
  }

  /**
   * Unicode text per glyph. A cluster's characters (reversed for RTL, since text extractors reverse RTL runs
   * back) are spread in order over its glyphs that advance the pen, so copied text reads in logical order
   * with no gaps (a pre-base vowel sign carries the consonant, the consonant the vowel sign). Zero-width
   * glyphs (marks, dots) get no text and are drawn as outlines in drawRun.
   */
  function glyphTexts(r: Run): string[] {
    const rev = (x: string[]) => (r.rtl ? x.reverse() : x);
    if (r.glyphs.some((g) => g.cl < 0)) return r.glyphs.map((g) => rev([...String.fromCodePoint(...(g.cps ?? [])).replace(BIDI_CTRL, "")]).join(""));
    const cls = [...new Set(r.glyphs.map((g) => g.cl))].sort((a, b) => a - b);
    const end = new Map(cls.map((c, i) => [c, cls[i + 1] ?? r.text.length]));
    const byCl = new Map<number, number[]>();
    r.glyphs.forEach((g, i) => byCl.set(g.cl, [...(byCl.get(g.cl) ?? []), i]));
    const out = new Array<string>(r.glyphs.length).fill("");
    for (const [cl, idx] of byCl) {
      const chars = rev([...r.text.slice(cl, end.get(cl)).replace(BIDI_CTRL, "")]);
      let wide = idx.filter((i) => r.glyphs[i].ax > 0);
      if (!wide.length) wide = [idx[0]];
      const k = Math.min(wide.length, Math.max(1, chars.length));
      for (let j = 0; j < k; j++) out[wide[j]] = chars.slice(Math.floor((j * chars.length) / k), Math.floor(((j + 1) * chars.length) / k)).join("");
    }
    return out;
  }

  /** PDF path operators for a glyph outline in font units (quadratic curves raised to cubic). */
  function outline(face: Face, gid: number): PDFOperator[] {
    let p = face.paths.get(gid);
    if (p) return p;
    const cmds = (face.fk.getGlyph(gid) as unknown as { path: { commands: { command: string; args: number[] }[] } }).path.commands;
    p = [];
    let cx = 0,
      cy = 0;
    for (const { command, args: a } of cmds) {
      if (command === "moveTo") p.push(moveTo(a[0], a[1])), ([cx, cy] = a);
      else if (command === "lineTo") p.push(lineTo(a[0], a[1])), ([cx, cy] = a);
      else if (command === "bezierCurveTo") p.push(appendBezierCurve(a[0], a[1], a[2], a[3], a[4], a[5])), ([cx, cy] = [a[4], a[5]]);
      else if (command === "quadraticCurveTo") {
        const [qx, qy, x, y] = a;
        p.push(appendBezierCurve(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y));
        [cx, cy] = [x, y];
      } else if (command === "closePath") p.push(closePath());
    }
    face.paths.set(gid, p);
    return p;
  }

  const fontKeys = new WeakMap<PDFPage, Map<Face, PDFName>>();
  function fontKey(page: PDFPage, face: Face) {
    let m = fontKeys.get(page);
    if (!m) fontKeys.set(page, (m = new Map()));
    let k = m.get(face);
    if (!k) m.set(face, (k = page.node.newFontDictionary(face.pdf.name, face.pdf.ref)));
    return k;
  }

  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  function drawRun(page: PDFPage, r: Run, x: number, y: number, size: number, color: RGB) {
    if (!r.glyphs.length) return;
    const face = r.face;
    const texts = glyphTexts(r);
    const ids = r.glyphs.map((g, i) => (texts[i] ? sid(face, g.gid, texts[i]) : 0));
    const shapes: PDFOperator[] = [];
    const k = size / face.upem;
    const ops: PDFOperator[] = [];
    const complex = COMPLEX.has(face.fam);
    if (complex) ops.push(PDFOperator.of(Ops.BeginMarkedContentSequence, [Name.of("Span"), doc.context.obj({ ActualText: PDFHexString.fromText(r.text.replace(BIDI_CTRL, "")) }) as unknown as PDFArray]));
    if (r.faux) ops.push(pushGraphicsState(), setLineWidth(r3(size * 0.035)), setStrokingColor(color));
    ops.push(beginText(), setFontAndSize(fontKey(page, face), size), setFillingColor(color));
    if (r.faux) ops.push(setTextRenderingMode(TextRenderingMode.FillAndOutline));
    ops.push(setTextMatrix(1, 0, 0, 1, r3(x), r3(y)));
    let arr: PDFArray | null = null;
    let hex = "";
    const flushHex = () => {
      if (!hex) return;
      (arr ??= doc.context.obj([]) as PDFArray).push(PDFHexString.of(hex));
      hex = "";
    };
    const flush = () => {
      flushHex();
      if (arr) ops.push(PDFOperator.of(Ops.ShowTextAdjusted, [arr]));
      arr = null;
    };
    let pen = 0,
      cur = 0,
      rise = 0;
    r.glyphs.forEach((g, i) => {
      if (!ids[i]) {
        // A glyph with no text of its own (mark, dot, second half of a split vowel): draw its outline.
        const path = outline(face, g.gid);
        if (path.length) shapes.push(pushGraphicsState(), concatTransformationMatrix(k, 0, 0, k, r3(x + (pen + g.dx) * k), r3(y + g.dy * k)), ...path, r.faux ? fillAndStroke() : fill(), popGraphicsState());
        pen += g.ax;
        return;
      }
      if (g.dy !== rise) {
        flush();
        rise = g.dy;
        ops.push(setTextRise(r3(rise * k)));
      }
      const target = pen + g.dx;
      const move = target - cur;
      if (Math.abs(move) > 0.5) {
        flushHex();
        (arr ??= doc.context.obj([]) as PDFArray).push(PDFNumber.of(r3((-move * 1000) / face.upem)));
      }
      hex += ids[i].toString(16).padStart(4, "0");
      cur = target + face.fk.getGlyph(g.gid).advanceWidth;
      pen += g.ax;
    });
    flush();
    if (rise) ops.push(setTextRise(0));
    ops.push(endText());
    if (shapes.length) {
      ops.push(pushGraphicsState(), setFillingColor(color));
      if (r.faux) ops.push(setStrokingColor(color), setLineWidth(r3(0.035 * face.upem)));
      ops.push(...shapes, popGraphicsState());
    }
    if (r.faux) ops.push(popGraphicsState());
    if (complex) ops.push(PDFOperator.of(Ops.EndMarkedContent));
    page.pushOperators(...ops);
  }

  return eng;
}
