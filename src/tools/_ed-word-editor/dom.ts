// Shared, framework-free helpers for the word editor. Everything here works on the plain DOM Node API subset
// (nodeType, nodeName, childNodes, getAttribute, nodeValue) so the readers/writers also run in node with xmldom.

export const LEAF_BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "li"]);
export const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/** Page settings in millimetres. w/h are the oriented sheet size. */
export type PageSettings = { w: number; h: number; mt: number; mr: number; mb: number; ml: number };
export const PAGE_SIZES: Record<string, [number, number]> = {
  A4: [210, 297],
  Letter: [215.9, 279.4],
  Legal: [215.9, 355.6],
  A5: [148, 210],
  A3: [297, 420],
};
export const DEFAULT_PAGE: PageSettings = { w: 210, h: 297, mt: 25.4, mr: 25.4, mb: 25.4, ml: 25.4 };

export function pageSizeName(p: PageSettings): string {
  const a = Math.min(p.w, p.h),
    b = Math.max(p.w, p.h);
  for (const [k, [w, h]] of Object.entries(PAGE_SIZES)) if (Math.abs(w - a) < 1.5 && Math.abs(h - b) < 1.5) return k;
  return "custom";
}
export const isLandscape = (p: PageSettings) => p.w > p.h;

export const MM_PX = 96 / 25.4;
export const mmToPx = (mm: number) => mm * MM_PX;
export const mmToTwip = (mm: number) => Math.round((mm / 25.4) * 1440);
export const twipToMm = (tw: number) => (tw / 1440) * 25.4;

export const lname = (n: Node) => ((n as Element).localName || n.nodeName.replace(/^.*:/, "")).toLowerCase();
export const tagOf = (n: Node) => n.nodeName.toLowerCase();
export const isEl = (n: Node | null | undefined): n is Element => !!n && n.nodeType === 1;
export const isText = (n: Node | null | undefined): n is Text => !!n && n.nodeType === 3;
export const kids = (n: Node): Node[] => Array.from(n.childNodes as unknown as ArrayLike<Node>);
export const elKids = (n: Node): Element[] => kids(n).filter(isEl);

/** Attribute by local name, ignoring the namespace prefix (w:val, val, r:embed...). */
export function attr(el: Element, local: string): string | null {
  const direct = el.getAttribute(local);
  if (direct != null && direct !== "") return direct;
  const as = el.attributes;
  for (let i = 0; i < as.length; i++) {
    const a = as[i];
    const ln = a.localName || a.name.replace(/^.*:/, "");
    if (ln === local) return a.value;
  }
  return direct;
}
/** First child element with this local name. */
export const child = (el: Element | null | undefined, local: string): Element | null => {
  const l = local.toLowerCase();
  return el ? elKids(el).find((k) => lname(k) === l) ?? null : null;
};
export const children = (el: Element | null | undefined, local: string): Element[] => {
  const l = local.toLowerCase();
  return el ? elKids(el).filter((k) => lname(k) === l) : [];
};
/** All descendants with this local name (document order). */
export function descendants(el: Element, local: string, out: Element[] = []): Element[] {
  const l = local.toLowerCase();
  for (const k of elKids(el)) {
    if (lname(k) === l) out.push(k);
    descendants(k, l, out);
  }
  return out;
}

export function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/** XML text escape that also drops characters XML 1.0 forbids. */
export function xesc(s: string) {
  // eslint-disable-next-line no-control-regex
  return esc(s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, ""));
}

export function parseStyle(s: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!s) return out;
  for (const part of s.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = v.replace(/\s*!important$/i, "");
  }
  return out;
}
export function styleStr(m: Record<string, string | undefined | null>) {
  return Object.entries(m)
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => `${k}: ${v}`)
    .join("; ");
}

/** CSS length to px (em relative to 16px). */
export function cssPx(v: string | undefined | null, em = 16): number | null {
  if (!v) return null;
  const m = /^(-?[\d.]+)\s*(px|pt|em|rem|cm|mm|in|pc|%)?$/i.exec(v.trim());
  if (!m) return null;
  const n = parseFloat(m[1]);
  switch ((m[2] || "px").toLowerCase()) {
    case "px":
      return n;
    case "pt":
      return (n * 96) / 72;
    case "pc":
      return n * 16;
    case "em":
    case "rem":
      return n * em;
    case "cm":
      return (n * 96) / 2.54;
    case "mm":
      return (n * 96) / 25.4;
    case "in":
      return n * 96;
    default:
      return null;
  }
}
/** CSS font-size to points (rounded to 0.5). Keywords map to Word-like sizes. */
export function cssPt(v: string | undefined | null): number | null {
  if (!v) return null;
  const kw: Record<string, number> = { "xx-small": 7, "x-small": 7.5, small: 10, medium: 12, large: 13.5, "x-large": 18, "xx-large": 24, "xxx-large": 36 };
  const k = kw[v.trim().toLowerCase()];
  if (k) return k;
  const px = cssPx(v);
  if (px == null || px <= 0) return null;
  return Math.round(((px * 72) / 96) * 2) / 2;
}

const NAMED: Record<string, string> = {
  black: "000000", white: "ffffff", red: "ff0000", green: "008000", blue: "0000ff", yellow: "ffff00", cyan: "00ffff", aqua: "00ffff",
  magenta: "ff00ff", fuchsia: "ff00ff", gray: "808080", grey: "808080", silver: "c0c0c0", maroon: "800000", olive: "808000",
  lime: "00ff00", navy: "000080", purple: "800080", teal: "008080", orange: "ffa500", darkblue: "00008b", darkred: "8b0000",
  darkgreen: "006400", darkcyan: "008b8b", darkmagenta: "8b008b", darkyellow: "808000", darkgray: "a9a9a9", lightgray: "d3d3d3", pink: "ffc0cb",
};
/** Any CSS colour we can read to "#rrggbb", or null (transparent, inherit, unknown). */
export function hexColor(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (!s || s === "transparent" || s === "inherit" || s === "initial" || s === "auto" || s === "currentcolor" || s === "windowtext" || s === "none") return null;
  if (NAMED[s]) return "#" + NAMED[s];
  let m = /^#?([0-9a-f]{6})$/.exec(s);
  if (m) return "#" + m[1];
  m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s);
  if (m) return "#" + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    if (m[4] != null) {
      const a = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
      if (a < 0.1) return null;
    }
    return "#" + [m[1], m[2], m[3]].map((x) => Math.max(0, Math.min(255, Math.round(+x))).toString(16).padStart(2, "0")).join("");
  }
  return null;
}

/** Word's 16 highlight colours. */
export const HIGHLIGHTS: Record<string, string> = {
  yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000", darkBlue: "#000080", darkCyan: "#008080",
  darkGreen: "#008000", darkMagenta: "#800080", darkRed: "#800000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#c0c0c0", black: "#000000", white: "#ffffff",
};

/** First family of a CSS font-family list, unquoted. */
export function firstFamily(v: string | null | undefined): string | null {
  if (!v) return null;
  const f = v.split(",")[0].trim().replace(/^['"]|['"]$/g, "");
  if (!f || /^(inherit|initial|serif|sans-serif|monospace|system-ui|-apple-system)$/i.test(f)) return null;
  return f;
}

export function dataUrlToBytes(url: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+)?((?:;[^;,]+)*?)(;base64)?,(.*)$/s.exec(url);
  if (!m) return null;
  const mime = (m[1] || "application/octet-stream").toLowerCase();
  if (m[3]) {
    const bin = atob(m[4].replace(/\s+/g, ""));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  }
  return { mime, bytes: new TextEncoder().encode(decodeURIComponent(m[4])) };
}
export function bytesToDataUrl(bytes: Uint8Array, mime: string) {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CH)));
  return `data:${mime};base64,${btoa(s)}`;
}
export function mimeFromExt(name: string) {
  const e = name.toLowerCase().replace(/^.*\./, "");
  return (
    { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", bmp: "image/bmp", webp: "image/webp", svg: "image/svg+xml", tif: "image/tiff", tiff: "image/tiff", emf: "image/emf", wmf: "image/wmf" } as Record<string, string>
  )[e] ?? "application/octet-stream";
}
export function sniffImage(b: Uint8Array): string | null {
  if (b[0] === 0x89 && b[1] === 0x50) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49) return "image/gif";
  if (b[0] === 0x42 && b[1] === 0x4d) return "image/bmp";
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57) return "image/webp";
  return null;
}
/** Natural pixel size from the file header (PNG, JPEG, GIF, BMP, WebP). */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const t = sniffImage(b);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  try {
    if (t === "image/png") return { w: dv.getUint32(16), h: dv.getUint32(20) };
    if (t === "image/gif") return { w: dv.getUint16(6, true), h: dv.getUint16(8, true) };
    if (t === "image/bmp") return { w: Math.abs(dv.getInt32(18, true)), h: Math.abs(dv.getInt32(22, true)) };
    if (t === "image/jpeg") {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) return null;
        const mk = b[i + 1];
        const len = dv.getUint16(i + 2);
        if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc) return { h: dv.getUint16(i + 5), w: dv.getUint16(i + 7) };
        i += 2 + len;
      }
    }
    if (t === "image/webp") {
      const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
      if (kind === "VP8 ") return { w: dv.getUint16(26, true) & 0x3fff, h: dv.getUint16(28, true) & 0x3fff };
      if (kind === "VP8L") {
        const v = dv.getUint32(21, true);
        return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 };
      }
      if (kind === "VP8X") return { w: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), h: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    }
  } catch {
    return null;
  }
  return null;
}

/** Tiny HTML tree used by the readers so they can build output without a DOM. */
export type HNode = string | { t: string; a?: Record<string, string | number | undefined | null>; c?: HNode[] };
const VOID = new Set(["br", "img", "hr"]);
export function h(t: string, a?: Record<string, string | number | undefined | null>, c?: HNode[]): HNode {
  return { t, a, c: c ?? [] };
}
export function toHtml(n: HNode | HNode[]): string {
  if (Array.isArray(n)) return n.map(toHtml).join("");
  if (typeof n === "string") return esc(n);
  const at = Object.entries(n.a ?? {})
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => ` ${k}="${esc(String(v))}"`)
    .join("");
  if (VOID.has(n.t)) return `<${n.t}${at}/>`;
  return `<${n.t}${at}>${toHtml(n.c ?? [])}</${n.t}>`;
}

/** Inline formatting of one run of text. Every reader produces these and `runHtml` turns them into canonical HTML. */
export type Marks = {
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean;
  sup?: boolean;
  sub?: boolean;
  code?: boolean;
  href?: string;
  color?: string;
  bg?: string;
  size?: number; // pt
  font?: string;
};
export const markKey = (m: Marks) => JSON.stringify([m.href ?? "", m.b ? 1 : 0, m.i ? 1 : 0, m.u ? 1 : 0, m.s ? 1 : 0, m.sup ? 1 : m.sub ? 2 : 0, m.code ? 1 : 0, m.color ?? "", m.bg ?? "", m.size ?? "", m.font ?? ""]);

/** Wrap inline children in canonical tags, outermost first: a > strong > em > u > s > sup/sub > code > span[style]. */
export function wrapMarks(m: Marks, inner: HNode[]): HNode[] {
  let c = inner;
  const st = styleStr({ "font-family": m.font ? quoteFamily(m.font) : null, "font-size": m.size ? `${m.size}pt` : null, color: m.color ?? null, "background-color": m.bg ?? null });
  if (st) c = [h("span", { style: st }, c)];
  if (m.code) c = [h("code", {}, c)];
  if (m.sup) c = [h("sup", {}, c)];
  else if (m.sub) c = [h("sub", {}, c)];
  if (m.s) c = [h("s", {}, c)];
  if (m.u) c = [h("u", {}, c)];
  if (m.i) c = [h("em", {}, c)];
  if (m.b) c = [h("strong", {}, c)];
  if (m.href) c = [h("a", { href: m.href }, c)];
  return c;
}
export function quoteFamily(f: string) {
  return /[\s,]/.test(f) ? `'${f.replace(/'/g, "")}'` : f;
}

/** Builds a block's inline content from runs, merging neighbours with the same marks. */
export class InlineBuilder {
  out: HNode[] = [];
  private lastKey = "";
  private last: HNode[] | null = null;
  add(text: string | HNode, m: Marks) {
    if (text === "") return;
    const key = markKey(m);
    if (key === this.lastKey && this.last && typeof text === "string" && typeof this.last[this.last.length - 1] === "string") {
      this.last[this.last.length - 1] = (this.last[this.last.length - 1] as string) + text;
      return;
    }
    if (key === this.lastKey && this.last) {
      this.last.push(text);
      return;
    }
    const inner: HNode[] = [text];
    const wrapped = wrapMarks(m, inner);
    this.out.push(...wrapped);
    this.lastKey = key;
    // no wrapper element: later runs with the same marks continue at the top level
    this.last = wrapped === inner || (wrapped.length === 1 && wrapped[0] === text) ? this.out : inner;
  }
  /** Plain node (br/img) without marks; breaks merging. */
  raw(n: HNode) {
    this.out.push(n);
    this.lastKey = "";
    this.last = null;
  }
  get empty() {
    return this.out.length === 0;
  }
}

/** Plain text of a node, ZWSP removed. */
export function textOf(n: Node): string {
  return (n.textContent ?? "").replace(/\u200B/g, "");
}
