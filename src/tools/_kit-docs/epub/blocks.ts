// XHTML + a useful subset of CSS -> a flat list of layout blocks (paragraphs of styled runs, images, rules,
// page breaks). Own code (MIT). Only what matters on paper is kept: emphasis, size, alignment, indents,
// vertical spacing, lists, quotes, preformatted text, simple tables, links and anchors.
import { resolve, target } from "./epub";
import { find, findAll, textOf, type XEl, type XNode } from "./xml";

export type Align = "start" | "left" | "center" | "right" | "justify";
export type Run = { text: string; b: boolean; i: boolean; mono: boolean; scale: number; sup?: 1 | -1; link?: string; upper?: boolean };
export type Para = {
  k: "p";
  runs: Run[];
  align: Align;
  /** Left (start) indent and first-line indent, in em of the body size. */
  indent: number;
  first: number;
  /** Space above, in em. */
  before: number;
  scale: number;
  pre: boolean;
  dir?: "ltr" | "rtl";
  marker?: string;
  heading?: number;
  ids: string[];
};
export type Img = { k: "img"; src: string; alt: string; ids: string[]; before: number; widthPct?: number };
export type Block = Para | Img | { k: "hr"; ids: string[]; before: number } | { k: "break" };

// ---- CSS -------------------------------------------------------------------------------------------

type Decls = Record<string, string>;
type Rule = { tag: string; classes: string[]; id: string; decls: Decls; spec: number; order: number };
export type Css = Rule[];

export function parseCss(src: string, into: Css = []): Css {
  let s = src.replace(/\/\*[\s\S]*?\*\//g, "");
  // Drop @-blocks we do not evaluate except @media that applies to everything / print / screen-less (keep their rules).
  s = s.replace(/@(font-face|page|keyframes|-webkit-keyframes|supports)[^{]*\{(?:[^{}]|\{[^{}]*\})*\}/gi, "");
  s = s.replace(/@media([^{]*)\{((?:[^{}]|\{[^{}]*\})*)\}/gi, (_m, q: string, body: string) => (/amzn|kf8|mobi|screen and \(max|\bspeech\b/i.test(q) ? "" : body));
  s = s.replace(/@[a-z-]+[^;{]*;/gi, "");
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const decls = parseDecls(m[2]);
    for (const sel of m[1].split(",")) {
      const parts = sel.trim().split(/\s*[\s>+~]\s*/);
      const last = parts[parts.length - 1];
      // Only a simple last compound selector without pseudo classes; descendant context is ignored, except
      // that rules scoped to something we cannot see are made weaker than direct ones.
      if (!last || /[:[*]/.test(last)) continue;
      const tag = (/^[a-z][a-z0-9]*/i.exec(last)?.[0] ?? "").toLowerCase();
      const classes = [...last.matchAll(/\.([\w-]+)/g)].map((x) => x[1]);
      const id = /#([\w-]+)/.exec(last)?.[1] ?? "";
      if (!tag && !classes.length && !id) continue;
      const spec = (id ? 100 : 0) + classes.length * 10 + (tag ? 1 : 0) - (parts.length > 1 ? 0.5 : 0);
      into.push({ tag, classes, id, decls, spec, order: into.length });
    }
  }
  return into;
}
function parseDecls(s: string): Decls {
  const d: Decls = {};
  for (const part of s.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part
      .slice(i + 1)
      .replace(/!important/i, "")
      .trim()
      .toLowerCase();
    if (k && v) d[k] = v;
  }
  return d;
}
function styleOf(el: XEl, css: Css): Decls {
  const cls = (el.attrs.class ?? "").split(/\s+/).filter(Boolean);
  const hits = css.filter((r) => (!r.tag || r.tag === el.name) && (!r.id || r.id === el.attrs.id) && r.classes.every((c) => cls.includes(c)));
  hits.sort((a, b) => a.spec - b.spec || a.order - b.order);
  const out: Decls = {};
  for (const h of hits) Object.assign(out, h.decls);
  if (el.attrs.style) Object.assign(out, parseDecls(el.attrs.style));
  if (el.attrs.align && !out["text-align"]) out["text-align"] = el.attrs.align.toLowerCase();
  return out;
}

/** A CSS length in em (relative to `fs` em font size for em units). null when unknown or auto. */
export function lengthEm(v: string | undefined, fs = 1): number | null {
  if (!v) return null;
  const m = /^(-?[\d.]+)(em|rem|px|pt|%|ex|ch|in|cm|mm)?$/.exec(v.trim());
  if (!m) return v.trim() === "0" ? 0 : null;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  switch (m[2]) {
    case "em":
      return n * fs;
    case "rem":
      return n;
    case "px":
      return n / 16;
    case "pt":
      return n / 12;
    case "%":
      return null; // percent margins are relative to the page width; ignore
    case "ex":
    case "ch":
      return (n / 2) * fs;
    case "in":
      return n * 6;
    case "cm":
      return n * 2.36;
    case "mm":
      return n * 0.236;
    default:
      return n === 0 ? 0 : null;
  }
}
const SIZE_KW: Record<string, number> = { "xx-small": 0.6, "x-small": 0.75, small: 0.89, medium: 1, large: 1.2, "x-large": 1.5, "xx-large": 2, smaller: 0.83, larger: 1.2 };
function fontScale(v: string | undefined, parent: number): number {
  if (!v) return parent;
  if (SIZE_KW[v] !== undefined) return v === "smaller" || v === "larger" ? parent * SIZE_KW[v] : SIZE_KW[v];
  const m = /^([\d.]+)(em|rem|%|px|pt)?$/.exec(v);
  if (!m) return parent;
  const n = parseFloat(m[1]);
  const r = m[2] === "%" ? (n / 100) * parent : m[2] === "em" ? n * parent : m[2] === "rem" ? n : m[2] === "px" ? n / 16 : m[2] === "pt" ? n / 12 : parent;
  return Math.min(3, Math.max(0.5, r));
}
function margins(d: Decls, fs: number): { top: number | null; bottom: number | null; left: number | null } {
  let top: number | null = null,
    bottom: number | null = null,
    left: number | null = null;
  if (d.margin) {
    const p = d.margin.split(/\s+/);
    const at = (i: number) => lengthEm(p[i], fs);
    top = at(0);
    bottom = at(p.length >= 3 ? 2 : 0);
    left = at(p.length === 4 ? 3 : p.length >= 2 ? 1 : 0);
  }
  if (d["margin-top"]) top = lengthEm(d["margin-top"], fs);
  if (d["margin-bottom"]) bottom = lengthEm(d["margin-bottom"], fs);
  const ml = d["margin-left"] ?? d["margin-inline-start"];
  if (ml) left = lengthEm(ml, fs);
  return { top, bottom, left };
}

// ---- conversion ------------------------------------------------------------------------------------

const HEAD: Record<string, [number, number, number]> = {
  // scale, space above, space below (em of the heading size)
  h1: [1.75, 1.4, 0.7],
  h2: [1.45, 1.2, 0.6],
  h3: [1.2, 1.1, 0.5],
  h4: [1.05, 1, 0.4],
  h5: [1, 1, 0.4],
  h6: [0.9, 1, 0.4],
};
const BLOCK = new Set([
  "p", "div", "section", "article", "header", "footer", "aside", "main", "nav", "figure", "figcaption", "blockquote", "pre", "ul", "ol", "li", "dl", "dt", "dd",
  "table", "thead", "tbody", "tfoot", "tr", "caption", "center", "address", "body", "h1", "h2", "h3", "h4", "h5", "h6", "hgroup", "details", "summary",
]);
const SKIP = new Set(["head", "script", "style", "title", "noscript", "template", "math", "audio", "video", "object", "iframe", "button", "input", "select", "textarea"]);

type Ctx = { b: boolean; i: boolean; mono: boolean; scale: number; align: Align; indent: number; pre: boolean; link?: string; dir?: "ltr" | "rtl"; sup?: 1 | -1; upper?: boolean };

/** Stylesheets linked from a content document (zip paths). */
export function cssLinks(doc: XEl, base: string): string[] {
  return findAll(doc, "link")
    .filter((l) => /stylesheet/i.test(l.attrs.rel ?? "") && l.attrs.href)
    .map((l) => resolve(base, l.attrs.href));
}
export function inlineCss(doc: XEl): string {
  return findAll(doc, "style").map(textOf).join("\n");
}

export function toBlocks(doc: XEl, base: string, css: Css): Block[] {
  const out: Block[] = [];
  let cur: Para | null = null;
  let pendingBefore = 0;
  let pendingIds: string[] = [];
  let listMarker: string | undefined;
  const flush = () => {
    if (cur) {
      // Drop paragraphs that are only whitespace (keep their anchors for the next block).
      if (cur.runs.some((r) => r.text.trim() || r.text === "\n" || r.text === "\t") || cur.marker) out.push(cur);
      else pendingIds.push(...cur.ids);
    }
    cur = null;
  };
  const para = (c: Ctx): Para => {
    if (!cur) {
      cur = { k: "p", runs: [], align: c.align, indent: c.indent, first: 0, before: pendingBefore, scale: c.scale, pre: c.pre, dir: c.dir, ids: pendingIds, marker: listMarker };
      pendingIds = [];
      pendingBefore = 0;
      listMarker = undefined;
    }
    return cur;
  };
  const addText = (txt: string, c: Ctx) => {
    let t = c.pre ? txt.replace(/\r\n?/g, "\n") : txt.replace(/[\s]+/g, " ");
    if (!c.pre && !cur && !t.trim()) return;
    if (c.upper) t = t.toUpperCase();
    const p = para(c);
    const last = p.runs[p.runs.length - 1];
    if (last && last.b === c.b && last.i === c.i && last.mono === c.mono && last.scale === c.scale && last.sup === c.sup && last.link === c.link && last.text !== "\n" && last.text !== "\t") last.text += t;
    else p.runs.push({ text: t, b: c.b, i: c.i, mono: c.mono, scale: c.scale, sup: c.sup, link: c.link });
  };
  const gap = (before: number) => {
    pendingBefore = Math.max(pendingBefore, before);
  };

  const visit = (n: XNode, c: Ctx, list: { ordered: boolean; n: number }[]) => {
    if (n.type === "text") {
      addText(n.text, c);
      return;
    }
    const el = n;
    if (SKIP.has(el.name)) return;
    const d = styleOf(el, css);
    if (d.display === "none" || d.visibility === "hidden" || el.attrs.hidden !== undefined) return;
    if (/pagebreak/.test(el.attrs["epub:type"] ?? el.attrs.type ?? "") && !textOf(el).trim()) return;
    if (el.attrs.id) (cur ? cur.ids : pendingIds).push(el.attrs.id);

    const nc: Ctx = { ...c };
    const fs = fontScale(d["font-size"], c.scale);
    nc.scale = fs;
    const fw = d["font-weight"];
    if (fw) nc.b = fw === "bold" || fw === "bolder" || (parseInt(fw) || 0) >= 600 ? true : fw === "normal" || fw === "lighter" || (parseInt(fw) || 700) < 600 ? false : c.b;
    const fst = d["font-style"];
    if (fst) nc.i = fst === "italic" || fst === "oblique";
    if (d["font-family"] && /mono|courier|consolas|menlo/.test(d["font-family"])) nc.mono = true;
    const ta = d["text-align"];
    if (ta) nc.align = ta === "center" ? "center" : ta === "right" || ta === "end" ? "right" : ta === "justify" ? "justify" : ta === "left" ? "left" : "start";
    if (d["text-transform"] === "uppercase" || d["font-variant"] === "small-caps") nc.upper = true;
    if (d["text-transform"] === "none") nc.upper = false;
    const va = d["vertical-align"];
    if (va === "super" || va === "sub") nc.sup = va === "super" ? 1 : -1;
    if (el.attrs.dir === "rtl" || el.attrs.dir === "ltr") nc.dir = el.attrs.dir;

    switch (el.name) {
      case "b":
      case "strong":
        if (!fw) nc.b = true;
        break;
      case "i":
      case "em":
      case "cite":
      case "dfn":
      case "var":
        if (!fst) nc.i = !c.i;
        break;
      case "code":
      case "kbd":
      case "samp":
      case "tt":
        nc.mono = true;
        break;
      case "sup":
      case "sub":
        nc.sup = el.name === "sup" ? 1 : -1;
        nc.scale = c.scale * 0.7;
        break;
      case "small":
        if (!d["font-size"]) nc.scale = c.scale * 0.85;
        break;
      case "big":
        if (!d["font-size"]) nc.scale = c.scale * 1.2;
        break;
      case "a": {
        const h = el.attrs.href ?? el.attrs["xlink:href"];
        if (h) nc.link = /^[a-z][a-z0-9+.-]*:/i.test(h) ? h : h.startsWith("#") ? base + h : target(base, h);
        break;
      }
      case "br":
        if (cur || c.pre) para(c).runs.push({ text: "\n", b: c.b, i: c.i, mono: c.mono, scale: c.scale });
        return;
      case "img":
      case "image": {
        const src = el.attrs.src ?? el.attrs["xlink:href"] ?? el.attrs.href;
        if (!src || /^data:/.test(src)) return;
        const w = parseFloat(el.attrs.width ?? "");
        // A tiny inline image (a decorative glyph) is dropped rather than given a block of its own.
        if (isFinite(w) && w > 0 && w < 24 && !/%/.test(el.attrs.width ?? "")) return;
        flush();
        const pct = /^([\d.]+)%$/.exec(d.width ?? el.attrs.width ?? "");
        out.push({ k: "img", src: resolve(base, src), alt: el.attrs.alt ?? "", ids: pendingIds, before: pendingBefore, widthPct: pct ? Math.min(100, parseFloat(pct[1])) : undefined });
        pendingIds = [];
        pendingBefore = 0.4;
        return;
      }
      case "hr":
        flush();
        out.push({ k: "hr", ids: pendingIds, before: Math.max(pendingBefore, 0.6) });
        pendingIds = [];
        pendingBefore = 0.6;
        return;
      case "svg": {
        // Covers are often an <svg> wrapping one <image>.
        const img = find(el, "image");
        if (img) visit(img, c, list);
        return;
      }
      case "td":
      case "th":
        if (cur && cur.runs.length) para(c).runs.push({ text: "\t", b: false, i: false, mono: false, scale: c.scale });
        if (el.name === "th" && !fw) nc.b = true;
        for (const k of el.children) visit(k, nc, list);
        return;
    }

    const isBlock = BLOCK.has(el.name) || /^(block|list-item|table|flex|grid)/.test(d.display ?? "");
    if (!isBlock) {
      for (const k of el.children) visit(k, nc, list);
      return;
    }

    // Block element.
    flush();
    const brk = d["page-break-before"] ?? d["break-before"];
    if (brk && /always|page|left|right/.test(brk) && out.length && out[out.length - 1].k !== "break") out.push({ k: "break" });
    const head = HEAD[el.name];
    const m = margins(d, 1);
    if (head) {
      if (!d["font-size"]) nc.scale = c.scale * head[0];
      if (!fw) nc.b = true;
      gap((m.top ?? head[1] * (nc.scale / c.scale) * 0.6) as number);
    } else if (el.name === "p") gap(m.top ?? 0.5);
    else if (el.name === "blockquote" || el.name === "pre" || el.name === "ul" || el.name === "ol" || el.name === "figure" || el.name === "table") gap(m.top ?? (list.length && (el.name === "ul" || el.name === "ol") ? 0 : 0.6));
    else if (m.top !== null) gap(m.top);
    if (m.left !== null && m.left > 0) nc.indent = c.indent + Math.min(m.left, 8);
    if (el.name === "blockquote") nc.indent = c.indent + (m.left ?? 1.6);
    if (el.name === "pre") {
      nc.pre = true;
      nc.mono = true;
      nc.align = "left";
      if (!d["font-size"]) nc.scale = c.scale * 0.9;
    }
    if (el.name === "center") nc.align = "center";
    if (el.name === "dd") nc.indent = c.indent + 1.6;
    if (el.name === "dt" && !fw) nc.b = true;

    let nlist = list;
    if (el.name === "ul" || el.name === "ol") {
      const start = parseInt(el.attrs.start ?? "1");
      nlist = [...list, { ordered: el.name === "ol" || /decimal|alpha|roman/.test(d["list-style-type"] ?? d["list-style"] ?? ""), n: isFinite(start) ? start - 1 : 0 }];
      nc.indent = c.indent + 1.6;
      if (/none/.test(d["list-style-type"] ?? d["list-style"] ?? "")) nlist[nlist.length - 1].ordered = false;
    }
    if (el.name === "li") {
      const L = list[list.length - 1];
      const none = /none/.test(d["list-style-type"] ?? d["list-style"] ?? "");
      if (L) {
        L.n++;
        listMarker = none ? undefined : L.ordered ? `${L.n}.` : list.length % 2 ? "•" : "–";
      }
      gap(m.top ?? 0.2);
    }
    const ti = lengthEm(d["text-indent"], 1);

    const startLen = out.length;
    for (const k of el.children) visit(k, nc, nlist);
    if (ti !== null && cur) (cur as Para).first = Math.max(-4, Math.min(6, ti));
    // text-indent applies to the first paragraph made inside this block.
    if (ti !== null) for (let k = startLen; k < out.length; k++) if (out[k].k === "p") (out[k] as Para).first ||= Math.max(-4, Math.min(6, ti));
    if (head) for (let k = startLen; k < out.length; k++) if (out[k].k === "p") (out[k] as Para).heading ??= +el.name[1];
    if (head && cur) (cur as Para).heading ??= +el.name[1];
    flush();
    listMarker = undefined;
    if (head) gap(m.bottom ?? head[2]);
    else if (el.name === "p") gap(m.bottom ?? 0.5);
    else if (m.bottom !== null) gap(m.bottom);
    else if (el.name === "blockquote" || el.name === "pre" || el.name === "figure" || el.name === "table" || ((el.name === "ul" || el.name === "ol") && !list.length)) gap(0.6);
  };

  const body = find(doc, "body") ?? doc;
  const ctx: Ctx = { b: false, i: false, mono: false, scale: 1, align: "start", indent: 0, pre: false, dir: body.attrs.dir === "rtl" ? "rtl" : undefined };
  visit(body, ctx, []);
  flush();
  if (pendingIds.length) out.push({ k: "p", runs: [], align: "start", indent: 0, first: 0, before: 0, scale: 1, pre: false, ids: pendingIds });
  return out;
}
