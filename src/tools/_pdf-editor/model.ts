// Data model of the PDF editor. Everything is in "base visual" page points: the page as a
// viewer shows it with its own /Rotate applied, origin top-left, 1 unit = 1 pt. Rotations the
// user adds in the editor (PageRef.rot) are applied on top, at display and at export time.

export type FontKey = "Helvetica" | "Times" | "Courier";
export type Align = "start" | "center" | "end";
export type Kind = "text" | "rect" | "ellipse" | "line" | "arrow" | "ink" | "image" | "note" | "link" | "mark";
export type Role = "highlight" | "underline" | "strike" | "whiteout" | "redact" | "sign" | "highlighter";

export type Box = { x: number; y: number; w: number; h: number };

export type EdObj = Box & {
  id: string;
  page: string; // PageRef.id
  kind: Kind;
  role?: Role;
  rot?: number; // degrees, clockwise, around the box centre
  opacity?: number;
  // shapes
  fill?: string | null;
  stroke?: string | null;
  sw?: number; // stroke width
  dash?: boolean;
  // ink: points relative to (x, y)
  pts?: number[];
  // text
  text?: string;
  size?: number;
  font?: FontKey;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: Align;
  lh?: number; // line spacing multiplier
  ls?: number; // letter spacing in pt
  color?: string;
  bg?: string | null; // background box behind the text
  cover?: Box | null; // the original text this edit hides (stays put when the text moves)
  orig?: string; // the original words that were replaced
  // image
  src?: string;
  // link
  url?: string;
  dest?: string; // PageRef.id
};

export type PageRef = {
  id: string;
  src: number; // index into sources, -1 = blank page
  n: number; // 0-based page in the source
  w: number; // base visual width
  h: number;
  baseRot: number; // the page's own /Rotate (0 for blank)
  rot: number; // extra rotation added in the editor
};

export type DocState = {
  pages: PageRef[];
  objs: EdObj[];
  form: Record<string, string | boolean>;
};

export const EMPTY: DocState = { pages: [], objs: [], form: {} };

let seq = 0;
export const uid = (p = "o") => `${p}${Date.now().toString(36)}${(++seq).toString(36)}`;

export const CSS_FONT: Record<FontKey, string> = {
  Helvetica: "Helvetica, Arial, 'Liberation Sans', sans-serif",
  Times: "'Times New Roman', Times, 'Liberation Serif', serif",
  Courier: "'Courier New', Courier, 'Liberation Mono', monospace",
};

export const cssFont = (o: Pick<EdObj, "font" | "bold" | "italic">, size: number) => `${o.italic ? "italic " : ""}${o.bold ? "bold " : ""}${size}px ${CSS_FONT[o.font ?? "Helvetica"]}`;

/** Fraction of the font size from the top of a line box to its baseline. */
export const ASCENT = 0.8;

let mctx: CanvasRenderingContext2D | null = null;
function ctx() {
  mctx ??= document.createElement("canvas").getContext("2d")!;
  return mctx;
}

/** Width of one line of text in pt, including letter spacing. */
export function lineWidth(o: Pick<EdObj, "font" | "bold" | "italic" | "ls">, line: string, size: number) {
  const c = ctx();
  c.font = cssFont(o, size);
  return c.measureText(line).width + (o.ls ?? 0) * Math.max(0, [...line].length - 1);
}

/** Box size of a text object from its content. */
export function textSize(o: EdObj) {
  const size = o.size ?? 12;
  const lines = (o.text ?? "").split("\n");
  const w = Math.max(4, ...lines.map((l) => lineWidth(o, l, size)));
  const h = size + (lines.length - 1) * size * (o.lh ?? 1.2);
  return { w, h: Math.max(h, size) };
}

/** Recompute w/h of a text object after a content or style change. */
export function fitText(o: EdObj): EdObj {
  if (o.kind !== "text") return o;
  const s = textSize(o);
  return { ...o, w: s.w, h: s.h };
}

export const norm = (b: Box): Box => ({ x: Math.min(b.x, b.x + b.w), y: Math.min(b.y, b.y + b.h), w: Math.abs(b.w), h: Math.abs(b.h) });

/** Rotate (dx, dy) clockwise by deg in a y-down frame. */
export function rotPt(dx: number, dy: number, deg: number) {
  const a = (deg * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

/** Axis-aligned bounds of an object (rotation included). */
export function bounds(o: EdObj): Box {
  if (o.kind === "ink" && o.pts?.length) {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i + 1 < o.pts.length; i += 2) {
      x0 = Math.min(x0, o.pts[i] + o.x);
      x1 = Math.max(x1, o.pts[i] + o.x);
      y0 = Math.min(y0, o.pts[i + 1] + o.y);
      y1 = Math.max(y1, o.pts[i + 1] + o.y);
    }
    const p = (o.sw ?? 2) / 2;
    return { x: x0 - p, y: y0 - p, w: x1 - x0 + 2 * p, h: y1 - y0 + 2 * p };
  }
  const b = norm(o);
  if (!o.rot) return b;
  const cx = b.x + b.w / 2,
    cy = b.y + b.h / 2;
  const cs = [
    [-b.w / 2, -b.h / 2],
    [b.w / 2, -b.h / 2],
    [b.w / 2, b.h / 2],
    [-b.w / 2, b.h / 2],
  ].map(([x, y]) => rotPt(x, y, o.rot!));
  const xs = cs.map((p) => p.x + cx),
    ys = cs.map((p) => p.y + cy);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

export const rotatable = (o: EdObj) => o.kind === "text" || o.kind === "image" || o.kind === "rect" || o.kind === "ellipse";
export const resizable = (o: EdObj) => o.kind !== "note" && o.kind !== "ink";
export const isLineLike = (o: EdObj) => o.kind === "line" || o.kind === "arrow";

/** Display size of a page with the editor rotation applied. */
export function shownSize(p: PageRef) {
  const swap = p.rot % 180 !== 0;
  return { w: swap ? p.h : p.w, h: swap ? p.w : p.h };
}

export const intersects = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function hexOk(s: string) {
  return /^#[0-9a-f]{6}$/i.test(s);
}

export function rgbHex(r: number, g: number, b: number) {
  return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

/** Objects that change how the page is saved (redactions flatten it). */
export const pagesWithRedactions = (s: DocState) => new Set(s.objs.filter((o) => o.role === "redact").map((o) => o.page));
