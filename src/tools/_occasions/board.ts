// Vision board: data model, automatic layouts and the canvas renderer (the same code draws the editor and the export).
// Units: the board is 1000 wide and 1000 * h / w tall. Items keep their top-left corner, size and rotation.
import { fitText } from "./text";

export const BW = 1000;
export const FRAMES = ["none", "rounded", "white", "polaroid", "tape", "circle"] as const;
export const BACKDROPS = ["plain", "gradient", "dots", "grid", "cork", "linen"] as const;
export const LAYOUTS = ["rows", "columns", "grid", "focus", "scatter"] as const;
export type Frame = (typeof FRAMES)[number];
export type Backdrop = (typeof BACKDROPS)[number];
export type LayoutId = (typeof LAYOUTS)[number];

export type Item = {
  id: string;
  kind: "photo" | "text";
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  /** photo */
  photo?: string;
  ratio?: number;
  zoom?: number;
  ox?: number;
  oy?: number;
  /** text */
  text?: string;
  font?: string;
  bold?: boolean;
  italic?: boolean;
  align?: "left" | "center" | "right";
  color?: string;
  fill?: string | null;
};
export type Board = { v: 1; size: string; backdrop: Backdrop; c1: string; c2: string; frame: Frame; gap: number; radius: number; shadow: boolean; layout: LayoutId; items: Item[] };

/** Pixels for export; mm for print PDFs. */
export const SIZES: Record<string, { w: number; h: number; mm?: [number, number] }> = {
  phone: { w: 1290, h: 2796 },
  tablet: { w: 2048, h: 2732 },
  desktop: { w: 2560, h: 1440 },
  square: { w: 2400, h: 2400 },
  story: { w: 1080, h: 1920 },
  a4l: { w: 3508, h: 2480, mm: [297, 210] },
  a4: { w: 2480, h: 3508, mm: [210, 297] },
  a3l: { w: 4667, h: 3300, mm: [420, 297] },
  letterl: { w: 3300, h: 2550, mm: [279.4, 215.9] },
  poster: { w: 3300, h: 4400, mm: [457.2, 609.6] },
};
export const boardH = (size: string) => (BW * SIZES[size].h) / SIZES[size].w;

export const THEMES: { id: string; backdrop: Backdrop; c1: string; c2: string; ink: string; card: string; accent: string }[] = [
  { id: "linen", backdrop: "linen", c1: "#f4efe6", c2: "#e8dfd0", ink: "#3b332b", card: "#fffdf8", accent: "#b4532a" },
  { id: "blush", backdrop: "gradient", c1: "#fde8ea", c2: "#f7cfd8", ink: "#5b2333", card: "#fff7f8", accent: "#c2456b" },
  { id: "sage", backdrop: "plain", c1: "#dfe7dc", c2: "#c7d5c3", ink: "#26382b", card: "#f8fbf6", accent: "#3f7050" },
  { id: "ocean", backdrop: "gradient", c1: "#d9ecf5", c2: "#9cc9de", ink: "#12384c", card: "#f6fbfd", accent: "#1f7a9c" },
  { id: "night", backdrop: "dots", c1: "#141a2e", c2: "#34406b", ink: "#f3f0e4", card: "#1f2745", accent: "#e8bd5b" },
  { id: "cork", backdrop: "cork", c1: "#c99a63", c2: "#a87842", ink: "#33261a", card: "#fff8c9", accent: "#a33327" },
  { id: "mono", backdrop: "grid", c1: "#ffffff", c2: "#e5e5e5", ink: "#171717", card: "#f5f5f5", accent: "#171717" },
];

/** Small repeatable random numbers, so a layout can be reshuffled on purpose and never by accident. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rect = { x: number; y: number; w: number; h: number };
const aspect = (i: Item) => (i.kind === "photo" ? Math.min(2.2, Math.max(0.45, i.ratio ?? 1)) : 1.5);

/** Justified rows that fill W x H exactly (photos are cropped a little rather than leaving holes). */
function rowsFill(ratios: number[], W: number, H: number, gap: number): Rect[] {
  const n = ratios.length;
  let best: { cost: number; rows: number[][] } | null = null;
  for (let r = 1; r <= n; r++) {
    const target = ratios.reduce((a, b) => a + b, 0) / r;
    const rows: number[][] = [[]];
    let sum = 0;
    ratios.forEach((a, i) => {
      const left = r - rows.length;
      if (rows[rows.length - 1].length && left > 0 && (sum + a / 2 > target || n - i <= left)) {
        rows.push([]);
        sum = 0;
      }
      rows[rows.length - 1].push(i);
      sum += a;
    });
    const natural = rows.reduce((h, row) => h + (W - gap * (row.length - 1)) / row.reduce((a, i) => a + ratios[i], 0), gap * (rows.length - 1));
    const cost = Math.abs(Math.log(natural / H));
    if (!best || cost < best.cost) best = { cost, rows };
  }
  const rows = best!.rows;
  const hs = rows.map((row) => (W - gap * (row.length - 1)) / row.reduce((a, i) => a + ratios[i], 0));
  const k = (H - gap * (rows.length - 1)) / hs.reduce((a, b) => a + b, 0);
  const out: Rect[] = [];
  let y = 0;
  rows.forEach((row, ri) => {
    const sum = row.reduce((a, i) => a + ratios[i], 0);
    let x = 0;
    for (const i of row) {
      const w = ((W - gap * (row.length - 1)) * ratios[i]) / sum;
      out[i] = { x, y, w, h: hs[ri] * k };
      x += w + gap;
    }
    y += hs[ri] * k + gap;
  });
  return out;
}

function layoutRects(ratios: number[], W: number, H: number, id: LayoutId, gap: number): Rect[] {
  const n = ratios.length;
  if (!n) return [];
  if (id === "rows") return rowsFill(ratios, W, H, gap);
  if (id === "columns") return rowsFill(ratios.map((a) => 1 / a), H, W, gap).map((r) => ({ x: r.y, y: r.x, w: r.h, h: r.w }));
  if (id === "focus" && n >= 3) {
    // A big centre with the rest in strips above and below.
    const top = Math.ceil((n - 1) / 2);
    const rest = ratios.slice(1);
    const sh = (H - 2 * gap) * 0.26;
    const strip = (rs: number[], y: number) => rowsFillOne(rs, W, sh, gap).map((r) => ({ ...r, y }));
    return [{ x: 0, y: sh + gap, w: W, h: H - 2 * (sh + gap) }, ...strip(rest.slice(0, top), 0), ...strip(rest.slice(top), H - sh)];
  }
  // Even grid; the last row stretches to fill.
  let cols = 1;
  let bestCost = Infinity;
  for (let c = 1; c <= n; c++) {
    const r = Math.ceil(n / c);
    const cost = Math.abs(Math.log(W / c / (H / r))) + (c * r - n) * 0.08;
    if (cost < bestCost) [cols, bestCost] = [c, cost];
  }
  const rows = Math.ceil(n / cols);
  const ch = (H - gap * (rows - 1)) / rows;
  return ratios.map((_, i) => {
    const r = Math.floor(i / cols);
    const inRow = r === rows - 1 ? n - cols * (rows - 1) : cols;
    const cw = (W - gap * (inRow - 1)) / inRow;
    return { x: (i % cols) * (cw + gap), y: r * (ch + gap), w: cw, h: ch };
  });
}
function rowsFillOne(rs: number[], W: number, h: number, gap: number): Rect[] {
  const sum = rs.reduce((a, b) => a + b, 0);
  let x = 0;
  return rs.map((a) => {
    const w = ((W - gap * (rs.length - 1)) * a) / sum;
    const r = { x, y: 0, w, h };
    x += w + gap;
    return r;
  });
}

export function arrange(items: Item[], size: string, id: LayoutId, gap: number, seed = 1): Item[] {
  const H = boardH(size);
  const m = Math.max(gap, 18);
  const rand = rng(seed);
  const loose = id === "scatter";
  const rects = layoutRects(items.map(aspect), BW - 2 * m, H - 2 * m, id, loose ? 0 : gap);
  return items.map((it, i) => {
    const r = rects[i];
    if (!loose) return { ...it, x: r.x + m, y: r.y + m, w: r.w, h: r.h, rot: 0 };
    // Scrapbook: keep each item's own shape and tilt it. Word cards stay inside their own place, tilt included, so
    // nothing hides the words; photos may reach a little over their neighbours' edges.
    const text = it.kind === "text";
    const a = aspect(it);
    const rot = Math.round((rand() - 0.5) * (text ? 8 : 16));
    const s = Math.abs(Math.sin((rot * Math.PI) / 180));
    const c = Math.cos((rot * Math.PI) / 180);
    const grow = text ? 0.98 : 1.03;
    // Width whose tilted outline still fits the place.
    const w = Math.min((r.w * grow) / (c + s / a), (r.h * grow) / (s + c / a), (BW - 12) / (c + s / a), (H - 12) / (s + c / a));
    const h = w / a;
    const bw = w * c + h * s;
    const bh = w * s + h * c;
    const cx = m + r.x + r.w / 2 + (rand() - 0.5) * Math.max(0, r.w - bw);
    const cy = m + r.y + r.h / 2 + (rand() - 0.5) * Math.max(0, r.h - bh);
    const x = Math.min(BW - 6 - bw / 2, Math.max(6 + bw / 2, cx)) - w / 2;
    const y = Math.min(H - 6 - bh / 2, Math.max(6 + bh / 2, cy)) - h / 2;
    return { ...it, x, y, w, h, rot };
  });
}

/** Keep every item's place when the board changes shape. */
export function refit(items: Item[], from: string, to: string): Item[] {
  const k = boardH(to) / boardH(from);
  return items.map((i) => {
    const s = i.rot ? Math.min(1, k) : 1;
    const h = i.rot ? i.h * s : i.h * k;
    const w = i.w * s;
    return { ...i, w, h, x: i.x + (i.w - w) / 2, y: (i.y + i.h / 2) * k - h / 2 };
  });
}

export type Pics = Record<string, { src: CanvasImageSource; w: number; h: number }>;

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

function backdrop(g: CanvasRenderingContext2D, b: Board, H: number) {
  g.fillStyle = b.c1;
  if (b.backdrop === "gradient") {
    const gr = g.createLinearGradient(0, 0, BW, H);
    gr.addColorStop(0, b.c1);
    gr.addColorStop(1, b.c2);
    g.fillStyle = gr;
  }
  g.fillRect(0, 0, BW, H);
  g.fillStyle = g.strokeStyle = b.c2;
  if (b.backdrop === "dots") {
    for (let y = 16; y < H; y += 32)
      for (let x = 16; x < BW; x += 32) {
        g.beginPath();
        g.arc(x, y, 2.6, 0, 7);
        g.fill();
      }
  } else if (b.backdrop === "grid" || b.backdrop === "linen") {
    const step = b.backdrop === "grid" ? 40 : 6;
    g.lineWidth = b.backdrop === "grid" ? 1.4 : 0.7;
    g.globalAlpha = b.backdrop === "grid" ? 1 : 0.7;
    g.beginPath();
    for (let x = step / 2; x < BW; x += step) (g.moveTo(x, 0), g.lineTo(x, H));
    for (let y = step / 2; y < H; y += step) (g.moveTo(0, y), g.lineTo(BW, y));
    g.stroke();
    g.globalAlpha = 1;
  } else if (b.backdrop === "cork") {
    const r = rng(7);
    for (let i = 0; i < (H * BW) / 420; i++) {
      g.globalAlpha = 0.15 + r() * 0.4;
      g.beginPath();
      g.ellipse(r() * BW, r() * H, 1 + r() * 3.4, 1 + r() * 2, r() * 3, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }
}

/** Draw the board. `k` = output pixels per board unit. */
export function drawBoard(g: CanvasRenderingContext2D, b: Board, k: number, pics: Pics) {
  const H = boardH(b.size);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.imageSmoothingQuality = "high";
  backdrop(g, b, H);
  for (const it of b.items) {
    g.save();
    g.translate(it.x + it.w / 2, it.y + it.h / 2);
    g.rotate((it.rot * Math.PI) / 180);
    const { w, h } = it;
    const x = -w / 2;
    const y = -h / 2;
    const text = it.kind === "text";
    const f = text && b.frame !== "tape" && b.frame !== "rounded" ? "none" : b.frame;
    const circle = f === "circle";
    const pad = f === "white" ? Math.min(w, h) * 0.05 : f === "polaroid" ? Math.min(w, h) * 0.06 : 0;
    const foot = f === "polaroid" ? Math.min(w, h) * 0.13 : 0;
    const rad = f === "rounded" ? b.radius : text ? Math.min(b.radius, 10) : 0;
    const outline = () => {
      if (circle) {
        g.beginPath();
        g.ellipse(0, 0, Math.min(w, h) / 2, Math.min(w, h) / 2, 0, 0, 7);
      } else roundRect(g, x, y, w, h, rad);
    };
    const solid = !text || !!it.fill;
    if (solid) {
      g.save();
      if (b.shadow) {
        // Canvas shadows ignore the transform, so scale them by hand.
        g.shadowColor = "rgba(0,0,0,.28)";
        g.shadowBlur = 14 * k;
        g.shadowOffsetY = 5 * k;
      }
      g.fillStyle = text ? it.fill! : pad ? "#ffffff" : "#d8d4cc";
      outline();
      g.fill();
      g.restore();
    }
    if (text) {
      const p = Math.min(w, h) * (it.fill ? 0.12 : 0.03);
      fitText(g, it.text ?? "", x + p, y + p, w - 2 * p, h - 2 * p, { font: it.font ?? "sans-serif", bold: it.bold, italic: it.italic, align: it.align ?? "center", color: it.color ?? "#222222", lh: 1.22 });
    } else {
      const pic = it.photo ? pics[it.photo] : undefined;
      g.save();
      if (pad) roundRect(g, x + pad, y + pad, w - 2 * pad, h - 2 * pad - foot, 0);
      else outline();
      g.clip();
      if (pic) {
        const bw = w - 2 * pad;
        const bh = h - 2 * pad - foot;
        const s = Math.max(bw / pic.w, bh / pic.h) * (it.zoom ?? 1);
        const ex = (pic.w * s - bw) / 2;
        const ey = (pic.h * s - bh) / 2;
        g.drawImage(pic.src, -(pic.w * s) / 2 + ex * (it.ox ?? 0), y + pad + bh / 2 - (pic.h * s) / 2 + ey * (it.oy ?? 0), pic.w * s, pic.h * s);
      }
      g.restore();
    }
    if (f === "tape") {
      g.translate(0, y);
      g.rotate(-0.05);
      g.fillStyle = "rgba(250,236,180,.85)";
      const tw = Math.min(110, w * 0.36);
      g.fillRect(-tw / 2, -13, tw, 26);
    }
    g.restore();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
}
