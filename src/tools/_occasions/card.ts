// Greeting card logic: occasions, sizes, folding and page plans, and drawing of each panel.
import { drawMotif, drawPattern, drawScene, ARTS, type ArtId, type Ink } from "./cardart";
import { fitText, isRtl, type TextStyle } from "./text";

export const OCCASIONS = ["birthday", "newyear", "christmas", "eid", "diwali", "lunar", "valentine", "wedding", "baby", "graduation", "thanks", "getwell", "congrats", "blank"] as const;
export type Occasion = (typeof OCCASIONS)[number];

export const PALETTES = [
  { id: "party", bg: "#fff6ec", ink: "#3a2540", a: ["#ff6b5e", "#ffb52e", "#3aa6a0"] },
  { id: "blush", bg: "#fdecef", ink: "#5a2036", a: ["#d6446f", "#f29cab", "#c98b3c"] },
  { id: "forest", bg: "#f7f3e8", ink: "#1f3a2b", a: ["#2f6b4a", "#c0392f", "#d9a441"] },
  { id: "night", bg: "#141b3c", ink: "#fbf3da", a: ["#f0c25a", "#7f9cf0", "#e2727e"] },
  { id: "emerald", bg: "#0f3d36", ink: "#fbf1d6", a: ["#e9c268", "#6fc3a8", "#f3e2b3"] },
  { id: "marigold", bg: "#4a1236", ink: "#fff0d9", a: ["#f79a2b", "#ffd15c", "#e2487f"] },
  { id: "lucky", bg: "#b3201f", ink: "#fff1d0", a: ["#f6c453", "#e8452f", "#ffe3a0"] },
  { id: "sky", bg: "#e4f2fa", ink: "#1b3b57", a: ["#4a90c4", "#f4b942", "#ef8a80"] },
  { id: "sage", bg: "#eef2ea", ink: "#2c3d31", a: ["#6f9476", "#d99a6c", "#b8c79a"] },
  { id: "mono", bg: "#ffffff", ink: "#1c1c1c", a: ["#1c1c1c", "#8a8a8a", "#c9c9c9"] },
] as const;
export type PaletteId = (typeof PALETTES)[number]["id"];

const DEFAULTS: Record<Occasion, [ArtId, PaletteId, FontId]> = {
  birthday: ["balloons", "party", "pacifico"],
  newyear: ["fireworks", "night", "righteous"],
  christmas: ["tree", "forest", "playfair-display"],
  eid: ["crescent", "emerald", "playfair-display"],
  diwali: ["diyas", "marigold", "pacifico"],
  lunar: ["lanterns", "lucky", "righteous"],
  valentine: ["hearts", "blush", "pacifico"],
  wedding: ["rings", "sage", "playfair-display"],
  baby: ["moon", "sky", "comfortaa"],
  graduation: ["cap", "sky", "montserrat"],
  thanks: ["flowers", "blush", "caveat"],
  getwell: ["sun", "sky", "comfortaa"],
  congrats: ["stars", "party", "righteous"],
  blank: ["none", "mono", "playfair-display"],
};

export const LAYOUTS = ["top", "bottom", "plate", "frame", "simple"] as const;
export type Layout = (typeof LAYOUTS)[number];
export const FONTS = ["pacifico", "caveat", "playfair-display", "montserrat", "comfortaa", "righteous", "bebas-neue"] as const;
export type FontId = (typeof FONTS)[number];
/** File weight, fallback fonts (also used for letters the font does not have). */
export const FONT: Record<FontId, [number, string]> = {
  pacifico: [400, 'cursive, "Noto Sans", system-ui, sans-serif'],
  caveat: [700, 'cursive, "Noto Sans", system-ui, sans-serif'],
  "playfair-display": [700, 'Georgia, "Noto Serif", serif'],
  montserrat: [700, 'system-ui, "Noto Sans", sans-serif'],
  comfortaa: [700, 'system-ui, "Noto Sans", sans-serif'],
  righteous: [400, 'system-ui, "Noto Sans", sans-serif'],
  "bebas-neue": [400, 'Impact, system-ui, "Noto Sans", sans-serif'],
};
/** Line height: the tall loops of the script font need more room. */
export const lead = (f: FontId) => (f === "pacifico" ? 1.6 : f === "bebas-neue" ? 1.1 : 1.22);
/** Fonts without Vietnamese letters, and the closest one that has them. */
const VIET: Partial<Record<FontId, FaceName>> = { caveat: "patrick-hand", righteous: "comfortaa", "bebas-neue": "montserrat" };
export type FaceName = FontId | "patrick-hand";
/**
 * The font that can write a whole text, so one word never mixes two fonts: another card font for Vietnamese, or null
 * (the device's own font) for text without any Latin letters.
 */
export function faceFor(f: FontId, s: string): FaceName | null {
  if (/[^\p{Script=Latin}\P{L}]/u.test(s) && !/\p{Script=Latin}/u.test(s)) return null;
  return /[\u01a0\u01a1\u01af\u01b0\u1ea0-\u1ef9]/.test(s) ? (VIET[f] ?? f) : f;
}
export function fontStack(f: FontId, s: string) {
  const face = faceFor(f, s);
  return face ? `"nk-card-${face}", ${FONT[f][1]}` : FONT[f][1];
}

export const SIZES = ["half", "quarter", "5x7", "a6", "square", "wide"] as const;
export type SizeId = (typeof SIZES)[number];
export type PaperId = "a4" | "letter";
export const PAPER: Record<PaperId, [number, number]> = { a4: [210, 297], letter: [215.9, 279.4] };
export const PHOTO_SHAPES = ["full", "circle", "arch", "rounded"] as const;
export type PhotoShape = (typeof PHOTO_SHAPES)[number];

export type CardDoc = {
  v: 1;
  occasion: Occasion;
  title: string;
  sub: string;
  left: string;
  dear: string;
  message: string;
  sign: string;
  back: string;
  names: string;
  art: ArtId;
  seed: number;
  palette: PaletteId;
  /** Own colours over the palette; "" = the palette's. */
  bg: string;
  ink: string;
  layout: Layout;
  font: FontId;
  body: FontId;
  scale: number;
  align: "start" | "center";
  size: SizeId;
  paper: PaperId;
  tint: boolean;
  corner: boolean;
  photo: string;
  shape: PhotoShape;
  zoom: number;
  px: number;
  py: number;
};

export const TEXTS = ["title", "sub", "left", "dear", "message", "sign", "back"] as const;
type Str = Record<string, string>;

/** The texts an occasion starts with. */
export function textsFor(o: Occasion, t: Str) {
  return { title: t[`title_${o}`] ?? "", sub: t[`sub_${o}`] ?? "", message: (t[`msg_${o}`] ?? "").split("|")[0].trim() };
}
export const messagesFor = (o: Occasion, t: Str) => (t[`msg_${o}`] ?? "").split("|").map((x) => x.trim()).filter(Boolean);

export function newCard(t: Str, occasion: Occasion = "birthday"): CardDoc {
  const [art, palette, font] = DEFAULTS[occasion];
  return { v: 1, occasion, ...textsFor(occasion, t), left: "", dear: t.dearDefault ?? "", sign: t.signDefault ?? "", back: "", names: "", art, seed: 1, palette, bg: "", ink: "", layout: "top", font, body: "caveat", scale: 100, align: "center", size: "half", paper: "a4", tint: false, corner: true, photo: "", shape: "circle", zoom: 1, px: 0.5, py: 0.5 };
}

/** Change the occasion: new art, colours and font. Texts the user typed stay; untouched ones follow the occasion. */
export function switchOccasion(d: CardDoc, o: Occasion, t: Str): CardDoc {
  const [art, palette, font] = DEFAULTS[o];
  const next = textsFor(o, t);
  const old = textsFor(d.occasion, t);
  const own = (k: "title" | "sub") => d[k].trim() !== "" && d[k] !== old[k];
  const ownMsg = d.message.trim() !== "" && !messagesFor(d.occasion, t).includes(d.message);
  return { ...d, occasion: o, art, palette, font, bg: "", ink: "", title: own("title") ? d.title : next.title, sub: own("sub") ? d.sub : next.sub, message: ownMsg ? d.message : next.message };
}

export const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);
export const text = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
export const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : "");
export const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

export function parseCard(v: unknown): CardDoc | null {
  const o = v as Partial<CardDoc> | null;
  if (!o || typeof o !== "object" || o.v !== 1 || !OCCASIONS.includes(o.occasion as Occasion)) return null;
  return {
    v: 1,
    occasion: o.occasion as Occasion,
    title: text(o.title, 120),
    sub: text(o.sub, 160),
    left: text(o.left, 800),
    dear: text(o.dear, 120),
    message: text(o.message, 1500),
    sign: text(o.sign, 200),
    back: text(o.back, 160),
    names: text(o.names, 3000),
    art: pick(ARTS, o.art, "none"),
    seed: Math.round(clamp(o.seed, 1, 1e6, 1)),
    palette: pick(PALETTES.map((p) => p.id), o.palette, "party"),
    bg: hex(o.bg),
    ink: hex(o.ink),
    layout: pick(LAYOUTS, o.layout, "top"),
    font: pick(FONTS, o.font, "pacifico"),
    body: pick(FONTS, o.body, "caveat"),
    scale: clamp(o.scale, 50, 150, 100),
    align: o.align === "start" ? "start" : "center",
    size: pick(SIZES, o.size, "half"),
    paper: o.paper === "letter" ? "letter" : "a4",
    tint: !!o.tint,
    corner: o.corner !== false,
    photo: /^gc-[\w-]{1,40}$/.test(text(o.photo, 60)) ? (o.photo as string) : "",
    shape: pick(PHOTO_SHAPES, o.shape, "circle"),
    zoom: clamp(o.zoom, 1, 4, 1),
    px: clamp(o.px, 0, 1, 0.5),
    py: clamp(o.py, 0, 1, 0.5),
  };
}

export const MAX_NAMES = 30;
/** One name per line (or separated by commas), without repeats. */
export const nameList = (s: string) => [...new Set(s.split(/[\n,;،、]+/).map((x) => x.trim()).filter(Boolean))].slice(0, MAX_NAMES);
export const NAME = "{name}";
/** Put a name into every text. Without a name the greeting line is left out ("Dear ," would look unfinished). */
export function withName(d: CardDoc, name: string): CardDoc {
  const out = { ...d };
  for (const k of TEXTS) out[k] = name ? d[k].split(NAME).join(name) : k === "dear" && d.dear.includes(NAME) ? "" : d[k].replace(/\s*\{name\}/g, "");
  return out;
}

/* ------------------------------------------------------------ sizes and folding */

export type Panel = "front" | "left" | "right" | "back";
export type Fold = "side" | "top" | "quarter";
export type Spot = { panel: Panel; x: number; y: number; turned: boolean };
export type Sheet = { w: number; h: number; spots: Spot[] };

/** Folded size in mm. */
export function cardSize(size: SizeId, paper: PaperId): [number, number] {
  const [pw, ph] = PAPER[paper];
  if (size === "half") return [ph / 2, pw];
  if (size === "quarter") return [pw / 2, ph / 2];
  if (size === "5x7") return [127, 177.8];
  if (size === "a6") return [105, 148];
  if (size === "square") return [130, 130];
  return [177.8, 127];
}
export const foldOf = (size: SizeId): Fold => (size === "quarter" ? "quarter" : size === "wide" ? "top" : "side");

/**
 * What goes where on the paper. Half fold: the outside, then the inside for the back of the same sheet (the printer
 * flips on the short edge, so the panel behind the front is "left"). Quarter fold: everything on one side, with the
 * inside upside down in the top row.
 */
export function sheets(size: SizeId, paper: PaperId): Sheet[] {
  const [w, h] = cardSize(size, paper);
  const [pw, ph] = PAPER[paper];
  const fold = foldOf(size);
  if (fold === "quarter")
    return [{ w: pw, h: ph, spots: [{ panel: "right", x: 0, y: 0, turned: true }, { panel: "left", x: w, y: 0, turned: true }, { panel: "back", x: 0, y: h, turned: false }, { panel: "front", x: w, y: h, turned: false }] }];
  if (fold === "top") {
    const x = (pw - w) / 2;
    const y = (ph - 2 * h) / 2;
    return [
      { w: pw, h: ph, spots: [{ panel: "back", x, y, turned: true }, { panel: "front", x, y: y + h, turned: false }] },
      { w: pw, h: ph, spots: [{ panel: "left", x, y, turned: false }, { panel: "right", x, y: y + h, turned: false }] },
    ];
  }
  const x = (ph - 2 * w) / 2;
  const y = (pw - h) / 2;
  return [
    { w: ph, h: pw, spots: [{ panel: "back", x, y, turned: false }, { panel: "front", x: x + w, y, turned: false }] },
    { w: ph, h: pw, spots: [{ panel: "left", x, y, turned: false }, { panel: "right", x: x + w, y, turned: false }] },
  ];
}

/* ------------------------------------------------------------ drawing */

export type Pic = { src: CanvasImageSource; w: number; h: number } | null;
type G = CanvasRenderingContext2D;

export function inkOf(d: Pick<CardDoc, "palette" | "bg" | "ink">): Ink {
  const p = PALETTES.find((x) => x.id === d.palette) ?? PALETTES[0];
  return { bg: d.bg || p.bg, ink: d.ink || p.ink, a: [...p.a] };
}
export function luma(h: string) {
  const n = parseInt(h.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

export type Look = Pick<CardDoc, "art" | "seed" | "shape" | "zoom" | "px" | "py">;
export function drawPhoto(g: G, pic: NonNullable<Pic>, d: Look, x: number, y: number, w: number, h: number, shape: PhotoShape) {
  g.save();
  g.beginPath();
  if (shape === "circle") g.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (shape === "arch") g.roundRect(x, y, w, h, [w / 2, w / 2, w * 0.04, w * 0.04]);
  else g.roundRect(x, y, w, h, shape === "rounded" ? Math.min(w, h) * 0.06 : 0);
  g.clip();
  const k = Math.max(w / pic.w, h / pic.h) * d.zoom;
  const iw = pic.w * k;
  const ih = pic.h * k;
  g.drawImage(pic.src, x - (iw - w) * d.px, y - (ih - h) * d.py, iw, ih);
  g.restore();
}

/** The art, or the framed photo with confetti around it, in a box. `u` is the short side of the whole card. */
export function drawPicture(g: G, d: Look, p: Ink, u: number, pic: Pic, x: number, y: number, bw: number, bh: number) {
  if (!pic) return drawScene(g, d.art, { x, y, w: bw, h: bh }, p, d.seed);
  const q = d.shape === "circle" ? Math.min(bw, bh) * 0.86 : 0;
  const pw = q || Math.min(bw * 0.84, bh * (d.shape === "arch" ? 0.72 : 1.25) * 0.88);
  const ph = q || bh * 0.88;
  drawScene(g, "confetti", { x, y, w: bw, h: bh }, p, d.seed);
  const rx = x + (bw - pw) / 2;
  const ry = y + (bh - ph) / 2;
  const b = u * 0.018;
  g.fillStyle = p.bg;
  g.strokeStyle = p.a[0];
  g.lineWidth = u * 0.008;
  g.beginPath();
  if (q) g.ellipse(rx + pw / 2, ry + ph / 2, pw / 2 + b, ph / 2 + b, 0, 0, Math.PI * 2);
  else g.roundRect(rx - b, ry - b, pw + 2 * b, ph + 2 * b, d.shape === "arch" ? [pw / 2 + b, pw / 2 + b, pw * 0.05, pw * 0.05] : u * 0.05);
  g.fill();
  g.stroke();
  drawPhoto(g, pic, d, rx, ry, pw, ph, d.shape);
}

function front(g: G, d: CardDoc, w: number, h: number, pic: Pic) {
  const p = inkOf(d);
  const u = Math.min(w, h);
  const m = u * 0.09;
  const sc = d.scale / 100;
  const face = fontStack(d.font, d.title);
  const under = fontStack(d.body, d.sub);
  /** Title with the smaller line under it, centred as one block in the box. */
  const words = (x: number, y: number, bw: number, bh: number, color: string) => {
    const gap = d.title.trim() && d.sub.trim() ? u * 0.03 : 0;
    const th = d.title.trim() ? (d.sub.trim() ? bh * 0.68 : bh) : 0;
    const sh = d.sub.trim() ? bh - th - gap : 0;
    const ts = { font: face, color, max: u * 0.17 * sc, min: u * 0.03, lh: lead(d.font) };
    const ss = { font: under, color, max: u * 0.066 * sc, min: u * 0.02, lh: lead(d.body) };
    // Measure off the page first, so the two lines sit together.
    g.save();
    g.globalAlpha = 0;
    const a = th ? fitText(g, d.title, x, y, bw, th, ts) : 0;
    const b = sh ? fitText(g, d.sub, x, y, bw, sh, ss) : 0;
    g.restore();
    const top = y + (bh - a - b - gap) / 2;
    if (a) fitText(g, d.title, x, top, bw, a + 0.5, ts);
    if (b) fitText(g, d.sub, x, top + a + gap, bw, b + 0.5, ss);
  };
  g.fillStyle = p.bg;
  g.fillRect(0, 0, w, h);

  if (pic && d.shape === "full") {
    drawPhoto(g, pic, d, 0, 0, w, h, "full");
    if (!d.title.trim() && !d.sub.trim()) return;
    const up = d.layout === "bottom";
    const bh = h * 0.42;
    // A soft band in the card's colour keeps the words readable on any photo.
    const f = g.createLinearGradient(0, up ? bh * 1.25 : h - bh * 1.25, 0, up ? 0 : h);
    f.addColorStop(0, `${p.bg}00`);
    f.addColorStop(0.3, `${p.bg}d0`);
    f.addColorStop(1, `${p.bg}f2`);
    g.fillStyle = f;
    g.fillRect(0, up ? 0 : h - bh * 1.25, w, bh * 1.25);
    return words(m, up ? m * 0.6 : h - bh + m * 0.9, w - 2 * m, bh - m * 1.5, p.ink);
  }
  const wide = w > h * 1.15;
  const picture = (x: number, y: number, bw: number, bh: number) => drawPicture(g, d, p, u, pic, x, y, bw, bh);
  const hasArt = !!pic || d.art !== "none";
  if (!hasArt && d.layout !== "frame" && d.layout !== "plate") return words(m, m, w - 2 * m, h - 2 * m, p.ink);

  if (d.layout === "top" || d.layout === "bottom") {
    const first = d.layout === "top";
    if (wide) {
      const aw = w * 0.46;
      picture(first ? 0 : w - aw, 0, aw, h);
      return words(first ? aw + m * 0.3 : m, m, w - aw - m * 1.3, h - 2 * m, p.ink);
    }
    const ah = h * 0.58;
    picture(0, first ? 0 : h - ah, w, ah);
    return words(m, first ? ah + m * 0.1 : m, w - 2 * m, h - ah - m * 1.1, p.ink);
  }
  if (d.layout === "plate") {
    drawPattern(g, d.art, { x: 0, y: 0, w, h }, p, d.seed);
    const pw = w * (wide ? 0.62 : 0.76);
    const ph = h * (pic ? 0.76 : 0.5);
    const x = (w - pw) / 2;
    const y = (h - ph) / 2;
    g.fillStyle = p.bg;
    g.beginPath();
    g.roundRect(x, y, pw, ph, u * 0.04);
    g.fill();
    g.strokeStyle = p.a[0];
    g.lineWidth = u * 0.006;
    g.beginPath();
    g.roundRect(x + u * 0.022, y + u * 0.022, pw - u * 0.044, ph - u * 0.044, u * 0.026);
    g.stroke();
    if (pic) picture(x + u * 0.04, y + u * 0.05, pw - u * 0.08, ph * 0.55);
    return words(x + u * 0.06, pic ? y + ph * 0.6 : y + u * 0.05, pw - u * 0.12, pic ? ph * 0.36 : ph - u * 0.1, p.ink);
  }
  if (d.layout === "frame") {
    g.strokeStyle = p.a[0];
    g.lineWidth = u * 0.012;
    g.strokeRect(u * 0.05, u * 0.05, w - u * 0.1, h - u * 0.1);
    g.strokeStyle = p.a[1];
    g.lineWidth = u * 0.004;
    g.strokeRect(u * 0.072, u * 0.072, w - u * 0.144, h - u * 0.144);
    if (!hasArt) return words(m * 1.4, m * 1.4, w - m * 2.8, h - m * 2.8, p.ink);
    if (wide) {
      picture(u * 0.1, u * 0.12, w * 0.4, h - u * 0.24);
      return words(w * 0.48, m * 1.4, w * 0.52 - m * 1.4, h - m * 2.8, p.ink);
    }
    picture(u * 0.1, u * 0.1, w - u * 0.2, h * 0.48);
    return words(m * 1.4, u * 0.1 + h * 0.49, w - m * 2.8, h * 0.51 - u * 0.1 - m * 1.4, p.ink);
  }
  // Simple: a small picture over large words.
  const s = u * (pic ? 0.42 : 0.2);
  if (pic) picture((w - s * 1.2) / 2, h * 0.07, s * 1.2, s * 1.15);
  else drawMotif(g, d.art, w / 2, h * 0.24, s / 1.5, p);
  const y = pic ? h * 0.07 + s * 1.2 : h * 0.4;
  words(m, y, w - 2 * m, h - y - m, p.ink);
}

/** Draw one panel of the card at (0,0), `w` x `h` in canvas units. Text for an empty panel is simply left out. */
export function drawPanel(g: G, panel: Panel, d: CardDoc, w: number, h: number, pic: Pic) {
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  if (panel === "front") front(g, d, w, h, pic);
  else {
    const p = inkOf(d);
    const u = Math.min(w, h);
    const m = u * 0.11;
    const outside = panel === "back";
    const paper = outside || d.tint ? p.bg : "#ffffff";
    g.fillStyle = paper;
    g.fillRect(0, 0, w, h);
    // On white paper a light text colour (made for a dark card) would vanish.
    const color = luma(paper) > 0.6 && luma(p.ink) > 0.6 ? "#2a2a2a" : p.ink;
    const font = fontStack(d.body, outside ? d.back : panel === "left" ? d.left : `${d.dear} ${d.message} ${d.sign}`);
    const sc = d.scale / 100;
    if (outside) {
      if (d.back.trim()) {
        drawMotif(g, d.art, w / 2, h * 0.8, u * 0.045, p);
        fitText(g, d.back, m, h * 0.85, w - 2 * m, h * 0.09, { font, color, max: u * 0.045 * sc, min: u * 0.02 });
      }
    } else if (panel === "left") {
      if (d.left.trim()) fitText(g, d.left, m, m, w - 2 * m, h - 2 * m, { font, color, max: u * 0.075 * sc, min: u * 0.02, lh: Math.max(1.4, lead(d.body)) });
      else if (d.corner) drawMotif(g, d.art, w / 2, h / 2, u * 0.13, p);
    } else {
      const all = `${d.dear}\n${d.message}\n${d.sign}`;
      const align = d.align === "center" ? "center" : isRtl(all) ? "right" : "left";
      const parts = [d.dear, d.message, d.sign].map((x) => x.trim());
      const n = parts.filter(Boolean).length;
      const deco = d.corner && d.art !== "none" && d.left.trim() ? u * 0.14 : 0;
      if (deco) drawMotif(g, d.art, w / 2, m * 0.8 + deco / 2, deco / 2.2, p);
      if (n) {
        const y0 = m + deco;
        const bh = h - m - y0;
        // One size for the whole letter: find it on the joined text, then set the parts with a gap between them.
        const s: TextStyle = { font, color, align, valign: "top", lh: Math.max(1.36, lead(d.body)), min: u * 0.02 };
        const joined = parts.filter(Boolean).join("\n\n");
        g.save();
        g.globalAlpha = 0;
        const used = fitText(g, joined, m, y0, w - 2 * m, bh, { ...s, max: u * 0.075 * sc });
        g.restore();
        const y = y0 + (bh - used) / 2;
        fitText(g, joined, m, y, w - 2 * m, used + 0.5, { ...s, max: u * 0.075 * sc });
      }
    }
  }
  g.restore();
}

/** Draw a whole sheet, `k` pixels per mm. */
export function drawSheet(g: G, s: Sheet, d: CardDoc, k: number, pic: Pic) {
  const [w, h] = cardSize(d.size, d.paper);
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, s.w * k, s.h * k);
  for (const q of s.spots) {
    g.save();
    if (q.turned) {
      g.translate((q.x + w) * k, (q.y + h) * k);
      g.rotate(Math.PI);
    } else g.translate(q.x * k, q.y * k);
    drawPanel(g, q.panel, d, w * k, h * k, pic);
    g.restore();
  }
  const x0 = Math.min(...s.spots.map((q) => q.x));
  const y0 = Math.min(...s.spots.map((q) => q.y));
  const x1 = Math.max(...s.spots.map((q) => q.x + w));
  const y1 = Math.max(...s.spots.map((q) => q.y + h));
  const fold = foldOf(d.size);
  const line = (a: number, b: number, c: number, e: number, dash = false) => {
    g.setLineDash(dash ? [1.2 * k, 1.2 * k] : []);
    g.beginPath();
    g.moveTo(a * k, b * k);
    g.lineTo(c * k, e * k);
    g.stroke();
  };
  g.save();
  g.strokeStyle = "#8a8a8a";
  g.lineWidth = Math.max(1, 0.2 * k);
  // Cut marks at the corners and fold marks outside the card, only where there is paper to spare.
  const L = 4;
  if (y0 > L + 2)
    for (const [y, dir] of [[y0, -1], [y1, 1]]) {
      for (const x of [x0, x1]) line(x, y + dir * 1.5, x, y + dir * (1.5 + L));
      if (fold === "side") line(x0 + w, y + dir * 1.5, x0 + w, y + dir * (1.5 + L), true);
    }
  if (x0 > L + 2)
    for (const [x, dir] of [[x0, -1], [x1, 1]]) {
      for (const y of [y0, y1]) line(x + dir * 1.5, y, x + dir * (1.5 + L), y);
      if (fold === "top") line(x + dir * 1.5, y0 + h, x + dir * (1.5 + L), y0 + h, true);
    }
  g.restore();
}
