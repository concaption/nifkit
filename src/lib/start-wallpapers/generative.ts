// Generative wallpapers ("Surprise"): made from a number (the seed), so the store keeps "gen:<seed>" and never the
// picture. Three kinds, chosen by the seed: soft blob mesh, low-poly triangles, and bokeh lights.
import { i, rng, scene } from "./svg";
import type { Wallpaper } from "./types";

const hsl = (h: number, s: number, l: number, a = 1) => `hsl(${Math.round(((h % 360) + 360) % 360)} ${Math.round(s)}% ${Math.round(l)}%${a < 1 ? ` / ${a.toFixed(2)}` : ""})`;

/** HSL to a short hex colour (keeps SVG data URIs small: no escaped "%"). */
function hex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const ch = (n: number) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, "0");
  return `#${ch(0)}${ch(8)}${ch(4)}`;
}

function blobs(r: () => number, dark: boolean): string {
  const h = r() * 360;
  const spread = 30 + r() * 60;
  const out: string[] = [];
  for (let k = 0; k < 5; k++) {
    const c = dark ? hsl(h + k * spread, 70, 45, 0.55) : hsl(h + k * spread, 85, 80, 0.85);
    out.push(`radial-gradient(${i(35 + r() * 30)}% ${i(35 + r() * 30)}% at ${i(r() * 100)}% ${i(r() * 100)}%, ${c}, transparent 70%)`);
  }
  out.push(dark ? hsl(h, 35, 9) : hsl(h, 60, 97));
  return out.join(", ");
}

function lowPoly(r: () => number, dark: boolean): string {
  const h = r() * 360;
  const h2 = h + 40 + r() * 80;
  const cols = 8;
  const rows = 6;
  const pts: [number, number][][] = [];
  for (let y = 0; y <= rows; y++) {
    pts.push([]);
    for (let x = 0; x <= cols; x++) {
      const edgeX = x === 0 || x === cols;
      const edgeY = y === 0 || y === rows;
      pts[y].push([(x + (edgeX ? 0 : (r() - 0.5) * 0.7)) * (1600 / cols), (y + (edgeY ? 0 : (r() - 0.5) * 0.7)) * (1000 / rows)]);
    }
  }
  const colour = (cx: number, cy: number) => {
    const t = (cx / 1600) * 0.6 + (cy / 1000) * 0.4;
    const l = dark ? 14 + (1 - cy / 1000) * 16 + (r() - 0.5) * 6 : 72 + (1 - cy / 1000) * 14 + (r() - 0.5) * 7;
    return hex((((h + (h2 - h) * t) % 360) + 360) % 360, dark ? 45 : 55, Math.max(0, Math.min(100, l)));
  };
  let body = `<rect width='1600' height='1000' fill='${colour(800, 500)}'/>`;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const a = pts[y][x];
      const b = pts[y][x + 1];
      const c = pts[y + 1][x];
      const d = pts[y + 1][x + 1];
      const flip = r() < 0.5;
      const tris = flip ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]];
      for (const t of tris) {
        const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
        const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
        body += `<path fill='${colour(cx, cy)}' d='M${t.map(([px, py]) => `${i(px)} ${i(py)}`).join(" ")}'/>`;
      }
    }
  return scene("", body, colour(800, 900));
}

function bokeh(r: () => number): string {
  const h = r() * 360;
  const out: string[] = [];
  for (let k = 0; k < 16; k++) {
    const size = 30 + r() * 110;
    const c = hsl(h + (r() - 0.5) * 90, 80, 65 + r() * 15, 0.12 + r() * 0.25);
    out.push(`radial-gradient(circle ${i(size)}px at ${i(r() * 100)}% ${i(r() * 100)}%, ${c} 55%, transparent 62%)`);
  }
  out.push(`radial-gradient(120% 90% at 50% 40%, ${hsl(h + 200, 45, 16)}, ${hsl(h + 220, 50, 6)})`);
  return out.join(", ");
}

/** Wallpaper for a seed (any non-negative integer). */
export function generated(seed: number): Wallpaper {
  const kind = seed % 3;
  const dark = kind === 2 || (seed >> 2) % 3 === 0;
  let memo = "";
  return {
    id: `gen:${seed}`,
    cat: "generative",
    dark,
    bg: () => {
      if (memo) return memo;
      const r = rng(seed * 7919 + 17);
      return (memo = kind === 0 ? blobs(r, dark) : kind === 1 ? lowPoly(r, dark) : bokeh(r));
    },
  };
}
