// .docx -> Block[] with our own OOXML reader (JSZip + DOMParser): styles, numbering, runs, tables with merged cells,
// images, hyperlinks (relationship and field based), page breaks, alignment, page size and margins.
import type JSZipT from "jszip";
import { attr, bytesToDataUrl, child, children, DEFAULT_PAGE, descendants, elKids, HIGHLIGHTS, lname, Marks, mimeFromExt, PageSettings, sniffImage, twipToMm } from "./dom";
import type { Align, Block, Cell, ListInfo, Para, PStyle, Run, Table } from "./model";
import { newListId } from "./model";

type Rel = { target: string; external: boolean };
type StyleInfo = { id: string; name: string; type: string; basedOn?: string; pPr?: Element | null; rPr?: Element | null };
type Lvl = { fmt: string; start: number };

const on = (el: Element | null) => {
  if (!el) return undefined;
  const v = attr(el, "val");
  return !(v === "0" || v === "false" || v === "none");
};

function parseXml(s: string): Document {
  return new DOMParser().parseFromString(s, "application/xml");
}

function resolvePath(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = base.split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

async function readRels(zip: JSZipT, partPath: string): Promise<Map<string, Rel>> {
  const relPath = partPath.replace(/([^/]+)$/, "_rels/$1.rels");
  const m = new Map<string, Rel>();
  const f = zip.file(relPath);
  if (!f) return m;
  const doc = parseXml(await f.async("string"));
  for (const r of descendants(doc.documentElement, "relationship")) {
    const external = (r.getAttribute("TargetMode") ?? "") === "External";
    const t = r.getAttribute("Target") ?? "";
    m.set(r.getAttribute("Id") ?? "", { target: external ? t : resolvePath(partPath, t), external });
  }
  return m;
}

function rPrMarks(rPr: Element | null | undefined, m: Marks = {}): Marks {
  if (!rPr) return m;
  const out = { ...m };
  const b = child(rPr, "b");
  if (b) out.b = on(b);
  const i = child(rPr, "i");
  if (i) out.i = on(i);
  const u = child(rPr, "u");
  if (u) out.u = on(u);
  const s = child(rPr, "strike") ?? child(rPr, "dstrike");
  if (s) out.s = on(s);
  const va = child(rPr, "vertAlign");
  if (va) {
    const v = attr(va, "val");
    out.sup = v === "superscript";
    out.sub = v === "subscript";
  }
  const c = child(rPr, "color");
  if (c) {
    const v = attr(c, "val");
    if (v && /^[0-9a-f]{6}$/i.test(v)) out.color = v.toLowerCase() === "000000" ? undefined : "#" + v.toLowerCase();
  }
  const sz = child(rPr, "sz");
  if (sz) {
    const v = parseFloat(attr(sz, "val") ?? "");
    if (v) out.size = v / 2;
  }
  const f = child(rPr, "rFonts");
  if (f) {
    const v = attr(f, "ascii") ?? attr(f, "hAnsi") ?? attr(f, "cs");
    if (v) out.font = v;
  }
  const hl = child(rPr, "highlight");
  if (hl) {
    const v = attr(hl, "val") ?? "";
    if (v !== "none" && HIGHLIGHTS[v]) out.bg = HIGHLIGHTS[v];
  }
  const shd = child(rPr, "shd");
  if (shd && !hl) {
    const v = attr(shd, "fill");
    if (v && /^[0-9a-f]{6}$/i.test(v) && v.toLowerCase() !== "ffffff") out.bg = "#" + v.toLowerCase();
  }
  return out;
}

class Doc {
  styles = new Map<string, StyleInfo>();
  defaultPStyle = "Normal";
  defaultSize = 11;
  defaultFont = "";
  nums = new Map<string, Map<number, Lvl>>();
  listIds = new Map<string, number>();
  rels = new Map<string, Rel>();
  images = new Map<string, string | null>();
  warnings = new Set<string>();
  constructor(public zip: JSZipT) {}

  styleChain(id: string | null | undefined): StyleInfo[] {
    const out: StyleInfo[] = [];
    let cur = id ? this.styles.get(id) : undefined;
    let guard = 0;
    while (cur && guard++ < 12) {
      out.push(cur);
      cur = cur.basedOn ? this.styles.get(cur.basedOn) : undefined;
    }
    return out;
  }
  /** Paragraph style -> our PStyle. */
  pStyleOf(id: string | null): PStyle {
    for (const s of this.styleChain(id ?? this.defaultPStyle)) {
      const n = s.name.toLowerCase();
      const hm = /^heading\s*([1-6])$/.exec(n);
      if (hm) return ("h" + hm[1]) as PStyle;
      if (n === "title") return "title";
      if (n === "subtitle") return "h2";
      if (/quote/.test(n)) return "quote";
      if (/^(code|html preformatted|source code|macro text|plain text code)/.test(n)) return "code";
      const ol = child(s.pPr, "outlineLvl");
      if (ol) {
        const v = parseInt(attr(ol, "val") ?? "9");
        if (v >= 0 && v <= 5) return ("h" + (v + 1)) as PStyle;
      }
    }
    return "p";
  }
  stylePPr(id: string | null, local: string): Element | null {
    for (const s of this.styleChain(id ?? this.defaultPStyle)) {
      const e = child(s.pPr, local);
      if (e) return e;
    }
    return null;
  }
  styleMarks(id: string | null | undefined): Marks {
    const chain = this.styleChain(id).reverse();
    let m: Marks = {};
    for (const s of chain) m = rPrMarks(s.rPr, m);
    return m;
  }
}

async function loadStyles(d: Doc, path: string) {
  const f = d.zip.file(path);
  if (!f) return;
  const doc = parseXml(await f.async("string"));
  const root = doc.documentElement;
  const dd = child(root, "docDefaults");
  const rd = child(child(dd, "rPrDefault"), "rPr");
  const sz = child(rd, "sz");
  if (sz) d.defaultSize = parseFloat(attr(sz, "val") ?? "22") / 2;
  const rf = child(rd, "rFonts");
  if (rf) d.defaultFont = attr(rf, "ascii") ?? "";
  for (const s of children(root, "style")) {
    const id = attr(s, "styleId") ?? "";
    const info: StyleInfo = { id, type: attr(s, "type") ?? "", name: attr(child(s, "name")!, "val") ?? id, basedOn: child(s, "basedOn") ? attr(child(s, "basedOn")!, "val") ?? undefined : undefined, pPr: child(s, "pPr"), rPr: child(s, "rPr") };
    d.styles.set(id, info);
    if (info.type === "paragraph" && (attr(s, "default") === "1" || attr(s, "default") === "true")) {
      d.defaultPStyle = id;
      const z = child(info.rPr, "sz");
      if (z) d.defaultSize = parseFloat(attr(z, "val") ?? "22") / 2;
      const f2 = child(info.rPr, "rFonts");
      if (f2 && attr(f2, "ascii")) d.defaultFont = attr(f2, "ascii") ?? d.defaultFont;
    }
  }
}

async function loadNumbering(d: Doc, path: string) {
  const f = d.zip.file(path);
  if (!f) return;
  const root = parseXml(await f.async("string")).documentElement;
  const abs = new Map<string, Map<number, Lvl>>();
  for (const a of children(root, "abstractNum")) {
    const lv = new Map<number, Lvl>();
    for (const l of children(a, "lvl")) {
      const nf = child(l, "numFmt");
      const st = child(l, "start");
      lv.set(parseInt(attr(l, "ilvl") ?? "0"), { fmt: nf ? attr(nf, "val") ?? "decimal" : "decimal", start: st ? parseInt(attr(st, "val") ?? "1") : 1 });
    }
    abs.set(attr(a, "abstractNumId") ?? "", lv);
  }
  for (const n of children(root, "num")) {
    const aid = child(n, "abstractNumId");
    const base = abs.get(aid ? attr(aid, "val") ?? "" : "") ?? new Map<number, Lvl>();
    const lv = new Map(base);
    for (const o of children(n, "lvlOverride")) {
      const i = parseInt(attr(o, "ilvl") ?? "0");
      const so = child(o, "startOverride");
      const cur = lv.get(i);
      if (so && cur) lv.set(i, { ...cur, start: parseInt(attr(so, "val") ?? "1") });
    }
    d.nums.set(attr(n, "numId") ?? "", lv);
  }
}

const FMT: Record<string, string> = { lowerLetter: "lower-alpha", upperLetter: "upper-alpha", lowerRoman: "lower-roman", upperRoman: "upper-roman" };

async function imageData(d: Doc, rid: string | null): Promise<string | null> {
  if (!rid) return null;
  if (d.images.has(rid)) return d.images.get(rid)!;
  let url: string | null = null;
  const rel = d.rels.get(rid);
  if (rel && !rel.external) {
    const f = d.zip.file(rel.target);
    if (f) {
      const bytes = await f.async("uint8array");
      const mime = sniffImage(bytes) ?? mimeFromExt(rel.target);
      if (/^image\/(png|jpeg|gif|bmp|webp|svg\+xml)$/.test(mime)) url = bytesToDataUrl(bytes, mime);
      else d.warnings.add("image");
    }
  } else if (rel?.external && /^https?:/.test(rel.target)) url = rel.target;
  d.images.set(rid, url);
  return url;
}

type PState = { runs: Run[]; out: Block[]; mk: () => Para; cur: Para; fields: { instr: string; result: boolean; href?: string }[] };

async function drawingRun(d: Doc, el: Element, m: Marks): Promise<Run | null> {
  const blip = descendants(el, "blip")[0] ?? descendants(el, "imagedata")[0];
  if (!blip) return null;
  const rid = attr(blip, "embed") ?? attr(blip, "id") ?? attr(blip, "link");
  const src = await imageData(d, rid);
  if (!src) return null;
  let w: number | undefined;
  const ext = descendants(el, "extent")[0];
  if (ext) w = Math.round(parseInt(attr(ext, "cx") ?? "0") / 9525) || undefined;
  if (!w) {
    const shape = descendants(el, "shape")[0];
    const sw = /width:\s*([\d.]+)(pt|px|in)/.exec(shape?.getAttribute("style") ?? "");
    if (sw) w = Math.round(parseFloat(sw[1]) * (sw[2] === "pt" ? 96 / 72 : sw[2] === "in" ? 96 : 1));
  }
  const doc = descendants(el, "docPr")[0];
  const alt = doc ? doc.getAttribute("descr") || undefined : undefined;
  return { img: { src, w, alt }, m: m.href ? { href: m.href } : undefined };
}

async function readRun(d: Doc, st: PState, r: Element, base: Marks) {
  const rPr = child(r, "rPr");
  const rs = child(rPr, "rStyle");
  const rsId = rs ? attr(rs, "val") : null;
  let m = { ...base };
  if (rsId && !/hyperlink/i.test(d.styles.get(rsId)?.name ?? "")) m = { ...m, ...d.styleMarks(rsId) };
  m = rPrMarks(rPr, m);
  const field = st.fields[st.fields.length - 1];
  if (field?.result && field.href) m.href = field.href;
  if (m.href) {
    delete m.color;
    if (m.u) delete m.u;
  }
  if (m.size && Math.abs(m.size - d.defaultSize) < 0.01 && !base.size) delete m.size;
  if (m.font && m.font === d.defaultFont) delete m.font;
  for (const k of Object.keys(m) as (keyof Marks)[]) if (m[k] === false || m[k] === undefined) delete m[k];
  for (const c of elKids(r)) {
    const n = lname(c);
    if (n === "fldchar") {
      const t = attr(c, "fldCharType");
      if (t === "begin") st.fields.push({ instr: "", result: false });
      else if (t === "separate" && field) {
        field.result = true;
        const hm = /HYPERLINK\s+(?:\\l\s+)?"([^"]+)"/i.exec(field.instr);
        if (hm) field.href = /\\l/.test(field.instr) ? "#" + hm[1] : hm[1];
      } else if (t === "end") st.fields.pop();
      continue;
    }
    if (n === "instrtext") {
      if (field) field.instr += c.textContent ?? "";
      continue;
    }
    if (field && !field.result) continue;
    if (n === "t") st.cur.runs.push({ text: c.textContent ?? "", m });
    else if (n === "tab" || n === "ptab") st.cur.runs.push({ text: "\t", m });
    else if (n === "br" || n === "cr") {
      const type = attr(c, "type");
      if (type === "page" || type === "column") {
        if (st.cur.runs.length) st.out.push(st.cur);
        st.out.push({ k: "pb" });
        st.cur = st.mk();
      } else st.cur.runs.push({ br: true });
    } else if (n === "nobreakhyphen") st.cur.runs.push({ text: "-", m });
    else if (n === "sym") {
      const ch = parseInt(attr(c, "char") ?? "", 16);
      if (ch && ch < 0xf000) st.cur.runs.push({ text: String.fromCodePoint(ch), m });
    } else if (n === "drawing" || n === "pict" || n === "object" || n === "alternatecontent") {
      const run = await drawingRun(d, c, m);
      if (run) st.cur.runs.push(run);
    }
  }
}

async function readInlines(d: Doc, st: PState, parent: Element, base: Marks) {
  for (const c of elKids(parent)) {
    const n = lname(c);
    if (n === "r") await readRun(d, st, c, base);
    else if (n === "hyperlink") {
      const rid = attr(c, "id");
      const anchor = attr(c, "anchor");
      const href = rid ? d.rels.get(rid)?.target : anchor ? "#" + anchor : undefined;
      await readInlines(d, st, c, href ? { ...base, href } : base);
    } else if (n === "fldsimple") {
      const hm = /HYPERLINK\s+"([^"]+)"/i.exec(attr(c, "instr") ?? "");
      await readInlines(d, st, c, hm ? { ...base, href: hm[1] } : base);
    } else if (n === "sdt") await readInlines(d, st, child(c, "sdtContent") ?? c, base);
    else if (["ins", "smarttag", "customxml", "sdtcontent", "moveto", "dir", "bdo"].includes(n)) await readInlines(d, st, c, base);
    else if (n === "alternatecontent") {
      const choice = child(c, "Choice") ?? child(c, "Fallback");
      if (choice) await readInlines(d, st, choice, base);
    }
  }
}

async function readP(d: Doc, p: Element): Promise<Block[]> {
  const pPr = child(p, "pPr");
  const ps = child(pPr, "pStyle");
  const styleId = ps ? attr(ps, "val") : null;
  const style = d.pStyleOf(styleId);
  const props: Partial<Para> = {};
  const jc = child(pPr, "jc") ?? d.stylePPr(styleId, "jc");
  if (jc) {
    const v = attr(jc, "val");
    const a: Align | undefined = v === "center" ? "center" : v === "right" || v === "end" ? "right" : v === "both" || v === "distribute" ? "justify" : undefined;
    if (a) props.align = a;
  }
  const sp = child(pPr, "spacing");
  if (sp && (attr(sp, "lineRule") ?? "auto") === "auto" && attr(sp, "line")) {
    const lh = Math.round((parseInt(attr(sp, "line")!) / 240) * 100) / 100;
    if (lh > 0.4 && lh < 6 && Math.abs(lh - 1.15) > 0.02 && Math.abs(lh - 1) > 0.02) props.lh = lh;
  }
  if (child(pPr, "bidi") && on(child(pPr, "bidi"))) props.rtl = true;
  // list
  let list: ListInfo | undefined;
  const numPr = child(pPr, "numPr") ?? d.stylePPr(styleId, "numPr");
  if (numPr) {
    const nid = child(numPr, "numId") ? attr(child(numPr, "numId")!, "val") ?? "0" : "0";
    const il = child(numPr, "ilvl") ? parseInt(attr(child(numPr, "ilvl")!, "val") ?? "0") : 0;
    const lv = d.nums.get(nid)?.get(il);
    if (nid !== "0" && lv && lv.fmt !== "none") {
      let id = d.listIds.get(nid);
      if (!id) d.listIds.set(nid, (id = newListId()));
      list = { type: lv.fmt === "bullet" ? "ul" : "ol", level: il, id };
      if (list.type === "ol" && FMT[lv.fmt]) list.fmt = FMT[lv.fmt];
      if (list.type === "ol" && il === 0 && lv.start !== 1) list.start = lv.start;
    }
  }
  const ind = child(pPr, "ind");
  const left = ind ? parseInt(attr(ind, "left") ?? attr(ind, "start") ?? "0") : 0;
  if (!list && left > 60 && style === "p") props.indent = Math.round(left / 15);
  const pbBefore = child(pPr, "pageBreakBefore") && on(child(pPr, "pageBreakBefore"));
  const mk = (): Para => ({ k: "p", style, runs: [], ...props, ...(list ? { list: { ...list } } : {}) });
  const st: PState = { runs: [], out: [], mk, cur: mk(), fields: [] };
  if (pbBefore) st.out.push({ k: "pb" });
  // Run properties set on the paragraph style (but not the default/heading look, which the style itself carries).
  let base: Marks = {};
  if (style === "p" && styleId && styleId !== d.defaultPStyle) {
    const sm = d.styleMarks(styleId);
    base = { b: sm.b, i: sm.i, u: sm.u, color: sm.color };
    for (const k of Object.keys(base) as (keyof Marks)[]) if (!base[k]) delete base[k];
  }
  await readInlines(d, st, p, base);
  const last = st.cur;
  const text = last.runs.map((r) => ("text" in r ? r.text : "x")).join("");
  // Bottom border on an empty paragraph = horizontal rule.
  const bdr = child(child(pPr, "pBdr"), "bottom");
  if (bdr && !text.trim() && !st.out.length) return [{ k: "hr" }];
  // Checklist written as a box character at the start.
  if (!last.list && /^[\u2610\u2611\u2612]\s?/.test(text)) {
    const first = last.runs.find((r) => "text" in r) as { text: string } | undefined;
    if (first) {
      const checked = first.text[0] !== "\u2610";
      first.text = first.text.replace(/^[\u2610\u2611\u2612]\s?/, "");
      const lvl = Math.max(0, Math.round((left - 360) / 720));
      last.list = { type: "check", level: lvl, id: d.listIds.get("check") ?? (d.listIds.set("check", newListId()), d.listIds.get("check")!), checked };
      delete last.indent;
    }
  }
  last.runs = last.runs.filter((r) => !("text" in r) || r.text !== "");
  if (last.runs.length || !st.out.length) st.out.push(last);
  return st.out;
}

async function readTbl(d: Doc, tbl: Element): Promise<Table> {
  const rows: Cell[][] = [];
  const active: (Cell | null)[] = [];
  const trs: Element[] = [];
  const collect = (n: Element) => {
    for (const c of elKids(n)) {
      const k = lname(c);
      if (k === "tr") trs.push(c);
      else if (k === "sdt") collect(child(c, "sdtContent") ?? c);
      else if (k === "customxml") collect(c);
    }
  };
  collect(tbl);
  for (const tr of trs) {
    const header = !!child(child(tr, "trPr"), "tblHeader");
    const row: Cell[] = [];
    let col = 0;
    const gb = child(child(tr, "trPr"), "gridBefore");
    if (gb) col += parseInt(attr(gb, "val") ?? "0");
    const tcs: Element[] = [];
    const tcCollect = (n: Element) => {
      for (const c of elKids(n)) {
        const k = lname(c);
        if (k === "tc") tcs.push(c);
        else if (k === "sdt") tcCollect(child(c, "sdtContent") ?? c);
        else if (k === "customxml") tcCollect(c);
      }
    };
    tcCollect(tr);
    for (const tc of tcs) {
      const pr = child(tc, "tcPr");
      const span = child(pr, "gridSpan") ? Math.max(1, parseInt(attr(child(pr, "gridSpan")!, "val") ?? "1")) : 1;
      const vm = child(pr, "vMerge");
      const vmv = vm ? attr(vm, "val") ?? "continue" : null;
      if (vm && vmv !== "restart") {
        const above = active[col];
        if (above) above.rs++;
        col += span;
        continue;
      }
      const blocks = await readBody(d, tc);
      const cell: Cell = { blocks: blocks.length ? blocks : [{ k: "p", style: "p", runs: [] }], cs: span, rs: 1 };
      const shd = child(pr, "shd");
      const fill = shd ? attr(shd, "fill") : null;
      if (fill && /^[0-9a-f]{6}$/i.test(fill) && fill.toLowerCase() !== "ffffff") cell.bg = "#" + fill.toLowerCase();
      if (header) cell.th = true;
      for (let i = 0; i < span; i++) active[col + i] = vm ? cell : null;
      col += span;
      row.push(cell);
    }
    rows.push(row);
  }
  // Strip bold we added to header cells on write.
  for (const r of rows) for (const c of r) if (c.th) for (const b of c.blocks) if (b.k === "p") for (const q of b.runs) if ("text" in q) delete q.m.b;
  return { k: "table", rows: rows.filter((r) => r.length) };
}

async function readBody(d: Doc, parent: Element): Promise<Block[]> {
  const out: Block[] = [];
  for (const c of elKids(parent)) {
    const n = lname(c);
    if (n === "p") out.push(...(await readP(d, c)));
    else if (n === "tbl") out.push(await readTbl(d, c));
    else if (n === "sdt") out.push(...(await readBody(d, child(c, "sdtContent") ?? c)));
    else if (n === "customxml" || n === "ins" || n === "moveto") out.push(...(await readBody(d, c)));
    else if (n === "alternatecontent") {
      const ch = child(c, "Choice") ?? child(c, "Fallback");
      if (ch) out.push(...(await readBody(d, ch)));
    }
  }
  return out;
}

function readSect(sect: Element | null): PageSettings | null {
  if (!sect) return null;
  const sz = child(sect, "pgSz");
  const mar = child(sect, "pgMar");
  if (!sz) return null;
  const n = (el: Element | null, k: string, dflt: number) => {
    const v = el ? parseInt(attr(el, k) ?? "") : NaN;
    return isFinite(v) ? twipToMm(Math.abs(v)) : dflt;
  };
  const r1 = (x: number) => Math.round(x * 10) / 10;
  let w = n(sz, "w", DEFAULT_PAGE.w),
    h = n(sz, "h", DEFAULT_PAGE.h);
  if (attr(sz, "orient") === "landscape" && w < h) [w, h] = [h, w];
  return { w: r1(w), h: r1(h), mt: r1(n(mar, "top", 25.4)), mr: r1(n(mar, "right", 25.4)), mb: r1(n(mar, "bottom", 25.4)), ml: r1(n(mar, "left", 25.4)) };
}

export type ReadResult = { blocks: Block[]; page: PageSettings | null; warnings: string[] };

export async function readDocx(data: ArrayBuffer | Uint8Array): Promise<ReadResult> {
  const JSZip = (await import("jszip")).default as unknown as typeof JSZipT;
  const zip = await JSZip.loadAsync(data);
  let main = "word/document.xml";
  const root = zip.file("_rels/.rels");
  if (root) {
    const rels = parseXml(await root.async("string"));
    for (const r of descendants(rels.documentElement, "relationship"))
      if (/officeDocument$/.test(r.getAttribute("Type") ?? "")) main = (r.getAttribute("Target") ?? main).replace(/^\//, "");
  }
  const f = zip.file(main);
  if (!f) throw new Error("not-docx");
  const d = new Doc(zip);
  d.rels = await readRels(zip, main);
  const relOf = (type: string) => [...d.rels.values()].find((r) => r.target.endsWith(type))?.target;
  await loadStyles(d, relOf("styles.xml") ?? "word/styles.xml");
  await loadNumbering(d, relOf("numbering.xml") ?? "word/numbering.xml");
  const doc = parseXml(await f.async("string"));
  const body = child(doc.documentElement, "body");
  if (!body) throw new Error("not-docx");
  const blocks = await readBody(d, body);
  let sect = child(body, "sectPr");
  if (!sect) {
    const all = descendants(body, "sectPr");
    sect = all[all.length - 1] ?? null;
  }
  if (descendants(body, "footnoteReference").length) d.warnings.add("footnotes");
  if (descendants(body, "txbxContent").length) d.warnings.add("textboxes");
  // Drop leading/trailing/doubled page breaks.
  const clean = blocks.filter((b, i, a) => !(b.k === "pb" && (i === 0 || a[i - 1].k === "pb")));
  while (clean.length && clean[clean.length - 1].k === "pb") clean.pop();
  return { blocks: clean, page: readSect(sect), warnings: [...d.warnings] };
}
