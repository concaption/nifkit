// Devices drawn from scratch on canvas. Each takes a design scale `s` (output pixels per design unit).
import { ctx2d, fitted, newCanvas, roundRect, shade, type Img } from "./canvas";

export type Fit = "cover" | "contain";

function glare(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number) {
  const g = x.createLinearGradient(l, t, l + w * 0.7, t + h);
  g.addColorStop(0, "rgba(255,255,255,0.16)");
  g.addColorStop(0.45, "rgba(255,255,255,0.04)");
  g.addColorStop(0.46, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(l, t, w, h);
}

// ---------- Tablet ----------

export type TabletOpts = { model: "ipad" | "android"; landscape: boolean; color: string; fit: Fit; screenBg: string; glare: boolean };

export function tabletSize(o: TabletOpts): [number, number] {
  const ratio = o.model === "ipad" ? 0.7 : 0.625;
  const sw = 820,
    sh = sw / ratio;
  const bz = o.model === "ipad" ? 46 : 40;
  const w = sw + bz * 2,
    h = sh + bz * 2;
  return o.landscape ? [h, w] : [w, h];
}

export function tablet(img: Img, o: TabletOpts, s: number) {
  const [W, H] = tabletSize(o);
  const c = newCanvas(W * s, H * s);
  const x = ctx2d(c);
  x.scale(s, s);
  const bz = o.model === "ipad" ? 46 : 40;
  const rO = o.model === "ipad" ? 70 : 54,
    rI = o.model === "ipad" ? 28 : 18;
  // Body with a metallic edge.
  roundRect(x, 0, 0, W, H, rO);
  const edge = x.createLinearGradient(0, 0, W, H);
  edge.addColorStop(0, shade(o.color, 0.35));
  edge.addColorStop(0.5, shade(o.color, -0.1));
  edge.addColorStop(1, shade(o.color, 0.25));
  x.fillStyle = edge;
  x.fill();
  roundRect(x, 5, 5, W - 10, H - 10, rO - 5);
  x.fillStyle = "#0b0b0d";
  x.fill();
  // Screen.
  const sl = bz,
    st = bz,
    sw = W - 2 * bz,
    sh = H - 2 * bz;
  x.save();
  roundRect(x, sl, st, sw, sh, rI);
  x.clip();
  x.drawImage(fitted(img, sw * s, sh * s, o.fit, o.screenBg, true), sl, st, sw, sh);
  if (o.glare) glare(x, sl, st, sw, sh);
  x.restore();
  // Front camera on the long edge (top in landscape, top in portrait).
  const cx = W / 2,
    cy = bz / 2;
  x.beginPath();
  x.arc(cx, cy, 6.5, 0, Math.PI * 2);
  x.fillStyle = "#1c1c22";
  x.fill();
  x.beginPath();
  x.arc(cx, cy, 3, 0, Math.PI * 2);
  x.fillStyle = "#2a3550";
  x.fill();
  return c;
}

// ---------- Desktop ----------

export type DesktopOpts = { style: "imac" | "monitor"; color: string; fit: Fit; screenBg: string; glare: boolean };

const SCREEN_W = 1600,
  SCREEN_H = 900;

export function desktopSize(o: DesktopOpts): [number, number] {
  if (o.style === "imac") {
    const bz = 36;
    const w = SCREEN_W + bz * 2;
    const h = SCREEN_H + bz * 2 + 150 + 300 + 26;
    return [w, h];
  }
  const bz = 18;
  return [SCREEN_W + bz * 2, SCREEN_H + bz * 2 + 260 + 30];
}

export function desktop(img: Img, o: DesktopOpts, s: number) {
  const [W, H] = desktopSize(o);
  const c = newCanvas(W * s, H * s);
  const x = ctx2d(c);
  x.scale(s, s);
  if (o.style === "imac") {
    const bz = 36,
      chin = 150;
    const bodyH = SCREEN_H + bz * 2 + chin;
    // Stand (behind the body).
    const standW = 420,
      standTop = bodyH - 30,
      standH = 300;
    const sg = x.createLinearGradient(W / 2 - standW / 2, 0, W / 2 + standW / 2, 0);
    sg.addColorStop(0, shade(o.color, -0.25));
    sg.addColorStop(0.5, shade(o.color, 0.15));
    sg.addColorStop(1, shade(o.color, -0.25));
    x.fillStyle = sg;
    x.beginPath();
    x.moveTo(W / 2 - standW / 2 + 40, standTop);
    x.lineTo(W / 2 + standW / 2 - 40, standTop);
    x.lineTo(W / 2 + standW / 2, standTop + standH);
    x.lineTo(W / 2 - standW / 2, standTop + standH);
    x.closePath();
    x.fill();
    // Foot.
    roundRect(x, W / 2 - standW / 2 - 20, standTop + standH - 4, standW + 40, 26, [0, 0, 12, 12]);
    x.fillStyle = shade(o.color, -0.35);
    x.fill();
    // Body: coloured chin, light bezel.
    roundRect(x, 0, 0, W, bodyH, 30);
    const bg = x.createLinearGradient(0, SCREEN_H + bz * 2, 0, bodyH);
    bg.addColorStop(0, shade(o.color, 0.05));
    bg.addColorStop(1, shade(o.color, -0.12));
    x.fillStyle = bg;
    x.fill();
    roundRect(x, 0, 0, W, SCREEN_H + bz * 2, [30, 30, 0, 0]);
    x.fillStyle = "#f4f4f5";
    x.fill();
    x.fillStyle = "#111";
    x.fillRect(bz - 4, bz - 4, SCREEN_W + 8, SCREEN_H + 8);
    x.save();
    x.beginPath();
    x.rect(bz, bz, SCREEN_W, SCREEN_H);
    x.clip();
    x.drawImage(fitted(img, SCREEN_W * s, SCREEN_H * s, o.fit, o.screenBg, true), bz, bz, SCREEN_W, SCREEN_H);
    if (o.glare) glare(x, bz, bz, SCREEN_W, SCREEN_H);
    x.restore();
    // Camera.
    x.beginPath();
    x.arc(W / 2, bz / 2, 5, 0, Math.PI * 2);
    x.fillStyle = "#3f3f46";
    x.fill();
    return c;
  }
  // Monitor.
  const bz = 18;
  const bodyH = SCREEN_H + bz * 2;
  const dark = o.color === "#e5e7eb" || o.color === "#f4f4f5" ? false : true;
  const frame = o.color;
  // Neck.
  const nw = 120;
  const ng = x.createLinearGradient(W / 2 - nw / 2, 0, W / 2 + nw / 2, 0);
  ng.addColorStop(0, shade(frame, -0.3));
  ng.addColorStop(0.5, shade(frame, 0.12));
  ng.addColorStop(1, shade(frame, -0.3));
  x.fillStyle = ng;
  x.fillRect(W / 2 - nw / 2, bodyH - 10, nw, 240);
  // Base.
  x.beginPath();
  x.ellipse(W / 2, bodyH + 240, 300, 34, 0, 0, Math.PI * 2);
  const bg2 = x.createLinearGradient(0, bodyH + 206, 0, bodyH + 274);
  bg2.addColorStop(0, shade(frame, 0.18));
  bg2.addColorStop(1, shade(frame, -0.35));
  x.fillStyle = bg2;
  x.fill();
  roundRect(x, 0, 0, W, bodyH, 14);
  x.fillStyle = frame;
  x.fill();
  x.strokeStyle = dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.12)";
  x.lineWidth = 2;
  x.stroke();
  x.fillStyle = "#000";
  x.fillRect(bz, bz, SCREEN_W, SCREEN_H);
  x.save();
  x.beginPath();
  x.rect(bz, bz, SCREEN_W, SCREEN_H);
  x.clip();
  x.drawImage(fitted(img, SCREEN_W * s, SCREEN_H * s, o.fit, o.screenBg, true), bz, bz, SCREEN_W, SCREEN_H);
  if (o.glare) glare(x, bz, bz, SCREEN_W, SCREEN_H);
  x.restore();
  // Power light.
  x.beginPath();
  x.arc(W - 40, bodyH - bz / 2, 2.5, 0, Math.PI * 2);
  x.fillStyle = "#60a5fa";
  x.fill();
  return c;
}

// ---------- Phone (used by the app store generator) ----------

/** A modern phone drawn into a box of the given screen size (in output pixels). */
export function phone(img: Img, sw: number, sh: number, color: string) {
  const bz = sw * 0.035;
  const W = sw + bz * 2,
    H = sh + bz * 2;
  const c = newCanvas(W, H);
  const x = ctx2d(c);
  const rO = sw * 0.14,
    rI = rO - bz;
  roundRect(x, 0, 0, W, H, rO);
  const edge = x.createLinearGradient(0, 0, W, 0);
  edge.addColorStop(0, shade(color, 0.3));
  edge.addColorStop(0.5, shade(color, -0.1));
  edge.addColorStop(1, shade(color, 0.3));
  x.fillStyle = edge;
  x.fill();
  roundRect(x, bz * 0.35, bz * 0.35, W - bz * 0.7, H - bz * 0.7, rO - bz * 0.35);
  x.fillStyle = "#050507";
  x.fill();
  x.save();
  roundRect(x, bz, bz, sw, sh, rI);
  x.clip();
  x.drawImage(fitted(img, sw, sh, "cover", "#000", true), bz, bz, sw, sh);
  x.restore();
  // Island.
  const iw = sw * 0.3,
    ih = sw * 0.085;
  roundRect(x, W / 2 - iw / 2, bz + sw * 0.03, iw, ih, ih / 2);
  x.fillStyle = "#000";
  x.fill();
  return c;
}

export function tabletFlat(img: Img, sw: number, sh: number, color: string) {
  const bz = Math.min(sw, sh) * 0.045;
  const W = sw + bz * 2,
    H = sh + bz * 2;
  const c = newCanvas(W, H);
  const x = ctx2d(c);
  roundRect(x, 0, 0, W, H, bz * 1.6);
  x.fillStyle = shade(color, 0.1);
  x.fill();
  roundRect(x, bz * 0.18, bz * 0.18, W - bz * 0.36, H - bz * 0.36, bz * 1.45);
  x.fillStyle = "#0b0b0d";
  x.fill();
  x.save();
  roundRect(x, bz, bz, sw, sh, bz * 0.6);
  x.clip();
  x.drawImage(fitted(img, sw, sh, "cover", "#000", true), bz, bz, sw, sh);
  x.restore();
  return c;
}
