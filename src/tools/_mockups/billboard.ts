// An outdoor billboard scene: sky, skyline, structure, lamps, and the artwork on the face in perspective.
import { ctx2d, fitted, newCanvas, projector, quadPath, seeded, warp, type Img, type Pt, type V3 } from "./canvas";

export type Sky = "day" | "sunset" | "night";
export type BbFormat = "bulletin" | "poster" | "wide" | "portrait";
export type BbView = "front" | "left" | "right";
export type BbOpts = { sky: Sky; format: BbFormat; view: BbView; lights: boolean; city: boolean; scale: number };
export const BB_W = 1600,
  BB_H = 1000;
const RATIO: Record<BbFormat, number> = { bulletin: 48 / 14, poster: 2.2, wide: 16 / 9, portrait: 9 / 16 };
export const bbRatio = (f: BbFormat) => RATIO[f];
const HORIZON = 820;

function sky(x: CanvasRenderingContext2D, k: Sky) {
  const g = x.createLinearGradient(0, 0, 0, HORIZON);
  if (k === "day") {
    g.addColorStop(0, "#3b82f6");
    g.addColorStop(1, "#bfdbfe");
  } else if (k === "sunset") {
    g.addColorStop(0, "#312e81");
    g.addColorStop(0.45, "#db2777");
    g.addColorStop(0.8, "#f97316");
    g.addColorStop(1, "#fde68a");
  } else {
    g.addColorStop(0, "#020617");
    g.addColorStop(1, "#1e293b");
  }
  x.fillStyle = g;
  x.fillRect(0, 0, BB_W, HORIZON);
  const r = seeded(3);
  if (k === "night") {
    for (let i = 0; i < 160; i++) {
      x.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.6})`;
      x.fillRect(r() * BB_W, r() * HORIZON * 0.7, 1.6, 1.6);
    }
    x.fillStyle = "#f8fafc";
    x.beginPath();
    x.arc(1320, 150, 46, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#020617";
    x.beginPath();
    x.arc(1340, 138, 42, 0, Math.PI * 2);
    x.fill();
  } else if (k === "sunset") {
    const sg = x.createRadialGradient(300, HORIZON - 60, 0, 300, HORIZON - 60, 260);
    sg.addColorStop(0, "rgba(254,240,138,1)");
    sg.addColorStop(0.3, "rgba(253,186,116,0.7)");
    sg.addColorStop(1, "rgba(253,186,116,0)");
    x.fillStyle = sg;
    x.fillRect(0, 0, BB_W, HORIZON);
  } else {
    // A few soft clouds.
    x.fillStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 6; i++) {
      const cx = r() * BB_W,
        cy = 80 + r() * 260;
      for (let k2 = 0; k2 < 5; k2++) {
        x.beginPath();
        x.ellipse(cx + k2 * 34, cy + Math.sin(k2) * 8, 46, 22, 0, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
}

function skyline(x: CanvasRenderingContext2D, k: Sky) {
  const r = seeded(17);
  const col = k === "day" ? "#94a3b8" : k === "sunset" ? "#3b2547" : "#0b1222";
  let px = -20;
  while (px < BB_W) {
    const w = 50 + r() * 110,
      h = 80 + r() * 260;
    x.fillStyle = col;
    x.fillRect(px, HORIZON - h, w, h);
    if (k === "night") {
      for (let wy = HORIZON - h + 14; wy < HORIZON - 10; wy += 22)
        for (let wx = px + 8; wx < px + w - 10; wx += 16)
          if (r() > 0.55) {
            x.fillStyle = `rgba(253,224,71,${0.5 + r() * 0.4})`;
            x.fillRect(wx, wy, 7, 10);
          }
    }
    px += w + 4 + r() * 10;
  }
}

/** Screen quad for the sign face and helpers for the structure, in scene units. */
export function bbGeometry(o: BbOpts) {
  const ratio = RATIO[o.format];
  const sc = o.scale / 100;
  let SW = 900 * sc,
    SH = SW / ratio;
  if (ratio < 1) {
    SH = 520 * sc;
    SW = SH * ratio;
  }
  const yaw = o.view === "front" ? 0 : o.view === "left" ? 0.55 : -0.55;
  const P = projector(yaw, 0, 2600);
  const cx = BB_W / 2,
    cy = Math.max(340 + (1 - sc) * 120, 130 + SH / 2);
  const to = (v: V3): Pt => {
    const [a, b] = P(v);
    return [cx + a, cy + b];
  };
  const rect = (w: number, h: number, z: number, dy = 0): Pt[] => [to([-w / 2, -h / 2 + dy, z]), to([w / 2, -h / 2 + dy, z]), to([w / 2, h / 2 + dy, z]), to([-w / 2, h / 2 + dy, z])];
  return { SW, SH, to, rect, yaw, groundY: HORIZON + 90 - cy };
}

const area = (q: Pt[]) => q.reduce((a, p, i) => a + p[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * p[1], 0) / 2;
function poly(x: CanvasRenderingContext2D, q: Pt[], fill: string | CanvasGradient) {
  x.beginPath();
  q.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])));
  x.closePath();
  x.fillStyle = fill;
  x.fill();
}

export function billboard(img: Img, o: BbOpts, s: number) {
  const c = newCanvas(BB_W * s, BB_H * s);
  const x = ctx2d(c);
  x.scale(s, s);
  sky(x, o.sky);
  if (o.city) skyline(x, o.sky);
  // Ground.
  const gg = x.createLinearGradient(0, HORIZON, 0, BB_H);
  gg.addColorStop(0, o.sky === "night" ? "#0f172a" : o.sky === "sunset" ? "#3f2d3a" : "#4b5563");
  gg.addColorStop(1, o.sky === "night" ? "#020617" : o.sky === "sunset" ? "#1f1525" : "#1f2937");
  x.fillStyle = gg;
  x.fillRect(0, HORIZON, BB_W, BB_H - HORIZON);
  const G = bbGeometry(o);
  const { SW, SH, to, rect } = G;
  const pad = 16,
    depth = 36;
  const steel = o.sky === "night" ? "#1e293b" : "#374151";
  // Poles (two for wide boards, one for portrait).
  const poles = SW / SH > 1.4 ? [-SW * 0.28, SW * 0.28] : [0];
  for (const px of poles) {
    const pw = 22;
    poly(x, [to([px - pw, SH / 2, depth]), to([px + pw, SH / 2, depth]), to([px + pw, G.groundY, depth]), to([px - pw, G.groundY, depth])], steel);
  }
  // Side edge of the box (only one is visible when turned).
  const fo = rect(SW + 2 * pad, SH + 2 * pad, 0),
    bo = rect(SW + 2 * pad, SH + 2 * pad, depth);
  const sides = [
    [fo[1], bo[1], bo[2], fo[2]],
    [bo[0], fo[0], fo[3], bo[3]],
  ];
  for (const sd of sides) if (area(sd) > 0) poly(x, sd, "#111827");
  // Frame.
  x.save();
  x.shadowColor = "rgba(0,0,0,0.25)";
  x.shadowBlur = 20;
  poly(x, fo, "#1f2937");
  x.restore();
  // Face.
  const face = rect(SW, SH, 0);
  const tex = fitted(img, Math.round(SW * s * 1.2), Math.round(SH * s * 1.2), "cover");
  x.save();
  x.setTransform(1, 0, 0, 1, 0, 0);
  const fq = face.map(([a, b]) => [a * s, b * s] as Pt);
  warp(x, tex, fq, o.view === "front" ? 1 : 18);
  // Face light.
  x.save();
  quadPath(x, fq);
  x.clip();
  if (o.sky === "night") {
    x.fillStyle = o.lights ? "rgba(2,6,23,0.4)" : "rgba(2,6,23,0.62)";
    x.fillRect(0, 0, c.width, c.height);
    if (o.lights) {
      const n = Math.max(2, Math.round(SW / 260));
      for (let i = 0; i < n; i++) {
        const lx = -SW / 2 + (SW * (i + 0.5)) / n;
        const [ax, ay] = to([lx, -SH / 2, -60]);
        const gl = x.createRadialGradient(ax * s, ay * s, 0, ax * s, ay * s, SH * 1.1 * s);
        gl.addColorStop(0, "rgba(255,250,220,0.3)");
        gl.addColorStop(1, "rgba(255,250,220,0)");
        x.globalCompositeOperation = "lighter";
        x.fillStyle = gl;
        x.fillRect(0, 0, c.width, c.height);
        x.globalCompositeOperation = "source-over";
      }
    }
  } else if (o.sky === "sunset") {
    x.globalCompositeOperation = "multiply";
    x.fillStyle = "rgba(253,186,116,0.35)";
    x.fillRect(0, 0, c.width, c.height);
    x.globalCompositeOperation = "source-over";
  } else {
    const gl = x.createLinearGradient(fq[0][0], fq[0][1], fq[2][0], fq[2][1]);
    gl.addColorStop(0, "rgba(255,255,255,0.12)");
    gl.addColorStop(0.5, "rgba(255,255,255,0)");
    x.fillStyle = gl;
    x.fillRect(0, 0, c.width, c.height);
  }
  x.restore();
  x.restore();
  // Catwalk under the face.
  const cwY = SH / 2 + pad + 22;
  poly(x, [to([-SW / 2 - pad, cwY, 0]), to([SW / 2 + pad, cwY, 0]), to([SW / 2 + pad, cwY, -70]), to([-SW / 2 - pad, cwY, -70])], "#4b5563");
  x.strokeStyle = "#6b7280";
  x.lineWidth = 3;
  x.beginPath();
  const r1 = to([-SW / 2 - pad, cwY - 40, -70]),
    r2 = to([SW / 2 + pad, cwY - 40, -70]);
  x.moveTo(r1[0], r1[1]);
  x.lineTo(r2[0], r2[1]);
  const steps = Math.round(SW / 60);
  for (let i = 0; i <= steps; i++) {
    const px = -SW / 2 - pad + ((SW + 2 * pad) * i) / steps;
    const a = to([px, cwY, -70]),
      b = to([px, cwY - 40, -70]);
    x.moveTo(a[0], a[1]);
    x.lineTo(b[0], b[1]);
  }
  x.stroke();
  // Lamps on arms above the face.
  const n = Math.max(2, Math.round(SW / 260));
  for (let i = 0; i < n; i++) {
    const lx = -SW / 2 + (SW * (i + 0.5)) / n;
    const a = to([lx, -SH / 2 - pad, 0]),
      b = to([lx, -SH / 2 - pad - 34, -70]);
    x.strokeStyle = steel;
    x.lineWidth = 5;
    x.beginPath();
    x.moveTo(a[0], a[1]);
    x.lineTo(b[0], b[1]);
    x.stroke();
    x.fillStyle = o.sky === "night" && o.lights ? "#fef9c3" : "#9ca3af";
    x.beginPath();
    x.ellipse(b[0], b[1], 16, 7, 0, 0, Math.PI * 2);
    x.fill();
  }
  return c;
}
