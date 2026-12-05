// OpenDocument presentation (.odp) reader -> Deck, best effort. Reads page size, pages, page background
// colour, hidden pages, transitions (type only), text frames (paragraphs, spans, lists), rectangles,
// ellipses, custom shapes (common types), lines and connectors, images, simple tables, groups and notes.
import type JSZip from "jszip";
import { attr, kid, kidsOf, ln, parseXml, type XNode } from "./xml";
import { THEMES, normHex, uid, type Align, type Cell, type Deck, type Geom, type Obj, type Para, type Run, type Slide, type TextBody, type Transition } from "./model";

type Style = { family: string; parent?: string; g: Record<string, string>; p: Record<string, string>; t: Record<string, string>; d: Record<string, string> };

export function toPt(v: string | undefined, fallback = 0): number {
  if (!v) return fallback;
  const m = /^(-?[\d.]+)\s*(cm|mm|in|pt|pc|px)?$/.exec(v.trim());
  if (!m) return fallback;
  const n = parseFloat(m[1]);
  switch (m[2]) {
    case "cm":
      return (n / 2.54) * 72;
    case "mm":
      return (n / 25.4) * 72;
    case "in":
      return n * 72;
    case "pc":
      return n * 12;
    case "px":
      return n * 0.75;
    default:
      return n;
  }
}

function collectStyles(root: XNode | null, out: Map<string, Style>) {
  if (!root) return;
  const walk = (x: XNode) => {
    for (const k of x.kids) {
      if (ln(k) === "style" && attr(k, "name")) {
        out.set(attr(k, "name")!, {
          family: attr(k, "family") ?? "",
          parent: attr(k, "parent-style-name"),
          g: { ...(kid(k, "graphic-properties")?.attrs ?? {}) },
          p: { ...(kid(k, "paragraph-properties")?.attrs ?? {}) },
          t: { ...(kid(k, "text-properties")?.attrs ?? {}) },
          d: { ...(kid(k, "drawing-page-properties")?.attrs ?? {}) },
        });
      } else if (["automatic-styles", "styles", "office:document-content", "office:document-styles"].includes(ln(k)) || ln(k).endsWith("styles")) walk(k);
    }
  };
  walk(root);
  for (const k of root.kids) walk(k);
}

function resolved(styles: Map<string, Style>, name: string | undefined): Style {
  const chain: Style[] = [];
  let n = name;
  let guard = 0;
  while (n && styles.has(n) && guard++ < 20) {
    const s = styles.get(n)!;
    chain.unshift(s);
    n = s.parent;
  }
  const out: Style = { family: "", g: {}, p: {}, t: {}, d: {} };
  for (const s of chain) {
    Object.assign(out.g, s.g);
    Object.assign(out.p, s.p);
    Object.assign(out.t, s.t);
    Object.assign(out.d, s.d);
  }
  return out;
}

const pick = (o: Record<string, string>, name: string) => {
  for (const k in o) if (k === name || k.endsWith(`:${name}`)) return o[k];
  return undefined;
};

function runStyle(t: Record<string, string>): Partial<Run> {
  const r: Partial<Run> = {};
  const sz = pick(t, "font-size");
  if (sz && !sz.endsWith("%")) r.size = toPt(sz);
  if (pick(t, "font-weight") === "bold" || Number(pick(t, "font-weight")) >= 600) r.b = true;
  if (pick(t, "font-style") === "italic") r.i = true;
  const u = pick(t, "text-underline-style");
  if (u && u !== "none") r.u = true;
  const s = pick(t, "text-line-through-style");
  if (s && s !== "none") r.s = true;
  const c = normHex(pick(t, "color"));
  if (c) r.color = c;
  const f = pick(t, "font-name") ?? pick(t, "font-family");
  if (f) r.font = f.replace(/['"]/g, "");
  return r;
}

const ALIGN: Record<string, Align> = { start: "left", left: "left", center: "center", end: "right", right: "right", justify: "justify" };

function textOf(container: XNode, styles: Map<string, Style>, base: Partial<Run>): TextBody {
  const paras: Para[] = [];
  const doPara = (p: XNode, bullet: Para["bullet"], level: number) => {
    const ps = resolved(styles, attr(p, "style-name"));
    const pbase = { size: 18, color: "#000000", ...base, ...runStyle(ps.t) };
    const runs: Run[] = [];
    const walk = (x: XNode, st: Partial<Run>) => {
      for (const k of x.kids) {
        const n = ln(k);
        if (n === "#text") runs.push({ ...st, text: k.text.replace(/\s+/g, " ") } as Run);
        else if (n === "span") walk(k, { ...st, ...runStyle(resolved(styles, attr(k, "style-name")).t) });
        else if (n === "s") runs.push({ ...st, text: " ".repeat(Number(attr(k, "c") ?? 1)) } as Run);
        else if (n === "tab") runs.push({ ...st, text: "\t" } as Run);
        else if (n === "line-break") runs.push({ ...st, text: "\n" } as Run);
        else if (n === "a") walk(k, st);
      }
    };
    walk(p, pbase);
    const align = ALIGN[pick(ps.p, "text-align") ?? ""] ?? "left";
    paras.push({ runs: runs.length ? runs : [{ ...pbase, text: "" } as Run], align, bullet, level, end: pbase });
  };
  const doList = (l: XNode, level: number) => {
    for (const it of kidsOf(l, "list-item").concat(kidsOf(l, "list-header"))) {
      for (const k of it.kids) {
        if (ln(k) === "p" || ln(k) === "h") doPara(k, "disc", level);
        else if (ln(k) === "list") doList(k, level + 1);
      }
    }
  };
  for (const k of container.kids) {
    if (ln(k) === "p" || ln(k) === "h") doPara(k, "none", 0);
    else if (ln(k) === "list") doList(k, 0);
  }
  return { paras: paras.length ? paras : [{ runs: [{ text: "", ...base }] }], anchor: "top", inset: 7.2, insetY: 3.6 };
}

const GEOMS: Record<string, Geom> = { rectangle: "rect", "round-rectangle": "roundRect", ellipse: "ellipse", circle: "ellipse", "isosceles-triangle": "triangle", "right-triangle": "triangle", diamond: "diamond", star5: "star5", "right-arrow": "rightArrow", hexagon: "hexagon", "flowchart-process": "rect", "flowchart-decision": "diamond" };

async function dataUrl(zip: JSZip, href: string | undefined) {
  if (!href) return null;
  const f = zip.file(href.replace(/^\.\//, ""));
  if (!f) return null;
  const ext = href.split(".").pop()?.toLowerCase() ?? "";
  const mime = ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml", bmp: "image/bmp", webp: "image/webp" } as Record<string, string>)[ext];
  if (!mime) return null;
  const u8 = await f.async("uint8array");
  let s = "";
  if (typeof Buffer !== "undefined") s = Buffer.from(u8).toString("base64");
  else {
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
    s = btoa(s);
  }
  return `data:${mime};base64,${s}`;
}

function geomOf(x: XNode) {
  let w = toPt(attr(x, "width")),
    h = toPt(attr(x, "height"));
  let px = toPt(attr(x, "x")),
    py = toPt(attr(x, "y"));
  let rot = 0;
  const tf = attr(x, "transform");
  if (tf) {
    const r = /rotate\s*\(\s*([-\d.e]+)\s*\)/.exec(tf);
    const t = /translate\s*\(\s*([-\d.e]+\w*)\s+([-\d.e]+\w*)\s*\)/.exec(tf);
    const a = r ? Number(r[1]) : 0;
    rot = (-a * 180) / Math.PI;
    if (t) {
      const tx = toPt(t[1]),
        ty = toPt(t[2]);
      const th = (rot * Math.PI) / 180;
      const vx = w / 2,
        vy = h / 2;
      const cx = tx + vx * Math.cos(th) - vy * Math.sin(th),
        cy = ty + vx * Math.sin(th) + vy * Math.cos(th);
      px = cx - w / 2;
      py = cy - h / 2;
    }
  }
  if (w < 0) w = 0;
  if (h < 0) h = 0;
  return { x: px, y: py, w, h, rot: ((rot % 360) + 360) % 360 };
}

async function convEl(x: XNode, ctx: { zip: JSZip; styles: Map<string, Style> }): Promise<Obj | null> {
  const n = ln(x);
  const st = resolved(ctx.styles, attr(x, "style-name") ?? attr(x, "presentation:style-name"));
  const base = runStyle(st.t);
  const fillKind = pick(st.g, "fill");
  const fill = fillKind === "none" ? null : normHex(pick(st.g, "fill-color")) ?? (fillKind === "solid" ? "#729fcf" : null);
  const strokeKind = pick(st.g, "stroke");
  const stroke = strokeKind === "none" ? null : normHex(pick(st.g, "stroke-color")) ?? (strokeKind ? "#3465a4" : null);
  const strokeW = Math.max(0.75, toPt(pick(st.g, "stroke-width"), 1));
  const g = geomOf(x);
  const anchor = pick(st.g, "textarea-vertical-align");
  const withAnchor = (tb: TextBody) => ({ ...tb, anchor: anchor === "middle" ? "middle" : anchor === "bottom" ? "bottom" : "top" }) as TextBody;
  if (n === "g") {
    const kids: Obj[] = [];
    for (const k of x.kids) {
      const o = await convEl(k, ctx);
      if (o) kids.push(o);
    }
    if (!kids.length) return null;
    const x0 = Math.min(...kids.map((c) => c.x)),
      y0 = Math.min(...kids.map((c) => c.y));
    return { id: uid(), kind: "group", x: x0, y: y0, w: Math.max(...kids.map((c) => c.x + c.w)) - x0, h: Math.max(...kids.map((c) => c.y + c.h)) - y0, rot: 0, opacity: 1, children: kids };
  }
  if (n === "line" || n === "connector") {
    const x1 = toPt(attr(x, "x1")),
      y1 = toPt(attr(x, "y1")),
      x2 = toPt(attr(x, "x2")),
      y2 = toPt(attr(x, "y2"));
    return { id: uid(), kind: "line", x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), rot: 0, opacity: 1, stroke: stroke ?? "#000000", strokeW, flipH: x2 < x1 || undefined, flipV: y2 < y1 || undefined, tail: !!pick(st.g, "marker-end") || undefined, head: !!pick(st.g, "marker-start") || undefined };
  }
  if (n === "frame") {
    const img = kid(x, "image");
    if (img) {
      const src = await dataUrl(ctx.zip, attr(img, "href"));
      if (src) return { id: uid(), kind: "image", ...g, opacity: 1, src };
      return null;
    }
    const tbl = kid(x, "table");
    if (tbl) {
      const rows = kidsOf(tbl, "table-row").concat(...kidsOf(tbl, "table-rows").map((r) => kidsOf(r, "table-row")));
      const cells: Cell[][] = rows.map((r) =>
        kidsOf(r, "table-cell").concat(kidsOf(r, "covered-table-cell")).map((c) => {
          const cs = resolved(ctx.styles, attr(c, "style-name"));
          return { text: textOf(c, ctx.styles, { size: 14 }), fill: normHex(pick(cs.g, "fill-color")) ?? null, span: Number(attr(c, "number-columns-spanned") ?? 1) > 1 ? Number(attr(c, "number-columns-spanned")) : undefined, merged: ln(c) === "covered-table-cell" || undefined };
        }),
      );
      const cols = Math.max(1, ...cells.map((r) => r.length));
      const rh = g.h / Math.max(1, cells.length);
      return { id: uid(), kind: "table", ...g, opacity: 1, colW: Array(cols).fill(g.w / cols), rowH: cells.map(() => rh), cells, border: "#999999", borderW: 1 };
    }
    const tb = kid(x, "text-box");
    if (tb) {
      const cls = attr(x, "class");
      return { id: uid(), kind: "shape", geom: "rect", ...g, opacity: 1, fill, stroke, strokeW, text: withAnchor(textOf(tb, ctx.styles, { size: cls === "title" ? 40 : 18, ...base })), ph: cls === "title" ? "title" : cls === "subtitle" ? "subtitle" : cls === "outline" ? "body" : undefined };
    }
    return null;
  }
  if (n === "rect" || n === "ellipse" || n === "custom-shape" || n === "circle") {
    let geom: Geom = n === "ellipse" || n === "circle" ? "ellipse" : "rect";
    if (n === "custom-shape") geom = GEOMS[attr(kid(x, "enhanced-geometry"), "type") ?? ""] ?? "rect";
    if (n === "rect" && attr(x, "corner-radius")) geom = "roundRect";
    const hasText = x.kids.some((k) => ln(k) === "p" || ln(k) === "list");
    return { id: uid(), kind: "shape", geom, ...g, opacity: 1, fill: fill ?? (fillKind ? null : "#729fcf"), stroke, strokeW, radius: geom === "roundRect" ? 0.16 : undefined, text: hasText ? withAnchor({ ...textOf(x, ctx.styles, { ...base }), anchor: "middle" }) : undefined };
  }
  return null;
}

const TRANS: Record<string, Transition["type"]> = { fade: "fade", fadeColor: "fade", push: "push", barWipe: "wipe", wipe: "wipe", irisWipe: "zoom", zoom: "zoom" };

export async function readOdp(data: ArrayBuffer | Uint8Array, JSZipCtor?: typeof JSZip): Promise<Deck> {
  const Z = JSZipCtor ?? (await import("jszip")).default;
  const zip = await Z.loadAsync(data);
  const cs = await zip.file("content.xml")?.async("string");
  if (!cs) throw new Error("not-odp");
  const content = parseXml(cs);
  const ss = await zip.file("styles.xml")?.async("string");
  const stylesXml = ss ? parseXml(ss) : null;
  const styles = new Map<string, Style>();
  collectStyles(stylesXml, styles);
  collectStyles(content, styles);
  // page size
  let W = 960,
    H = 540;
  const findPl = (x: XNode | null): XNode | undefined => {
    if (!x) return undefined;
    for (const k of x.kids) {
      if (ln(k) === "page-layout-properties") return k;
      const f = findPl(k);
      if (f) return f;
    }
    return undefined;
  };
  const pl = findPl(stylesXml);
  if (pl) {
    W = toPt(attr(pl, "page-width"), W);
    H = toPt(attr(pl, "page-height"), H);
  }
  const findPages = (x: XNode, out: XNode[] = []) => {
    for (const k of x.kids) {
      if (ln(k) === "page") out.push(k);
      else findPages(k, out);
    }
    return out;
  };
  const ctx = { zip, styles };
  const slides: Slide[] = [];
  for (const page of findPages(content)) {
    const ps = resolved(styles, attr(page, "style-name"));
    const bg = pick(ps.d, "fill") === "solid" ? normHex(pick(ps.d, "fill-color")) : null;
    const objs: Obj[] = [];
    let notes = "";
    for (const k of page.kids) {
      if (ln(k) === "notes") {
        for (const f of kidsOf(k, "frame")) {
          const tb = kid(f, "text-box");
          if (tb && attr(f, "class") === "notes") notes = textOf(tb, styles, {}).paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n").trim();
        }
        continue;
      }
      try {
        const o = await convEl(k, ctx);
        if (o) objs.push(o);
      } catch {
        /* skip a broken element */
      }
    }
    const tt = pick(ps.d, "transition-type") ?? pick(ps.d, "type");
    const tr: Transition = tt && tt !== "none" ? { type: TRANS[tt] ?? "fade", dur: 0.7 } : { type: "none", dur: 0.5 };
    slides.push({ id: uid("s"), objs, bg: { color: bg ?? "#ffffff" }, notes, hidden: pick(ps.d, "visibility") === "hidden" || undefined, transition: tr });
  }
  return { w: W, h: H, title: "", theme: THEMES[0], slides };
}
