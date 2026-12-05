// The document model shared by every reader and writer.
// HTML (ours, pasted from Word/Google Docs/the web, or produced by a reader) -> readBlocks() -> Block[] -> blocksToHtml()
// gives the editor's canonical HTML. Writers (docx, odt, pdf, md, txt) all consume Block[].
import {
  cssPt, cssPx, elKids, firstFamily, h, hexColor, HNode, InlineBuilder, isEl, isText, kids, LEAF_BLOCKS, Marks, parseStyle, styleStr, tagOf, toHtml,
} from "./dom";

export type Img = { src: string; w?: number; h?: number; alt?: string };
export type Run = { text: string; m: Marks } | { br: true } | { img: Img; m?: Marks };
export type Align = "left" | "center" | "right" | "justify";
export type PStyle = "p" | "title" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "quote" | "code";
export type ListType = "ul" | "ol" | "check";
export type ListInfo = { type: ListType; level: number; id: number; checked?: boolean; start?: number; fmt?: string };
export type Para = { k: "p"; style: PStyle; runs: Run[]; align?: Align; lh?: number; indent?: number; rtl?: boolean; list?: ListInfo; /** live editor only: the paragraph is in the selection */ sel?: boolean };
export type Cell = { blocks: Block[]; cs: number; rs: number; bg?: string; th?: boolean; w?: number };
export type Table = { k: "table"; rows: Cell[][] };
export type Block = Para | Table | { k: "hr" } | { k: "pb" };

const BLOCK_TAGS = new Set([
  "p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "ul", "ol", "menu", "li", "table", "hr", "section", "article", "header", "footer", "main",
  "nav", "aside", "figure", "figcaption", "center", "address", "dl", "dt", "dd", "form", "fieldset", "details", "summary", "body", "html", "caption", "tbody", "thead", "tfoot", "tr", "td", "th",
]);
const SKIP = new Set(["script", "style", "meta", "link", "title", "head", "noscript", "iframe", "object", "embed", "template", "button", "select", "textarea", "svg", "canvas", "video", "audio", "o:p", "xml", "colgroup", "col", "map", "area", "source", "track", "math"]);

let listSeq = 0;
export const newListId = () => ++listSeq;

function boolX(v: string) {
  return v === "1" || v === "true";
}

/** Inline formatting of `el` given its parent's. Understands tags, inline CSS (Word, Google Docs) and our data-x-* overrides. */
export function deriveMarks(el: Element, p: Marks): Marks {
  const m: Marks = { ...p };
  const t = tagOf(el);
  switch (t) {
    case "b":
    case "strong":
      m.b = true;
      break;
    case "i":
    case "em":
    case "cite":
    case "var":
    case "dfn":
      m.i = true;
      break;
    case "u":
    case "ins":
      m.u = true;
      break;
    case "s":
    case "strike":
    case "del":
      m.s = true;
      break;
    case "sup":
      m.sup = true;
      m.sub = false;
      break;
    case "sub":
      m.sub = true;
      m.sup = false;
      break;
    case "code":
    case "kbd":
    case "samp":
    case "tt":
      m.code = true;
      break;
    case "mark":
      m.bg = "#ffff00";
      break;
    case "a": {
      const href = el.getAttribute("href");
      if (href && !/^\s*(javascript|vbscript|data):/i.test(href)) m.href = href.trim();
      break;
    }
    case "font": {
      const c = hexColor(el.getAttribute("color"));
      if (c) m.color = c;
      const f = firstFamily(el.getAttribute("face"));
      if (f) m.font = f;
      const sz = el.getAttribute("size");
      if (sz && /^[1-7]$/.test(sz)) m.size = [0, 7.5, 10, 12, 13.5, 18, 24, 36][+sz];
      break;
    }
  }
  const st = parseStyle(el.getAttribute("style"));
  const fw = st["font-weight"];
  if (fw) m.b = /bold/.test(fw) || (/^\d+$/.test(fw) && +fw >= 600);
  const fs = st["font-style"];
  if (fs) m.i = /italic|oblique/.test(fs);
  const td = st["text-decoration-line"] ?? st["text-decoration"];
  if (td) {
    if (/none/.test(td)) m.u = m.s = false;
    if (/underline/.test(td)) m.u = true;
    if (/line-through/.test(td)) m.s = true;
  }
  const va = st["vertical-align"];
  if (va) {
    if (/super/.test(va)) (m.sup = true), (m.sub = false);
    else if (/sub/.test(va)) (m.sub = true), (m.sup = false);
    else if (/baseline/.test(va)) m.sup = m.sub = false;
  }
  if (st.color) {
    const c = hexColor(st.color);
    if (c && c !== "#000000") m.color = c;
    else if (c === "#000000") delete m.color;
  }
  const bgv = st["background-color"] ?? st["mso-highlight"] ?? (st.background ? st.background.split(/\s+/).find((x) => hexColor(x)) : undefined);
  if (bgv) {
    const c = hexColor(bgv);
    if (c && c !== "#ffffff") m.bg = c;
    else if (/transparent|none/.test(bgv) || c === "#ffffff") delete m.bg;
  }
  if (st["font-size"]) {
    const pt = cssPt(st["font-size"]);
    if (pt && pt >= 1 && pt <= 400) m.size = pt;
  }
  if (st["font-family"]) {
    const f = firstFamily(st["font-family"]);
    if (f) m.font = f;
  }
  // Our own command overrides (live editor only).
  const ds = el.getAttribute("data-x-clear");
  if (ds) {
    const href = m.href;
    for (const k of Object.keys(m)) delete (m as Record<string, unknown>)[k];
    if (href) m.href = href;
  }
  for (const k of ["b", "i", "u", "s", "code"] as const) {
    const v = el.getAttribute("data-x-" + k);
    if (v != null) m[k] = boolX(v);
  }
  const xs = el.getAttribute("data-x-sup");
  if (xs != null) (m.sup = boolX(xs)), m.sup && (m.sub = false);
  const xb = el.getAttribute("data-x-sub");
  if (xb != null) (m.sub = boolX(xb)), m.sub && (m.sup = false);
  for (const k of ["href", "color", "bg", "font"] as const) {
    const v = el.getAttribute("data-x-" + k);
    if (v != null) {
      if (v) m[k] = v;
      else delete m[k];
    }
  }
  const xz = el.getAttribute("data-x-size");
  if (xz != null) {
    if (xz) m.size = parseFloat(xz);
    else delete m.size;
  }
  for (const k of Object.keys(m) as (keyof Marks)[]) if (m[k] === false || m[k] === undefined) delete m[k];
  return m;
}

type Ctx = {
  collapse: boolean;
  style: PStyle;
  align?: Align;
  lh?: number;
  indent?: number;
  rtl?: boolean;
  quote?: boolean;
  code?: boolean;
  list?: ListInfo;
  base: Marks;
  sel?: boolean;
};

function alignOf(v: string | null | undefined): Align | undefined | null {
  if (!v) return null;
  const s = v.toLowerCase().trim();
  if (s === "center" || s === "middle") return "center";
  if (s === "right" || s === "end") return "right";
  if (s === "justify" || s === "both") return "justify";
  if (s === "left" || s === "start") return undefined;
  return null;
}
function lhOf(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const s = v.trim();
  if (/^[\d.]+$/.test(s)) return clampLh(parseFloat(s));
  if (/%$/.test(s)) return clampLh(parseFloat(s) / 100);
  const px = cssPx(s);
  if (px) return clampLh(px / 14.67 / 1.15);
  return undefined;
}
const clampLh = (n: number) => (isFinite(n) && n > 0.4 && n < 6 ? Math.round(n * 100) / 100 : undefined);

/** Block-level properties an element sets for its paragraphs. */
function blockProps(el: Element, ctx: Ctx): Ctx {
  const st = parseStyle(el.getAttribute("style"));
  const c = { ...ctx };
  const a = alignOf(st["text-align"] ?? el.getAttribute("align"));
  if (a !== null) c.align = a;
  const lh = lhOf(st["line-height"]);
  if (lh) c.lh = lh === 1 ? undefined : lh;
  const ind = cssPx(st["margin-inline-start"] ?? st["margin-left"] ?? st["padding-inline-start"]);
  if (ind != null && !ctx.list && !st["mso-list"]) c.indent = ind > 4 ? Math.round(ind) : undefined;
  const dir = el.getAttribute("dir") ?? st.direction;
  if (dir) c.rtl = dir.toLowerCase() === "rtl";
  return c;
}

function blank(collapse: boolean, s: string) {
  return collapse ? /^[ \t\n\r\f]*$/.test(s) : s === "";
}

function containsBlock(el: Element): boolean {
  for (const k of elKids(el)) {
    const t = tagOf(k);
    if (BLOCK_TAGS.has(t) && t !== "body") return true;
    if (!SKIP.has(t) && containsBlock(k)) return true;
  }
  return false;
}

const isPageBreakStyle = (st: Record<string, string>, side: "before" | "after") =>
  /always|page|left|right/.test(st[`page-break-${side}`] ?? st[`break-${side}`] ?? "");

function wordListMarker(el: Element): string | null {
  for (const k of elKids(el)) {
    const st = parseStyle(k.getAttribute("style"));
    if (/ignore/i.test(st["mso-list"] ?? "")) return (k.textContent ?? "").replace(/[\s\u00A0]+/g, " ").trim();
    const r = wordListMarker(k);
    if (r != null) return r;
  }
  return null;
}

class Reader {
  out: Block[] = [];
  para: Para | null = null;
  explicit = false;
  wordLists = new Map<string, number>();
  lastWordKey = "";
  constructor(public top: Block[]) {}
}

function newPara(ctx: Ctx): Para {
  const style: PStyle = ctx.code ? "code" : ctx.quote && ctx.style === "p" ? "quote" : ctx.style;
  const p: Para = { k: "p", style, runs: [] };
  if (ctx.align) p.align = ctx.align;
  if (ctx.lh) p.lh = ctx.lh;
  if (ctx.indent && !ctx.list) p.indent = ctx.indent;
  if (ctx.rtl) p.rtl = true;
  if (ctx.list) p.list = { ...ctx.list };
  if (ctx.sel) p.sel = true;
  return p;
}

/** Trim/merge whitespace and drop the browser's trailing placeholder <br>. */
function finishPara(p: Para, collapse: boolean) {
  if (collapse && p.style !== "code") {
    let prevSpace = true;
    for (const r of p.runs) {
      if ("text" in r) {
        if (prevSpace) r.text = r.text.replace(/^ +/, "");
        if (r.text) prevSpace = r.text.endsWith(" ");
      } else prevSpace = "br" in r;
    }
    for (let i = p.runs.length - 1; i >= 0; i--) {
      const r = p.runs[i];
      if ("text" in r) {
        r.text = r.text.replace(/ +$/, "");
        if (r.text) break;
      } else if ("img" in r) break;
    }
    // space before a <br> is invisible too
    for (let i = 1; i < p.runs.length; i++) {
      const r = p.runs[i - 1];
      if ("br" in p.runs[i] && "text" in r) r.text = r.text.replace(/ +$/, "");
    }
  }
  for (const r of p.runs) if ("text" in r) r.text = r.text.replace(/\u200B/g, "");
  p.runs = p.runs.filter((r) => !("text" in r) || r.text !== "");
  if (p.runs.length && "br" in p.runs[p.runs.length - 1]) p.runs.pop();
}

function addText(R: Reader, ctx: Ctx, text: string, m: Marks) {
  if (!R.para) R.para = newPara(ctx);
  const p = R.para;
  let s = text;
  if (ctx.code || p.style === "code") {
    const lines = s.replace(/\r\n?/g, "\n").split("\n");
    lines.forEach((ln, i) => {
      if (i) p.runs.push({ br: true });
      if (ln) p.runs.push({ text: ln, m });
    });
    return;
  }
  if (ctx.collapse) s = s.replace(/[ \t\n\r\f]+/g, " ");
  if (s) p.runs.push({ text: s, m });
}

function flush(R: Reader, ctx: Ctx, force = false) {
  const p = R.para;
  R.para = null;
  if (!p) {
    if (force) R.out.push(newPara(ctx));
    return;
  }
  finishPara(p, ctx.collapse);
  if (p.runs.length || force || R.explicit) R.out.push(p);
  R.explicit = false;
}

function inlineWalk(R: Reader, ctx: Ctx, node: Node, m: Marks) {
  if (isText(node)) {
    addText(R, ctx, node.nodeValue ?? "", m);
    return;
  }
  if (!isEl(node)) return;
  const el = node;
  const t = tagOf(el);
  if (SKIP.has(t)) return;
  const st = parseStyle(el.getAttribute("style"));
  if (/none/.test(st.display ?? "") || /ignore/i.test(st["mso-list"] ?? "")) return;
  if (t === "br") {
    if (isPageBreakStyle(st, "before")) {
      flush(R, ctx);
      R.out.push({ k: "pb" });
      return;
    }
    if (!R.para) R.para = newPara(ctx);
    R.para.runs.push({ br: true });
    R.explicit = true;
    return;
  }
  if (t === "img") {
    const src = el.getAttribute("src") ?? "";
    if (!/^(data:image\/|blob:|https?:)/i.test(src)) return;
    const w = numAttr(el.getAttribute("width")) ?? cssPx(st.width) ?? undefined;
    const hh = numAttr(el.getAttribute("height")) ?? cssPx(st.height) ?? undefined;
    if (!R.para) R.para = newPara(ctx);
    const img: Img = { src };
    if (w) img.w = Math.round(w);
    if (hh && !w) img.h = Math.round(hh);
    const alt = el.getAttribute("alt");
    if (alt) img.alt = alt;
    R.para.runs.push({ img, m: m.href ? { href: m.href } : undefined });
    return;
  }
  if (t === "input") {
    return;
  }
  if (t === "tab" || (t === "span" && /tab/i.test(st["mso-tab-count"] ?? ""))) {
    addText(R, { ...ctx, collapse: false }, "\t", m);
    return;
  }
  const m2 = deriveMarks(el, m);
  for (const k of kids(el)) inlineWalk(R, ctx, k, m2);
}

const numAttr = (v: string | null) => (v && /^\d+(\.\d+)?$/.test(v.trim()) ? parseFloat(v) : null);

function blockWalk(R: Reader, parent: Node, ctx: Ctx) {
  for (const node of kids(parent)) {
    if (isText(node)) {
      if (!R.para && blank(ctx.collapse, node.nodeValue ?? "")) continue;
      addText(R, ctx, node.nodeValue ?? "", ctx.base);
      continue;
    }
    if (!isEl(node)) continue;
    const t = tagOf(node);
    if (SKIP.has(t)) continue;
    if (BLOCK_TAGS.has(t)) {
      flush(R, ctx);
      handleBlock(R, node, ctx);
    } else if (t !== "br" && t !== "img" && containsBlock(node)) {
      flush(R, ctx);
      blockWalk(R, node, { ...ctx, base: deriveMarks(node, ctx.base) });
      flush(R, ctx);
    } else inlineWalk(R, ctx, node, ctx.base);
  }
}

function sub(R: Reader, el: Element, ctx: Ctx): Block[] {
  const r = new Reader(R.top);
  r.wordLists = R.wordLists;
  blockWalk(r, el, ctx);
  flush(r, ctx);
  return r.out;
}

function handleBlock(R: Reader, el: Element, ctx0: Ctx) {
  const t = tagOf(el);
  const st = parseStyle(el.getAttribute("style"));
  if (/none/.test(st.display ?? "")) return;
  if (el.getAttribute("data-page-break") != null || (t === "hr" && /page-?break/i.test(el.getAttribute("class") ?? ""))) {
    R.out.push({ k: "pb" });
    return;
  }
  if (isPageBreakStyle(st, "before") && R.out.length) R.out.push({ k: "pb" });
  const ctx = blockProps(el, ctx0);
  if (el.getAttribute("data-wsel") != null) ctx.sel = true;
  const cls = el.getAttribute("class") ?? "";
  switch (t) {
    case "hr":
      R.out.push({ k: "hr" });
      break;
    case "table":
      R.out.push(readTable(R, el, ctx));
      break;
    case "ul":
    case "ol":
    case "menu":
      readList(R, el, ctx);
      break;
    case "li":
      readLi(R, el, ctx, ctx.list ?? { type: "ul", level: 0, id: newListId() });
      break;
    case "h1":
    case "h2":
    case "h3":
    case "h4":
    case "h5":
    case "h6": {
      const c = { ...ctx, style: t as PStyle, quote: false };
      R.explicit = true;
      blockWalk(R, el, c);
      flush(R, c);
      break;
    }
    case "blockquote": {
      const c = { ...ctx, quote: true, indent: undefined };
      blockWalk(R, el, c);
      flush(R, c);
      break;
    }
    case "pre": {
      const c = { ...ctx, code: true, collapse: false };
      R.explicit = true;
      blockWalk(R, el, c);
      flush(R, c);
      break;
    }
    case "p": {
      let c = ctx;
      const ds = el.getAttribute("data-style");
      if (ds === "title" || /\bMsoTitle\b/.test(cls) || /\bTitle\b/.test(cls)) c = { ...c, style: "title" };
      else if (/\bMso(Intense)?Quote\b/.test(cls)) c = { ...c, quote: true };
      const ml = st["mso-list"];
      if (ml && !/ignore/i.test(ml)) {
        const lv = /level(\d+)/i.exec(ml);
        const key = /\b(l\d+)\b/i.exec(ml)?.[1] ?? "l0";
        const marker = wordListMarker(el) ?? "";
        const ordered = /^\(?([0-9]+|[a-z]{1,2}|[ivxlc]+)[.)]$/i.test(marker) && marker !== "o";
        const last = R.out[R.out.length - 1];
        let id = R.wordLists.get(key);
        if (!id || !(last && last.k === "p" && last.list && last.list.id === id)) {
          id = newListId();
          R.wordLists.set(key, id);
        }
        c = { ...c, list: { type: ordered ? "ol" : "ul", level: Math.max(0, (lv ? +lv[1] : 1) - 1), id }, indent: undefined };
      }
      R.explicit = true;
      blockWalk(R, el, c);
      flush(R, c);
      break;
    }
    case "td":
    case "th":
    case "tr":
    case "tbody":
    case "thead":
    case "tfoot":
    case "caption":
    default: {
      // Transparent containers (div, section, center, ...). A div that only holds inline content is a paragraph.
      const c = t === "center" ? { ...ctx, align: "center" as Align } : ctx;
      const before = R.out.length;
      blockWalk(R, el, c);
      const hadBr = !!R.para;
      flush(R, c);
      if (R.out.length === before && hadBr) R.out.push(newPara(c));
    }
  }
  if (isPageBreakStyle(st, "after")) R.out.push({ k: "pb" });
}

function readList(R: Reader, el: Element, ctx: Ctx) {
  const t = tagOf(el);
  const cls = el.getAttribute("class") ?? "";
  const check = el.getAttribute("data-type") === "check" || /task-list|checklist/.test(cls);
  const type: ListType = check ? "check" : t === "ol" ? "ol" : "ul";
  const level = ctx.list ? ctx.list.level + 1 : 0;
  const id = ctx.list ? ctx.list.id : newListId();
  const info: ListInfo = { type, level, id };
  const start = numAttr(el.getAttribute("start"));
  if (type === "ol" && start != null && start !== 1) info.start = start;
  const lst = parseStyle(el.getAttribute("style"))["list-style-type"] ?? el.getAttribute("type");
  if (type === "ol" && lst) {
    const f = { a: "lower-alpha", A: "upper-alpha", i: "lower-roman", I: "upper-roman" }[lst] ?? lst;
    if (/^(lower|upper)-(alpha|latin|roman)$/.test(f)) info.fmt = f.replace("latin", "alpha");
  }
  const c = { ...ctx, list: info, indent: undefined };
  for (const k of kids(el)) {
    if (isText(k)) {
      if (!blank(true, k.nodeValue ?? "")) readLi(R, null, c, info, k);
      continue;
    }
    if (!isEl(k)) continue;
    const kt = tagOf(k);
    if (kt === "li") readLi(R, k, blockProps(k, c), info);
    else if (kt === "ul" || kt === "ol") readList(R, k, c);
    else if (!SKIP.has(kt)) readLi(R, null, c, info, k);
  }
}

function readLi(R: Reader, el: Element | null, ctx: Ctx, info: ListInfo, loose?: Node) {
  const li: ListInfo = { ...info };
  if (el) {
    const dc = el.getAttribute("data-checked");
    const cls = el.getAttribute("class") ?? "";
    let box: Element | null = null;
    const find = (n: Element): void => {
      for (const k of elKids(n)) {
        if (box) return;
        if (tagOf(k) === "input" && (k.getAttribute("type") ?? "").toLowerCase() === "checkbox") box = k;
        else if (!["ul", "ol"].includes(tagOf(k))) find(k);
      }
    };
    find(el);
    if (dc != null || box || /task-list-item/.test(cls)) {
      li.type = "check";
      li.checked = dc != null ? dc === "true" : box ? (box as Element).getAttribute("checked") != null : false;
    }
  }
  const c: Ctx = { ...ctx, list: li };
  let blocks: Block[];
  if (el) blocks = sub(R, el, { ...c, list: { ...li } });
  else {
    const r = new Reader(R.top);
    if (loose && isText(loose)) addText(r, c, loose.nodeValue ?? "", c.base);
    else if (loose) blockWalk(r, { childNodes: [loose] } as unknown as Node, c);
    flush(r, c);
    blocks = r.out;
  }
  // Paragraphs of this item (before any nested list) merge into one, separated by line breaks.
  const first: Para = { k: "p", style: "p", runs: [], list: li };
  if (el?.getAttribute("data-wsel") != null) first.sel = true;
  if (ctx.align) first.align = ctx.align;
  if (ctx.rtl) first.rtl = true;
  const rest: Block[] = [];
  let merging = true;
  for (const b of blocks) {
    if (merging && b.k === "p" && (!b.list || (b.list.level === li.level && b.list.id === li.id))) {
      if (first.runs.length) first.runs.push({ br: true });
      first.runs.push(...b.runs);
      if (b.align) first.align = b.align;
      if (b.lh) first.lh = b.lh;
      if (b.style !== "p" && b.style !== "quote") first.style = b.style;
    } else {
      merging = false;
      rest.push(b);
    }
  }
  R.out.push(first, ...rest);
}

function readTable(R: Reader, el: Element, ctx: Ctx): Table {
  const rows: Cell[][] = [];
  const base: Ctx = { collapse: ctx.collapse, style: "p", base: ctx.base };
  const takeRow = (tr: Element) => {
    const row: Cell[] = [];
    for (const td of elKids(tr)) {
      const tt = tagOf(td);
      if (tt !== "td" && tt !== "th") continue;
      const st = parseStyle(td.getAttribute("style"));
      const c = blockProps(td, base);
      let blocks = sub(R, td, c);
      if (!blocks.length) blocks = [newPara(c)];
      const cell: Cell = { blocks, cs: Math.max(1, numAttr(td.getAttribute("colspan")) ?? 1), rs: Math.max(1, numAttr(td.getAttribute("rowspan")) ?? 1) };
      const bg = hexColor(st["background-color"] ?? st.background?.split(/\s+/).find((x) => hexColor(x)) ?? td.getAttribute("bgcolor"));
      if (bg && bg !== "#ffffff") cell.bg = bg;
      if (tt === "th") cell.th = true;
      const w = cssPx(st.width) ?? numAttr(td.getAttribute("width"));
      if (w) cell.w = Math.round(w);
      row.push(cell);
    }
    if (row.length) rows.push(row);
  };
  const walk = (n: Element) => {
    for (const k of elKids(n)) {
      const t = tagOf(k);
      if (t === "tr") takeRow(k);
      else if (t === "thead" || t === "tbody" || t === "tfoot") walk(k);
    }
  };
  walk(el);
  if (!rows.length) rows.push([{ blocks: [newPara(base)], cs: 1, rs: 1 }]);
  return { k: "table", rows };
}

export type ReadOpts = { collapse?: boolean };
/** Any HTML element tree -> blocks. `collapse` (default true) treats source whitespace like a browser does. */
export function readBlocks(root: Node, opts: ReadOpts = {}): Block[] {
  const top: Block[] = [];
  const R = new Reader(top);
  const ctx: Ctx = { collapse: opts.collapse ?? true, style: "p", base: {} };
  blockWalk(R, root, ctx);
  flush(R, ctx);
  // Drop page breaks at the very start/end and doubled ones.
  const out = R.out.filter((b, i, a) => !(b.k === "pb" && (i === 0 || a[i - 1].k === "pb")));
  while (out.length && out[out.length - 1].k === "pb") out.pop();
  return out;
}

/** Inline runs of one live block (li: without its nested lists). Whitespace is kept as typed. */
export function readInline(block: Element): Run[] {
  const R = new Reader([]);
  const code = tagOf(block) === "pre";
  const ctx: Ctx = { collapse: false, style: code ? "code" : "p", base: {}, code };
  R.para = newPara(ctx);
  for (const k of kids(block)) {
    if (isEl(k) && (tagOf(k) === "ul" || tagOf(k) === "ol")) continue;
    if (isEl(k) && LEAF_BLOCKS.has(tagOf(k))) continue;
    inlineWalk(R, ctx, k, {});
  }
  const p = R.para;
  if (!p) return [];
  p.runs = p.runs.filter((r) => !("text" in r) || r.text !== "");
  return p.runs;
}

// ---------------------------------------------------------------- rendering

export function inlineNodes(runs: Run[], code = false): HNode[] {
  const b = new InlineBuilder();
  for (const r of runs) {
    if ("text" in r) b.add(r.text, code ? { ...r.m, code: false } : r.m);
    else if ("br" in r) {
      if (code) b.add("\n", {});
      else b.raw(h("br"));
    } else {
      const im = h("img", { src: r.img.src, width: r.img.w, height: r.img.w ? undefined : r.img.h, alt: r.img.alt ?? "" });
      if (r.m?.href) b.raw(h("a", { href: r.m.href }, [im]));
      else b.raw(im);
    }
  }
  if (b.empty) return [h("br")];
  // A trailing <br> needs a second one to show as an empty line.
  const last = b.out[b.out.length - 1];
  if (typeof last === "object" && last.t === "br") b.out.push(h("br"));
  return b.out;
}

function paraAttrs(p: Para) {
  const style = styleStr({
    "text-align": p.align && p.align !== "left" ? p.align : p.align === "left" && p.rtl ? "left" : null,
    "line-height": p.lh ? String(p.lh) : null,
    "margin-inline-start": p.indent && !p.list ? `${p.indent}px` : null,
  });
  return { style: style || undefined, dir: p.rtl ? "rtl" : undefined };
}

const STYLE_TAG: Record<PStyle, string> = { p: "p", title: "p", h1: "h1", h2: "h2", h3: "h3", h4: "h4", h5: "h5", h6: "h6", quote: "blockquote", code: "pre" };

export function paraNode(p: Para): HNode {
  const a: Record<string, string | undefined> = paraAttrs(p);
  if (p.style === "title") a["data-style"] = "title";
  return h(STYLE_TAG[p.style], a, inlineNodes(p.runs, p.style === "code"));
}

function cellNode(c: Cell): HNode {
  return h(c.th ? "th" : "td", { colspan: c.cs > 1 ? c.cs : undefined, rowspan: c.rs > 1 ? c.rs : undefined, style: c.bg ? `background-color: ${c.bg}` : undefined }, renderBlocks(c.blocks));
}

export function renderBlocks(blocks: Block[]): HNode[] {
  const out: HNode[] = [];
  type Lvl = { type: ListType; id: number; el: { t: string; c: HNode[] }; li: { t: string; c: HNode[] } | null };
  let stack: Lvl[] = [];
  for (const b of blocks) {
    if (b.k === "p" && b.list) {
      const L = Math.min(8, b.list.level);
      if (stack.length && stack[0].id !== b.list.id) stack = [];
      while (stack.length > L + 1) stack.pop();
      if (stack.length === L + 1 && stack[L].type !== b.list.type) stack.pop();
      while (stack.length < L + 1) {
        const lvl = stack.length;
        const type = lvl === L ? b.list.type : "ul";
        const attrs: Record<string, string | number | undefined> = {};
        if (type === "check") attrs["data-type"] = "check";
        if (type === "ol" && lvl === L && b.list.start) attrs.start = b.list.start;
        if (type === "ol" && lvl === L && b.list.fmt) attrs.style = `list-style-type: ${b.list.fmt}`;
        const listEl = h(type === "ol" ? "ol" : "ul", attrs) as { t: string; c: HNode[] };
        if (lvl === 0) out.push(listEl);
        else {
          const parent = stack[lvl - 1];
          if (!parent.li) {
            parent.li = h("li", { style: "list-style-type: none" }) as { t: string; c: HNode[] };
            parent.el.c.push(parent.li);
          }
          parent.li.c.push(listEl);
        }
        stack.push({ type, id: b.list.id, el: listEl, li: null });
      }
      const a: Record<string, string | undefined> = paraAttrs(b);
      if (b.list.type === "check") a["data-checked"] = b.list.checked ? "true" : "false";
      const li = h("li", a, inlineNodes(b.runs)) as { t: string; c: HNode[] };
      stack[L].el.c.push(li);
      stack[L].li = li;
      continue;
    }
    stack = [];
    if (b.k === "p") out.push(paraNode(b));
    else if (b.k === "hr") out.push(h("hr"));
    else if (b.k === "pb") out.push(h("div", { "data-page-break": "1", class: "wd-pb", contenteditable: "false" }));
    else out.push(h("table", {}, [h("tbody", {}, b.rows.map((r) => h("tr", {}, r.map(cellNode))))]));
  }
  return out;
}

export const blocksToHtml = (blocks: Block[]) => toHtml(renderBlocks(blocks));

/** Plain text of a paragraph. */
export function paraText(p: Para) {
  return p.runs.map((r) => ("text" in r ? r.text : "br" in r ? "\n" : "")).join("");
}

/** Parse an HTML string in the browser and return clean, canonical editor HTML. */
export function sanitizeHtml(html: string, opts: ReadOpts = {}): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks = readBlocks(doc.body, opts);
  return blocksToHtml(blocks.length ? blocks : [{ k: "p", style: "p", runs: [] }]);
}
export function htmlToBlocks(html: string, opts: ReadOpts = {}): Block[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return readBlocks(doc.body, opts);
}
