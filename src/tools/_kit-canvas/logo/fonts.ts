// Logo fonts: SIL OFL families self-hosted in /data/fonts/logo/ (WOFF, see SOURCE.md there), parsed with
// opentype.js (MIT) so text becomes vector outlines. An outlined logo looks the same in every app, with no font
// file to ship. Text with letters a font lacks (Arabic, CJK...) falls back to a system font as live SVG text.
import type { Font } from "opentype.js";

export type FontId = "inter" | "montserrat" | "poppins" | "playfair-display" | "bebas-neue" | "archivo-black" | "righteous" | "pacifico" | "caveat" | "comfortaa" | "space-grotesk" | "jetbrains-mono";

export type FontDef = { id: FontId; label: string; weights: number[]; kind: "sans" | "serif" | "display" | "script" | "mono"; stack: string };

export const FONTS: FontDef[] = [
  { id: "montserrat", label: "Montserrat", weights: [500, 700, 800], kind: "sans", stack: "system-ui, sans-serif" },
  { id: "inter", label: "Inter", weights: [400, 700, 800], kind: "sans", stack: "system-ui, sans-serif" },
  { id: "poppins", label: "Poppins", weights: [500, 700], kind: "sans", stack: "system-ui, sans-serif" },
  { id: "space-grotesk", label: "Space Grotesk", weights: [500, 700], kind: "sans", stack: "system-ui, sans-serif" },
  { id: "comfortaa", label: "Comfortaa", weights: [400, 700], kind: "sans", stack: "system-ui, sans-serif" },
  { id: "playfair-display", label: "Playfair Display", weights: [500, 700], kind: "serif", stack: "Georgia, serif" },
  { id: "bebas-neue", label: "Bebas Neue", weights: [400], kind: "display", stack: "Impact, sans-serif" },
  { id: "archivo-black", label: "Archivo Black", weights: [400], kind: "display", stack: "Arial Black, sans-serif" },
  { id: "righteous", label: "Righteous", weights: [400], kind: "display", stack: "system-ui, sans-serif" },
  { id: "pacifico", label: "Pacifico", weights: [400], kind: "script", stack: "cursive" },
  { id: "caveat", label: "Caveat", weights: [700], kind: "script", stack: "cursive" },
  { id: "jetbrains-mono", label: "JetBrains Mono", weights: [500, 700], kind: "mono", stack: "ui-monospace, monospace" },
];

export const fontDef = (id: string): FontDef => FONTS.find((f) => f.id === id) ?? FONTS[0];

/** The nearest weight the family ships. */
export function nearestWeight(id: string, w: number): number {
  const ws = fontDef(id).weights;
  return ws.reduce((a, b) => (Math.abs(b - w) < Math.abs(a - w) ? b : a), ws[0]);
}

/** Font for a tagline under a name in `id`: the family's lightest weight, or Inter for one-weight display faces. */
export function taglineFont(id: string): [FontId, number] {
  const d = fontDef(id);
  if (d.kind === "display" || d.kind === "script" || d.weights.length < 2) return ["inter", 400];
  return [d.id, d.weights[0]];
}

const cache = new Map<string, Promise<Font>>();

export function loadFont(id: string, weight: number): Promise<Font> {
  const w = nearestWeight(id, weight);
  const key = `${fontDef(id).id}-${w}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const [{ parse }, res] = await Promise.all([import("opentype.js"), fetch(`/data/fonts/logo/${key}.woff`)]);
      if (!res.ok) throw new Error(`font ${key}: HTTP ${res.status}`);
      return parse(await res.arrayBuffer());
    })();
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export type TextShape = {
  /** SVG path data with the baseline at y = 0 and the pen starting at x = 0, or "" for the fallback. */
  d: string;
  /** Advance width. */
  width: number;
  /** Ink extents relative to the baseline (top is negative). */
  top: number;
  bottom: number;
  /** Set when the font lacks some letters: draw `text` with a system font instead. */
  fallback?: { text: string; size: number; weight: number; stack: string; tracking: number };
};

let measureCtx: CanvasRenderingContext2D | null = null;
function measureFallback(text: string, size: number, weight: number, stack: string, tracking: number) {
  measureCtx ??= document.createElement("canvas").getContext("2d");
  const ctx = measureCtx!;
  ctx.font = `${weight} ${size}px ${stack}`;
  const m = ctx.measureText(text);
  const width = m.width + Math.max(0, [...text].length - 1) * tracking * size;
  return { width, top: -(m.actualBoundingBoxAscent || size * 0.72), bottom: m.actualBoundingBoxDescent || size * 0.2 };
}

/**
 * Outline `text` at `size` px with letter spacing `tracking` (in em). Kerning from the font. Never throws: missing
 * letters switch the whole line to the fallback.
 */
export function shapeText(font: Font | null, text: string, size: number, tracking: number, def: FontDef, weight: number): TextShape {
  if (!text) return { d: "", width: 0, top: 0, bottom: 0 };
  const glyphs = font ? font.stringToGlyphs(text) : [];
  const missing = !font || glyphs.some((g) => g.index === 0);
  if (missing) {
    const m = measureFallback(text, size, weight, def.stack, tracking);
    return { d: "", ...m, fallback: { text, size, weight, stack: def.stack, tracking } };
  }
  const f = font!;
  const scale = size / f.unitsPerEm;
  let x = 0;
  let d = "";
  let top = Infinity,
    bottom = -Infinity;
  glyphs.forEach((g, i) => {
    const p = g.getPath(x, 0, size);
    const pd = p.toPathData(2);
    if (pd) {
      d += pd;
      const bb = p.getBoundingBox();
      if (bb.y1 < top) top = bb.y1;
      if (bb.y2 > bottom) bottom = bb.y2;
    }
    x += (g.advanceWidth ?? 0) * scale;
    if (i < glyphs.length - 1) x += f.getKerningValue(g, glyphs[i + 1]) * scale + tracking * size;
  });
  if (!Number.isFinite(top)) {
    top = -size * 0.7;
    bottom = 0;
  }
  return { d, width: x, top, bottom };
}
