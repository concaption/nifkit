// Canvas helpers and themes shared by the creator pack.
import type { TokType } from "./highlight";

export const SANS = `Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif`;
export const MONO = `ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace`;

export type CodeTheme = { bg: string; fg: string; title: string; ln: string; bar: string } & Record<TokType, string>;
const TH = (bg: string, fg: string, comment: string, keyword: string, string: string, number: string, func: string, type: string, punct: string, tag: string, attr: string, prop: string, cnst: string, ln: string, title: string, bar: string): CodeTheme => ({ bg, fg, plain: fg, comment, keyword, string, number, func, type, punct, tag, attr, prop, const: cnst, ln, title, bar });

/** Code colour themes (our own palettes, inspired by common editor schemes). */
export const CODE_THEMES: Record<string, CodeTheme> = {
  midnight: TH("#1e1e2e", "#cdd6f4", "#6c7086", "#cba6f7", "#a6e3a1", "#fab387", "#89b4fa", "#f9e2af", "#9399b2", "#89b4fa", "#f9e2af", "#89dceb", "#fab387", "#585b70", "#a6adc8", "#181825"),
  onedark: TH("#282c34", "#abb2bf", "#7f848e", "#c678dd", "#98c379", "#d19a66", "#61afef", "#e5c07b", "#abb2bf", "#e06c75", "#d19a66", "#e06c75", "#d19a66", "#4b5263", "#9da5b4", "#21252b"),
  dracula: TH("#282a36", "#f8f8f2", "#6272a4", "#ff79c6", "#f1fa8c", "#bd93f9", "#50fa7b", "#8be9fd", "#f8f8f2", "#ff79c6", "#50fa7b", "#66d9ef", "#bd93f9", "#6272a4", "#bfbfbf", "#21222c"),
  nord: TH("#2e3440", "#d8dee9", "#616e88", "#81a1c1", "#a3be8c", "#b48ead", "#88c0d0", "#8fbcbb", "#eceff4", "#81a1c1", "#8fbcbb", "#88c0d0", "#b48ead", "#4c566a", "#d8dee9", "#272c36"),
  github: TH("#ffffff", "#24292f", "#6e7781", "#cf222e", "#0a3069", "#0550ae", "#8250df", "#953800", "#24292f", "#116329", "#0550ae", "#0550ae", "#0550ae", "#8c959f", "#57606a", "#f6f8fa"),
  solarized: TH("#fdf6e3", "#586e75", "#93a1a1", "#859900", "#2aa198", "#d33682", "#268bd2", "#b58900", "#657b83", "#268bd2", "#b58900", "#cb4b16", "#d33682", "#93a1a1", "#657b83", "#eee8d5"),
};
export const CODE_THEME_KEYS = Object.keys(CODE_THEMES);

/** Background gradients for "shareable image" tools. */
export const GRADS: Record<string, [string, string] | null> = {
  violet: ["#a78bfa", "#ec4899"],
  ocean: ["#22d3ee", "#3b82f6"],
  sunset: ["#fb923c", "#e11d48"],
  mint: ["#6ee7b7", "#14b8a6"],
  slate: ["#475569", "#0f172a"],
  paper: ["#f5f5f4", "#e7e5e4"],
  none: null,
};

export function canvas(w: number, h: number, scale = 1) {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * scale));
  cv.height = Math.max(1, Math.round(h * scale));
  const ctx = cv.getContext("2d")!;
  ctx.scale(scale, scale);
  return { cv, ctx };
}

export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

export function gradient(ctx: CanvasRenderingContext2D, w: number, h: number, a: string, b: string, angle = 135) {
  const rad = (angle * Math.PI) / 180;
  const cx = w / 2, cy = h / 2;
  const len = Math.abs(w * Math.sin(rad)) / 2 + Math.abs(h * Math.cos(rad)) / 2;
  const dx = Math.sin(rad) * len, dy = -Math.cos(rad) * len;
  const g = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  return g;
}

/** Draw an image covering the box (crop to fill). */
export function cover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const iw = (img as HTMLImageElement).naturalWidth || img.width, ih = (img as HTMLImageElement).naturalHeight || img.height;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s, sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

/** Draw an image contained in the box (no crop). */
export function contain(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const iw = (img as HTMLImageElement).naturalWidth || img.width, ih = (img as HTMLImageElement).naturalHeight || img.height;
  const s = Math.min(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
}

/** Wrap text to lines that fit maxW (keeps explicit line breaks; breaks very long words). */
export function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  const fits = (s: string) => ctx.measureText(s).width <= maxW;
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (fits(line + word)) {
        line += word;
        continue;
      }
      if (line.trim()) {
        out.push(line.trimEnd());
        line = word.trimStart();
      } else line += word;
      // A single word wider than the line: break it by characters.
      while (line.length > 1 && !fits(line)) {
        const chars = Array.from(line);
        let n = chars.length - 1;
        while (n > 1 && !fits(chars.slice(0, n).join(""))) n--;
        out.push(chars.slice(0, n).join(""));
        line = chars.slice(n).join("");
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** Initials placeholder avatar. */
export function initialsAvatar(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, d: number, bg = "#6366f1") {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  const ini = name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0] ?? "").join("").toUpperCase() || "?";
  ctx.fillStyle = "#ffffff";
  ctx.font = `600 ${Math.round(d * 0.4)}px ${SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(ini, x + d / 2, y + d / 2 + 1);
  ctx.restore();
}

/** Round image (avatar) or initials fallback. */
export function avatar(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, name: string, x: number, y: number, d: number, bg?: string, square = false) {
  if (!img) {
    if (square) {
      ctx.save();
      rr(ctx, x, y, d, d, d * 0.18);
      ctx.clip();
      initialsAvatar(ctx, name, x - d * 0.25, y - d * 0.25, d * 1.5, bg);
      ctx.restore();
      return;
    }
    return initialsAvatar(ctx, name, x, y, d, bg);
  }
  ctx.save();
  if (square) rr(ctx, x, y, d, d, d * 0.18);
  else {
    ctx.beginPath();
    ctx.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  }
  ctx.clip();
  cover(ctx, img, x, y, d, d);
  ctx.restore();
}

/** Compact number like 1.2K, 3.4M. */
export function compact(n: number) {
  if (!isFinite(n)) return "0";
  if (n < 1000) return String(Math.round(n));
  if (n < 1e6) return `${+(n / 1000).toFixed(n < 1e4 ? 1 : 0)}K`;
  return `${+(n / 1e6).toFixed(n < 1e7 ? 1 : 0)}M`;
}

/** Relative luminance check for picking a readable text colour on a background. */
export function isLight(hex: string) {
  const m = hex.replace("#", "");
  const n = parseInt(m.length === 3 ? m.replace(/./g, "$&$&") : m.slice(0, 6), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160;
}

export function slugify(s: string, fallback: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 50) || fallback;
}
