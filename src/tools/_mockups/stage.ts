// Puts a rendered device on a backdrop, optionally turned in 3D, with a soft shadow that follows its shape.
import { ctx2d, newCanvas, paintBackdrop, projector, warp, type Pt } from "./canvas";
import type { Stage } from "./ui";

export type Tilt = "none" | "left" | "right";

export function geom(w: number, h: number, st: Stage, tilt: Tilt) {
  let q: Pt[] = [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  if (tilt !== "none") {
    const P = projector(tilt === "left" ? 0.42 : -0.42, -0.06, Math.max(w, h) * 2.4);
    q = q.map(([x, y]) => P([x - w / 2, y - h / 2, 0]));
  }
  const xs = q.map((p) => p[0]),
    ys = q.map((p) => p[1]);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const qw = Math.max(...xs) - minX,
    qh = Math.max(...ys) - minY;
  const pad = st.mode === "none" && !st.shadow ? 0 : Math.round((Math.max(qw, qh) * (st.mode === "none" ? Math.max(st.pad, st.shadow ? 4 : 0) : st.pad)) / 100);
  q = q.map(([x, y]) => [x - minX + pad, y - minY + pad]);
  return { q, W: Math.ceil(qw + 2 * pad), H: Math.ceil(qh + 2 * pad), qw, qh };
}

export function present(dev: HTMLCanvasElement, st: Stage, tilt: Tilt) {
  const g = geom(dev.width, dev.height, st, tilt);
  const out = newCanvas(g.W, g.H);
  const x = ctx2d(out);
  paintBackdrop(x, g.W, g.H, st);
  // Draw the (possibly warped) device on its own layer, then composite it with a shadow.
  const layer = newCanvas(g.W, g.H);
  const lx = ctx2d(layer);
  if (tilt === "none") lx.drawImage(dev, g.q[0][0], g.q[0][1]);
  else warp(lx, dev, g.q, 24);
  if (st.shadow) {
    const big = Math.max(g.qw, g.qh);
    x.save();
    x.shadowColor = "rgba(15,23,42,0.35)";
    x.shadowBlur = big * 0.05;
    x.shadowOffsetY = big * 0.025;
    x.drawImage(layer, 0, 0);
    x.restore();
  } else x.drawImage(layer, 0, 0);
  return out;
}
