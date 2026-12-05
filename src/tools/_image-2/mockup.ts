// Device and window frames drawn on canvas. Every size is relative to the
// screenshot width, so the live preview (downscaled) and the full render match.
import { ctx2d, newCanvas, roundRect } from "./canvas";

type Theme = "light" | "dark";
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function ellipsize(x: CanvasRenderingContext2D, s: string, max: number) {
  if (x.measureText(s).width <= max) return s;
  let lo = 0,
    hi = s.length;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (x.measureText(s.slice(0, m) + "…").width <= max) lo = m;
    else hi = m - 1;
  }
  return s.slice(0, lo) + "…";
}

function dots(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, gap: number, mono?: string) {
  ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
    x.beginPath();
    x.arc(cx + i * gap, cy, r, 0, Math.PI * 2);
    x.fillStyle = mono ?? col;
    x.fill();
  });
}

export function browserFrame(src: HTMLCanvasElement, o: { theme: Theme; url: string; showUrl: boolean; colorDots: boolean }) {
  const w = src.width,
    u = w / 1200;
  const bar = Math.round(60 * u),
    r = 14 * u;
  const out = newCanvas(w, src.height + bar);
  const x = ctx2d(out);
  const dark = o.theme === "dark";
  roundRect(x, 0, 0, out.width, out.height, r);
  x.save();
  x.clip();
  x.fillStyle = dark ? "#2b2b2f" : "#f1f3f4";
  x.fillRect(0, 0, w, bar);
  dots(x, 28 * u, bar / 2, 7 * u, 22 * u, o.colorDots ? undefined : dark ? "#55565b" : "#c8cacd");
  // Back / forward / reload glyphs.
  x.strokeStyle = dark ? "#9aa0a6" : "#5f6368";
  x.lineWidth = 2.2 * u;
  x.lineCap = "round";
  x.lineJoin = "round";
  const gy = bar / 2,
    gx = 110 * u,
    s = 6 * u;
  x.beginPath();
  x.moveTo(gx + s / 2, gy - s);
  x.lineTo(gx - s / 2, gy);
  x.lineTo(gx + s / 2, gy + s);
  x.moveTo(gx + 32 * u - s / 2, gy - s);
  x.lineTo(gx + 32 * u + s / 2, gy);
  x.lineTo(gx + 32 * u - s / 2, gy + s);
  x.stroke();
  x.beginPath();
  x.arc(gx + 68 * u, gy, s, -Math.PI * 0.2, Math.PI * 1.5);
  x.stroke();
  if (o.showUrl) {
    const px = 200 * u,
      pw = Math.max(80 * u, w - px - 40 * u),
      ph = 36 * u;
    roundRect(x, px, gy - ph / 2, pw, ph, ph / 2);
    x.fillStyle = dark ? "#1e1e22" : "#ffffff";
    x.fill();
    // Lock.
    x.strokeStyle = dark ? "#9aa0a6" : "#5f6368";
    x.lineWidth = 1.8 * u;
    const lx = px + 22 * u;
    x.strokeRect(lx - 5 * u, gy - 1 * u, 10 * u, 8 * u);
    x.beginPath();
    x.arc(lx, gy - 1 * u, 3.5 * u, Math.PI, 0);
    x.stroke();
    x.font = `${15 * u}px ${SANS}`;
    x.fillStyle = dark ? "#e3e3e3" : "#202124";
    x.textBaseline = "middle";
    x.fillText(ellipsize(x, o.url, pw - 60 * u), px + 40 * u, gy + 0.5 * u);
  }
  x.fillStyle = dark ? "#000" : "#dadce0";
  x.fillRect(0, bar - Math.max(1, u), w, Math.max(1, u));
  x.drawImage(src, 0, bar);
  x.restore();
  return out;
}

export function macFrame(src: HTMLCanvasElement, o: { theme: Theme; title: string; showBar: boolean }) {
  const w = src.width,
    u = w / 1200;
  const bar = o.showBar ? Math.round(52 * u) : 0,
    r = 12 * u;
  const out = newCanvas(w, src.height + bar);
  const x = ctx2d(out);
  const dark = o.theme === "dark";
  roundRect(x, 0, 0, out.width, out.height, r);
  x.save();
  x.clip();
  if (bar) {
    const g = x.createLinearGradient(0, 0, 0, bar);
    g.addColorStop(0, dark ? "#3a3a3c" : "#f6f6f6");
    g.addColorStop(1, dark ? "#2c2c2e" : "#e8e8e8");
    x.fillStyle = g;
    x.fillRect(0, 0, w, bar);
    dots(x, 24 * u, bar / 2, 7 * u, 22 * u);
    if (o.title) {
      x.font = `600 ${15 * u}px ${SANS}`;
      x.fillStyle = dark ? "#e5e5e7" : "#3c3c3e";
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText(ellipsize(x, o.title, w - 220 * u), w / 2, bar / 2);
    }
    x.fillStyle = dark ? "#1c1c1e" : "#d1d1d1";
    x.fillRect(0, bar - Math.max(1, u), w, Math.max(1, u));
  }
  x.drawImage(src, 0, bar);
  x.restore();
  roundRect(x, 0.5, 0.5, out.width - 1, out.height - 1, r);
  x.strokeStyle = dark ? "rgba(255,255,255,0.18)" : "rgba(0,0,0,0.18)";
  x.lineWidth = Math.max(1, u);
  x.stroke();
  return out;
}

export function windowsFrame(src: HTMLCanvasElement, o: { theme: Theme; title: string }) {
  const w = src.width,
    u = w / 1200;
  const bar = Math.round(42 * u),
    r = 8 * u;
  const out = newCanvas(w, src.height + bar);
  const x = ctx2d(out);
  const dark = o.theme === "dark";
  roundRect(x, 0, 0, out.width, out.height, [r, r, 0, 0]);
  x.save();
  x.clip();
  x.fillStyle = dark ? "#202020" : "#f3f3f3";
  x.fillRect(0, 0, w, bar);
  const ink = dark ? "#ffffff" : "#1a1a1a";
  // App icon.
  x.fillStyle = "#0078d4";
  roundRect(x, 16 * u, bar / 2 - 8 * u, 16 * u, 16 * u, 3 * u);
  x.fill();
  x.font = `${13.5 * u}px 'Segoe UI', ${SANS}`;
  x.fillStyle = ink;
  x.textBaseline = "middle";
  x.fillText(ellipsize(x, o.title, w - 230 * u), 44 * u, bar / 2);
  // Caption buttons.
  const bw = 46 * u,
    gs = 5 * u;
  x.strokeStyle = ink;
  x.lineWidth = Math.max(1, 1.1 * u);
  const c1 = w - bw * 2.5,
    c2 = w - bw * 1.5,
    c3 = w - bw * 0.5,
    cy = bar / 2;
  x.beginPath();
  x.moveTo(c1 - gs, cy);
  x.lineTo(c1 + gs, cy);
  x.stroke();
  roundRect(x, c2 - gs, cy - gs, gs * 2, gs * 2, 1.5 * u);
  x.stroke();
  x.beginPath();
  x.moveTo(c3 - gs, cy - gs);
  x.lineTo(c3 + gs, cy + gs);
  x.moveTo(c3 + gs, cy - gs);
  x.lineTo(c3 - gs, cy + gs);
  x.stroke();
  x.drawImage(src, 0, bar);
  x.restore();
  roundRect(x, 0.5, 0.5, out.width - 1, out.height - 1, [r, r, 0, 0]);
  x.strokeStyle = dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.2)";
  x.lineWidth = Math.max(1, u);
  x.stroke();
  return out;
}

export function phoneFrame(src: HTMLCanvasElement, o: { color: string; cutout: "island" | "notch" | "none"; buttons: boolean }) {
  const w = src.width,
    h = src.height,
    u = w / 400;
  const bez = 14 * u,
    side = o.buttons ? 5 * u : 0;
  const bw = w + 2 * bez,
    bh = h + 2 * bez;
  const rOut = 58 * u,
    rIn = rOut - bez;
  const out = newCanvas(bw + 2 * side, bh);
  const x = ctx2d(out);
  if (o.buttons) {
    x.fillStyle = o.color;
    roundRect(x, 0, bh * 0.2, side + 2 * u, bh * 0.07, 2 * u);
    x.fill();
    roundRect(x, 0, bh * 0.3, side + 2 * u, bh * 0.07, 2 * u);
    x.fill();
    roundRect(x, out.width - side - 2 * u, bh * 0.25, side + 2 * u, bh * 0.11, 2 * u);
    x.fill();
  }
  // Body with a subtle edge highlight.
  roundRect(x, side, 0, bw, bh, rOut);
  x.fillStyle = o.color;
  x.fill();
  x.strokeStyle = "rgba(255,255,255,0.18)";
  x.lineWidth = 2 * u;
  roundRect(x, side + 1.5 * u, 1.5 * u, bw - 3 * u, bh - 3 * u, rOut - 1.5 * u);
  x.stroke();
  roundRect(x, side + bez - 3 * u, bez - 3 * u, w + 6 * u, h + 6 * u, rIn + 3 * u);
  x.fillStyle = "#000";
  x.fill();
  x.save();
  roundRect(x, side + bez, bez, w, h, rIn);
  x.clip();
  x.drawImage(src, side + bez, bez);
  x.restore();
  x.fillStyle = "#000";
  if (o.cutout === "island") {
    const iw = 118 * u,
      ih = 34 * u;
    roundRect(x, side + bez + w / 2 - iw / 2, bez + 11 * u, iw, ih, ih / 2);
    x.fill();
  } else if (o.cutout === "notch") {
    const nw = 160 * u,
      nh = 30 * u;
    roundRect(x, side + bez + w / 2 - nw / 2, bez - 1, nw, nh, [0, 0, 18 * u, 18 * u]);
    x.fill();
  }
  return out;
}

export function laptopFrame(src: HTMLCanvasElement, o: { color: "dark" | "silver"; fit: "cover" | "contain"; screenBg: string }) {
  const sw = src.width,
    sh = Math.round((sw * 10) / 16);
  const u = sw / 1200;
  const bz = 34 * u,
    bzB = 44 * u;
  const lidW = sw + 2 * bz,
    lidH = sh + bz + bzB;
  const baseW = lidW * 1.16,
    baseH = 30 * u;
  const out = newCanvas(baseW, lidH + baseH);
  const x = ctx2d(out);
  const lx = (baseW - lidW) / 2;
  const dark = o.color === "dark";
  // Lid.
  roundRect(x, lx, 0, lidW, lidH, [26 * u, 26 * u, 4 * u, 4 * u]);
  x.fillStyle = dark ? "#1d1d1f" : "#2a2a2c";
  x.fill();
  x.strokeStyle = dark ? "#3a3a3c" : "#b9babd";
  x.lineWidth = 3 * u;
  x.stroke();
  // Camera.
  x.beginPath();
  x.arc(baseW / 2, bz / 2, 4 * u, 0, Math.PI * 2);
  x.fillStyle = "#3d3d40";
  x.fill();
  // Screen.
  x.fillStyle = o.screenBg;
  x.fillRect(lx + bz, bz, sw, sh);
  x.save();
  x.beginPath();
  x.rect(lx + bz, bz, sw, sh);
  x.clip();
  const s = o.fit === "cover" ? Math.max(sw / src.width, sh / src.height) : Math.min(sw / src.width, sh / src.height);
  const dw = src.width * s,
    dh = src.height * s;
  x.imageSmoothingQuality = "high";
  x.drawImage(src, lx + bz + (sw - dw) / 2, bz + (o.fit === "cover" ? 0 : (sh - dh) / 2), dw, dh);
  x.restore();
  // Base.
  const by = lidH;
  const g = x.createLinearGradient(0, by, 0, by + baseH);
  g.addColorStop(0, dark ? "#58585c" : "#e3e4e6");
  g.addColorStop(1, dark ? "#2c2c2e" : "#a9abae");
  x.beginPath();
  x.moveTo(0, by);
  x.lineTo(baseW, by);
  x.lineTo(baseW - 14 * u, by + baseH - 6 * u);
  x.quadraticCurveTo(baseW - 18 * u, by + baseH, baseW - 40 * u, by + baseH);
  x.lineTo(40 * u, by + baseH);
  x.quadraticCurveTo(18 * u, by + baseH, 14 * u, by + baseH - 6 * u);
  x.closePath();
  x.fillStyle = g;
  x.fill();
  // Opening notch.
  const nw = baseW * 0.14;
  roundRect(x, baseW / 2 - nw / 2, by, nw, baseH * 0.32, [0, 0, 8 * u, 8 * u]);
  x.fillStyle = dark ? "#3a3a3d" : "#c3c5c8";
  x.fill();
  return out;
}

export type Backdrop = { mode: "none" | "solid" | "gradient"; c1: string; c2: string; pad: number; shadow: boolean };

/** Place a frame on a background with padding (% of frame width) and a soft drop shadow. */
export function withBackdrop(frame: HTMLCanvasElement, b: Backdrop) {
  const p = Math.round((frame.width * b.pad) / 100);
  const out = newCanvas(frame.width + 2 * p, frame.height + 2 * p);
  const x = ctx2d(out);
  if (b.mode === "solid") {
    x.fillStyle = b.c1;
    x.fillRect(0, 0, out.width, out.height);
  } else if (b.mode === "gradient") {
    const g = x.createLinearGradient(0, 0, out.width, out.height);
    g.addColorStop(0, b.c1);
    g.addColorStop(1, b.c2);
    x.fillStyle = g;
    x.fillRect(0, 0, out.width, out.height);
  }
  if (b.shadow && p > 0) {
    x.shadowColor = "rgba(0,0,0,0.35)";
    x.shadowBlur = Math.min(p, frame.width * 0.05);
    x.shadowOffsetY = Math.min(p, frame.width * 0.05) * 0.4;
  }
  x.drawImage(frame, p, p);
  return out;
}
