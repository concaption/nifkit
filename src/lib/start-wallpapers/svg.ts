// Small helpers shared by the wallpaper makers: a seeded random generator, a string hash, and SVG data URIs.
// Everything here is plain string building, so wallpapers cost nothing until one is painted.

/** Seeded random numbers in [0, 1) (mulberry32). Same seed, same sequence. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** FNV-1a hash of a string, as an unsigned 32-bit number. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Round to one decimal and drop the trailing zero, to keep path data short. */
export const f = (v: number) => String(Math.round(v * 10) / 10);
/** Round to a whole number. */
export const i = (v: number) => String(Math.round(v));

/**
 * SVG markup as a CSS url(). Only the characters that break a data URI or CSS are escaped (%, #, <, >, ", {, }),
 * which keeps it much smaller than encodeURIComponent. Attributes must use single quotes.
 */
export function uri(markup: string): string {
  const s = markup.replace(/\s+/g, " ").replace(/[%#<>"{}|^`\\]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
  return `url("data:image/svg+xml,${s}")`;
}

const NS = "xmlns='http://www.w3.org/2000/svg'";

/**
 * A repeating tile: the SVG, centred (the first-paint cache paints every layer centred, so tiles must be too),
 * then the page colour underneath.
 */
export function tile(w: number, h: number, body: string, base: string): string {
  return `${uri(`<svg ${NS} width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${body}</svg>`)} center / ${w}px ${h}px, ${base}`;
}

/** Draw `body` once more on every side of a w x h tile, so shapes crossing an edge continue on the next tile. */
export function wrap(body: string, w: number, h: number = w, id = "W"): string {
  let uses = "";
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (dx || dy) uses += `<use href='#${id}' x='${dx}' y='${dy}'/>`;
  return `<g id='${id}'>${body}</g>${uses}`;
}

/** A full-viewport picture (1600 x 1000 drawing, cropped to fill the screen), then a colour underneath. */
export function scene(defs: string, body: string, base: string): string {
  return `${uri(`<svg ${NS} viewBox='0 0 1600 1000' preserveAspectRatio='xMidYMid slice'><defs>${defs}</defs>${body}</svg>`)} center / cover no-repeat, ${base}`;
}

/** Vertical linear gradient definition from [offset, colour] stops. */
export function vgrad(id: string, stops: [number, string][]): string {
  return `<linearGradient id='${id}' x1='0' y1='0' x2='0' y2='1'>${stops.map(([o, c]) => `<stop offset='${o}' stop-color='${c}'/>`).join("")}</linearGradient>`;
}

/** Soft round glow (colour fading to transparent) for suns and moons. */
export function glow(id: string, c: string, a = 0.7): string {
  return `<radialGradient id='${id}'><stop offset='0' stop-color='${c}' stop-opacity='${a}'/><stop offset='1' stop-color='${c}' stop-opacity='0'/></radialGradient>`;
}

/** Points to a smooth path through them (quadratic curves through the midpoints). */
export function smooth(pts: [number, number][]): string {
  let d = `M${i(pts[0][0])} ${i(pts[0][1])}`;
  for (let k = 1; k < pts.length - 1; k++) d += `Q${i(pts[k][0])} ${i(pts[k][1])} ${i((pts[k][0] + pts[k + 1][0]) / 2)} ${i((pts[k][1] + pts[k + 1][1]) / 2)}`;
  const last = pts[pts.length - 1];
  return d + `L${i(last[0])} ${i(last[1])}`;
}
