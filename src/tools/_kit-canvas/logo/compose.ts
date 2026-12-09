// Lays out a logo (mark + name + tagline) as a standalone SVG. Text arrives already outlined (fonts.ts), so the SVG
// needs no font files. Pure string building apart from the text shapes, so it is easy to test and reuse.
import type { TextShape } from "./fonts";
import { containerInset, containerNudge, containerPath, iconSvg, luminance, onColor, shapeSvg, type ContainerId, type ShapeId } from "./marks";

export type Layout = "left" | "top" | "badge" | "emblem" | "wordmark";
export const LAYOUTS: Layout[] = ["left", "top", "badge", "emblem", "wordmark"];
export type MarkKind = "icon" | "shape" | "mono" | "none";

export type LogoSpec = {
  name: string;
  tagline: string;
  font: string;
  weight: number;
  /** Letter spacing in hundredths of an em. */
  tracking: number;
  textCase: "as" | "upper" | "lower";
  mark: MarkKind;
  icon: string;
  shape: ShapeId;
  /** Monogram letters ("" = initials of the name). */
  mono: string;
  container: ContainerId;
  layout: Layout;
  primary: string;
  text: string;
  accent: string;
  /** "transparent" or a hex colour. */
  bg: string;
  /** Mark size, percent of the default. */
  markScale: number;
  /** Space between mark and text, percent of the default. */
  gap: number;
  /** Icon line width in 24-unit glyph units. */
  stroke: number;
};

export type Shapes = { name: TextShape; tag: TextShape; mono: TextShape };
export type Colors = { primary: string; text: string; accent: string; bg: string };

export const NAME_SIZE = 100;
export const TAG_SIZE = 34;

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
const n = (v: number) => +v.toFixed(2);

export function caseText(s: string, c: LogoSpec["textCase"]) {
  return c === "upper" ? s.toLocaleUpperCase() : c === "lower" ? s.toLocaleLowerCase() : s;
}

/** Colours for use on dark backgrounds: dark text turns light, very dark marks turn light. */
export function darkVariant(c: Colors): Colors {
  return {
    primary: luminance(c.primary) < 0.03 ? "#f4f4f5" : c.primary,
    text: luminance(c.text) < 0.25 ? "#f4f4f5" : c.text,
    accent: luminance(c.accent) < 0.2 ? "#a1a1aa" : c.accent,
    bg: "transparent",
  };
}

/** One text line at (x, baseline y). */
function textMarkup(s: TextShape, x: number, y: number, color: string, opacity = 1): string {
  const op = opacity < 1 ? ` fill-opacity="${opacity}"` : "";
  if (s.fallback) {
    const f = s.fallback;
    return `<text x="${n(x)}" y="${n(y)}" font-family="${esc(f.stack)}" font-weight="${f.weight}" font-size="${f.size}" letter-spacing="${n(f.tracking * f.size)}" fill="${esc(color)}"${op}>${esc(f.text)}</text>`;
  }
  if (!s.d) return "";
  return `<path transform="translate(${n(x)} ${n(y)})" d="${s.d}" fill="${esc(color)}"${op}/>`;
}

/** Inner mark (icon, shape or monogram) in a 100 box. */
function innerMark(spec: LogoSpec, shapes: Shapes, color: string): string {
  if (spec.mark === "icon") return iconSvg(spec.icon, color, spec.stroke);
  if (spec.mark === "shape") return shapeSvg(spec.shape, color);
  if (spec.mark === "mono") {
    const m = shapes.mono;
    const h = m.bottom - m.top;
    if (!m.width || !h) return "";
    const s = Math.min(86 / m.width, 70 / h);
    const x = 50 - (m.width * s) / 2;
    const y = 50 - ((m.top + m.bottom) / 2) * s;
    return `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})">${textMarkup(m, 0, 0, color)}</g>`;
  }
  return "";
}

/** The mark (container plus inner mark) scaled into a size x size box at (x, y). `invert` = draw on a primary fill. */
export function markMarkup(spec: LogoSpec, shapes: Shapes, colors: Colors, x: number, y: number, size: number, invert = false): string {
  if (spec.mark === "none") return "";
  const k = size / 100;
  const box = (inner: string) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(k)})">${inner}</g>`;
  const fillCol = invert ? onColor(colors.primary) : colors.primary;
  if (spec.container === "none") return box(innerMark(spec, shapes, fillCol));
  const inner = spec.container === "ring" ? fillCol : invert ? colors.primary : onColor(colors.primary);
  const cont =
    spec.container === "ring"
      ? `<path d="${containerPath("ring")}" fill="none" stroke="${esc(fillCol)}" stroke-width="5"/>`
      : `<path d="${containerPath(spec.container)}" fill="${esc(fillCol)}"/>`;
  const f = containerInset(spec.container);
  const t = (100 - 100 * f) / 2;
  return box(`${cont}<g transform="translate(${n(t)} ${n(t + containerNudge(spec.container))}) scale(${n(f)})">${innerMark(spec, shapes, inner)}</g>`);
}

type Block = { markup: (x: number, y: number) => string; w: number; h: number };

/** Name over tagline. `align` left or centre within the block. */
function textBlock(shapes: Shapes, colors: { name: string; tag: string; tagOpacity?: number }, align: "start" | "center"): Block {
  const nm = shapes.name;
  const tg = shapes.tag;
  const nameH = nm.width ? nm.bottom - nm.top : 0;
  const hasTag = tg.width > 0;
  const tagTop = nameH + NAME_SIZE * 0.26;
  const tagH = hasTag ? tg.bottom - tg.top : 0;
  const w = Math.max(nm.width, hasTag ? tg.width : 0);
  const h = hasTag ? tagTop + tagH : nameH;
  return {
    w,
    h,
    markup: (x, y) => {
      const nx = align === "center" ? x + (w - nm.width) / 2 : x;
      const tx = align === "center" ? x + (w - tg.width) / 2 : x;
      return textMarkup(nm, nx, y - nm.top, colors.name) + (hasTag ? textMarkup(tg, tx, y + tagTop - tg.top, colors.tag, colors.tagOpacity) : "");
    },
  };
}

export type Composed = { svg: string; width: number; height: number };

function wrap(body: string, w: number, h: number, bg: string, pad: number, round = 0): Composed {
  const W = n(w + pad * 2),
    H = n(h + pad * 2);
  const back = bg !== "transparent" ? `<rect width="${W}" height="${H}"${round ? ` rx="${round}"` : ""} fill="${esc(bg)}"/>` : "";
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${back}<g transform="translate(${n(pad)} ${n(pad)})">${body}</g></svg>`, width: W, height: H };
}

/** The full logo. */
export function composeLogo(spec: LogoSpec, shapes: Shapes, colors: Colors): Composed {
  const hasMark = spec.mark !== "none" && spec.layout !== "wordmark";
  const ms = spec.markScale / 100;
  const gs = spec.gap / 100;
  const nameH = shapes.name.width ? shapes.name.bottom - shapes.name.top : NAME_SIZE * 0.7;

  if (spec.layout === "badge") {
    const blk = textBlock(shapes, { name: onColor(colors.primary), tag: onColor(colors.primary), tagOpacity: 0.8 }, "start");
    const M = hasMark ? Math.max(nameH, blk.h) * 1.05 * ms : 0;
    const gap = hasMark ? M * 0.32 * gs + 6 : 0;
    const padX = nameH * 0.7,
      padY = nameH * 0.48;
    const innerH = Math.max(M, blk.h);
    const w = padX * 2 + M + gap + blk.w,
      h = padY * 2 + innerH;
    const r = Math.min(h / 2, nameH * 0.9);
    const body =
      `<rect width="${n(w)}" height="${n(h)}" rx="${n(r)}" fill="${esc(colors.primary)}"/>` +
      (hasMark ? markMarkup(spec, shapes, colors, padX, padY + (innerH - M) / 2, M, true) : "") +
      blk.markup(padX + M + gap, padY + (innerH - blk.h) / 2);
    return wrap(body, w, h, colors.bg, Math.max(16, h * 0.18));
  }

  const blk = textBlock(shapes, { name: colors.text, tag: colors.accent }, spec.layout === "left" ? "start" : "center");

  if (spec.layout === "emblem") {
    const M = hasMark ? NAME_SIZE * 1.15 * ms : 0;
    const gap = hasMark ? NAME_SIZE * 0.3 * gs : 0;
    const stackW = Math.max(M, blk.w),
      stackH = M + gap + blk.h;
    const D = Math.max(stackW * 1.22, stackH * 1.5) + NAME_SIZE * 0.5;
    const R = D / 2;
    const sw = D * 0.028;
    const body =
      `<circle cx="${n(R)}" cy="${n(R)}" r="${n(R - sw / 2)}" fill="none" stroke="${esc(colors.primary)}" stroke-width="${n(sw)}"/>` +
      `<circle cx="${n(R)}" cy="${n(R)}" r="${n(R - sw * 2.6)}" fill="none" stroke="${esc(colors.primary)}" stroke-width="${n(sw * 0.35)}"/>` +
      (hasMark ? markMarkup(spec, shapes, colors, R - M / 2, R - stackH / 2, M) : "") +
      blk.markup(R - blk.w / 2, R - stackH / 2 + M + gap);
    return wrap(body, D, D, colors.bg, Math.max(16, D * 0.06));
  }

  if (spec.layout === "top" && hasMark) {
    const M = NAME_SIZE * 1.6 * ms;
    const gap = NAME_SIZE * 0.4 * gs;
    const w = Math.max(M, blk.w),
      h = M + gap + blk.h;
    const body = markMarkup(spec, shapes, colors, (w - M) / 2, 0, M) + blk.markup((w - blk.w) / 2, M + gap);
    return wrap(body, w, h, colors.bg, Math.max(16, Math.max(w, h) * 0.1));
  }

  if (spec.layout === "left" && hasMark) {
    const M = Math.max(nameH, blk.h) * 1.18 * ms;
    const gap = M * 0.3 * gs + 4;
    const h = Math.max(M, blk.h);
    const w = M + gap + blk.w;
    const body = markMarkup(spec, shapes, colors, 0, (h - M) / 2, M) + blk.markup(M + gap, (h - blk.h) / 2);
    return wrap(body, w, h, colors.bg, Math.max(16, h * 0.22));
  }

  // Wordmark (or a layout whose mark is off).
  return wrap(blk.markup(0, 0), Math.max(1, blk.w), Math.max(1, blk.h), colors.bg, Math.max(16, blk.h * 0.25));
}

/**
 * The mark alone in a square (favicons, app icons, avatars). `fill` paints the square (app icons need an opaque
 * tile); `pad` is the margin as a fraction of the side. Without a mark, the monogram is used.
 */
export function composeMark(spec: LogoSpec, shapes: Shapes, colors: Colors, opts: { fill?: string; pad?: number; round?: number } = {}): Composed {
  const s: LogoSpec = spec.mark === "none" ? { ...spec, mark: "mono", container: spec.container === "none" ? "rounded" : spec.container } : spec;
  const side = 100;
  const pad = (opts.pad ?? 0.06) * side;
  const M = side - pad * 2;
  const back = opts.fill ? `<rect width="${side}" height="${side}"${opts.round ? ` rx="${opts.round}"` : ""} fill="${esc(opts.fill)}"/>` : "";
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="${side}" height="${side}">${back}${markMarkup(s, shapes, colors, pad, pad, M)}</svg>`,
    width: side,
    height: side,
  };
}
