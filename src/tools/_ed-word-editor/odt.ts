// OpenDocument Text (.odt): reader (content.xml + styles.xml) and writer, both via JSZip.
import type JSZipT from "jszip";
import { attr, bytesToDataUrl, child, cssPx, DEFAULT_PAGE, elKids, imageSize, isEl, isText, kids, lname, markKey, Marks, mimeFromExt, PageSettings, sniffImage, xesc } from "./dom";
import { dataUrlLoader, type ImageLoader } from "./docx-write";
import type { Align, Block, Cell, ListInfo, Para, PStyle, Run, Table } from "./model";
import { newListId } from "./model";
import { BASE_FONT, BASE_LH, BASE_SIZE, LINK_COLOR, PSTYLES } from "./styles";

const parse = (s: string) => new DOMParser().parseFromString(s, "application/xml");

// ---------------------------------------------------------------- reader

type OStyle = { name: string; family: string; auto?: boolean; parent?: string; display?: string; text?: Element | null; para?: Element | null; cell?: Element | null };
type OList = Map<number, { number: boolean; fmt?: string; start?: number }>;

class R {
  styles = new Map<string, OStyle>();
  lists = new Map<string, OList>();
  images = new Map<string, string | null>();
  warnings = new Set<string>();
  constructor(public zip: JSZipT) {}
  chain(name: string | null | undefined) {
    const out: OStyle[] = [];
    let s = name ? this.styles.get(name) : undefined;
    let g = 0;
    while (s && g++ < 12) {
      out.push(s);
      s = s.parent ? this.styles.get(s.parent) : undefined;
    }
    return out;
  }
  paraProp(name: string | null, local: string): string | null {
    for (const s of this.chain(name)) {
      const v = s.para ? attr(s.para, local) : null;
      if (v) return v;
    }
    return null;
  }
}

function collectStyles(r: R, root: Element | null, auto = false) {
  if (!root) return;
  for (const s of elKids(root)) {
    const n = lname(s);
    if (n === "style") {
      const name = attr(s, "name") ?? "";
      r.styles.set(name, {
        name,
        auto,
        family: attr(s, "family") ?? "",
        parent: attr(s, "parent-style-name") ?? undefined,
        display: attr(s, "display-name") ?? name.replace(/_20_/g, " "),
        text: child(s, "text-properties"),
        para: child(s, "paragraph-properties"),
        cell: child(s, "table-cell-properties"),
      });
    } else if (n === "list-style") {
      const m: OList = new Map();
      for (const l of elKids(s)) {
        const lv = parseInt(attr(l, "level") ?? "1") - 1;
        const kind = lname(l);
        if (kind === "list-level-style-number") {
          const f = attr(l, "num-format") ?? "1";
          m.set(lv, { number: !!f, fmt: { a: "lower-alpha", A: "upper-alpha", i: "lower-roman", I: "upper-roman" }[f], start: parseInt(attr(l, "start-value") ?? "1") });
        } else m.set(lv, { number: false });
      }
      r.lists.set(attr(s, "name") ?? "", m);
    }
  }
}

function textMarks(tp: Element | null | undefined, m: Marks): Marks {
  if (!tp) return m;
  const o = { ...m };
  const fw = attr(tp, "font-weight");
  if (fw) o.b = fw === "bold" || +fw >= 600;
  const fs = attr(tp, "font-style");
  if (fs) o.i = fs === "italic" || fs === "oblique";
  const u = attr(tp, "text-underline-style");
  if (u) o.u = u !== "none";
  const lt = attr(tp, "text-line-through-style");
  if (lt) o.s = lt !== "none";
  const pos = attr(tp, "text-position");
  if (pos) {
    const v = pos.split(/\s+/)[0];
    o.sup = v === "super" || parseFloat(v) > 0;
    o.sub = v === "sub" || parseFloat(v) < 0;
  }
  const c = attr(tp, "color");
  if (c && /^#[0-9a-f]{6}$/i.test(c)) o.color = c.toLowerCase() === "#000000" ? undefined : c.toLowerCase();
  const bg = attr(tp, "background-color");
  if (bg) o.bg = /^#[0-9a-f]{6}$/i.test(bg) && bg.toLowerCase() !== "#ffffff" ? bg.toLowerCase() : undefined;
  const sz = attr(tp, "font-size");
  if (sz && /pt$/.test(sz)) o.size = parseFloat(sz);
  const ff = attr(tp, "font-family") ?? attr(tp, "font-name");
  if (ff) o.font = ff.replace(/^'|'$/g, "");
  for (const k of Object.keys(o) as (keyof Marks)[]) if (o[k] === false || o[k] === undefined) delete o[k];
  return o;
}

function pStyleOf(r: R, name: string | null): PStyle {
  for (const s of r.chain(name)) {
    const d = (s.display ?? s.name).toLowerCase();
    const hm = /^heading\s*([1-6])$/.exec(d);
    if (hm) return ("h" + hm[1]) as PStyle;
    if (d === "title") return "title";
    if (d === "subtitle") return "h2";
    if (/^quot/.test(d)) return "quote";
    if (/preformatted|source text|^code/.test(d)) return "code";
  }
  return "p";
}

async function imageOf(r: R, href: string | null): Promise<string | null> {
  if (!href) return null;
  if (r.images.has(href)) return r.images.get(href)!;
  let url: string | null = null;
  if (/^https?:/.test(href)) url = href;
  else {
    const f = r.zip.file(href.replace(/^\.\//, ""));
    if (f) {
      const bytes = await f.async("uint8array");
      const mime = sniffImage(bytes) ?? mimeFromExt(href);
      if (/^image\/(png|jpeg|gif|bmp|webp|svg\+xml)$/.test(mime)) url = bytesToDataUrl(bytes, mime);
      else r.warnings.add("image");
    }
  }
  r.images.set(href, url);
  return url;
}

async function inl(r: R, el: Element, m: Marks, runs: Run[]) {
  for (const n of kids(el)) {
    if (isText(n)) {
      const t = (n.nodeValue ?? "").replace(/[\r\n\t ]+/g, " ");
      if (t) runs.push({ text: t, m });
      continue;
    }
    if (!isEl(n)) continue;
    const k = lname(n);
    if (k === "s") runs.push({ text: " ".repeat(parseInt(attr(n, "c") ?? "1") || 1), m });
    else if (k === "tab") runs.push({ text: "\t", m });
    else if (k === "line-break") runs.push({ br: true });
    else if (k === "span") await inl(r, n, textMarks(r.styles.get(attr(n, "style-name") ?? "")?.text, m), runs);
    else if (k === "a") await inl(r, n, { ...m, href: attr(n, "href") ?? undefined }, runs);
    else if (k === "frame") {
      const im = child(n, "image");
      if (!im) continue;
      const src = await imageOf(r, attr(im, "href"));
      if (!src) continue;
      const w = cssPx(attr(n, "width"));
      const desc = child(n, "desc") ?? child(n, "title");
      runs.push({ img: { src, w: w ? Math.round(w) : undefined, alt: desc?.textContent || undefined }, m: m.href ? { href: m.href } : undefined });
    } else if (k === "note") r.warnings.add("footnotes");
    else if (["bookmark", "bookmark-start", "bookmark-end", "soft-page-break", "annotation", "annotation-end", "reference-mark-start", "reference-mark-end", "change-start", "change-end", "tracked-changes"].includes(k)) continue;
    else await inl(r, n, m, runs);
  }
}

async function readPara(r: R, el: Element, list?: ListInfo): Promise<Block[]> {
  const sn = attr(el, "style-name");
  let style = pStyleOf(r, sn);
  if (lname(el) === "h") {
    const lv = parseInt(attr(el, "outline-level") ?? "1");
    if (style === "p" || style === "quote") style = ("h" + Math.min(6, Math.max(1, lv))) as PStyle;
  }
  const out: Block[] = [];
  if (/page/.test(r.paraProp(sn, "break-before") ?? "")) out.push({ k: "pb" });
  const p: Para = { k: "p", style, runs: [] };
  const ta = r.paraProp(sn, "text-align");
  const a: Align | undefined = ta === "center" ? "center" : ta === "end" || ta === "right" ? "right" : ta === "justify" ? "justify" : undefined;
  if (a) p.align = a;
  const lh = r.paraProp(sn, "line-height");
  if (lh && /%$/.test(lh)) {
    const v = parseFloat(lh) / 100;
    if (Math.abs(v - 1) > 0.02 && Math.abs(v - BASE_LH) > 0.02) p.lh = Math.round(v * 100) / 100;
  }
  const own = r.styles.get(sn ?? "");
  const ml = own?.para ? cssPx(attr(own.para, "margin-left")) : null;
  if (/rl/.test(r.paraProp(sn, "writing-mode") ?? "")) p.rtl = true;
  if (list) p.list = list;
  const base = own && own.auto && own.family === "paragraph" ? textMarks(own.text, {}) : {};
  await inl(r, el, base, p.runs);
  p.runs = mergeRuns(p.runs);
  const text = p.runs.map((q) => ("text" in q ? q.text : "x")).join("");
  const breakAfter = /page/.test(r.paraProp(sn, "break-after") ?? "");
  if (!text.trim() && breakAfter && !p.runs.some((q) => "img" in q)) return [...out, { k: "pb" }];
  if (!text.trim() && !p.runs.some((q) => "img" in q) && own?.para && attr(own.para, "border-bottom") && attr(own.para, "border-bottom") !== "none") return [...out, { k: "hr" }];
  if (!list && /^[\u2610\u2611\u2612]\s?/.test(text)) {
    const first = p.runs.find((q) => "text" in q) as { text: string };
    const checked = first.text[0] !== "\u2610";
    first.text = first.text.replace(/^[\u2610\u2611\u2612]\s?/, "");
    p.runs = p.runs.filter((q) => !("text" in q) || q.text !== "");
    const lvl = Math.max(0, Math.round(((ml ?? 24) - 24) / 48));
    p.list = { type: "check", level: lvl, id: checkId(r), checked };
  } else if (ml && ml > 4 && !list && style === "p") p.indent = Math.round(ml);
  out.push(p);
  if (breakAfter) out.push({ k: "pb" });
  return out;
}
function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const q of runs) {
    if ("text" in q) {
      if (q.text === "") continue;
      if (q.m.href) {
        if (q.m.color === LINK_COLOR) delete q.m.color;
        delete q.m.u;
      }
      const last = out[out.length - 1];
      if (last && "text" in last && markKey(last.m) === markKey(q.m)) {
        out[out.length - 1] = { text: last.text + q.text, m: last.m };
        continue;
      }
    }
    out.push(q);
  }
  return out;
}
let lastCheck = 0;
function checkId(_r: R) {
  return lastCheck || (lastCheck = newListId());
}

async function readList(r: R, el: Element, styleName: string | null, level: number, id: number, out: Block[]) {
  const sname = attr(el, "style-name") ?? styleName;
  const ls = r.lists.get(sname ?? "")?.get(level) ?? r.lists.get(sname ?? "")?.get(0);
  const info: ListInfo = { type: ls?.number ? "ol" : "ul", level, id };
  if (ls?.number && ls.fmt) info.fmt = ls.fmt;
  if (ls?.number && level === 0 && ls.start && ls.start !== 1) info.start = ls.start;
  for (const item of elKids(el)) {
    const k = lname(item);
    if (k !== "list-item" && k !== "list-header") continue;
    const p: Para = { k: "p", style: "p", runs: [], list: { ...info } };
    let first = true;
    const rest: Block[] = [];
    for (const c of elKids(item)) {
      const ck = lname(c);
      if (ck === "p" || ck === "h") {
        const bs = await readPara(r, c, { ...info });
        for (const b of bs) {
          if (b.k === "p" && rest.length === 0) {
            if (!first) p.runs.push({ br: true });
            p.runs.push(...b.runs);
            if (b.align) p.align = b.align;
            if (b.lh) p.lh = b.lh;
            first = false;
          } else rest.push(b);
        }
      } else if (ck === "list") {
        const sub: Block[] = [];
        await readList(r, c, sname, level + 1, id, sub);
        rest.push(...sub);
      } else if (ck === "table") rest.push(await readTable(r, c));
    }
    out.push(p, ...rest);
  }
}

async function readTable(r: R, el: Element): Promise<Table> {
  const rows: Cell[][] = [];
  const walk = async (n: Element, header: boolean) => {
    for (const c of elKids(n)) {
      const k = lname(c);
      if (k === "table-header-rows") await walk(c, true);
      else if (k === "table-rows" || k === "table-row-group") await walk(c, header);
      else if (k === "table-row") {
        const row: Cell[] = [];
        for (const cell of elKids(c)) {
          if (lname(cell) !== "table-cell") continue;
          const blocks = await readBody(r, cell);
          const x: Cell = { blocks: blocks.length ? blocks : [{ k: "p", style: "p", runs: [] }], cs: parseInt(attr(cell, "number-columns-spanned") ?? "1") || 1, rs: parseInt(attr(cell, "number-rows-spanned") ?? "1") || 1 };
          const st = r.styles.get(attr(cell, "style-name") ?? "");
          const bg = st?.cell ? attr(st.cell, "background-color") : null;
          if (bg && /^#[0-9a-f]{6}$/i.test(bg) && bg.toLowerCase() !== "#ffffff") x.bg = bg.toLowerCase();
          if (header) x.th = true;
          const rep = parseInt(attr(cell, "number-columns-repeated") ?? "1");
          row.push(x);
          for (let i = 1; i < Math.min(rep, 64); i++) row.push({ blocks: [{ k: "p", style: "p", runs: [] }], cs: 1, rs: 1 });
        }
        if (row.length) rows.push(row);
      }
    }
  };
  await walk(el, false);
  for (const row of rows) for (const c of row) if (c.th) for (const b of c.blocks) if (b.k === "p") for (const q of b.runs) if ("text" in q) delete q.m.b;
  return { k: "table", rows };
}

async function readBody(r: R, el: Element): Promise<Block[]> {
  const out: Block[] = [];
  for (const c of elKids(el)) {
    const k = lname(c);
    if (k === "p" || k === "h") out.push(...(await readPara(r, c)));
    else if (k === "list") await readList(r, c, null, 0, newListId(), out);
    else if (k === "table") out.push(await readTable(r, c));
    else if (k === "section" || k === "index-body" || k === "table-of-content" || k === "alphabetical-index" || k === "illustration-index") out.push(...(await readBody(r, c)));
  }
  return out;
}

export async function readOdt(data: ArrayBuffer | Uint8Array): Promise<{ blocks: Block[]; page: PageSettings | null; warnings: string[] }> {
  const JSZip = (await import("jszip")).default as unknown as typeof JSZipT;
  const zip = await JSZip.loadAsync(data);
  const cf = zip.file("content.xml");
  if (!cf) throw new Error("not-odt");
  const r = new R(zip);
  lastCheck = 0;
  let page: PageSettings | null = null;
  const sf = zip.file("styles.xml");
  if (sf) {
    const sd = parse(await sf.async("string")).documentElement;
    collectStyles(r, child(sd, "styles"));
    const auto = child(sd, "automatic-styles");
    collectStyles(r, auto, true);
    for (const pl of elKids(auto ?? sd)) {
      if (lname(pl) !== "page-layout") continue;
      const pp = child(pl, "page-layout-properties");
      if (!pp) continue;
      const mm = (k: string, d: number) => {
        const px = cssPx(attr(pp, k));
        return px != null ? Math.round(((px * 25.4) / 96) * 10) / 10 : d;
      };
      page = { w: mm("page-width", DEFAULT_PAGE.w), h: mm("page-height", DEFAULT_PAGE.h), mt: mm("margin-top", 20), mr: mm("margin-right", 20), mb: mm("margin-bottom", 20), ml: mm("margin-left", 20) };
      break;
    }
  }
  const cd = parse(await cf.async("string")).documentElement;
  collectStyles(r, child(cd, "automatic-styles"), true);
  const text = child(child(cd, "body"), "text");
  if (!text) throw new Error("not-odt");
  const blocks = await readBody(r, text);
  const clean = blocks.filter((b, i, a) => !(b.k === "pb" && (i === 0 || a[i - 1].k === "pb")));
  while (clean.length && clean[clean.length - 1].k === "pb") clean.pop();
  return { blocks: clean, page, warnings: [...r.warnings] };
}

// ---------------------------------------------------------------- writer

const NS =
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"';
const cm = (px: number) => `${(Math.round((px / 96) * 2.54 * 10000) / 10000).toFixed(4)}cm`;
const mmS = (mm: number) => `${mm}mm`;
const PARENT: Record<PStyle, string> = { p: "Standard", title: "Title", h1: "Heading_20_1", h2: "Heading_20_2", h3: "Heading_20_3", h4: "Heading_20_4", h5: "Heading_20_5", h6: "Heading_20_6", quote: "Quotations", code: "Preformatted_20_Text" };

class W {
  auto = new Map<string, string>(); // key -> xml
  names = new Map<string, string>();
  seq = { T: 0, P: 0, L: 0, C: 0, Tb: 0, fr: 0 };
  pics: { path: string; bytes: Uint8Array; mime: string }[] = [];
  picCache = new Map<string, { path: string; w: number; h: number } | null>();
  constructor(public page: PageSettings, public load: ImageLoader) {}
  style(kind: "T" | "P" | "C", key: string, xml: (name: string) => string) {
    const k = kind + key;
    let n = this.names.get(k);
    if (!n) {
      n = `${kind}${++this.seq[kind]}`;
      this.names.set(k, n);
      this.auto.set(n, xml(n));
    }
    return n;
  }
}

function tStyle(w: W, m: Marks) {
  const props: string[] = [];
  if (m.b) props.push('fo:font-weight="bold" style:font-weight-asian="bold" style:font-weight-complex="bold"');
  if (m.i) props.push('fo:font-style="italic" style:font-style-asian="italic" style:font-style-complex="italic"');
  if (m.u) props.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
  if (m.s) props.push('style:text-line-through-style="solid" style:text-line-through-type="single"');
  if (m.sup) props.push('style:text-position="super 58%"');
  if (m.sub) props.push('style:text-position="sub 58%"');
  if (m.color) props.push(`fo:color="${m.color}"`);
  else if (m.href) props.push(`fo:color="${LINK_COLOR}"`);
  if (m.bg) props.push(`fo:background-color="${m.bg}"`);
  if (m.size) props.push(`fo:font-size="${m.size}pt" style:font-size-asian="${m.size}pt" style:font-size-complex="${m.size}pt"`);
  const font = m.font ?? (m.code ? "Courier New" : null);
  if (font) props.push(`fo:font-family="${xesc(font.includes(" ") ? `'${font}'` : font)}"`);
  if (m.href && !m.u) props.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
  if (!props.length) return null;
  const p = props.join(" ");
  return w.style("T", p, (n) => `<style:style style:name="${n}" style:family="text"><style:text-properties ${p}/></style:style>`);
}

function textXml(s: string) {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\t") {
      out += "<text:tab/>";
      i++;
    } else if (ch === " ") {
      let j = i;
      while (s[j] === " ") j++;
      const n = j - i;
      const atStart = i === 0;
      if (atStart) out += `<text:s text:c="${n}"/>`;
      else out += " " + (n > 1 ? `<text:s text:c="${n - 1}"/>` : "");
      i = j;
    } else {
      out += xesc(ch);
      i++;
    }
  }
  return out;
}

async function picXml(w: W, src: string, wpx?: number, hpx?: number, alt?: string) {
  let info = w.picCache.get(src);
  if (info === undefined) {
    info = null;
    try {
      const img = await w.load(src);
      if (img) {
        const mime = sniffImage(img.bytes) ?? img.mime;
        const ext = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/bmp": "bmp" }[mime];
        if (ext) {
          const path = `Pictures/img${w.pics.length + 1}.${ext}`;
          w.pics.push({ path, bytes: img.bytes, mime });
          const sz = imageSize(img.bytes) ?? { w: 300, h: 200 };
          info = { path, w: sz.w, h: sz.h };
        }
      }
    } catch {
      info = null;
    }
    w.picCache.set(src, info);
  }
  if (!info) return "";
  let ww = wpx ?? (hpx ? (hpx * info.w) / info.h : info.w);
  let hh = wpx || !hpx ? (ww * info.h) / info.w : hpx;
  const max = ((w.page.w - w.page.ml - w.page.mr) / 25.4) * 96;
  if (ww > max) {
    hh = (hh * max) / ww;
    ww = max;
  }
  const n = ++w.seq.fr;
  return `<draw:frame draw:name="Image${n}" text:anchor-type="as-char" svg:width="${cm(ww)}" svg:height="${cm(hh)}" draw:z-index="0"><draw:image xlink:href="${info.path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${alt ? `<svg:desc>${xesc(alt)}</svg:desc>` : ""}</draw:frame>`;
}

async function runsXml(w: W, runs: Run[], code: boolean) {
  let out = "";
  let i = 0;
  while (i < runs.length) {
    const r = runs[i];
    const href = "text" in r ? r.m.href : "img" in r ? r.m?.href : undefined;
    if (href) {
      let inner = "";
      while (i < runs.length) {
        const q = runs[i];
        const qh = "text" in q ? q.m.href : "img" in q ? q.m?.href : undefined;
        if (qh !== href) break;
        if ("text" in q) {
          const st = tStyle(w, q.m);
          inner += st ? `<text:span text:style-name="${st}">${textXml(q.text)}</text:span>` : textXml(q.text);
        } else if ("img" in q) inner += await picXml(w, q.img.src, q.img.w, q.img.h, q.img.alt);
        i++;
      }
      out += `<text:a xlink:type="simple" xlink:href="${xesc(href)}">${inner}</text:a>`;
      continue;
    }
    if ("text" in r) {
      const st = tStyle(w, code ? { ...r.m, code: false } : r.m);
      out += st ? `<text:span text:style-name="${st}">${textXml(r.text)}</text:span>` : textXml(r.text);
    } else if ("br" in r) out += "<text:line-break/>";
    else out += await picXml(w, r.img.src, r.img.w, r.img.h, r.img.alt);
    i++;
  }
  return out;
}

function pStyle(w: W, p: Para | null, extra = "", checkLevel?: number) {
  const parent = p ? PARENT[p.style] : "Standard";
  const props: string[] = [];
  if (p?.align) props.push(`fo:text-align="${p.align === "right" ? "end" : p.align === "left" ? "start" : p.align}"`);
  if (p?.lh) props.push(`fo:line-height="${Math.round(p.lh * 100)}%"`);
  if (checkLevel != null) props.push(`fo:margin-left="${cm(24 + 48 * checkLevel)}" fo:text-indent="-0.4cm"`);
  else if (p?.indent && !p.list) props.push(`fo:margin-left="${cm(p.indent)}"`);
  if (p?.rtl) props.push('style:writing-mode="rl-tb"');
  if (extra) props.push(extra);
  const pp = props.join(" ");
  const key = parent + "|" + pp;
  if (!pp && p) return parent;
  return w.style("P", key, (n) => `<style:style style:name="${n}" style:family="paragraph" style:parent-style-name="${parent}">${pp ? `<style:paragraph-properties ${pp}/>` : ""}</style:style>`);
}

function listStyle(w: W, ordered: boolean, fmt?: string, start?: number) {
  const key = `L|${ordered}|${fmt ?? ""}|${start ?? ""}`;
  let n = w.names.get(key);
  if (n) return n;
  n = `L${++w.seq.L}`;
  w.names.set(key, n);
  const nf = (lv: number) => (lv === 0 && fmt ? { "lower-alpha": "a", "upper-alpha": "A", "lower-roman": "i", "upper-roman": "I" }[fmt] ?? "1" : ["1", "a", "i"][lv % 3]);
  const lvls = Array.from({ length: 10 }, (_, i) => {
    const pos = `<style:list-level-properties text:list-level-position-and-space-mode="label-alignment"><style:list-level-label-alignment text:label-followed-by="listtab" text:list-tab-stop-position="${(1.27 * (i + 1)).toFixed(2)}cm" fo:text-indent="-0.635cm" fo:margin-left="${(1.27 * (i + 1)).toFixed(2)}cm"/></style:list-level-properties>`;
    return ordered
      ? `<text:list-level-style-number text:level="${i + 1}" style:num-suffix="." style:num-format="${nf(i)}"${i === 0 && start ? ` text:start-value="${start}"` : ""}>${pos}</text:list-level-style-number>`
      : `<text:list-level-style-bullet text:level="${i + 1}" text:bullet-char="${["\u2022", "\u25E6", "\u25AA"][i % 3]}">${pos}</text:list-level-style-bullet>`;
  }).join("");
  w.auto.set(n, `<text:list-style style:name="${n}">${lvls}</text:list-style>`);
  return n;
}

async function paraXml(w: W, p: Para, checkLevel?: number): Promise<string> {
  const st = pStyle(w, p, "", checkLevel);
  const prefix = p.list?.type === "check" ? textXml(p.list.checked ? "\u2612 " : "\u2610 ") : "";
  const body = prefix + (await runsXml(w, p.runs, p.style === "code"));
  if (/^h[1-6]$/.test(p.style)) return `<text:h text:style-name="${st}" text:outline-level="${p.style[1]}">${body}</text:h>`;
  return `<text:p text:style-name="${st}">${body}</text:p>`;
}

async function listXml(w: W, items: Para[], i: number, level: number, style: string | null): Promise<[string, number]> {
  let x = style ? `<text:list text:style-name="${style}">` : "<text:list>";
  while (i < items.length && items[i].list!.level >= level) {
    const it = items[i];
    if (it.list!.level > level) {
      const [sub, j] = await listXml(w, items, i, level + 1, null);
      x += `<text:list-item>${sub}</text:list-item>`;
      i = j;
      continue;
    }
    x += `<text:list-item>${await paraXml(w, { ...it, list: undefined, indent: undefined })}`;
    i++;
    if (i < items.length && items[i].list!.level > level) {
      const [sub, j] = await listXml(w, items, i, level + 1, null);
      x += sub;
      i = j;
    }
    x += "</text:list-item>";
  }
  return [x + "</text:list>", i];
}

async function tableXml(w: W, t: Table): Promise<string> {
  // grid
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
  const tn = `Table${++w.seq.Tb}`;
  const widthMm = w.page.w - w.page.ml - w.page.mr;
  w.auto.set(tn, `<style:style style:name="${tn}" style:family="table"><style:table-properties style:width="${widthMm}mm" table:align="margins"/></style:style>`);
  const cellStyle = (bg?: string) =>
    w.style("C", bg ?? "", (n) => `<style:style style:name="${n}" style:family="table-cell"><style:table-cell-properties fo:padding="0.1cm" fo:border="0.5pt solid #8c959f"${bg ? ` fo:background-color="${bg}"` : ""}/></style:style>`);
  let x = `<table:table table:name="${tn}" table:style-name="${tn}"><table:table-column table:number-columns-repeated="${cols}"/>`;
  let headerOpen = false;
  for (let r = 0; r < g.length; r++) {
    const isHeader = t.rows[r]?.length > 0 && t.rows[r].every((c) => c.th);
    if (isHeader && !headerOpen && r === 0) {
      x += "<table:table-header-rows>";
      headerOpen = true;
    }
    if (!isHeader && headerOpen) {
      x += "</table:table-header-rows>";
      headerOpen = false;
    }
    x += "<table:table-row>";
    for (let c = 0; c < cols; c++) {
      const s = g[r]?.[c];
      if (!s) {
        x += `<table:table-cell table:style-name="${cellStyle()}" office:value-type="string"><text:p/></table:table-cell>`;
        continue;
      }
      if (s.r !== r || s.c !== c) {
        x += "<table:covered-table-cell/>";
        continue;
      }
      const span = (s.cell.cs > 1 ? ` table:number-columns-spanned="${s.cell.cs}"` : "") + (s.cell.rs > 1 ? ` table:number-rows-spanned="${s.cell.rs}"` : "");
      const blocks = s.cell.th ? s.cell.blocks.map((b) => (b.k === "p" ? { ...b, runs: b.runs.map((q) => ("text" in q ? { ...q, m: { ...q.m, b: true } } : q)) } : b)) : s.cell.blocks;
      let body = await blocksXml(w, blocks);
      if (!body) body = "<text:p/>";
      x += `<table:table-cell table:style-name="${cellStyle(s.cell.bg)}" office:value-type="string"${span}>${body}</table:table-cell>`;
    }
    x += "</table:table-row>";
  }
  if (headerOpen) x += "</table:table-header-rows>";
  return x + "</table:table>";
}

async function blocksXml(w: W, blocks: Block[]): Promise<string> {
  let x = "";
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.k === "p" && b.list && b.list.type !== "check") {
      const items: Para[] = [];
      const id = b.list.id;
      while (i < blocks.length) {
        const q = blocks[i];
        if (q.k !== "p" || !q.list || q.list.type === "check" || q.list.id !== id) break;
        if (items.length && q.list.level === 0 && q.list.type !== items[0].list!.type) break;
        items.push(q);
        i++;
      }
      const top = items[0].list!;
      const ls = listStyle(w, top.type === "ol", top.fmt, top.start);
      const minLevel = Math.min(...items.map((q) => q.list!.level));
      const norm = items.map((q) => ({ ...q, list: { ...q.list!, level: q.list!.level - minLevel } }));
      x += (await listXml(w, norm, 0, 0, ls))[0];
      continue;
    }
    if (b.k === "p") x += await paraXml(w, b, b.list?.type === "check" ? b.list.level : undefined);
    else if (b.k === "hr") x += `<text:p text:style-name="${pStyle(w, null, 'fo:border-bottom="0.5pt solid #8c959f" fo:padding-bottom="0.05cm"')}"/>`;
    else if (b.k === "pb") x += `<text:p text:style-name="${pStyle(w, null, 'fo:break-after="page"')}"/>`;
    else x += await tableXml(w, b);
    i++;
  }
  return x;
}

function stylesXml(page: PageSettings) {
  const ps = (id: string, name: string, s: (typeof PSTYLES)[keyof typeof PSTYLES], extra = "") =>
    `<style:style style:name="${id}" style:display-name="${name}" style:family="paragraph" style:parent-style-name="Standard" style:next-style-name="Standard" style:class="text"${s.outline != null ? ` style:default-outline-level="${s.outline + 1}"` : ""}><style:paragraph-properties fo:margin-top="${s.before}pt" fo:margin-bottom="${s.after}pt"${s.bg ? ` fo:background-color="${s.bg}"` : ""}${s.indent ? ` fo:margin-left="${s.indent}pt" fo:margin-right="${s.indent}pt"` : ""}${extra}/><style:text-properties fo:font-size="${s.size}pt"${s.b ? ' fo:font-weight="bold"' : ""}${s.i ? ' fo:font-style="italic"' : ""}${s.color ? ` fo:color="${s.color}"` : ""}${s.font ? ` fo:font-family="'${s.font}'"` : ""}/></style:style>`;
  const P = PSTYLES;
  return `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles ${NS} office:version="1.3"><office:styles>
<style:default-style style:family="paragraph"><style:paragraph-properties fo:line-height="${Math.round(BASE_LH * 100)}%"/><style:text-properties fo:font-family="${BASE_FONT}" fo:font-size="${BASE_SIZE}pt" fo:language="en" fo:country="US"/></style:default-style>
<style:style style:name="Standard" style:family="paragraph" style:class="text"><style:paragraph-properties fo:margin-top="0pt" fo:margin-bottom="${P.p.after}pt"/></style:style>
${ps("Title", "Title", P.title)}
${(["h1", "h2", "h3", "h4", "h5", "h6"] as const).map((k, i) => ps(`Heading_20_${i + 1}`, `Heading ${i + 1}`, P[k], ' fo:keep-with-next="always"')).join("\n")}
${ps("Quotations", "Quotations", P.quote, ' fo:border-left="2.25pt solid #d0d7de" fo:padding-left="8pt"')}
${ps("Preformatted_20_Text", "Preformatted Text", P.code)}
</office:styles><office:automatic-styles><style:page-layout style:name="pm1"><style:page-layout-properties fo:page-width="${mmS(page.w)}" fo:page-height="${mmS(page.h)}" style:print-orientation="${page.w > page.h ? "landscape" : "portrait"}" fo:margin-top="${mmS(page.mt)}" fo:margin-bottom="${mmS(page.mb)}" fo:margin-left="${mmS(page.ml)}" fo:margin-right="${mmS(page.mr)}"/></style:page-layout></office:automatic-styles>
<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="pm1"/></office:master-styles></office:document-styles>`;
}

export async function writeOdt(blocks: Block[], page: PageSettings, opts: { load?: ImageLoader; title?: string } = {}): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default as unknown as typeof JSZipT;
  const w = new W(page, opts.load ?? dataUrlLoader);
  const body = await blocksXml(w, blocks);
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content ${NS} office:version="1.3"><office:automatic-styles>${[...w.auto.values()].join("")}</office:automatic-styles><office:body><office:text>${body || "<text:p/>"}</office:text></office:body></office:document-content>`;
  const zip = new JSZip();
  zip.file("mimetype", "application/vnd.oasis.opendocument.text", { compression: "STORE" });
  zip.file(
    "META-INF/manifest.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/><manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>${w.pics.map((p) => `<manifest:file-entry manifest:full-path="${p.path}" manifest:media-type="${p.mime}"/>`).join("")}</manifest:manifest>`,
  );
  zip.file("content.xml", content);
  zip.file("styles.xml", stylesXml(page));
  zip.file(
    "meta.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta ${NS} office:version="1.3"><office:meta><meta:generator>Nifkit Word editor</meta:generator><dc:title>${xesc(opts.title ?? "")}</dc:title></office:meta></office:document-meta>`,
  );
  for (const p of w.pics) zip.file(p.path, p.bytes);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.oasis.opendocument.text" });
}
export const ODT_MIME = "application/vnd.oasis.opendocument.text";
