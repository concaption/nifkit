// DOM helpers for the SVG editor: parse + sanitise, serialise (pretty / minified / rounded), element matrices and
// boxes, baking transforms into geometry, shape-to-path, paints and gradients, text lines, ids, JSX and data URIs.
import { ap, boxOfPoints, ellipseD, inv, isIdentity, isSimilarity, isTranslate, matToString, mul, num, parsePath, parsePoints, parseTransform, polyD, rectD, serializePath, transformPath, transformBox, type Box, type Cmd, type Mat, type Pt } from "./geom";

export const SVG_NS = "http://www.w3.org/2000/svg";
export const XLINK_NS = "http://www.w3.org/1999/xlink";
/** Attributes the editor writes for itself (lock state). Dropped by "Drop editor data" on export. */
export const ED = "data-svged-";
export const LOCK = ED + "locked";

const GRAPHIC = new Set(["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "image", "use", "svg", "a", "switch"]);
const NON_RENDER = new Set(["defs", "clipPath", "mask", "symbol", "pattern", "marker", "linearGradient", "radialGradient", "filter", "style", "title", "desc", "metadata", "script"]);
export const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);

export const isGraphic = (el: Element) => el.namespaceURI === SVG_NS && GRAPHIC.has(el.localName);
export const isContainer = (el: Element) => el.localName === "g" || el.localName === "a" || el.localName === "switch";

// ---------------------------------------------------------------------------------------------------------------
// Parse + sanitise
// ---------------------------------------------------------------------------------------------------------------
export class SvgError extends Error {}

const BAD_ELEMENTS = new Set(["script", "foreignObject", "iframe", "object", "embed", "audio", "video", "canvas", "handler", "listener", "html", "body"]);
const safeRef = (v: string) => {
  const s = v.trim();
  return s === "" || s.startsWith("#") || /^data:image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)[;,]/i.test(s);
};
const cleanCss = (css: string) =>
  css
    .replace(/@import[^;]*;?/gi, "")
    .replace(/expression\s*\(/gi, "(")
    .replace(/javascript:/gi, "")
    .replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (m, _q, u: string) => (safeRef(u) ? m : "none"));

/** Remove scripts, event handlers, foreign objects and external references. Returns how many things were removed. */
export function sanitize(root: Element): number {
  let removed = 0;
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const name = child.localName;
      const animTarget = (child.getAttribute("attributeName") ?? "").toLowerCase();
      if (BAD_ELEMENTS.has(name) || child.namespaceURI === "http://www.w3.org/1999/xhtml" || (/^(set|animate|animateTransform|animateMotion)$/.test(name) && (animTarget.startsWith("on") || animTarget.includes("href")))) {
        child.remove();
        removed++;
        continue;
      }
      walk(child);
    }
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase();
      if (n.startsWith("on")) {
        el.removeAttribute(a.name);
        removed++;
      } else if (n === "href" || n === "xlink:href" || n.endsWith(":href")) {
        if (!safeRef(a.value)) {
          el.removeAttributeNode(a);
          removed++;
        }
      } else if (n === "style") {
        const c = cleanCss(a.value);
        if (c !== a.value) (a.value = c), removed++;
      } else if (/url\(/i.test(a.value)) {
        const c = cleanCss(a.value);
        if (c !== a.value) (a.value = c), removed++;
      } else if (/^\s*javascript:/i.test(a.value)) {
        el.removeAttributeNode(a);
        removed++;
      }
    }
    if (el.localName === "style" && el.textContent) {
      const c = cleanCss(el.textContent);
      if (c !== el.textContent) (el.textContent = c), removed++;
    }
  };
  walk(root);
  return removed;
}

/** Parse SVG markup into a sanitised <svg> element owned by the page document. Throws SvgError. */
export function parseSvg(text: string): { root: SVGSVGElement; removed: number } {
  let src = text.replace(/^\uFEFF/, "").trim();
  const start = src.search(/<svg[\s>]/i);
  if (start < 0) throw new SvgError("No <svg> element found");
  // Markup copied from HTML often lacks the namespace.
  if (!/<svg[^>]*\sxmlns\s*=/.test(src.slice(start, start + 2000))) src = src.slice(0, start) + src.slice(start).replace(/<svg/, `<svg xmlns="${SVG_NS}"`);
  if (/xlink:/.test(src) && !/xmlns:xlink\s*=/.test(src)) src = src.replace(/<svg/, `<svg xmlns:xlink="${XLINK_NS}"`);
  const doc = new DOMParser().parseFromString(src, "image/svg+xml");
  const err = doc.querySelector("parsererror");
  if (err) throw new SvgError((err.textContent ?? "").split("\n").filter(Boolean).slice(0, 2).join(" ").slice(0, 200) || "Invalid SVG");
  const el = doc.documentElement;
  if (el.localName !== "svg" || el.namespaceURI !== SVG_NS) throw new SvgError("The root element must be <svg>");
  const removed = sanitize(el);
  const root = document.importNode(el, true) as unknown as SVGSVGElement;
  ensureViewBox(root);
  return { root, removed };
}

const lenPx = (v: string | null): number | null => {
  if (!v) return null;
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(px|pt|pc|mm|cm|in|em)?\s*$/i.exec(v);
  if (!m) return null;
  const f: Record<string, number> = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, em: 16 };
  return parseFloat(m[1]) * (f[(m[2] ?? "px").toLowerCase()] ?? 1);
};

/** The root's viewBox (created from width/height, or 300x150, when missing). */
export function viewBox(root: Element): Box {
  const v = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (v.length === 4 && v.every((x) => isFinite(x)) && v[2] > 0 && v[3] > 0) return { x: v[0], y: v[1], w: v[2], h: v[3] };
  return { x: 0, y: 0, w: lenPx(root.getAttribute("width")) ?? 300, h: lenPx(root.getAttribute("height")) ?? 150 };
}
export function ensureViewBox(root: Element) {
  const b = viewBox(root);
  if (!root.getAttribute("viewBox")) root.setAttribute("viewBox", `${num(b.x)} ${num(b.y)} ${num(b.w)} ${num(b.h)}`);
}
/** Change the page size: viewBox plus width/height when they were plain numbers. */
export function setPageSize(root: Element, w: number, h: number) {
  const b = viewBox(root);
  root.setAttribute("viewBox", `${num(b.x)} ${num(b.y)} ${num(w)} ${num(h)}`);
  root.setAttribute("width", num(w));
  root.setAttribute("height", num(h));
}

export function blankSvg(w: number, h: number): SVGSVGElement {
  return parseSvg(`<svg xmlns="${SVG_NS}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"></svg>`).root;
}

// ---------------------------------------------------------------------------------------------------------------
// Serialise
// ---------------------------------------------------------------------------------------------------------------
const NUMERIC = new Set(["x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "fx", "fy", "fr", "width", "height", "stroke-width", "stroke-dashoffset", "stroke-dasharray", "stroke-miterlimit", "font-size", "letter-spacing", "word-spacing", "opacity", "fill-opacity", "stroke-opacity", "stop-opacity", "offset", "viewBox", "points", "transform", "gradientTransform", "patternTransform", "dx", "dy", "refX", "refY", "markerWidth", "markerHeight", "startOffset"]);
const INLINE = new Set(["text", "tspan", "textPath", "style", "title", "desc", "script", "a"]);
const NUM_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
const escText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export type SerializeOpts = {
  /** Indent with two spaces (false = one line). */
  pretty?: boolean;
  /** Round numbers in geometry attributes to this many decimals (null = keep as written). */
  precision?: number | null;
  /** Shortest output: path data rewritten compactly, comments and editor metadata dropped. */
  minify?: boolean;
  /** Drop the editor's own attributes and Inkscape / Sodipodi metadata. */
  stripEditor?: boolean;
  /** Prefix an XML declaration. */
  xmlDecl?: boolean;
};

const EDITOR_NS = /^(inkscape|sodipodi):/;

/** Serialise an element tree to SVG markup. */
export function serialize(root: Element, o: SerializeOpts = {}): string {
  const p = o.precision ?? null;
  const strip = o.stripEditor || o.minify;
  let usesXlink = false;
  const roundVal = (name: string, v: string) => {
    if (p === null) return v;
    if (name === "d") {
      try {
        return serializePath(parsePath(v), { precision: p, minify: o.minify });
      } catch {
        return v;
      }
    }
    if (NUMERIC.has(name)) return v.replace(NUM_RE, (m) => num(parseFloat(m), p, !!o.minify));
    return v;
  };
  const attrs = (el: Element, isRoot: boolean) => {
    let s = "";
    let hasNs = false,
      hasXlinkNs = false;
    for (const a of Array.from(el.attributes)) {
      const n = a.name;
      if (strip && (n.startsWith(ED) || EDITOR_NS.test(n) || /^xmlns:(inkscape|sodipodi)$/.test(n))) continue;
      if (n === "xmlns") hasNs = true;
      if (n === "xmlns:xlink") hasXlinkNs = true;
      if (n.startsWith("xlink:")) usesXlink = true;
      let v = roundVal(n, a.value);
      if (o.minify && n === "style") v = v.replace(/\s*([;:])\s*/g, "$1").replace(/;$/, "").trim();
      if (o.minify && n === "style" && !v) continue;
      s += ` ${n}="${escAttr(v)}"`;
    }
    if (isRoot) {
      if (!hasNs) s = ` xmlns="${SVG_NS}"` + s;
      if (!hasXlinkNs && usesXlinkAnywhere) s = s.replace(/^( xmlns="[^"]*")/, `$1 xmlns:xlink="${XLINK_NS}"`);
    }
    return s;
  };
  // A quick pre-pass so the root can declare xlink when any descendant needs it.
  const usesXlinkAnywhere = !!root.querySelector("*") && Array.from(root.querySelectorAll("*")).some((e) => Array.from(e.attributes).some((a) => a.name.startsWith("xlink:")));
  const out: string[] = [];
  const nl = o.pretty ? "\n" : "";
  const write = (el: Element, depth: number, inline: boolean) => {
    if (strip && EDITOR_NS.test(el.nodeName)) return;
    const ind = o.pretty && !inline ? "  ".repeat(depth) : "";
    const name = el.nodeName;
    const kids = Array.from(el.childNodes).filter((n) => n.nodeType === 1 || n.nodeType === 3 || n.nodeType === 4 || (n.nodeType === 8 && !o.minify));
    const mixed = INLINE.has(el.localName) || kids.some((n) => n.nodeType === 3 && n.textContent!.trim());
    const head = `${ind}<${name}${attrs(el, el === root)}`;
    const meaningful = kids.filter((n) => !(n.nodeType === 3 && !n.textContent!.trim() && !mixed));
    if (!meaningful.length) {
      out.push(head + "/>" + (inline ? "" : nl));
      return;
    }
    if (mixed || inline) {
      let s = head + ">";
      const inner: string[] = [];
      const save = out.length;
      for (const n of kids) {
        if (n.nodeType === 1) {
          write(n as Element, 0, true);
          inner.push(out.splice(save).join(""));
        } else if (n.nodeType === 3) inner.push(escText(n.textContent ?? ""));
        else if (n.nodeType === 4) inner.push(`<![CDATA[${n.textContent}]]>`);
        else if (n.nodeType === 8) inner.push(`<!--${n.textContent}-->`);
      }
      s += inner.join("") + `</${name}>`;
      out.push(s + (inline ? "" : nl));
      return;
    }
    out.push(head + ">" + nl);
    for (const n of meaningful) {
      if (n.nodeType === 1) write(n as Element, depth + 1, false);
      else if (n.nodeType === 8) out.push(`${o.pretty ? "  ".repeat(depth + 1) : ""}<!--${n.textContent}-->${nl}`);
      else if (n.nodeType === 4) out.push(`<![CDATA[${n.textContent}]]>`);
    }
    out.push(`${ind}</${name}>${nl}`);
  };
  write(root, 0, false);
  void usesXlink;
  const body = out.join("").replace(/\n$/, "");
  return (o.xmlDecl ? `<?xml version="1.0" encoding="UTF-8"?>${o.pretty ? "\n" : ""}` : "") + body;
}

/** Fast faithful snapshot for undo history and recovery. */
export const snapshot = (root: Element) => new XMLSerializer().serializeToString(root);

// ---------------------------------------------------------------------------------------------------------------
// Matrices and boxes
// ---------------------------------------------------------------------------------------------------------------
export const ownMatrix = (el: Element): Mat => parseTransform(el.getAttribute("transform"));

/** Matrix from an element's local space to the root's user space (the root's own viewBox space). */
export function docMatrix(el: Element, root: Element): Mat {
  const chain: Element[] = [];
  for (let e: Element | null = el; e && e !== root; e = e.parentElement) chain.unshift(e);
  let m: Mat = [1, 0, 0, 1, 0, 0];
  for (const e of chain) {
    if (e.localName === "svg") {
      // nested viewport: x/y offset plus viewBox scale
      const x = parseFloat(e.getAttribute("x") ?? "0") || 0,
        y = parseFloat(e.getAttribute("y") ?? "0") || 0;
      m = mul(m, [1, 0, 0, 1, x, y]);
      const vb = e.getAttribute("viewBox");
      if (vb) {
        const b = viewBox(e);
        const w = lenPx(e.getAttribute("width")) ?? b.w,
          h = lenPx(e.getAttribute("height")) ?? b.h;
        const s = Math.min(w / b.w, h / b.h);
        m = mul(m, [s, 0, 0, s, -b.x * s + (w - b.w * s) / 2, -b.y * s + (h - b.h * s) / 2]);
      }
    } else m = mul(m, ownMatrix(e));
  }
  return m;
}
export const parentMatrix = (el: Element, root: Element): Mat => (el.parentElement && el.parentElement !== root ? docMatrix(el.parentElement, root) : [1, 0, 0, 1, 0, 0]);

/** Geometry box in the element's own coordinates (before its transform). */
export function localBox(el: Element): Box | null {
  try {
    const b = (el as SVGGraphicsElement).getBBox();
    if (!isFinite(b.width)) return null;
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  } catch {
    return null;
  }
}
/** Axis-aligned box in root user space. */
export function docBox(el: Element, root: Element): Box | null {
  const b = localBox(el);
  if (!b) return null;
  // getBBox includes the element's own transform? No: it is in the element's user space, which is after its
  // transform attribute is applied to children, i.e. the local space. docMatrix includes the element's transform.
  return transformBox(b, docMatrix(el, root));
}

// ---------------------------------------------------------------------------------------------------------------
// Applying transforms (bake into geometry when it stays clean, else write a transform attribute)
// ---------------------------------------------------------------------------------------------------------------
const f = (el: Element, a: string, d = 0) => {
  const v = parseFloat(el.getAttribute(a) ?? "");
  return isFinite(v) ? v : d;
};
const setN = (el: Element, a: string, v: number) => el.setAttribute(a, num(v, 4));
const singleNum = (el: Element, a: string) => {
  const v = el.getAttribute(a);
  return v === null || /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(v);
};
const pct = (el: Element, ...names: string[]) => names.some((n) => /%|[a-z]\s*$/i.test(el.getAttribute(n) ?? ""));

/** Apply matrix m (expressed in the element's parent coordinates) to an element. */
export function applyMatrix(el: Element, m: Mat) {
  if (isIdentity(m)) return;
  const L = ownMatrix(el);
  const hasT = !!el.getAttribute("transform") && !isIdentity(L);
  const tag = el.localName;
  const axis = Math.abs(m[1]) < 1e-9 && Math.abs(m[2]) < 1e-9;
  if (!hasT) {
    if (isTranslate(m)) {
      const dx = m[4],
        dy = m[5];
      if ((tag === "rect" || tag === "image" || tag === "use") && !pct(el, "x", "y")) {
        setN(el, "x", f(el, "x") + dx);
        setN(el, "y", f(el, "y") + dy);
        return;
      }
      if ((tag === "circle" || tag === "ellipse") && !pct(el, "cx", "cy")) {
        setN(el, "cx", f(el, "cx") + dx);
        setN(el, "cy", f(el, "cy") + dy);
        return;
      }
      if (tag === "line" && !pct(el, "x1", "x2", "y1", "y2")) {
        setN(el, "x1", f(el, "x1") + dx);
        setN(el, "y1", f(el, "y1") + dy);
        setN(el, "x2", f(el, "x2") + dx);
        setN(el, "y2", f(el, "y2") + dy);
        return;
      }
      if (tag === "text" && singleNum(el, "x") && singleNum(el, "y") && !el.querySelector("[x]:not(tspan[data-svged-line]),[y]")) {
        setN(el, "x", f(el, "x") + dx);
        setN(el, "y", f(el, "y") + dy);
        for (const ts of Array.from(el.querySelectorAll("tspan[data-svged-line]"))) setN(ts, "x", f(ts, "x") + dx);
        return;
      }
    }
    if (tag === "path") {
      try {
        const cmds = parsePath(el.getAttribute("d") ?? "");
        el.setAttribute("d", serializePath(transformPath(cmds, m), { precision: 4 }));
        return;
      } catch {
        /* fall through to a transform attribute */
      }
    }
    if ((tag === "polygon" || tag === "polyline") && (axis || isSimilarity(m))) {
      el.setAttribute("points", parsePoints(el.getAttribute("points")).map((p) => ap(m, p)).map((p) => `${num(p.x, 4)},${num(p.y, 4)}`).join(" "));
      return;
    }
    if (tag === "line" && !pct(el, "x1", "x2", "y1", "y2")) {
      const a = ap(m, { x: f(el, "x1"), y: f(el, "y1") }),
        b = ap(m, { x: f(el, "x2"), y: f(el, "y2") });
      setN(el, "x1", a.x);
      setN(el, "y1", a.y);
      setN(el, "x2", b.x);
      setN(el, "y2", b.y);
      return;
    }
    if (axis && tag === "rect" && !pct(el, "x", "y", "width", "height", "rx", "ry")) {
      const a = ap(m, { x: f(el, "x"), y: f(el, "y") }),
        b = ap(m, { x: f(el, "x") + f(el, "width"), y: f(el, "y") + f(el, "height") });
      setN(el, "x", Math.min(a.x, b.x));
      setN(el, "y", Math.min(a.y, b.y));
      setN(el, "width", Math.abs(b.x - a.x));
      setN(el, "height", Math.abs(b.y - a.y));
      if (el.hasAttribute("rx")) setN(el, "rx", f(el, "rx") * Math.abs(m[0]));
      if (el.hasAttribute("ry")) setN(el, "ry", f(el, "ry") * Math.abs(m[3]));
      return;
    }
    if (axis && m[0] > 0 && m[3] > 0 && tag === "image" && !pct(el, "x", "y", "width", "height")) {
      const a = ap(m, { x: f(el, "x"), y: f(el, "y") });
      setN(el, "x", a.x);
      setN(el, "y", a.y);
      setN(el, "width", f(el, "width") * m[0]);
      setN(el, "height", f(el, "height") * m[3]);
      return;
    }
    if (axis && tag === "ellipse" && !pct(el, "cx", "cy", "rx", "ry")) {
      const c = ap(m, { x: f(el, "cx"), y: f(el, "cy") });
      setN(el, "cx", c.x);
      setN(el, "cy", c.y);
      setN(el, "rx", f(el, "rx") * Math.abs(m[0]));
      setN(el, "ry", f(el, "ry") * Math.abs(m[3]));
      return;
    }
    if (axis && tag === "circle" && Math.abs(Math.abs(m[0]) - Math.abs(m[3])) < 1e-9 && !pct(el, "cx", "cy", "r")) {
      const c = ap(m, { x: f(el, "cx"), y: f(el, "cy") });
      setN(el, "cx", c.x);
      setN(el, "cy", c.y);
      setN(el, "r", f(el, "r") * Math.abs(m[0]));
      return;
    }
  }
  const s = matToString(mul(m, L));
  if (s) el.setAttribute("transform", s);
  else el.removeAttribute("transform");
}

/** Snapshot an element's own attributes (to restore during live drags). */
export const attrSnap = (el: Element) => Array.from(el.attributes).map((a) => [a.name, a.value] as const);
export function attrRestore(el: Element, snap: readonly (readonly [string, string])[]) {
  for (const a of Array.from(el.attributes)) if (!snap.some(([n]) => n === a.name)) el.removeAttribute(a.name);
  for (const [n, v] of snap) if (el.getAttribute(n) !== v) el.setAttribute(n, v);
}

/** Move an element into another parent without changing how it looks. */
export function reparent(el: Element, parent: Element, before: Node | null, root: Element) {
  const from = parentMatrix(el, root);
  const to = parent === root ? ([1, 0, 0, 1, 0, 0] as Mat) : docMatrix(parent, root);
  const m = mul(inv(to), from);
  parent.insertBefore(el, before);
  applyMatrix(el, m);
}

// ---------------------------------------------------------------------------------------------------------------
// Shapes to paths
// ---------------------------------------------------------------------------------------------------------------
export function shapeCmds(el: Element): Cmd[] | null {
  switch (el.localName) {
    case "path":
      try {
        return parsePath(el.getAttribute("d") ?? "");
      } catch {
        return null;
      }
    case "rect":
      return rectD(f(el, "x"), f(el, "y"), f(el, "width"), f(el, "height"), f(el, "rx"), f(el, "ry"));
    case "circle":
      return ellipseD(f(el, "cx"), f(el, "cy"), f(el, "r"), f(el, "r"));
    case "ellipse":
      return ellipseD(f(el, "cx"), f(el, "cy"), f(el, "rx"), f(el, "ry"));
    case "line":
      return [
        { c: "M", v: [f(el, "x1"), f(el, "y1")] },
        { c: "L", v: [f(el, "x2"), f(el, "y2")] },
      ];
    case "polyline":
    case "polygon":
      return polyD(parsePoints(el.getAttribute("points")), el.localName === "polygon");
  }
  return null;
}
const GEOM_ATTRS = ["x", "y", "width", "height", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points", "d"];

/** Replace a basic shape with an equivalent <path>, keeping every other attribute. */
export function convertToPath(el: Element): SVGPathElement | null {
  if (el.localName === "path") return el as SVGPathElement;
  const cmds = shapeCmds(el);
  if (!cmds) return null;
  const p = el.ownerDocument.createElementNS(SVG_NS, "path") as SVGPathElement;
  for (const a of Array.from(el.attributes)) if (!GEOM_ATTRS.includes(a.name)) p.setAttribute(a.name, a.value);
  p.setAttribute("d", serializePath(cmds, { precision: 4 }));
  el.replaceWith(p);
  return p;
}

// ---------------------------------------------------------------------------------------------------------------
// Properties, paints and gradients
// ---------------------------------------------------------------------------------------------------------------
/** Own value of a presentation property (style wins over the attribute). */
export function getProp(el: Element, name: string): string | null {
  const s = (el as SVGElement).style?.getPropertyValue(name);
  if (s) return s.trim();
  const a = el.getAttribute(name);
  return a === null ? null : a.trim();
}
export function setProp(el: Element, name: string, value: string | null) {
  const st = (el as SVGElement).style;
  if (st?.getPropertyValue(name)) {
    st.removeProperty(name);
    if (!el.getAttribute("style")?.trim()) el.removeAttribute("style");
  }
  if (value === null || value === "") el.removeAttribute(name);
  else el.setAttribute(name, value);
}
export function setStyle(el: Element, name: string, value: string | null) {
  const st = (el as SVGElement).style;
  if (value) st.setProperty(name, value);
  else st.removeProperty(name);
  if (!el.getAttribute("style")?.trim()) el.removeAttribute("style");
}
export const computed = (el: Element, name: string) => {
  try {
    return getComputedStyle(el).getPropertyValue(name).trim();
  } catch {
    return "";
  }
};

let ctx2d: CanvasRenderingContext2D | null = null;
/** Any CSS colour to #rrggbb (alpha dropped). null if not a colour. */
export function toHex(c: string | null | undefined): string | null {
  if (!c) return null;
  const s = c.trim();
  if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
  if (/^#[0-9a-f]{3}$/i.test(s)) return ("#" + s.slice(1).replace(/./g, "$&$&")).toLowerCase();
  if (typeof document === "undefined") return null;
  ctx2d ??= document.createElement("canvas").getContext("2d");
  if (!ctx2d) return null;
  ctx2d.fillStyle = "#010203";
  ctx2d.fillStyle = s;
  const v = String(ctx2d.fillStyle);
  if (v === "#010203" && !/^#010203$/i.test(s)) return null;
  if (v.startsWith("#")) return v;
  const m = /rgba?\(([^)]+)\)/.exec(v);
  if (!m) return null;
  const [r, g, b] = m[1].split(",").map((x) => parseInt(x));
  return "#" + [r, g, b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export const refId = (v: string | null | undefined) => /url\(\s*['"]?#([^'")\s]+)['"]?\s*\)/.exec(v ?? "")?.[1] ?? null;
export function byId(root: Element, id: string): Element | null {
  for (const e of Array.from(root.querySelectorAll("[id]"))) if (e.id === id) return e;
  return null;
}
export function uniqueId(root: Element, base: string) {
  const clean = base.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^[^A-Za-z_]+/, "") || "id";
  const taken = new Set(Array.from(root.querySelectorAll("[id]")).map((e) => e.id));
  if (!taken.has(clean)) return clean;
  for (let k = 2; ; k++) if (!taken.has(`${clean}-${k}`)) return `${clean}-${k}`;
}
export function ensureDefs(root: Element): Element {
  let d = Array.from(root.children).find((c) => c.localName === "defs");
  if (!d) {
    d = root.ownerDocument.createElementNS(SVG_NS, "defs");
    root.insertBefore(d, root.firstChild);
  }
  return d;
}

export type Stop = { offset: number; color: string; opacity: number };
export type Paint =
  | { kind: "none" }
  | { kind: "solid"; color: string; opacity: number }
  | { kind: "linear"; el: Element; stops: Stop[]; angle: number }
  | { kind: "radial"; el: Element; stops: Stop[]; cx: number; cy: number; r: number }
  | { kind: "other"; value: string };

const gAttr = (root: Element, g: Element, name: string): string | null => {
  for (let e: Element | null = g, n = 0; e && n < 10; n++) {
    const v = e.getAttribute(name);
    if (v !== null) return v;
    const h: string | null = e.getAttribute("href") ?? e.getAttributeNS(XLINK_NS, "href");
    e = h?.startsWith("#") ? byId(root, h.slice(1)) : null;
  }
  return null;
};
const frac = (v: string | null, d: number) => {
  if (v === null) return d;
  const n = parseFloat(v);
  if (!isFinite(n)) return d;
  return v.trim().endsWith("%") ? n / 100 : n;
};
export function gradientStops(root: Element, g: Element): Stop[] {
  for (let e: Element | null = g, n = 0; e && n < 10; n++) {
    const stops = Array.from(e.children).filter((c) => c.localName === "stop");
    if (stops.length)
      return stops.map((s) => ({
        offset: Math.max(0, Math.min(1, frac(s.getAttribute("offset"), 0))),
        color: toHex(getProp(s, "stop-color") ?? "#000000") ?? "#000000",
        opacity: frac(getProp(s, "stop-opacity"), 1),
      }));
    const h: string | null = e.getAttribute("href") ?? e.getAttributeNS(XLINK_NS, "href");
    e = h?.startsWith("#") ? byId(root, h.slice(1)) : null;
  }
  return [];
}

/** Read a fill or stroke as an editable paint. */
export function readPaint(root: Element, el: Element, which: "fill" | "stroke"): Paint {
  let v = getProp(el, which);
  if (v === null) v = computed(el, which) || (which === "fill" ? "#000000" : "none");
  if (v === "none" || v === "transparent") return { kind: "none" };
  const id = refId(v);
  if (id) {
    const g = byId(root, id);
    if (g?.localName === "linearGradient") {
      const x1 = frac(gAttr(root, g, "x1"), 0),
        y1 = frac(gAttr(root, g, "y1"), 0),
        x2 = frac(gAttr(root, g, "x2"), 1),
        y2 = frac(gAttr(root, g, "y2"), 0);
      return { kind: "linear", el: g, stops: gradientStops(root, g), angle: Math.round((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI) };
    }
    if (g?.localName === "radialGradient") return { kind: "radial", el: g, stops: gradientStops(root, g), cx: frac(gAttr(root, g, "cx"), 0.5), cy: frac(gAttr(root, g, "cy"), 0.5), r: frac(gAttr(root, g, "r"), 0.5) };
    return { kind: "other", value: v };
  }
  const hex = toHex(v === "currentColor" ? computed(el, "color") : v);
  if (!hex) return { kind: "other", value: v };
  const op = frac(getProp(el, which + "-opacity"), 1);
  return { kind: "solid", color: hex, opacity: op };
}

/** Write gradient stops (replacing any inherited ones) and geometry. */
export function writeGradient(root: Element, g: Element, stops: Stop[], geo: { angle?: number; cx?: number; cy?: number; r?: number }) {
  const doc = g.ownerDocument;
  // Make the gradient self-contained so edits do not leak into a shared template.
  if (g.getAttribute("href") || g.getAttributeNS(XLINK_NS, "href")) {
    for (const a of ["x1", "y1", "x2", "y2", "cx", "cy", "r", "fx", "fy", "gradientUnits", "gradientTransform", "spreadMethod"]) {
      const v = gAttr(root, g, a);
      if (v !== null && g.getAttribute(a) === null) g.setAttribute(a, v);
    }
    g.removeAttribute("href");
    g.removeAttributeNS(XLINK_NS, "href");
  }
  for (const s of Array.from(g.children)) if (s.localName === "stop") s.remove();
  for (const s of [...stops].sort((a, b) => a.offset - b.offset)) {
    const st = doc.createElementNS(SVG_NS, "stop");
    st.setAttribute("offset", num(s.offset, 4));
    st.setAttribute("stop-color", s.color);
    if (s.opacity < 1) st.setAttribute("stop-opacity", num(s.opacity, 3));
    g.appendChild(st);
  }
  const user = g.getAttribute("gradientUnits") === "userSpaceOnUse";
  if (g.localName === "linearGradient" && geo.angle !== undefined) {
    const r = (geo.angle * Math.PI) / 180;
    const dx = Math.cos(r) / 2,
      dy = Math.sin(r) / 2;
    if (user) {
      g.removeAttribute("gradientUnits");
      g.removeAttribute("gradientTransform");
    }
    g.setAttribute("x1", num(0.5 - dx, 4));
    g.setAttribute("y1", num(0.5 - dy, 4));
    g.setAttribute("x2", num(0.5 + dx, 4));
    g.setAttribute("y2", num(0.5 + dy, 4));
  }
  if (g.localName === "radialGradient" && geo.cx !== undefined) {
    if (user) {
      g.removeAttribute("gradientUnits");
      g.removeAttribute("gradientTransform");
    }
    g.setAttribute("cx", num(geo.cx, 4));
    g.setAttribute("cy", num(geo.cy ?? 0.5, 4));
    g.setAttribute("r", num(geo.r ?? 0.5, 4));
    g.removeAttribute("fx");
    g.removeAttribute("fy");
  }
}

export function newGradient(root: Element, kind: "linear" | "radial", stops: Stop[]): Element {
  const defs = ensureDefs(root);
  const g = root.ownerDocument.createElementNS(SVG_NS, kind === "linear" ? "linearGradient" : "radialGradient");
  g.setAttribute("id", uniqueId(root, kind === "linear" ? "linear" : "radial"));
  defs.appendChild(g);
  writeGradient(root, g, stops, kind === "linear" ? { angle: 0 } : { cx: 0.5, cy: 0.5, r: 0.5 });
  return g;
}

/** How many elements reference #id. */
export function refCount(root: Element, id: string) {
  let n = 0;
  const re = new RegExp(`url\\(\\s*['"]?#${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}['"]?\\s*\\)|^#${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
  for (const e of Array.from(root.querySelectorAll("*"))) for (const a of Array.from(e.attributes)) if (re.test(a.value)) n++;
  return n;
}

/** Rename an id and update url(#id) and href="#id" references. */
export function renameId(root: Element, el: Element, next: string) {
  const old = el.id;
  const id = next ? uniqueId(root, next) : "";
  if (id === old) return;
  if (id) el.setAttribute("id", id);
  else el.removeAttribute("id");
  if (!old || !id) return;
  const esc = old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(url\\(\\s*['"]?#)${esc}(['"]?\\s*\\))`, "g");
  for (const e of Array.from(root.querySelectorAll("*"))) {
    for (const a of Array.from(e.attributes)) {
      if ((a.name === "href" || a.name === "xlink:href") && a.value === "#" + old) a.value = "#" + id;
      else if (a.value.includes("#" + old)) a.value = a.value.replace(re, `$1${id}$2`);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------------------------
/** Lines of a text element: one per line tspan written by the editor (or per x-positioned tspan), else one. */
export function textLines(el: Element): string[] {
  const spans = Array.from(el.children).filter((c) => c.localName === "tspan" && (c.hasAttribute("data-svged-line") || c.hasAttribute("x")));
  if (spans.length && spans.length === Array.from(el.children).length) return spans.map((s) => (s.textContent ?? "").replace(/\u00a0/g, ""));
  return [(el.textContent ?? "").replace(/\s+/g, " ").trim()];
}
export function setTextLines(el: Element, lines: string[], lineHeight = 1.2) {
  while (el.firstChild) el.firstChild.remove();
  if (lines.length <= 1) {
    el.textContent = lines[0] ?? "";
    return;
  }
  const x = el.getAttribute("x") ?? "0";
  lines.forEach((line, k) => {
    const ts = el.ownerDocument.createElementNS(SVG_NS, "tspan");
    ts.setAttribute("x", x.split(/[\s,]+/)[0]);
    if (k) ts.setAttribute("dy", `${num(lineHeight, 3)}em`);
    ts.setAttribute("data-svged-line", "");
    ts.textContent = line || "\u00a0";
    el.appendChild(ts);
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------------------------------------------
export function label(el: Element): string {
  if (el.id) return el.id;
  if (el.localName === "text") {
    const s = (el.textContent ?? "").trim().slice(0, 24);
    if (s) return s;
  }
  return el.localName;
}

// ---------------------------------------------------------------------------------------------------------------
// Data URI and JSX
// ---------------------------------------------------------------------------------------------------------------
export function dataUri(svg: string, base64 = false) {
  if (base64) {
    const bytes = new TextEncoder().encode(svg);
    let bin = "";
    for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
    return "data:image/svg+xml;base64," + btoa(bin);
  }
  return (
    "data:image/svg+xml," +
    svg
      .replace(/"/g, "'")
      .replace(/[\r\n]+/g, " ")
      .replace(/%/g, "%25")
      .replace(/#/g, "%23")
      .replace(/</g, "%3C")
      .replace(/>/g, "%3E")
      .replace(/\s{2,}/g, " ")
  );
}

const camel = (s: string) => s.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase());
const JSX_KEEP = /^(data-|aria-)/;
const JSX_SPECIAL: Record<string, string> = { class: "className", for: "htmlFor", "xlink:href": "xlinkHref", "xml:space": "xmlSpace", "xml:lang": "xmlLang", "xmlns:xlink": "xmlnsXlink", tabindex: "tabIndex" };

/** Convert SVG markup into a React component. */
export function toJsx(svg: string, componentName = "Graphic") {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  const lines: string[] = [];
  const attrStr = (el: Element, isRoot: boolean) => {
    const parts: string[] = [];
    for (const a of Array.from(el.attributes)) {
      if (a.name.startsWith(ED)) continue;
      const name = JSX_SPECIAL[a.name] ?? (JSX_KEEP.test(a.name) ? a.name : camel(a.name));
      if (name === "style") {
        const obj = a.value
          .split(";")
          .map((d) => d.split(":").map((x) => x.trim()))
          .filter((d) => d.length === 2 && d[0])
          .map(([k, v]) => `${k.startsWith("--") ? JSON.stringify(k) : camel(k)}: ${JSON.stringify(v)}`)
          .join(", ");
        if (obj) parts.push(`style={{ ${obj} }}`);
        continue;
      }
      parts.push(`${name}=${JSON.stringify(a.value)}`);
    }
    if (isRoot) parts.push("{...props}");
    return parts.length ? " " + parts.join(" ") : "";
  };
  const txt = (s: string) => s.replace(/[{}<>]/g, (ch) => `{${JSON.stringify(ch)}}`);
  const walk = (el: Element, depth: number) => {
    const ind = "  ".repeat(depth + 2);
    const kids = Array.from(el.childNodes).filter((n) => n.nodeType === 1 || (n.nodeType === 3 && n.textContent!.trim()) || n.nodeType === 4);
    const tag = el.nodeName;
    if (el.localName === "style") {
      lines.push(`${ind}<style>{${JSON.stringify(el.textContent ?? "")}}</style>`);
      return;
    }
    if (!kids.length) {
      lines.push(`${ind}<${tag}${attrStr(el, el === root)} />`);
      return;
    }
    if (kids.every((n) => n.nodeType !== 1)) {
      lines.push(`${ind}<${tag}${attrStr(el, el === root)}>${txt(el.textContent ?? "")}</${tag}>`);
      return;
    }
    lines.push(`${ind}<${tag}${attrStr(el, el === root)}>`);
    for (const k of kids) {
      if (k.nodeType === 1) walk(k as Element, depth + 1);
      else lines.push(`${ind}  ${txt(k.textContent!.trim())}`);
    }
    lines.push(`${ind}</${tag}>`);
  };
  walk(root, 0);
  return `export default function ${componentName}(props) {\n  return (\n${lines.join("\n")}\n  );\n}\n`;
}

/** Bounding points helper for snapping and alignment. */
export const boxFromPts = (pts: Pt[]) => boxOfPoints(pts);
