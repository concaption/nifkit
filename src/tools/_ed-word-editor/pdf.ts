// Direct PDF export: lays the document out with pdf-lib and the 14 standard PDF fonts (real, selectable text, clickable
// links). Limit: the standard fonts only cover Western European characters (WinAnsi); other characters print as "?".
// The print dialog route (Save as PDF) handles every script and is offered next to this.
import type { PDFDocument as PDFDocT, PDFFont, PDFImage, PDFPage } from "pdf-lib";
import { imageSize, Marks, PageSettings } from "./dom";
import type { ImageLoader } from "./docx-write";
import type { Block, Cell, Para, Run } from "./model";
import { BASE_FONT, BASE_LH, LINK_COLOR, PSTYLES } from "./styles";

type PdfLib = typeof import("pdf-lib");
type Fam = "helv" | "times" | "courier";
type Box = { h: number; draw?: (pg: PDFPage, x: number, y: number) => void; space?: number; pb?: boolean };
type Piece =
  | { k: "t"; text: string; font: PDFFont; size: number; w: number; color: [number, number, number]; bg?: [number, number, number]; u?: boolean; s?: boolean; href?: string; rise: number; space: boolean }
  | { k: "img"; img: PDFImage; w: number; h: number; href?: string }
  | { k: "br" };

const MM_PT = 72 / 25.4;
const PX_PT = 0.75;
const rgbOf = (hex: string | undefined, d: [number, number, number] = [0.12, 0.14, 0.16]): [number, number, number] => {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return d;
  return [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
};
const famOf = (f: string | undefined): Fam =>
  !f ? "helv" : /courier|mono|consol|menlo/i.test(f) ? "courier" : /times|georgia|garamond|cambria|serif|book|palatino|minion/i.test(f) ? "times" : "helv";

class Layout {
  fonts = new Map<string, PDFFont>();
  charset: Set<number> | null = null;
  images = new Map<string, { img: PDFImage; w: number; h: number } | null>();
  pages: PDFPage[] = [];
  links: { page: PDFPage; rect: [number, number, number, number]; href: string }[] = [];
  constructor(public lib: PdfLib, public doc: PDFDocT, public pageW: number, public pageH: number) {}
  async font(fam: Fam, b: boolean, i: boolean) {
    const key = fam + (b ? "B" : "") + (i ? "I" : "");
    let f = this.fonts.get(key);
    if (f) return f;
    const S = this.lib.StandardFonts;
    const name = {
      helv: [S.Helvetica, S.HelveticaBold, S.HelveticaOblique, S.HelveticaBoldOblique],
      times: [S.TimesRoman, S.TimesRomanBold, S.TimesRomanItalic, S.TimesRomanBoldItalic],
      courier: [S.Courier, S.CourierBold, S.CourierOblique, S.CourierBoldOblique],
    }[fam][(b ? 1 : 0) + (i ? 2 : 0)];
    f = await this.doc.embedFont(name);
    this.fonts.set(key, f);
    if (!this.charset) this.charset = new Set(f.getCharacterSet());
    return f;
  }
  clean(s: string) {
    const cs = this.charset!;
    let out = "";
    for (const ch of s.replace(/\t/g, "    ").replace(/\u00A0/g, " ")) {
      const cp = ch.codePointAt(0)!;
      out += cs.has(cp) ? ch : cp === 0x200b ? "" : "?";
    }
    return out;
  }
}

function counterText(n: number, level: number, fmt?: string) {
  const f = level === 0 && fmt ? fmt : ["decimal", "lower-alpha", "lower-roman"][level % 3];
  const alpha = (k: number) => {
    let s = "";
    while (k > 0) {
      k--;
      s = String.fromCharCode(97 + (k % 26)) + s;
      k = Math.floor(k / 26);
    }
    return s;
  };
  const roman = (k: number) => {
    const t: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
    let s = "";
    for (const [v, r] of t) while (k >= v) (s += r), (k -= v);
    return s;
  };
  const s = f === "lower-alpha" ? alpha(n) : f === "upper-alpha" ? alpha(n).toUpperCase() : f === "lower-roman" ? roman(n) : f === "upper-roman" ? roman(n).toUpperCase() : String(n);
  return s + ".";
}

async function pieces(L: Layout, p: Para): Promise<Piece[]> {
  const st = PSTYLES[p.style];
  const out: Piece[] = [];
  for (const r of p.runs as Run[]) {
    if ("br" in r) {
      out.push({ k: "br" });
      continue;
    }
    if ("img" in r) {
      const im = L.images.get(r.img.src);
      if (!im) continue;
      let w = (r.img.w ?? (r.img.h ? (r.img.h * im.w) / im.h : im.w)) * PX_PT;
      let h = (w * im.h) / im.w;
      const max = L.pageW * 0.9;
      if (w > max) (h = (h * max) / w), (w = max);
      out.push({ k: "img", img: im.img, w, h, href: r.m?.href });
      continue;
    }
    const m: Marks = r.m;
    const code = p.style === "code" || m.code;
    const fam = famOf(code ? "Courier New" : m.font ?? st.font ?? BASE_FONT);
    const font = await L.font(fam, !!(m.b || st.b), !!(m.i || st.i));
    let size = m.size ?? st.size;
    let rise = 0;
    if (m.sup || m.sub) {
      rise = m.sup ? size * 0.33 : -size * 0.15;
      size *= 0.7;
    }
    const color = rgbOf(m.color ?? (m.href ? LINK_COLOR : st.color));
    const bg = m.bg ? rgbOf(m.bg) : code && p.style !== "code" ? rgbOf("#f3f4f6") : undefined;
    const text = L.clean(r.text);
    const parts = p.style === "code" ? text.split(/( +)/) : text.split(/(\s+)/);
    for (const part of parts) {
      if (!part) continue;
      const space = /^\s+$/.test(part);
      const t = space && p.style !== "code" ? " " : part;
      out.push({ k: "t", text: t, font, size, w: font.widthOfTextAtSize(t, size), color, bg, u: m.u || !!m.href, s: m.s, href: m.href, rise, space });
    }
  }
  return out;
}

type Line = { items: Piece[]; w: number; asc: number; desc: number; spaces: number; last: boolean };

function breakLines(items: Piece[], width: number, lh: number, minSize: number): Line[] {
  const lines: Line[] = [];
  let cur: Line = { items: [], w: 0, asc: 0, desc: 0, spaces: 0, last: false };
  const push = (last: boolean) => {
    while (cur.items.length && (cur.items[cur.items.length - 1] as { space?: boolean }).space) {
      const s = cur.items.pop() as Extract<Piece, { k: "t" }>;
      cur.w -= s.w;
      cur.spaces--;
    }
    cur.last = last;
    if (!cur.items.length) {
      cur.asc = minSize * 0.8 + (minSize * lh - minSize) / 2;
      cur.desc = minSize * 0.2 + (minSize * lh - minSize) / 2;
    }
    lines.push(cur);
    cur = { items: [], w: 0, asc: 0, desc: 0, spaces: 0, last: false };
  };
  const add = (it: Piece) => {
    if (it.k === "t") {
      const half = (it.size * lh - it.size) / 2;
      cur.asc = Math.max(cur.asc, it.size * 0.8 + half + Math.max(0, it.rise));
      cur.desc = Math.max(cur.desc, it.size * 0.2 + half);
      if (it.space) cur.spaces++;
      cur.w += it.w;
    } else if (it.k === "img") {
      cur.asc = Math.max(cur.asc, it.h);
      cur.desc = Math.max(cur.desc, 2);
      cur.w += it.w;
    }
    cur.items.push(it);
  };
  for (const it of items) {
    if (it.k === "br") {
      push(true);
      continue;
    }
    const w = it.k === "t" ? it.w : it.w;
    if (it.k === "t" && it.space) {
      if (cur.items.length) add(it);
      continue;
    }
    if (cur.w + w <= width + 0.01 || !cur.items.length) {
      if (it.k === "t" && w > width) {
        // split a long word
        let s = "";
        for (const ch of it.text) {
          const nw = it.font.widthOfTextAtSize(s + ch, it.size);
          if (cur.w + nw > width && s) {
            add({ ...it, text: s, w: it.font.widthOfTextAtSize(s, it.size) });
            push(false);
            s = ch;
          } else s += ch;
        }
        if (s) add({ ...it, text: s, w: it.font.widthOfTextAtSize(s, it.size) });
        continue;
      }
      add(it);
    } else {
      push(false);
      add(it);
    }
  }
  push(true);
  return lines;
}

function drawLine(L: Layout, pg: PDFPage, line: Line, x0: number, yTop: number, width: number, align: string | undefined) {
  const { rgb } = L.lib;
  const H = L.pageH;
  let x = x0;
  let extra = 0;
  if (align === "center") x += (width - line.w) / 2;
  else if (align === "right") x += width - line.w;
  else if (align === "justify" && !line.last && line.spaces > 0) extra = (width - line.w) / line.spaces;
  const base = yTop + line.asc;
  for (const it of line.items) {
    if (it.k === "t") {
      const w = it.w + (it.space ? extra : 0);
      if (it.bg) pg.drawRectangle({ x, y: H - (base + it.size * 0.25), width: w, height: it.size * 1.15, color: rgb(...it.bg) });
      if (!it.space || it.u || it.s) {
        if (!it.space) pg.drawText(it.text, { x, y: H - base + it.rise, size: it.size, font: it.font, color: rgb(...it.color) });
        if (it.u) pg.drawLine({ start: { x, y: H - base - it.size * 0.12 + it.rise }, end: { x: x + w, y: H - base - it.size * 0.12 + it.rise }, thickness: Math.max(0.5, it.size / 18), color: rgb(...it.color) });
        if (it.s) pg.drawLine({ start: { x, y: H - base + it.size * 0.28 + it.rise }, end: { x: x + w, y: H - base + it.size * 0.28 + it.rise }, thickness: Math.max(0.5, it.size / 18), color: rgb(...it.color) });
      }
      if (it.href && !it.space) L.links.push({ page: pg, rect: [x, H - base - it.size * 0.25, x + w, H - base + it.size * 0.85], href: it.href });
      x += w;
    } else if (it.k === "img") {
      pg.drawImage(it.img, { x, y: H - base, width: it.w, height: it.h });
      if (it.href) L.links.push({ page: pg, rect: [x, H - base, x + it.w, H - base + it.h], href: it.href });
      x += it.w;
    }
  }
}

async function paraBoxes(L: Layout, p: Para, width: number, counter: string | null): Promise<Box[]> {
  const st = PSTYLES[p.style];
  const lh = p.lh ?? (p.style === "code" ? 1.3 : BASE_LH);
  let left = 0;
  let right = 0;
  if (p.indent && !p.list) left += p.indent * PX_PT;
  if (p.style === "quote") left += 36;
  if (p.style === "code") (left += 8), (right += 8);
  if (p.list) left += 24 * (p.list.level + 1) + (p.list.type === "check" ? 12 : 0);
  const avail = Math.max(20, width - left - right);
  const items = await pieces(L, p);
  const lines = breakLines(items, avail, lh, st.size);
  const { rgb } = L.lib;
  const boxes: Box[] = [{ h: 0, space: p.list ? 1.5 : st.before }];
  lines.forEach((ln, idx) => {
    const h = ln.asc + ln.desc;
    const padTop = p.style === "code" && idx === 0 ? 6 : 0;
    const padBot = p.style === "code" && idx === lines.length - 1 ? 6 : 0;
    boxes.push({
      h: h + padTop + padBot,
      draw: (pg, x, y) => {
        if (p.style === "code") pg.drawRectangle({ x: x + left - 8, y: L.pageH - (y + h + padTop + padBot), width: avail + 16, height: h + padTop + padBot, color: rgb(0.953, 0.957, 0.965) });
        if (p.style === "quote") pg.drawRectangle({ x: x + 24, y: L.pageH - (y + h), width: 2.2, height: h, color: rgb(0.816, 0.843, 0.871) });
        if (idx === 0 && p.list) {
          const mx = x + left;
          const by = y + ln.asc;
          const col = rgb(0.12, 0.14, 0.16);
          if (p.list.type === "check") {
            pg.drawRectangle({ x: mx - 18, y: L.pageH - by - 1, width: 9, height: 9, borderColor: rgb(0.34, 0.38, 0.42), borderWidth: 1, color: p.list.checked ? rgb(0.12, 0.44, 0.92) : undefined });
            if (p.list.checked)
              pg.drawSvgPath("M 1.5 4.5 L 3.8 7 L 7.8 1.8", { x: mx - 18, y: L.pageH - by + 9, borderColor: rgb(1, 1, 1), borderWidth: 1.3 });
          } else if (p.list.type === "ul") {
            const k = p.list.level % 3;
            const cy = L.pageH - by + st.size * 0.3;
            if (k === 2) pg.drawRectangle({ x: mx - 12, y: cy - 2, width: 4, height: 4, color: col });
            else pg.drawCircle({ x: mx - 10, y: cy, size: 2.1, color: k === 0 ? col : undefined, borderColor: col, borderWidth: k === 1 ? 0.8 : 0 });
          } else if (counter) {
            const f = L.fonts.get("helv") ?? (items.find((i) => i.k === "t") as { font: PDFFont } | undefined)?.font;
            if (f) {
              const s = L.clean(counter);
              const w = f.widthOfTextAtSize(s, st.size);
              pg.drawText(s, { x: mx - w - 5, y: L.pageH - by, size: st.size, font: f, color: col });
            }
          }
        }
        drawLine(L, pg, ln, x + left, y + padTop, avail, p.align);
      },
    });
  });
  boxes.push({ h: 0, space: p.list ? 1.5 : st.after });
  return boxes;
}

async function tableBoxes(L: Layout, t: Extract<Block, { k: "table" }>, width: number): Promise<Box[]> {
  const g: ({ cell: Cell; r: number; c: number } | null)[][] = [];
  t.rows.forEach((row, r) => {
    g[r] ??= [];
    let c = 0;
    for (const cell of row) {
      while (g[r][c]) c++;
      for (let dr = 0; dr < cell.rs && r + dr < t.rows.length; dr++) {
        g[r + dr] ??= [];
        for (let dc = 0; dc < cell.cs; dc++) g[r + dr][c + dc] = { cell, r, c };
      }
      c += cell.cs;
    }
  });
  const cols = Math.max(1, ...g.map((r) => r.length));
  const colW = width / cols;
  const PADX = 6,
    PADY = 4;
  const laid = new Map<Cell, { boxes: Box[]; h: number; r: number; c: number }>();
  for (let r = 0; r < g.length; r++)
    for (let c = 0; c < cols; c++) {
      const s = g[r]?.[c];
      if (!s || laid.has(s.cell)) continue;
      const blocks = s.cell.th ? s.cell.blocks.map((b) => (b.k === "p" ? { ...b, runs: b.runs.map((q) => ("text" in q ? { ...q, m: { ...q.m, b: true } } : q)) } : b)) : s.cell.blocks;
      const boxes = await layoutBlocks(L, blocks, colW * s.cell.cs - PADX * 2);
      // drop leading/trailing spacing inside cells
      while (boxes.length && boxes[0].space != null) boxes.shift();
      while (boxes.length && boxes[boxes.length - 1].space != null) boxes.pop();
      let h = 0,
        pend = 0;
      for (const b of boxes) {
        if (b.space != null) pend = Math.max(pend, b.space);
        else (h += pend + b.h), (pend = 0);
      }
      laid.set(s.cell, { boxes, h: h + PADY * 2, r: s.r, c: s.c });
    }
  const rowH = g.map(() => 14);
  for (const [cell, v] of laid) if (cell.rs === 1 || v.r === rowH.length - 1) rowH[v.r] = Math.max(rowH[v.r], v.h);
  for (const [cell, v] of laid) {
    const span = Math.min(rowH.length - v.r, cell.rs);
    if (span > 1) {
      const sum = rowH.slice(v.r, v.r + span).reduce((a, b) => a + b, 0);
      if (sum < v.h) rowH[v.r + span - 1] += v.h - sum;
    }
  }
  const { rgb } = L.lib;
  const boxes: Box[] = [{ h: 0, space: 0 }];
  for (let r = 0; r < g.length; r++) {
    boxes.push({
      h: rowH[r],
      draw: (pg, x, y) => {
        for (const [cell, v] of laid) {
          if (v.r !== r) continue;
          const span = Math.min(rowH.length - r, cell.rs);
          const h = rowH.slice(r, r + span).reduce((a, b) => a + b, 0);
          const cx = x + v.c * colW,
            w = colW * cell.cs;
          const bg = cell.bg ? rgbOf(cell.bg) : cell.th ? rgbOf("#f6f8fa") : null;
          pg.drawRectangle({ x: cx, y: L.pageH - (y + h), width: w, height: h, color: bg ? rgb(...bg) : undefined, borderColor: rgb(0.55, 0.58, 0.62), borderWidth: 0.6 });
          let yy = y + PADY,
            pend = 0;
          for (const b of v.boxes) {
            if (b.space != null) {
              pend = Math.max(pend, b.space);
              continue;
            }
            yy += pend;
            pend = 0;
            b.draw?.(pg, cx + PADX, yy);
            yy += b.h;
          }
        }
      },
    });
  }
  boxes.push({ h: 0, space: 8 });
  return boxes;
}

async function layoutBlocks(L: Layout, blocks: Block[], width: number): Promise<Box[]> {
  const out: Box[] = [];
  const counters: number[] = [];
  let prevList = 0;
  for (const b of blocks) {
    if (b.k === "p") {
      let counter: string | null = null;
      if (b.list) {
        const lv = b.list.level;
        if (prevList !== b.list.id) counters.length = 0;
        counters.length = lv + 1;
        counters[lv] = (counters[lv] ?? (lv === 0 ? (b.list.start ?? 1) - 1 : 0)) + 1;
        counter = counterText(counters[lv], lv, b.list.fmt);
        prevList = b.list.id;
      } else prevList = 0;
      out.push(...(await paraBoxes(L, b, width, counter)));
    } else {
      prevList = 0;
      if (b.k === "hr") {
        out.push({ h: 0, space: 8 }, { h: 1, draw: (pg, x, y) => pg.drawLine({ start: { x, y: L.pageH - y }, end: { x: x + width, y: L.pageH - y }, thickness: 0.75, color: L.lib.rgb(0.55, 0.58, 0.62) }) }, { h: 0, space: 8 });
      } else if (b.k === "pb") out.push({ h: 0, pb: true });
      else out.push(...(await tableBoxes(L, b, width)));
    }
  }
  return out;
}

function collectImages(blocks: Block[], set: Set<string>) {
  for (const b of blocks) {
    if (b.k === "p") for (const r of b.runs) if ("img" in r) set.add(r.img.src);
    if (b.k === "table") for (const row of b.rows) for (const c of row) collectImages(c.blocks, set);
  }
}

export async function writePdf(blocks: Block[], page: PageSettings, opts: { load: ImageLoader; title?: string }): Promise<Uint8Array> {
  const lib = await import("pdf-lib");
  const doc = await lib.PDFDocument.create();
  const W = page.w * MM_PT,
    H = page.h * MM_PT;
  const L = new Layout(lib, doc, W, H);
  await L.font("helv", false, false);
  const srcs = new Set<string>();
  collectImages(blocks, srcs);
  for (const src of srcs) {
    try {
      const im = await opts.load(src);
      if (!im) continue;
      const img = im.mime === "image/jpeg" ? await doc.embedJpg(im.bytes) : im.mime === "image/png" ? await doc.embedPng(im.bytes) : null;
      if (!img) continue;
      const sz = imageSize(im.bytes) ?? { w: img.width, h: img.height };
      L.images.set(src, { img, w: sz.w, h: sz.h });
    } catch {
      L.images.set(src, null);
    }
  }
  const left = page.ml * MM_PT,
    top = page.mt * MM_PT,
    width = W - (page.ml + page.mr) * MM_PT,
    bottom = H - page.mb * MM_PT;
  const boxes = await layoutBlocks(L, blocks, width);
  let pg = doc.addPage([W, H]);
  let y = top;
  let pend = 0;
  let atTop = true;
  for (const b of boxes) {
    if (b.pb) {
      pg = doc.addPage([W, H]);
      y = top;
      pend = 0;
      atTop = true;
      continue;
    }
    if (b.space != null) {
      pend = Math.max(pend, b.space);
      continue;
    }
    const gap = atTop ? 0 : pend;
    if (y + gap + b.h > bottom && !atTop) {
      pg = doc.addPage([W, H]);
      y = top;
    } else y += gap;
    pend = 0;
    b.draw?.(pg, left, y);
    y += b.h;
    atTop = false;
  }
  for (const l of L.links) {
    const href = l.href.startsWith("#") ? null : l.href;
    if (!href) continue;
    const ref = doc.context.register(
      doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: l.rect, Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: lib.PDFString.of(href) } }),
    );
    l.page.node.addAnnot(ref);
  }
  if (opts.title) doc.setTitle(opts.title);
  doc.setProducer("Nifkit Word editor");
  doc.setCreator("Nifkit Word editor");
  return doc.save();
}
