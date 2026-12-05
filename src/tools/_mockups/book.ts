// A 3D book: cover, spine, page block and top edge projected with perspective, drawn with back-face culling.
import { ctx2d, fitted, iw, ih, lum, newCanvas, paintBackdrop, projector, shade, warp, type Img, type Pt, type V3 } from "./canvas";
import type { Stage } from "./ui";

export type BookView = "spine" | "pages" | "flat";
export type BookOpts = { view: BookView; thick: number; spine: string; spineText: string; paper: string; hinge: boolean };

export const BOOK_H = 1200;
export const bookAspect = (img: Img) => Math.max(0.45, Math.min(1.2, iw(img) / ih(img)));

function pagesTex(w: number, h: number, paper: string, vertical: boolean) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  x.fillStyle = paper;
  x.fillRect(0, 0, c.width, c.height);
  const n = vertical ? c.width : c.height;
  for (let i = 0; i < n; i += 2) {
    x.fillStyle = `rgba(0,0,0,${0.04 + ((i * 7919) % 13) / 260})`;
    if (vertical) x.fillRect(i, 0, 1, c.height);
    else x.fillRect(0, i, c.width, 1);
  }
  // Shade towards the outside like a real page block.
  const g = vertical ? x.createLinearGradient(0, 0, c.width, 0) : x.createLinearGradient(0, 0, 0, c.height);
  g.addColorStop(0, "rgba(0,0,0,0.10)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

function spineTex(w: number, h: number, o: BookOpts, s: number) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  const g = x.createLinearGradient(0, 0, c.width, 0);
  g.addColorStop(0, shade(o.spine, -0.25));
  g.addColorStop(0.5, shade(o.spine, 0.08));
  g.addColorStop(1, shade(o.spine, -0.15));
  x.fillStyle = g;
  x.fillRect(0, 0, c.width, c.height);
  if (o.spineText.trim()) {
    x.save();
    x.translate(c.width / 2, c.height * 0.08);
    x.rotate(Math.PI / 2);
    const size = Math.min(c.width * 0.5, 64 * s);
    x.font = `700 ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    x.fillStyle = lum(o.spine) > 0.6 ? "#111827" : "#f9fafb";
    x.textBaseline = "middle";
    let txt = o.spineText.trim();
    const max = c.height * 0.84;
    while (txt.length > 1 && x.measureText(txt).width > max) txt = txt.slice(0, -1);
    x.fillText(txt, 0, 0);
    x.restore();
  }
  return c;
}

function frontTex(img: Img, w: number, h: number, o: BookOpts) {
  const c = fitted(img, w, h, "cover");
  if (o.hinge) {
    const x = ctx2d(c);
    const hw = c.width * 0.05;
    const g = x.createLinearGradient(0, 0, hw, 0);
    g.addColorStop(0, "rgba(0,0,0,0.28)");
    g.addColorStop(0.35, "rgba(255,255,255,0.18)");
    g.addColorStop(0.6, "rgba(0,0,0,0.12)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, hw, c.height);
  }
  return c;
}

const area = (q: Pt[]) => q.reduce((a, p, i) => a + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0) / 2;

/** Projected faces for a W x H x T box. Exported for tests. */
export function bookFaces(W: number, H: number, T: number, view: BookView) {
  const yaw = view === "spine" ? -0.55 : view === "pages" ? 0.55 : 0;
  const P = projector(yaw, view === "flat" ? 0 : -0.1, H * 3.2);
  const a = W / 2,
    b = H / 2,
    d = T / 2;
  const pr = (pts: V3[]) => pts.map(P);
  return {
    front: pr([[-a, -b, -d], [a, -b, -d], [a, b, -d], [-a, b, -d]]),
    spine: pr([[-a, -b, d], [-a, -b, -d], [-a, b, -d], [-a, b, d]]),
    pages: pr([[a, -b, -d], [a, -b, d], [a, b, d], [a, b, -d]]),
    top: pr([[-a, -b, d], [a, -b, d], [a, -b, -d], [-a, -b, -d]]),
  };
}

export function bookVisible(q: Pt[]) {
  return area(q) > 1e-6;
}

/** Size in design units of the presented book (for the shell's size readout). */
export function bookSize(aspect: number, o: BookOpts, st: Stage) {
  const f = bookFaces(BOOK_H * aspect, BOOK_H, o.view === "flat" ? 0 : o.thick, o.view);
  const pts = Object.values(f).flat();
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const qw = Math.max(...xs) - Math.min(...xs),
    qh = Math.max(...ys) - Math.min(...ys);
  const pad = Math.round((Math.max(qw, qh) * Math.max(st.pad, st.mode === "none" && st.shadow ? 4 : 0)) / 100);
  const floor = st.shadow ? qh * 0.06 : 0;
  return { W: Math.ceil(qw + 2 * pad), H: Math.ceil(qh + 2 * pad + floor), pad, minX: Math.min(...xs), minY: Math.min(...ys), qw, qh };
}

export function renderBook(img: Img, o: BookOpts, st: Stage, s: number) {
  const aspect = bookAspect(img);
  const W = BOOK_H * aspect,
    H = BOOK_H,
    T = o.view === "flat" ? 0 : o.thick;
  const g = bookSize(aspect, o, st);
  const out = newCanvas(g.W * s, g.H * s);
  const x = ctx2d(out);
  paintBackdrop(x, out.width, out.height, st);
  const f = bookFaces(W, H, T, o.view);
  const map = (q: Pt[]): Pt[] => q.map(([px, py]) => [(px - g.minX + g.pad) * s, (py - g.minY + g.pad) * s]);
  const layer = newCanvas(out.width, out.height);
  const lx = ctx2d(layer);
  const texW = Math.max(2, Math.round(W * s)),
    texH = Math.max(2, Math.round(H * s)),
    texT = Math.max(2, Math.round(T * s));
  if (T > 0) {
    if (bookVisible(f.spine)) {
      warp(lx, spineTex(texT, texH, o, s), map(f.spine), 8);
    }
    if (bookVisible(f.pages)) warp(lx, pagesTex(texT, texH, o.paper, true), map(f.pages), 8);
    if (bookVisible(f.top)) warp(lx, pagesTex(texW, texT, o.paper, false), map(f.top), 8);
  }
  warp(lx, frontTex(img, texW, texH, o), map(f.front), o.view === "flat" ? 1 : 16);
  if (st.shadow) {
    // Contact shadow on the floor, then the book with a soft drop shadow.
    const base = map([f.front[3], f.front[2], T > 0 ? (o.view === "spine" ? f.spine[3] : f.pages[2]) : f.front[2]]);
    const cx = (Math.min(...base.map((p) => p[0])) + Math.max(...base.map((p) => p[0]))) / 2;
    const cy = Math.max(...base.map((p) => p[1]));
    const rx = (Math.max(...base.map((p) => p[0])) - Math.min(...base.map((p) => p[0]))) * 0.6;
    const eg = x.createRadialGradient(cx, cy, 0, cx, cy, rx);
    eg.addColorStop(0, "rgba(15,23,42,0.35)");
    eg.addColorStop(1, "rgba(15,23,42,0)");
    x.save();
    x.translate(cx, cy);
    x.scale(1, 0.12);
    x.translate(-cx, -cy);
    x.fillStyle = eg;
    x.beginPath();
    x.arc(cx, cy, rx, 0, Math.PI * 2);
    x.fill();
    x.restore();
    x.save();
    x.shadowColor = "rgba(15,23,42,0.3)";
    x.shadowBlur = 40 * s;
    x.shadowOffsetX = (o.view === "pages" ? -14 : 14) * s;
    x.shadowOffsetY = 18 * s;
    x.drawImage(layer, 0, 0);
    x.restore();
  } else x.drawImage(layer, 0, 0);
  return out;
}
