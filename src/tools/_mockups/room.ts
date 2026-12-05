// A simple interior: wall, floor, optional sideboard and plant, a framed print, and lighting.
import { ctx2d, grain, iw, ih, newCanvas, roundRect, seeded, shade, surface, type Img } from "./canvas";

export type FrameStyle = "black" | "white" | "oak" | "gold" | "none";
export type Floor = "wood" | "concrete" | "none";
export type Light = "soft" | "warm" | "spot";
export type RoomOpts = { wall: string; floor: Floor; frame: FrameStyle; mat: boolean; size: number; furniture: boolean; light: Light };
export const ROOM_W = 1600,
  ROOM_H = 1100;

function frameFill(x: CanvasRenderingContext2D, style: FrameStyle, l: number, t: number, w: number, h: number) {
  if (style === "gold") {
    const g = x.createLinearGradient(l, t, l + w, t + h);
    g.addColorStop(0, "#f6e3a1");
    g.addColorStop(0.3, "#c9a24a");
    g.addColorStop(0.55, "#f3d98c");
    g.addColorStop(0.8, "#a8822f");
    g.addColorStop(1, "#e7c873");
    return g;
  }
  if (style === "oak") {
    const g = x.createLinearGradient(l, t, l + w, t);
    const r = seeded(4);
    for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, shade("#b98a5a", (r() - 0.5) * 0.18));
    return g;
  }
  return style === "white" ? "#f4f4f5" : "#18181b";
}

function furniture(x: CanvasRenderingContext2D, floorY: number, cx: number) {
  const w = 760,
    h = 230,
    l = cx - w / 2,
    t = floorY - h - 30;
  // Legs.
  x.fillStyle = "#3f2f22";
  for (const lx of [l + 40, l + w - 52]) x.fillRect(lx, t + h, 12, 30);
  // Body.
  const g = x.createLinearGradient(0, t, 0, t + h);
  g.addColorStop(0, "#9a6f48");
  g.addColorStop(1, "#7a5537");
  x.fillStyle = g;
  roundRect(x, l, t, w, h, 6);
  x.fill();
  x.fillStyle = "#b5865a";
  x.fillRect(l - 8, t - 14, w + 16, 16);
  x.strokeStyle = "rgba(0,0,0,0.25)";
  x.lineWidth = 2;
  for (let i = 1; i < 3; i++) {
    x.beginPath();
    x.moveTo(l + (w * i) / 3, t + 10);
    x.lineTo(l + (w * i) / 3, t + h - 10);
    x.stroke();
  }
  x.fillStyle = "#d4b483";
  for (let i = 0; i < 3; i++) x.fillRect(l + (w * (i + 0.5)) / 3 - 22, t + 40, 44, 6);
  // Plant on the right end.
  const px = l + w - 110,
    py = t - 14;
  x.fillStyle = "#e7e5e4";
  x.beginPath();
  x.moveTo(px - 46, py - 120);
  x.lineTo(px + 46, py - 120);
  x.lineTo(px + 34, py);
  x.lineTo(px - 34, py);
  x.closePath();
  x.fill();
  const r = seeded(9);
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 2.2;
    const len = 120 + r() * 150;
    x.save();
    x.translate(px, py - 120);
    x.rotate(a + Math.PI / 2);
    x.fillStyle = shade("#3f7d4e", (r() - 0.5) * 0.4);
    x.beginPath();
    x.ellipse(0, -len / 2, 22 + r() * 12, len / 2, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }
  // Books and a vase on the left end.
  const bx = l + 70;
  ["#1e3a8a", "#b45309", "#e5e7eb"].forEach((col, i) => {
    x.fillStyle = col;
    x.fillRect(bx, py - 22 - i * 22, 170 - i * 14, 22);
  });
  x.fillStyle = "#a8a29e";
  x.beginPath();
  x.ellipse(bx + 260, py - 50, 30, 50, 0, 0, Math.PI * 2);
  x.fill();
  x.fillRect(bx + 248, py - 128, 24, 40);
}

/** Size and position of the framed print in room units. */
export function frameBox(img: Img, o: RoomOpts) {
  const wallH = o.floor === "none" ? ROOM_H : ROOM_H * 0.8;
  let ph = wallH * (o.size / 100);
  let pw = (ph * iw(img)) / ih(img);
  const maxW = ROOM_W * 0.66;
  if (pw > maxW) {
    ph *= maxW / pw;
    pw = maxW;
  }
  const sized = () => {
    const fw = o.frame === "none" ? 0 : Math.max(10, Math.min(pw, ph) * 0.045);
    const mat = o.mat && o.frame !== "none" ? Math.min(pw, ph) * 0.1 : 0;
    return { fw, mat, ow: pw + 2 * (fw + mat), oh: ph + 2 * (fw + mat) };
  };
  const withFurniture = o.furniture && o.floor !== "none";
  // Room between the ceiling margin and the floor (or the top of the sideboard).
  const top = 70,
    bottom = withFurniture ? wallH - 280 : wallH - 60;
  let z = sized();
  if (z.oh > bottom - top) {
    const k = (bottom - top) / z.oh;
    ph *= k;
    pw *= k;
    z = sized();
  }
  const cy = withFurniture ? (top + bottom) / 2 : Math.max(top + z.oh / 2, wallH * 0.47);
  return { l: ROOM_W / 2 - z.ow / 2, t: cy - z.oh / 2, ow: z.ow, oh: z.oh, fw: z.fw, mat: z.mat, pw, ph, wallH };
}

export function room(img: Img, o: RoomOpts, s: number) {
  const c = newCanvas(ROOM_W * s, ROOM_H * s);
  const x = ctx2d(c);
  const b = frameBox(img, o);
  // Wall.
  x.fillStyle = o.wall;
  x.fillRect(0, 0, c.width, c.height);
  grain(x, c.width, c.height, 0.035, 2);
  x.scale(s, s);
  // Floor with skirting board.
  if (o.floor !== "none") {
    const fl = newCanvas(c.width, Math.ceil((ROOM_H - b.wallH) * s));
    surface(ctx2d(fl), fl.width, fl.height, o.floor, o.floor === "wood" ? "#a87b52" : "#a8a29e", s);
    x.drawImage(fl, 0, b.wallH, ROOM_W, ROOM_H - b.wallH);
    x.fillStyle = shade(o.wall, 0.4);
    x.fillRect(0, b.wallH - 26, ROOM_W, 26);
    x.fillStyle = "rgba(0,0,0,0.12)";
    x.fillRect(0, b.wallH, ROOM_W, 3);
  }
  // Frame with a wall shadow.
  x.save();
  x.shadowColor = "rgba(0,0,0,0.35)";
  x.shadowBlur = 34;
  x.shadowOffsetX = 10;
  x.shadowOffsetY = 18;
  x.fillStyle = o.frame === "none" ? "#ffffff" : frameFill(x, o.frame, b.l, b.t, b.ow, b.oh);
  x.fillRect(b.l, b.t, b.ow, b.oh);
  x.restore();
  if (o.frame !== "none") {
    // Bevel: light top-left, dark bottom-right.
    x.strokeStyle = "rgba(255,255,255,0.25)";
    x.lineWidth = 2;
    x.strokeRect(b.l + 1, b.t + 1, b.ow - 2, b.oh - 2);
    const il = b.l + b.fw,
      it = b.t + b.fw,
      iw2 = b.ow - 2 * b.fw,
      ih2 = b.oh - 2 * b.fw;
    x.fillStyle = b.mat ? "#fbfbf9" : "#000";
    x.fillRect(il, it, iw2, ih2);
    // Inner shadow cast by the frame.
    const sh = x.createLinearGradient(il, it, il, it + 22);
    sh.addColorStop(0, "rgba(0,0,0,0.25)");
    sh.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = sh;
    x.fillRect(il, it, iw2, 22);
    if (b.mat) {
      x.strokeStyle = "rgba(0,0,0,0.18)";
      x.lineWidth = 3;
      x.strokeRect(il + b.mat - 2, it + b.mat - 2, b.pw + 4, b.ph + 4);
    }
  }
  x.drawImage(img, b.l + b.fw + b.mat, b.t + b.fw + b.mat, b.pw, b.ph);
  if (o.frame !== "none") {
    // Glass reflection.
    const gl = x.createLinearGradient(b.l, b.t, b.l + b.ow, b.t + b.oh);
    gl.addColorStop(0, "rgba(255,255,255,0.14)");
    gl.addColorStop(0.35, "rgba(255,255,255,0.03)");
    gl.addColorStop(0.36, "rgba(255,255,255,0)");
    x.fillStyle = gl;
    x.fillRect(b.l + b.fw, b.t + b.fw, b.ow - 2 * b.fw, b.oh - 2 * b.fw);
  }
  if (o.furniture && o.floor !== "none") {
    x.save();
    x.shadowColor = "rgba(0,0,0,0.3)";
    x.shadowBlur = 30;
    x.shadowOffsetY = 10;
    furniture(x, b.wallH + 40, ROOM_W / 2);
    x.restore();
  }
  // Lighting.
  x.setTransform(1, 0, 0, 1, 0, 0);
  if (o.light === "soft") {
    const g = x.createLinearGradient(0, 0, c.width, 0);
    g.addColorStop(0, "rgba(255,255,255,0.14)");
    g.addColorStop(1, "rgba(0,0,0,0.12)");
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
  } else if (o.light === "warm") {
    x.save();
    x.globalCompositeOperation = "multiply";
    x.fillStyle = "rgba(255,214,170,0.35)";
    x.fillRect(0, 0, c.width, c.height);
    x.restore();
  } else {
    const cx = c.width / 2,
      cy = (b.t + b.oh * 0.3) * s;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(b.ow, b.oh) * s);
    g.addColorStop(0, "rgba(255,248,230,0.12)");
    g.addColorStop(0.6, "rgba(0,0,0,0.05)");
    g.addColorStop(1, "rgba(0,0,0,0.45)");
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
  }
  return c;
}
