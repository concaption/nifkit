// Search metadata for wallpapers: tags given by each maker plus colour words worked out from the CSS (the average
// hue and lightness of the colours it names), so "blue", "warm", "pastel" or "black" find the right ones.
import type { Wallpaper } from "./types";

type Rgb = [number, number, number];
function parse(css: string): Rgb[] {
  const out: Rgb[] = [];
  const s = css.replace(/%23/g, "#");
  for (const m of s.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
    const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
    out.push([parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]);
  }
  for (const m of s.matchAll(/rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/g)) out.push([+m[1], +m[2], +m[3]]);
  return out;
}
function hsl([r, g, b]: Rgb): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
const HUES: [number, string][] = [
  [15, "red"],
  [40, "orange"],
  [65, "yellow"],
  [160, "green"],
  [195, "teal"],
  [255, "blue"],
  [290, "purple"],
  [335, "pink"],
  [360, "red"],
];
const memo = new Map<string, string[]>();
/** Colour words for a wallpaper's CSS (hue names of its main colours, plus light/dark/pastel/warm/cool/mono). */
export function colourWords(w: Wallpaper): string[] {
  if (w.dynamic) return [];
  const hit = memo.get(w.id);
  if (hit) return hit;
  const cols = parse(w.bg()).map(hsl);
  const words = new Set<string>();
  let warm = 0;
  let cool = 0;
  let grey = 0;
  for (const [h, s, l] of cols) {
    if (l < 0.12) words.add("black");
    else if (l > 0.93 && s < 0.5) words.add("white");
    if (s < 0.15) {
      grey++;
      if (l >= 0.12 && l <= 0.93) words.add("grey");
      continue;
    }
    words.add(HUES.find(([lim]) => h < lim)![1]);
    if (s > 0.4 && l > 0.75) words.add("pastel");
    if (h < 70 || h > 330) warm++;
    else if (h > 150 && h < 290) cool++;
  }
  if (warm > cool && warm) words.add("warm");
  if (cool > warm && cool) words.add("cool");
  if (cols.length && grey === cols.length) words.add("monochrome");
  words.add(w.dark ? "dark" : "light");
  const out = [...words];
  memo.set(w.id, out);
  return out;
}
/** All search words for a wallpaper. */
export const tagsOf = (w: Wallpaper) => [...(w.tags ?? []), ...colourWords(w)];
/** Whether every word of the query is found in the name, id, category or tags (prefix match). */
export function matches(w: Wallpaper, q: string, name: string, catName = ""): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [name.toLowerCase(), w.id, w.cat, catName.toLowerCase(), ...tagsOf(w)].join(" ");
  return words.every((x) => hay.includes(x));
}
