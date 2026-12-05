// PowerPoint (.pptx) reader -> Deck. Pure (no DOM): works in the browser and in node tests.
// Covers: slide size and order, hidden slides, backgrounds (colour / image, inherited from layout and master),
// text boxes and shapes with paragraphs and runs, placeholders resolved through layout and master (position,
// body properties, list styles, master text styles), theme colours and fonts, pictures with crop, lines and
// connectors with arrow heads, groups, tables (best effort), speaker notes and transitions.
import type JSZip from "jszip";
import { attr, find, findAll, kid, kidsOf, ln, num, parseXml, path, type XNode } from "./xml";
import { THEMES, hexToRgb, rgbToHex, uid, type Align, type Anchor, type Bullet, type Cell, type Deck, type Geom, type Obj, type Para, type Run, type Shadow, type Slide, type TableObj, type TextBody, type Theme, type Transition } from "./model";

const EMU = 12700;
type Rels = Record<string, { target: string; type: string }>;
type Part = { path: string; rels: Rels; xml: XNode };
type Ctx = {
  zip: JSZip;
  colors: Record<string, string>;
  clrMap: Record<string, string>;
  major: string;
  minor: string;
  master?: Part;
  layout?: Part;
  images: Map<string, string | null>;
  warnings: Set<string>;
  /** Text inside the box that stands in for a picture the browser cannot show (EMF, WMF). */
  imageLabel?: string;
};
type Xf = (b: { x: number; y: number; w: number; h: number }) => { x: number; y: number; w: number; h: number };
const ID: Xf = (b) => b;

function dir(p: string) {
  return p.slice(0, p.lastIndexOf("/") + 1);
}
function resolve(base: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = (dir(base) + target).split("/");
  const out: string[] = [];
  for (const s of parts) {
    if (s === "..") out.pop();
    else if (s !== ".") out.push(s);
  }
  return out.join("/");
}

async function text(zip: JSZip, p: string) {
  const f = zip.file(p);
  return f ? f.async("string") : null;
}
async function xmlOf(zip: JSZip, p: string) {
  const s = await text(zip, p);
  return s == null ? null : parseXml(s);
}
async function relsOf(zip: JSZip, p: string): Promise<Rels> {
  const relPath = `${dir(p)}_rels/${p.slice(p.lastIndexOf("/") + 1)}.rels`;
  const x = await xmlOf(zip, relPath);
  const out: Rels = {};
  for (const r of findAll(x, "Relationship")) {
    const id = attr(r, "Id");
    const t = attr(r, "Target");
    if (!id || !t) continue;
    out[id] = { target: attr(r, "TargetMode") === "External" ? t : resolve(p, t), type: (attr(r, "Type") ?? "").replace(/.*\//, "") };
  }
  return out;
}
async function part(zip: JSZip, p: string): Promise<Part | undefined> {
  const xml = await xmlOf(zip, p);
  if (!xml) return undefined;
  return { path: p, xml, rels: await relsOf(zip, p) };
}
function relOfType(rels: Rels, type: string) {
  return Object.values(rels).find((r) => r.type === type)?.target;
}

// ---------- colours ----------

const PRESET: Record<string, string> = { black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", gray: "#808080", grey: "#808080", orange: "#ffa500", purple: "#800080", navy: "#000080", silver: "#c0c0c0", darkGray: "#a9a9a9", lightGray: "#d3d3d3" };

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  return [h, s, l];
}
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (!s) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s,
    p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

type Col = { hex: string; alpha: number };

/** Parse one colour element (srgbClr, schemeClr, ...) with its modifiers. */
function colorEl(el: XNode | undefined, ctx: Ctx, ph?: Col): Col | null {
  if (!el) return null;
  const name = ln(el);
  let hex: string | null = null;
  let alpha = 1;
  if (name === "srgbClr") hex = `#${(attr(el, "val") ?? "000000").toLowerCase()}`;
  else if (name === "sysClr") hex = `#${(attr(el, "lastClr") ?? (attr(el, "val") === "window" ? "ffffff" : "000000")).toLowerCase()}`;
  else if (name === "prstClr") hex = PRESET[attr(el, "val") ?? ""] ?? "#000000";
  else if (name === "scrgbClr") hex = rgbToHex(((num(el, "r") ?? 0) / 100000) * 255, ((num(el, "g") ?? 0) / 100000) * 255, ((num(el, "b") ?? 0) / 100000) * 255);
  else if (name === "hslClr") {
    const c = hslToRgb((num(el, "hue") ?? 0) / 21600000, (num(el, "sat") ?? 0) / 100000, (num(el, "lum") ?? 0) / 100000);
    hex = rgbToHex(...c);
  } else if (name === "schemeClr") {
    const v = attr(el, "val") ?? "tx1";
    if (v === "phClr") {
      hex = ph?.hex ?? "#000000";
      alpha = ph?.alpha ?? 1;
    } else {
      const key = ctx.clrMap[v] ?? v;
      hex = ctx.colors[key] ?? ctx.colors[v] ?? "#000000";
    }
  }
  if (!hex) return null;
  let [r, g, b] = hexToRgb(hex);
  for (const m of el.kids) {
    const v = (num(m, "val") ?? 0) / 100000;
    switch (ln(m)) {
      case "alpha":
        alpha *= v;
        break;
      case "lumMod":
      case "lumOff": {
        const [h, s, l] = rgbToHsl(r, g, b);
        const nl = ln(m) === "lumMod" ? l * v : l + v;
        [r, g, b] = hslToRgb(h, s, Math.max(0, Math.min(1, nl)));
        break;
      }
      case "satMod": {
        const [h, s, l] = rgbToHsl(r, g, b);
        [r, g, b] = hslToRgb(h, Math.max(0, Math.min(1, s * v)), l);
        break;
      }
      case "tint":
        r = 255 - (255 - r) * v;
        g = 255 - (255 - g) * v;
        b = 255 - (255 - b) * v;
        break;
      case "shade":
        r *= v;
        g *= v;
        b *= v;
        break;
    }
  }
  return { hex: rgbToHex(r, g, b), alpha };
}

const COLOR_NAMES = new Set(["srgbClr", "schemeClr", "sysClr", "prstClr", "scrgbClr", "hslClr"]);
function colorIn(parent: XNode | undefined, ctx: Ctx, ph?: Col): Col | null {
  if (!parent) return null;
  const el = parent.kids.find((k) => COLOR_NAMES.has(ln(k)));
  return colorEl(el, ctx, ph);
}

/** Fill of a spPr / bgPr / tcPr. undefined = not specified, null = no fill. */
function fillOf(sp: XNode | undefined, ctx: Ctx, ph?: Col): Col | null | undefined {
  if (!sp) return undefined;
  for (const k of sp.kids) {
    switch (ln(k)) {
      case "noFill":
        return null;
      case "solidFill":
        return colorIn(k, ctx, ph);
      case "gradFill": {
        const stops = findAll(k, "gs").map((g) => colorIn(g, ctx, ph)).filter(Boolean) as Col[];
        if (!stops.length) return undefined;
        if (stops.length === 1) return stops[0];
        const a = hexToRgb(stops[0].hex),
          b = hexToRgb(stops[stops.length - 1].hex);
        return { hex: rgbToHex((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), alpha: stops[0].alpha };
      }
      case "pattFill":
        return colorIn(kid(k, "fgClr"), ctx, ph);
      case "grpFill":
        return undefined;
    }
  }
  return undefined;
}

// ---------- theme ----------

async function readTheme(zip: JSZip, master: Part | undefined) {
  const colors: Record<string, string> = { dk1: "#000000", lt1: "#ffffff", dk2: "#44546a", lt2: "#e7e6e6", accent1: "#4472c4", accent2: "#ed7d31", accent3: "#a5a5a5", accent4: "#ffc000", accent5: "#5b9bd5", accent6: "#70ad47", hlink: "#0563c1", folHlink: "#954f72" };
  let major = "Calibri Light",
    minor = "Calibri";
  const tp = master ? relOfType(master.rels, "theme") : undefined;
  const th = tp ? await xmlOf(zip, tp) : null;
  const scheme = find(th, "clrScheme");
  if (scheme) {
    const dummy: Ctx = { zip, colors: {}, clrMap: {}, major, minor, images: new Map(), warnings: new Set() };
    for (const k of scheme.kids) {
      const c = colorIn(k, dummy);
      if (c) colors[ln(k)] = c.hex;
    }
  }
  const fs = find(th, "fontScheme");
  const mj = attr(path(fs, "majorFont", "latin"), "typeface");
  const mn = attr(path(fs, "minorFont", "latin"), "typeface");
  if (mj) major = mj;
  if (mn) minor = mn;
  return { colors, major, minor };
}

// ---------- shapes ----------

type PhKey = { type: string; idx?: string };
function phOf(node: XNode): PhKey | null {
  const nv = node.kids.find((k) => ln(k).startsWith("nv"));
  const ph = path(nv, "nvPr", "ph");
  if (!ph) return null;
  return { type: attr(ph, "type") ?? "body", idx: attr(ph, "idx") };
}
const titleLike = (t: string) => t === "title" || t === "ctrTitle";

function findPh(p: Part | undefined, key: PhKey, byTypeOnly = false): XNode | undefined {
  if (!p) return undefined;
  const root = p.xml.kids.find((k) => ["sld", "sldLayout", "sldMaster", "notes"].includes(ln(k)));
  const sps = findAll(path(root, "cSld", "spTree"), "sp").concat(findAll(path(root, "cSld", "spTree"), "pic"));
  let byType: XNode | undefined;
  for (const sp of sps) {
    const k = phOf(sp);
    if (!k) continue;
    if (!byTypeOnly && key.idx != null && k.idx === key.idx) return sp;
    if (!byType && (k.type === key.type || (titleLike(k.type) && titleLike(key.type)))) byType = sp;
  }
  if (!byType && key.type === "subTitle") return findPh(p, { type: "body" }, true);
  if (!byType && byTypeOnly) return undefined;
  return byType;
}

function xfrmOf(node: XNode) {
  const sp = node.kids.find((k) => ln(k) === "spPr" || ln(k) === "grpSpPr");
  return kid(sp, "xfrm") ?? kid(node, "xfrm");
}

function boxOf(x: XNode | undefined) {
  if (!x) return null;
  const off = kid(x, "off"),
    ext = kid(x, "ext");
  if (!off || !ext) return null;
  return {
    x: (num(off, "x") ?? 0) / EMU,
    y: (num(off, "y") ?? 0) / EMU,
    w: (num(ext, "cx") ?? 0) / EMU,
    h: (num(ext, "cy") ?? 0) / EMU,
    rot: (num(x, "rot") ?? 0) / 60000,
    flipH: attr(x, "flipH") === "1",
    flipV: attr(x, "flipV") === "1",
  };
}

const GEOMS: Record<string, Geom> = {
  rect: "rect",
  roundRect: "roundRect",
  round2SameRect: "roundRect",
  snipRoundRect: "roundRect",
  flowChartAlternateProcess: "roundRect",
  ellipse: "ellipse",
  flowChartConnector: "ellipse",
  triangle: "triangle",
  rtTriangle: "triangle",
  flowChartExtract: "triangle",
  diamond: "diamond",
  flowChartDecision: "diamond",
  star5: "star5",
  star4: "star5",
  star6: "star5",
  rightArrow: "rightArrow",
  hexagon: "hexagon",
};

function lineProps(ln_: XNode | undefined, styleLn: Col | null, ctx: Ctx) {
  let stroke: string | null = styleLn?.hex ?? null;
  let alpha = styleLn?.alpha ?? 1;
  let w = 1;
  let dash: "solid" | "dash" | "dot" = "solid";
  let head = false,
    tail = false;
  if (ln_) {
    const f = fillOf(ln_, ctx);
    if (f === null) stroke = null;
    else if (f) {
      stroke = f.hex;
      alpha = f.alpha;
    }
    const wv = num(ln_, "w");
    if (wv != null) w = wv / EMU;
    const pd = attr(kid(ln_, "prstDash"), "val");
    if (pd && pd !== "solid") dash = /dot/i.test(pd) && !/dash/i.test(pd) ? "dot" : "dash";
    head = !!attr(kid(ln_, "headEnd"), "type") && attr(kid(ln_, "headEnd"), "type") !== "none";
    tail = !!attr(kid(ln_, "tailEnd"), "type") && attr(kid(ln_, "tailEnd"), "type") !== "none";
  }
  return { stroke, alpha, w, dash, head, tail };
}

function shadowOf(spPr: XNode | undefined, ctx: Ctx): Shadow | null {
  const sh = path(spPr, "effectLst", "outerShdw");
  if (!sh) return null;
  const c = colorIn(sh, ctx);
  return { blur: Math.round((num(sh, "blurRad") ?? 50800) / EMU), dist: Math.round((num(sh, "dist") ?? 38100) / EMU), color: c?.hex ?? "#000000" };
}

// ---------- text ----------

type Lvl = { pPr: Record<string, string>; bullet?: Bullet; bulletColor?: string; run: Partial<Run>; lnSpc?: number };

function runProps(r: XNode | undefined, ctx: Ctx): Partial<Run> {
  const out: Partial<Run> = {};
  if (!r) return out;
  const sz = num(r, "sz");
  if (sz) out.size = sz / 100;
  const b = attr(r, "b");
  if (b != null) out.b = b === "1" || b === "true";
  const i = attr(r, "i");
  if (i != null) out.i = i === "1" || i === "true";
  const u = attr(r, "u");
  if (u != null) out.u = u !== "none";
  const s = attr(r, "strike");
  if (s != null) out.s = s !== "noStrike";
  const f = fillOf(r, ctx);
  if (f) out.color = f.hex;
  const latin = attr(kid(r, "latin"), "typeface") ?? attr(kid(r, "cs"), "typeface");
  if (latin) out.font = latin === "+mj-lt" ? ctx.major : latin === "+mn-lt" ? ctx.minor : latin;
  return out;
}

function lvlFrom(list: XNode | undefined, lvl: number, ctx: Ctx): Lvl | null {
  const p = kid(list, `lvl${lvl + 1}pPr`) ?? (lvl === -1 ? kid(list, "defPPr") : undefined);
  if (!p) return null;
  const out: Lvl = { pPr: { ...p.attrs }, run: runProps(kid(p, "defRPr"), ctx) };
  if (kid(p, "buNone")) out.bullet = "none";
  else if (kid(p, "buAutoNum")) out.bullet = "num";
  else if (kid(p, "buChar")) out.bullet = "disc";
  const ls = attr(path(p, "lnSpc", "spcPct"), "val");
  if (ls) out.lnSpc = Number(ls) / 100000;
  return out;
}

function mergeLvl(chain: (Lvl | null)[]): Lvl {
  const out: Lvl = { pPr: {}, run: {} };
  for (const l of chain) {
    if (!l) continue;
    Object.assign(out.pPr, l.pPr);
    if (l.bullet) out.bullet = l.bullet;
    if (l.lnSpc) out.lnSpc = l.lnSpc;
    Object.assign(out.run, l.run);
  }
  return out;
}

const ALIGN: Record<string, Align> = { l: "left", ctr: "center", r: "right", just: "justify", dist: "justify" };
const ANCHOR: Record<string, Anchor> = { t: "top", ctr: "middle", b: "bottom" };

type TextInherit = { lists: (XNode | undefined)[]; bodyPrs: (XNode | undefined)[]; base: Partial<Run> };

function convText(tx: XNode | undefined, ctx: Ctx, inh: TextInherit, fontRefColor?: Col | null): TextBody | undefined {
  if (!tx) return undefined;
  const bodyPrs = [...inh.bodyPrs, kid(tx, "bodyPr")];
  const bp: Record<string, string> = {};
  let fontScale = 1;
  let autofit = false;
  for (const b of bodyPrs) {
    if (!b) continue;
    Object.assign(bp, b.attrs);
    const na = kid(b, "normAutofit");
    if (na) fontScale = (num(na, "fontScale") ?? 100000) / 100000;
    if (kid(b, "spAutoFit")) autofit = true;
    if (kid(b, "noAutofit")) autofit = false;
  }
  const lists = [...inh.lists, kid(tx, "lstStyle")];
  const paras: Para[] = [];
  for (const p of kidsOf(tx, "p")) {
    const pPr = kid(p, "pPr");
    const lvl = Math.max(0, Math.min(8, Number(attr(pPr, "lvl") ?? 0)));
    const merged = mergeLvl([...lists.map((l) => lvlFrom(l, lvl, ctx)), pPr ? lvlFrom({ name: "x", attrs: {}, kids: [{ ...pPr, name: `lvl${lvl + 1}pPr` }], text: "" }, lvl, ctx) : null]);
    const base: Run = { text: "", size: 18, color: fontRefColor?.hex ?? ctx.colors[ctx.clrMap.tx1 ?? "dk1"] ?? "#000000", font: ctx.minor, ...inh.base, ...merged.run };
    const runs: Run[] = [];
    for (const r of p.kids) {
      const n = ln(r);
      if (n === "r" || n === "fld") {
        const t = kid(r, "t")?.text ?? "";
        runs.push({ ...base, ...runProps(kid(r, "rPr"), ctx), text: t });
      } else if (n === "br") {
        runs.push({ ...base, ...runProps(kid(r, "rPr"), ctx), text: "\n" });
      }
    }
    const end = { ...base, ...runProps(kid(p, "endParaRPr"), ctx) };
    delete (end as Partial<Run>).text;
    for (const r of [...runs, end as Run]) {
      if (r.size) r.size = Math.round(r.size * fontScale * 10) / 10;
      if (!r.b) delete r.b;
      if (!r.i) delete r.i;
      if (!r.u) delete r.u;
      if (!r.s) delete r.s;
    }
    const algn = merged.pPr.algn;
    paras.push({
      runs: runs.length ? runs : [{ ...(end as Run), text: "" }],
      align: algn ? ALIGN[algn] ?? "left" : "left",
      bullet: merged.bullet ?? "none",
      level: lvl,
      lineHeight: merged.lnSpc && Math.abs(merged.lnSpc - 1) > 0.01 ? merged.lnSpc : undefined,
      end: end as Omit<Run, "text">,
    });
  }
  const insL = bp.lIns != null ? Number(bp.lIns) / EMU : 7.2;
  const insT = bp.tIns != null ? Number(bp.tIns) / EMU : 3.6;
  return { paras: paras.length ? paras : [{ runs: [{ text: "", size: 18 }] }], anchor: ANCHOR[bp.anchor ?? "t"] ?? "top", inset: insL, insetY: insT, autofit };
}

function masterTextStyle(ctx: Ctx, type: string | null) {
  const root = ctx.master?.xml.kids.find((k) => ln(k) === "sldMaster");
  const ts = kid(root, "txStyles");
  if (!type) return kid(ts, "otherStyle");
  if (titleLike(type)) return kid(ts, "titleStyle");
  if (["body", "subTitle", "obj"].includes(type)) return kid(ts, "bodyStyle");
  return kid(ts, "otherStyle");
}

// ---------- images ----------

const MIME: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", svg: "image/svg+xml", webp: "image/webp" };

function b64(u8: Uint8Array) {
  if (typeof Buffer !== "undefined") return Buffer.from(u8).toString("base64");
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}

async function imageData(ctx: Ctx, rels: Rels, rid: string | undefined): Promise<string | null> {
  const rel = rid ? rels[rid] : undefined;
  if (!rel) return null;
  if (ctx.images.has(rel.target)) return ctx.images.get(rel.target)!;
  const ext = rel.target.split(".").pop()?.toLowerCase() ?? "";
  const mime = MIME[ext];
  const f = ctx.zip.file(rel.target);
  let out: string | null = null;
  if (!mime) ctx.warnings.add(`image:${ext}`);
  else if (f) out = `data:${mime};base64,${b64(await f.async("uint8array"))}`;
  ctx.images.set(rel.target, out);
  return out;
}

// ---------- shape tree ----------

async function convTree(tree: XNode | undefined, ctx: Ctx, p: Part, xf: Xf, opts: { skipPh?: boolean; slide?: boolean }): Promise<Obj[]> {
  const out: Obj[] = [];
  if (!tree) return out;
  for (const node of tree.kids) {
    let n = ln(node);
    let el = node;
    if (n === "AlternateContent") {
      const pick = kid(node, "Fallback") ?? kid(node, "Choice");
      el = pick?.kids.find((k) => k.name !== "#text") ?? node;
      n = ln(el);
    }
    try {
      const o = await convNode(el, n, ctx, p, xf, opts);
      if (o) out.push(o);
    } catch {
      ctx.warnings.add("shape");
    }
  }
  return out;
}

async function convNode(node: XNode, n: string, ctx: Ctx, p: Part, xf: Xf, opts: { skipPh?: boolean; slide?: boolean }): Promise<Obj | null> {
  if (n === "grpSp") {
    const x = xfrmOf(node);
    const b = boxOf(x);
    const chOff = kid(x, "chOff"),
      chExt = kid(x, "chExt");
    let inner = xf;
    if (b && chOff && chExt) {
      const cx = (num(chOff, "x") ?? 0) / EMU,
        cy = (num(chOff, "y") ?? 0) / EMU;
      const cw = (num(chExt, "cx") ?? 0) / EMU || 1,
        ch = (num(chExt, "cy") ?? 0) / EMU || 1;
      const sx = b.w / cw,
        sy = b.h / ch;
      inner = (q) => xf({ x: b.x + (q.x - cx) * sx, y: b.y + (q.y - cy) * sy, w: q.w * sx, h: q.h * sy });
    }
    const children = await convTree(node, ctx, p, inner, opts);
    if (!children.length) return null;
    const ob = b ? xf(b) : null;
    let gx: number, gy: number, gw: number, gh: number;
    if (ob) ({ x: gx, y: gy, w: gw, h: gh } = ob);
    else {
      gx = Math.min(...children.map((c) => c.x));
      gy = Math.min(...children.map((c) => c.y));
      gw = Math.max(...children.map((c) => c.x + c.w)) - gx;
      gh = Math.max(...children.map((c) => c.y + c.h)) - gy;
    }
    return { id: uid(), kind: "group", x: gx, y: gy, w: gw, h: gh, rot: b?.rot ?? 0, opacity: 1, children };
  }

  const ph = n === "sp" || n === "pic" ? phOf(node) : null;
  if (ph && opts.skipPh) return null;
  if (ph && ["dt", "ftr", "sldNum", "hdr"].includes(ph.type) && !opts.slide) return null;
  const lph = ph ? findPh(ctx.layout, ph) : undefined;
  const mph = ph ? findPh(ctx.master, ph.type === "obj" ? { type: "body" } : { type: ph.type }, true) ?? (ph.idx ? undefined : findPh(ctx.master, { type: "body" }, true)) : undefined;

  const ownB = boxOf(xfrmOf(node));
  const b0 = ownB ?? boxOf(lph ? xfrmOf(lph) : undefined) ?? boxOf(mph ? xfrmOf(mph) : undefined);
  if (!b0) return null;
  const b = { ...b0, ...xf(b0) };
  const spPr = kid(node, "spPr");
  const style = kid(node, "style");
  const phSpPr = [mph, lph].map((x) => kid(x, "spPr"));

  if (n === "graphicFrame") {
    const tbl = find(node, "tbl");
    if (!tbl) {
      ctx.warnings.add("graphic");
      return null;
    }
    return convTable(tbl, b, ctx);
  }

  if (n === "pic") {
    const blipFill = kid(node, "blipFill");
    const blip = kid(blipFill, "blip");
    const src = await imageData(ctx, p.rels, attr(blip, "embed"));
    const sr = kid(blipFill, "srcRect");
    const crop = sr ? { l: (num(sr, "l") ?? 0) / 100000, t: (num(sr, "t") ?? 0) / 100000, r: (num(sr, "r") ?? 0) / 100000, b: (num(sr, "b") ?? 0) / 100000 } : undefined;
    const lp = lineProps(kid(spPr, "ln"), null, ctx);
    const alpha = (num(kid(blip, "alphaModFix"), "amt") ?? 100000) / 100000;
    if (!src) {
      return { id: uid(), kind: "shape", geom: "rect", x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot, opacity: 1, fill: "#e5e7eb", stroke: "#9ca3af", strokeW: 1, dash: "dash", text: { paras: [{ runs: [{ text: ctx.imageLabel ?? "Image", size: 14, color: "#6b7280" }], align: "center" }], anchor: "middle", inset: 4 } };
    }
    return { id: uid(), kind: "image", x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot, opacity: alpha, src, crop, stroke: kid(spPr, "ln") ? lp.stroke : null, strokeW: lp.w, flipH: b.flipH || undefined, flipV: b.flipV || undefined, shadow: shadowOf(spPr, ctx), name: attr(path(node, "nvPicPr", "cNvPr"), "name") };
  }

  // sp or cxnSp
  const geomEl = kid(spPr, "prstGeom") ?? phSpPr.map((s) => kid(s, "prstGeom")).filter(Boolean).pop();
  const prst = attr(geomEl, "prst") ?? (kid(spPr, "custGeom") ? "rect" : "rect");
  const styleFill = attr(kid(style, "fillRef"), "idx") === "0" ? null : colorIn(kid(style, "fillRef"), ctx);
  const styleLn = attr(kid(style, "lnRef"), "idx") === "0" ? null : colorIn(kid(style, "lnRef"), ctx);
  const fontRef = colorIn(kid(style, "fontRef"), ctx);
  const lnEl = kid(spPr, "ln") ?? phSpPr.map((s) => kid(s, "ln")).filter(Boolean).pop();
  const lp = lineProps(lnEl, styleLn, ctx);
  const name = attr(find(node, "cNvPr"), "name");

  if (n === "cxnSp" || prst === "line" || prst.includes("Connector")) {
    return { id: uid(), kind: "line", x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot, opacity: lp.alpha, stroke: lp.stroke ?? "#000000", strokeW: lp.w, dash: lp.dash, flipH: b.flipH || undefined, flipV: b.flipV || undefined, head: lp.head || undefined, tail: lp.tail || undefined, name };
  }

  let fill = fillOf(spPr, ctx);
  if (fill === undefined) for (const s of phSpPr) if (fill === undefined) fill = fillOf(s, ctx);
  if (fill === undefined) fill = styleFill;
  // picture fill on a shape: show as an image
  const blipFill = kid(spPr, "blipFill");
  if (blipFill) {
    const src = await imageData(ctx, p.rels, attr(kid(blipFill, "blip"), "embed"));
    if (src) return { id: uid(), kind: "image", x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot, opacity: 1, src };
  }

  const type = ph?.type ?? null;
  const tx = kid(node, "txBody");
  const inh: TextInherit = {
    lists: [masterTextStyle(ctx, type), kid(kid(mph, "txBody"), "lstStyle"), kid(kid(lph, "txBody"), "lstStyle")],
    bodyPrs: [kid(kid(mph, "txBody"), "bodyPr"), kid(kid(lph, "txBody"), "bodyPr")],
    base: { font: type && titleLike(type) ? ctx.major : ctx.minor },
  };
  if (!type) {
    // ordinary text: presentation default text style is close to master otherStyle
    inh.lists = [masterTextStyle(ctx, null)];
  }
  let text = convText(tx, ctx, inh, fontRef);
  // empty layout placeholders on slides keep their box but have no text: give them an empty paragraph
  if (!text && ph) text = convText({ name: "txBody", attrs: {}, kids: [{ name: "a:p", attrs: {}, kids: [], text: "" }], text: "" }, ctx, inh, fontRef);
  if (text && type === "body" && !tx) text.paras.forEach((pa) => (pa.bullet = "none"));
  const geom = GEOMS[prst] ?? "rect";
  const adj = find(kid(geomEl, "avLst"), "gd");
  const radius = geom === "roundRect" ? (adj ? Number((attr(adj, "fmla") ?? "val 16667").replace(/\D/g, "")) / 100000 : 0.16667) : undefined;
  return {
    id: uid(),
    kind: "shape",
    geom,
    x: b.x,
    y: b.y,
    w: b.w,
    h: b.h,
    rot: b.rot,
    opacity: fill?.alpha != null && fill.alpha < 1 && !text ? fill.alpha : 1,
    fill: fill ? fill.hex : null,
    stroke: lp.stroke,
    strokeW: lp.w,
    dash: lp.dash !== "solid" ? lp.dash : undefined,
    radius,
    flipH: b.flipH || undefined,
    flipV: b.flipV || undefined,
    text,
    shadow: shadowOf(spPr, ctx),
    name,
    ph: type ? (titleLike(type) ? "title" : type === "subTitle" ? "subtitle" : type === "pic" ? "image" : "body") : undefined,
  };
}

function convTable(tbl: XNode, b: { x: number; y: number; w: number; h: number; rot: number }, ctx: Ctx): TableObj {
  const colW = kidsOf(kid(tbl, "tblGrid"), "gridCol").map((g) => (num(g, "w") ?? 0) / EMU);
  const trs = kidsOf(tbl, "tr");
  const rowH = trs.map((r) => (num(r, "h") ?? 0) / EMU || 24);
  const tp = kid(tbl, "tblPr");
  const firstRow = attr(tp, "firstRow") === "1";
  const band = attr(tp, "bandRow") === "1";
  const accent = ctx.colors.accent1 ?? "#4472c4";
  let border = "";
  const cells: Cell[][] = trs.map((tr, ri) =>
    kidsOf(tr, "tc").map((tc) => {
      const tcPr = kid(tc, "tcPr");
      let fill = fillOf(tcPr, ctx);
      const header = firstRow && ri === 0;
      if (fill === undefined) fill = header ? { hex: accent, alpha: 1 } : band && ri % 2 === 1 ? { hex: "#e9ecf5", alpha: 1 } : null;
      if (!border) {
        const lnL = kid(tcPr, "lnB") ?? kid(tcPr, "lnL");
        const c = lnL ? fillOf(lnL, ctx) : undefined;
        if (c) border = c.hex;
      }
      const text = convText(kid(tc, "txBody"), ctx, { lists: [], bodyPrs: [], base: { size: 18, font: ctx.minor, color: header ? "#ffffff" : ctx.colors[ctx.clrMap.tx1 ?? "dk1"], b: header || undefined } }) ?? { paras: [{ runs: [{ text: "" }] }], anchor: "top", inset: 7.2 };
      const marL = num(tcPr, "marL");
      text.inset = marL != null ? marL / EMU : 7.2;
      text.insetY = num(tcPr, "marT") != null ? num(tcPr, "marT")! / EMU : 3.6;
      const anchor = attr(tcPr, "anchor");
      if (anchor) text.anchor = ANCHOR[anchor] ?? "top";
      return { text, fill: fill ? fill.hex : null, span: num(tc, "gridSpan") || undefined, rowSpan: num(tc, "rowSpan") || undefined, merged: attr(tc, "hMerge") === "1" || attr(tc, "vMerge") === "1" || undefined };
    }),
  );
  const cols = Math.max(colW.length, ...cells.map((r) => r.length));
  while (colW.length < cols) colW.push(b.w / cols);
  // scale to the frame
  const sw = colW.reduce((a, c) => a + c, 0) || 1;
  const fx = b.w ? b.w / sw : 1;
  return { id: uid(), kind: "table", x: b.x, y: b.y, w: sw * fx, h: rowH.reduce((a, c) => a + c, 0), rot: 0, opacity: 1, colW: colW.map((c) => c * fx), rowH, cells, border: border || "#bfbfbf", borderW: 1 };
}

// ---------- backgrounds, notes, transitions ----------

async function bgOf(p: Part | undefined, ctx: Ctx): Promise<{ color?: string; image?: string } | null> {
  if (!p) return null;
  const root = p.xml.kids.find((k) => ["sld", "sldLayout", "sldMaster"].includes(ln(k)));
  const bg = path(root, "cSld", "bg");
  if (!bg) return null;
  const bgPr = kid(bg, "bgPr");
  if (bgPr) {
    const blip = path(bgPr, "blipFill", "blip");
    if (blip) {
      const img = await imageData(ctx, p.rels, attr(blip, "embed"));
      if (img) return { image: img, color: "#ffffff" };
    }
    const f = fillOf(bgPr, ctx);
    if (f) return { color: f.hex };
  }
  const ref = kid(bg, "bgRef");
  if (ref) {
    const c = colorIn(ref, ctx);
    if (c) return { color: c.hex };
  }
  return null;
}

async function notesOf(zip: JSZip, rels: Rels): Promise<string> {
  const np = relOfType(rels, "notesSlide");
  if (!np) return "";
  const x = await xmlOf(zip, np);
  for (const sp of findAll(x, "sp")) {
    const k = phOf(sp);
    if (k?.type === "body") {
      return kidsOf(kid(sp, "txBody"), "p")
        .map((p) => findAll(p, "t").map((t) => t.text).join(""))
        .join("\n")
        .trim();
    }
  }
  return "";
}

const TRANS: Record<string, Transition["type"]> = { fade: "fade", dissolve: "fade", push: "push", cover: "push", pull: "push", wipe: "wipe", split: "wipe", strips: "wipe", zoom: "zoom", newsflash: "zoom", circle: "zoom" };

function transitionOf(sld: XNode | undefined): Transition {
  const tr = find(sld, "transition");
  if (!tr) return { type: "none", dur: 0.5 };
  const child = tr.kids.find((k) => k.name !== "#text");
  const type = child ? TRANS[ln(child)] ?? "fade" : "fade";
  const durMs = num(tr, "dur");
  const spd = attr(tr, "spd");
  const dur = durMs ? durMs / 1000 : spd === "fast" ? 0.4 : spd === "slow" ? 1 : 0.7;
  return { type, dur: Math.round(dur * 100) / 100 };
}

// ---------- entry ----------

export type ReadResult = { deck: Deck; warnings: string[] };

export type ReadOptions = { /** Localised label for EMF/WMF picture placeholders. Default "Image". */ imageLabel?: string };

export async function readPptx(data: ArrayBuffer | Uint8Array, JSZipCtor?: typeof JSZip, opts: ReadOptions = {}): Promise<ReadResult> {
  const Z = JSZipCtor ?? (await import("jszip")).default;
  const zip = await Z.loadAsync(data);
  const presPath = "ppt/presentation.xml";
  const pres = await xmlOf(zip, presPath);
  if (!pres) throw new Error("not-pptx");
  const presRels = await relsOf(zip, presPath);
  const sz = find(pres, "sldSz");
  const W = (num(sz, "cx") ?? 12192000) / EMU,
    H = (num(sz, "cy") ?? 6858000) / EMU;
  const ids = findAll(find(pres, "sldIdLst"), "sldId").map((s) => Object.entries(s.attrs).find(([k]) => k.endsWith(":id"))?.[1] ?? "");
  const slidePaths = ids.map((id) => presRels[id]?.target).filter(Boolean) as string[];
  const images = new Map<string, string | null>();
  const warnings = new Set<string>();
  const masters = new Map<string, Part | undefined>();
  const layouts = new Map<string, Part | undefined>();
  const slides: Slide[] = [];
  let deckTheme: Theme | null = null;

  for (const sp of slidePaths) {
    const slide = await part(zip, sp);
    if (!slide) continue;
    const lp = relOfType(slide.rels, "slideLayout");
    if (lp && !layouts.has(lp)) layouts.set(lp, await part(zip, lp));
    const layout = lp ? layouts.get(lp) : undefined;
    const mp = layout ? relOfType(layout.rels, "slideMaster") : undefined;
    if (mp && !masters.has(mp)) masters.set(mp, await part(zip, mp));
    const master = mp ? masters.get(mp) : undefined;
    const theme = await readTheme(zip, master);
    const mroot = master?.xml.kids.find((k) => ln(k) === "sldMaster");
    const clrMap: Record<string, string> = { bg1: "lt1", tx1: "dk1", bg2: "lt2", tx2: "dk2", ...(kid(mroot, "clrMap")?.attrs ?? {}) };
    const sroot = slide.xml.kids.find((k) => ln(k) === "sld");
    const ovr = path(sroot, "clrMapOvr", "overrideClrMapping");
    if (ovr) Object.assign(clrMap, ovr.attrs);
    const ctx: Ctx = { zip, colors: theme.colors, clrMap, major: theme.major, minor: theme.minor, master, layout, images, warnings, imageLabel: opts.imageLabel };
    if (!deckTheme) {
      const c = (k: string) => theme.colors[clrMap[k] ?? k] ?? "#000000";
      deckTheme = { id: "imported", name: "Imported", bg: c("bg1"), fg: c("tx1"), muted: c("tx2"), accent: theme.colors.accent1, accent2: theme.colors.accent2, head: theme.major, body: theme.minor };
    }
    const lroot = layout?.xml.kids.find((k) => ln(k) === "sldLayout");
    const objs: Obj[] = [];
    const showMaster = attr(sroot, "showMasterSp") !== "0" && attr(lroot, "showMasterSp") !== "0";
    if (master && showMaster) objs.push(...(await convTree(path(mroot, "cSld", "spTree"), ctx, master, ID, { skipPh: true })));
    if (layout && attr(sroot, "showMasterSp") !== "0") objs.push(...(await convTree(path(lroot, "cSld", "spTree"), ctx, layout, ID, { skipPh: true })));
    objs.push(...(await convTree(path(sroot, "cSld", "spTree"), ctx, slide, ID, { slide: true })));
    const bg = (await bgOf(slide, ctx)) ?? (await bgOf(layout, ctx)) ?? (await bgOf(master, ctx)) ?? { color: ctx.colors[clrMap.bg1] ?? "#ffffff" };
    slides.push({
      id: uid("s"),
      objs,
      bg: { color: bg.color ?? "#ffffff", image: bg.image ?? null },
      notes: await notesOf(zip, slide.rels),
      hidden: attr(sroot, "show") === "0" || undefined,
      transition: transitionOf(sroot),
    });
  }
  const core = await xmlOf(zip, "docProps/core.xml");
  const title = find(core, "title")?.text ?? "";
  return { deck: { w: W, h: H, title, theme: deckTheme ?? THEMES[0], slides }, warnings: [...warnings] };
}
