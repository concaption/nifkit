// Slides editor document model. All coordinates and sizes are in points (1/72 inch), the native unit of
// PowerPoint (12700 EMU = 1 pt). A 16:9 deck is 960 x 540 pt. Pure data, no DOM: shared by the readers,
// writers, the DOM view and the canvas renderer.

export type Align = "left" | "center" | "right" | "justify";
export type Anchor = "top" | "middle" | "bottom";
export type Bullet = "none" | "disc" | "num";

export type Run = {
  text: string;
  b?: boolean;
  i?: boolean;
  u?: boolean;
  s?: boolean; // strike
  size?: number; // pt
  color?: string; // #rrggbb
  font?: string;
};

export type Para = {
  runs: Run[];
  align?: Align;
  bullet?: Bullet;
  level?: number; // 0..4
  lineHeight?: number; // multiplier, 1 = single
  /** Run style used when the paragraph is empty (size, colour, font for the caret). */
  end?: Omit<Run, "text">;
};

export type TextBody = {
  paras: Para[];
  anchor: Anchor;
  inset: number; // pt, left and right
  insetY?: number; // pt, top and bottom (defaults to inset)
  autofit?: boolean; // grow height to fit text
};

export type Shadow = { blur: number; dist: number; color: string };

export type Geom = "rect" | "roundRect" | "ellipse" | "triangle" | "diamond" | "star5" | "rightArrow" | "hexagon";

type Base = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number; // degrees clockwise
  opacity: number; // 0..1
  shadow?: Shadow | null;
  name?: string;
  /** Placeholder role from a layout. Empty placeholders show a hint while editing. */
  ph?: "title" | "subtitle" | "body" | "caption" | "image";
};

export type ShapeObj = Base & {
  kind: "shape";
  geom: Geom;
  fill: string | null;
  stroke: string | null;
  strokeW: number;
  dash?: "solid" | "dash" | "dot";
  radius?: number; // roundRect corner radius as fraction of min(w,h), 0..0.5
  flipH?: boolean;
  flipV?: boolean;
  text?: TextBody;
};

export type LineObj = Base & {
  kind: "line";
  stroke: string;
  strokeW: number;
  dash?: "solid" | "dash" | "dot";
  flipH?: boolean; // line runs from top-right to bottom-left
  flipV?: boolean;
  head?: boolean; // arrow at start
  tail?: boolean; // arrow at end
};

export type ImageObj = Base & {
  kind: "image";
  src: string; // data URL
  crop?: { l: number; t: number; r: number; b: number }; // fractions removed from each side
  stroke?: string | null;
  strokeW?: number;
  flipH?: boolean;
  flipV?: boolean;
};

export type Cell = { text: TextBody; fill?: string | null; span?: number; rowSpan?: number; merged?: boolean };
export type TableObj = Base & {
  kind: "table";
  colW: number[]; // pt, sum = w
  rowH: number[]; // pt, minimum heights
  cells: Cell[][];
  border: string;
  borderW: number;
};

export type GroupObj = Base & { kind: "group"; children: Obj[] };

export type Obj = ShapeObj | LineObj | ImageObj | TableObj | GroupObj;

export type Transition = { type: "none" | "fade" | "push" | "wipe" | "zoom"; dur: number /* seconds */ };

export type Slide = {
  id: string;
  objs: Obj[];
  bg: { color: string; image?: string | null };
  notes: string;
  hidden?: boolean;
  transition: Transition;
};

export type Theme = {
  id: string;
  name: string;
  bg: string;
  fg: string;
  muted: string;
  accent: string;
  accent2: string;
  head: string; // heading font
  body: string; // body font
};

export type Deck = {
  w: number;
  h: number;
  title: string;
  theme: Theme;
  slides: Slide[];
};

let counter = 0;
export function uid(p = "o") {
  counter = (counter + 1) % 1e6;
  return `${p}${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const FONTS = ["Arial", "Helvetica", "Calibri", "Georgia", "Times New Roman", "Trebuchet MS", "Verdana", "Tahoma", "Garamond", "Courier New", "Segoe UI", "Inter", "system-ui"];

/** CSS font stack with sensible fallbacks for a font name that may be missing on this device. */
export function fontStack(f?: string) {
  const name = f || "Arial";
  const serif = /georgia|times|garamond|cambria|serif|book|palatino/i.test(name) && !/sans/i.test(name);
  const mono = /courier|mono|consolas/i.test(name);
  const fb = mono ? "ui-monospace, monospace" : serif ? "Georgia, 'Times New Roman', serif" : "Arial, Helvetica, sans-serif";
  return `"${name.replace(/"/g, "")}", ${fb}`;
}

export const THEMES: Theme[] = [
  { id: "paper", name: "Paper", bg: "#ffffff", fg: "#1f2937", muted: "#6b7280", accent: "#2563eb", accent2: "#f59e0b", head: "Arial", body: "Arial" },
  { id: "midnight", name: "Midnight", bg: "#0f172a", fg: "#f8fafc", muted: "#94a3b8", accent: "#38bdf8", accent2: "#a78bfa", head: "Trebuchet MS", body: "Verdana" },
  { id: "editorial", name: "Editorial", bg: "#faf7f2", fg: "#292524", muted: "#78716c", accent: "#b45309", accent2: "#0f766e", head: "Georgia", body: "Georgia" },
  { id: "forest", name: "Forest", bg: "#f0fdf4", fg: "#14532d", muted: "#4d7c0f", accent: "#16a34a", accent2: "#ca8a04", head: "Tahoma", body: "Verdana" },
  { id: "coral", name: "Coral", bg: "#fff7ed", fg: "#431407", muted: "#9a3412", accent: "#ea580c", accent2: "#db2777", head: "Trebuchet MS", body: "Arial" },
  { id: "mono", name: "Mono", bg: "#111111", fg: "#eeeeee", muted: "#9ca3af", accent: "#facc15", accent2: "#f43f5e", head: "Courier New", body: "Arial" },
];

export const SIZES = [
  { id: "16:9", w: 960, h: 540 },
  { id: "4:3", w: 720, h: 540 },
  { id: "16:10", w: 864, h: 540 },
  { id: "A4", w: 841.89, h: 595.28 },
];

export function para(text: string, run: Omit<Run, "text"> = {}, extra: Partial<Para> = {}): Para {
  return { runs: [{ text, ...run }], end: { ...run }, ...extra };
}

export function textBody(paras: Para[], extra: Partial<TextBody> = {}): TextBody {
  return { paras: paras.length ? paras : [para("")], anchor: "top", inset: 7.2, ...extra };
}

export function plainText(tb?: TextBody) {
  return tb ? tb.paras.map((p) => p.runs.map((r) => r.text).join("")).join("\n") : "";
}

export function isEmptyText(tb?: TextBody) {
  return !tb || tb.paras.every((p) => p.runs.every((r) => !r.text));
}

export function textBox(x: number, y: number, w: number, h: number, paras: Para[], extra: Partial<ShapeObj> = {}, body: Partial<TextBody> = {}): ShapeObj {
  return { id: uid(), kind: "shape", geom: "rect", x, y, w, h, rot: 0, opacity: 1, fill: null, stroke: null, strokeW: 1, text: textBody(paras, body), ...extra };
}

export function shape(geom: Geom, x: number, y: number, w: number, h: number, theme: Theme): ShapeObj {
  return {
    id: uid(),
    kind: "shape",
    geom,
    x,
    y,
    w,
    h,
    rot: 0,
    opacity: 1,
    fill: theme.accent,
    stroke: null,
    strokeW: 1.5,
    radius: geom === "roundRect" ? 0.16 : undefined,
    text: textBody([para("", { color: "#ffffff", size: 18, font: theme.body }, { align: "center" })], { anchor: "middle" }),
  };
}

export function line(x: number, y: number, w: number, h: number, theme: Theme, arrow = false): LineObj {
  return { id: uid(), kind: "line", x, y, w, h, rot: 0, opacity: 1, stroke: theme.fg, strokeW: 2, tail: arrow };
}

export function table(rows: number, cols: number, x: number, y: number, w: number, theme: Theme): TableObj {
  const rh = 32;
  const colW = Array.from({ length: cols }, () => w / cols);
  const cells: Cell[][] = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, () => ({
      text: textBody([para("", { size: 14, font: theme.body, color: r === 0 ? "#ffffff" : theme.fg, b: r === 0 })], { inset: 5, anchor: "middle" }),
      fill: r === 0 ? theme.accent : r % 2 ? null : mix(theme.accent, theme.bg, 0.88),
    })),
  );
  return { id: uid(), kind: "table", x, y, w, h: rh * rows, rot: 0, opacity: 1, colW, rowH: Array(rows).fill(rh), cells, border: mix(theme.fg, theme.bg, 0.7), borderW: 1 };
}

export function emptySlide(theme: Theme): Slide {
  return { id: uid("s"), objs: [], bg: { color: theme.bg }, notes: "", transition: { type: "none", dur: 0.5 } };
}

export const LAYOUTS = ["title", "titleContent", "twoCol", "section", "imageCaption", "titleOnly", "blank"] as const;
export type LayoutId = (typeof LAYOUTS)[number];

/** Build a slide from a layout. Placeholder text is empty: the editor shows hints. */
export function layoutSlide(layout: LayoutId, deck: Pick<Deck, "w" | "h" | "theme">): Slide {
  const { w: W, h: H, theme: th } = deck;
  const s = emptySlide(th);
  const m = W * 0.065;
  const head = (size: number, extra: Partial<Para> = {}) => [para("", { size, b: true, color: th.fg, font: th.head }, extra)];
  const body = (size: number, bullet: Bullet = "disc") => [para("", { size, color: th.fg, font: th.body }, { bullet })];
  const auto = { autofit: false };
  switch (layout) {
    case "title":
      s.objs.push(textBox(m, H * 0.3, W - 2 * m, H * 0.22, head(44, { align: "center" }), { ph: "title" }, { anchor: "bottom", ...auto }));
      s.objs.push(textBox(m, H * 0.55, W - 2 * m, H * 0.14, [para("", { size: 22, color: th.muted, font: th.body }, { align: "center" })], { ph: "subtitle" }, auto));
      break;
    case "section":
      s.objs.push(shape("rect", 0, H * 0.62, W, 6, th));
      (s.objs[0] as ShapeObj).text = undefined;
      s.objs.push(textBox(m, H * 0.36, W - 2 * m, H * 0.24, head(40), { ph: "title" }, { anchor: "bottom", ...auto }));
      s.objs.push(textBox(m, H * 0.66, W - 2 * m, H * 0.12, [para("", { size: 20, color: th.muted, font: th.body })], { ph: "subtitle" }, auto));
      break;
    case "titleContent":
      s.objs.push(textBox(m, H * 0.06, W - 2 * m, H * 0.17, head(34), { ph: "title" }, { anchor: "middle", ...auto }));
      s.objs.push(textBox(m, H * 0.26, W - 2 * m, H * 0.64, body(22), { ph: "body" }, auto));
      break;
    case "twoCol": {
      const cw = (W - 2 * m - m * 0.5) / 2;
      s.objs.push(textBox(m, H * 0.06, W - 2 * m, H * 0.17, head(34), { ph: "title" }, { anchor: "middle", ...auto }));
      s.objs.push(textBox(m, H * 0.26, cw, H * 0.64, body(20), { ph: "body" }, auto));
      s.objs.push(textBox(m + cw + m * 0.5, H * 0.26, cw, H * 0.64, body(20), { ph: "body" }, auto));
      break;
    }
    case "imageCaption": {
      const iw = W * 0.55;
      s.objs.push({ ...shape("rect", m, H * 0.1, iw, H * 0.8, th), fill: mix(th.accent, th.bg, 0.85), ph: "image", text: textBody([para("", { size: 16, color: th.muted, font: th.body }, { align: "center" })], { anchor: "middle" }) });
      s.objs.push(textBox(m * 2 + iw, H * 0.1, W - iw - 3 * m, H * 0.2, head(28), { ph: "title" }, { anchor: "bottom", ...auto }));
      s.objs.push(textBox(m * 2 + iw, H * 0.33, W - iw - 3 * m, H * 0.57, [para("", { size: 18, color: th.fg, font: th.body })], { ph: "caption" }, auto));
      break;
    }
    case "titleOnly":
      s.objs.push(textBox(m, H * 0.06, W - 2 * m, H * 0.17, head(34), { ph: "title" }, { anchor: "middle", ...auto }));
      break;
    case "blank":
      break;
  }
  return s;
}

export function newDeck(theme: Theme, size = SIZES[0], title = ""): Deck {
  const d: Deck = { w: size.w, h: size.h, title, theme, slides: [] };
  d.slides.push(layoutSlide("title", d));
  return d;
}

// ---------- colour helpers ----------

export function hexToRgb(hex: string): [number, number, number] {
  let h = (hex || "#000").replace("#", "");
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number) {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Mix a towards b by t (0 = a, 1 = b). */
export function mix(a: string, b: string, t: number) {
  const x = hexToRgb(a),
    y = hexToRgb(b);
  return rgbToHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

export function normHex(c: string | null | undefined): string | null {
  if (!c) return null;
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(c.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, (x) => x + x) : m[1];
  return `#${h.toLowerCase()}`;
}

// ---------- geometry helpers ----------

export type Box = { x: number; y: number; w: number; h: number };

/** Axis-aligned bounds of a possibly rotated object. */
export function bounds(o: Box & { rot?: number }): Box {
  const r = (((o.rot ?? 0) % 360) * Math.PI) / 180;
  if (!r) return { x: o.x, y: o.y, w: o.w, h: o.h };
  const c = Math.abs(Math.cos(r)),
    s = Math.abs(Math.sin(r));
  const w = o.w * c + o.h * s,
    h = o.w * s + o.h * c;
  return { x: o.x + o.w / 2 - w / 2, y: o.y + o.h / 2 - h / 2, w, h };
}

export function unionBox(list: Box[]): Box | null {
  if (!list.length) return null;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const b of list) {
    x0 = Math.min(x0, b.x);
    y0 = Math.min(y0, b.y);
    x1 = Math.max(x1, b.x + b.w);
    y1 = Math.max(y1, b.y + b.h);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Deep clone with fresh ids (for paste / duplicate). */
export function cloneObj<T extends Obj>(o: T, dx = 0, dy = 0): T {
  const c = JSON.parse(JSON.stringify(o)) as T;
  const walk = (x: Obj) => {
    x.id = uid();
    x.x += dx;
    x.y += dy;
    if (x.kind === "group") x.children.forEach(walk);
  };
  walk(c);
  return c;
}

export function cloneSlide(s: Slide): Slide {
  return { ...JSON.parse(JSON.stringify(s)), id: uid("s"), objs: s.objs.map((o) => cloneObj(o)) };
}

/** Move/scale every child of a group to follow a new group box. */
export function fitGroup(g: GroupObj, nb: Box): GroupObj {
  const sx = g.w ? nb.w / g.w : 1,
    sy = g.h ? nb.h / g.h : 1;
  const map = (o: Obj): Obj => {
    const n = { ...o, x: nb.x + (o.x - g.x) * sx, y: nb.y + (o.y - g.y) * sy, w: o.w * sx, h: o.h * sy } as Obj;
    if (n.kind === "group") n.children = (o as GroupObj).children.map(map);
    if (n.kind === "table") {
      n.colW = n.colW.map((v) => v * sx);
      n.rowH = n.rowH.map((v) => v * sy);
    }
    return n;
  };
  return { ...g, ...nb, children: g.children.map(map) };
}

export function groupOf(objs: Obj[]): GroupObj {
  const b = unionBox(objs.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h })))!;
  return { id: uid(), kind: "group", ...b, rot: 0, opacity: 1, children: objs };
}

/** Ungroup: children keep their positions; the group's rotation is folded in around the group centre. */
export function ungroup(g: GroupObj): Obj[] {
  if (!g.rot) return g.children.map((c) => ({ ...c, opacity: c.opacity * g.opacity }));
  const cx = g.x + g.w / 2,
    cy = g.y + g.h / 2;
  const r = (g.rot * Math.PI) / 180;
  return g.children.map((c) => {
    const ox = c.x + c.w / 2 - cx,
      oy = c.y + c.h / 2 - cy;
    const nx = cx + ox * Math.cos(r) - oy * Math.sin(r),
      ny = cy + ox * Math.sin(r) + oy * Math.cos(r);
    return { ...c, x: nx - c.w / 2, y: ny - c.h / 2, rot: (c.rot + g.rot) % 360, opacity: c.opacity * g.opacity };
  });
}

/** Recompute a table's total size from its column widths and row heights. */
export function tableSize(t: TableObj): TableObj {
  return { ...t, w: t.colW.reduce((a, b) => a + b, 0), h: t.rowH.reduce((a, b) => a + b, 0) };
}
