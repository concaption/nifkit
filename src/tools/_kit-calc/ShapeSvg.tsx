"use client";
// Labelled diagrams for the geometry calculator. 2D shapes are drawn to scale from the solved
// parameters; 3D solids are schematic (oblique view) with proportions taken from the parameters.
// Model coordinates are y-up; `fit` maps them into the SVG box.
import type { P } from "./geometry";

type Pt = [number, number];
type Path = { pts: Pt[]; closed?: boolean; dashed?: boolean; fill?: boolean };
type Label = { at: Pt; text: string; anchor?: "start" | "middle" | "end" };
type Drawing = { paths: Path[]; labels: Label[] };

const TAU = Math.PI * 2;
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 64): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}
const ell = (cx: number, cy: number, rx: number, ry: number): Path => ({ pts: arc(cx, cy, rx, ry, 0, TAU), closed: true, fill: true });
const line = (a: Pt, b: Pt, dashed = false): Path => ({ pts: [a, b], dashed });
const mid = (a: Pt, b: Pt, dx = 0, dy = 0): Pt => [(a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dy];
const f = (x: number) => String(Number(x.toPrecision(4)));

/** Clamp ratios so extreme inputs still give a readable picture. */
const clampRatio = (a: number, b: number, max = 6) => {
  const r = a / b;
  if (r > max) return [max, 1];
  if (r < 1 / max) return [1, max];
  return [a, b];
};

function draw(id: string, p: P, sym: (k: string) => string): Drawing {
  const L = (k: string) => `${sym(k)} = ${f(p[k])}`;
  switch (id) {
    case "square": {
      const a = 1;
      return { paths: [{ pts: [[0, 0], [a, 0], [a, a], [0, a]], closed: true, fill: true }, line([0, 0], [a, a], true)], labels: [{ at: [a / 2, -0.12], text: L("a") }, { at: [a * 0.62, a * 0.45], text: "d", anchor: "start" }] };
    }
    case "rectangle": {
      const [l, w] = clampRatio(p.l, p.w);
      return { paths: [{ pts: [[0, 0], [l, 0], [l, w], [0, w]], closed: true, fill: true }, line([0, 0], [l, w], true)], labels: [{ at: [l / 2, -0.12 * Math.max(l, w)], text: L("l") }, { at: [l + 0.06 * Math.max(l, w), w / 2], text: L("w"), anchor: "start" }] };
    }
    case "circle":
      return { paths: [ell(0, 0, 1, 1), line([0, 0], [1, 0], true)], labels: [{ at: [0.5, 0.08], text: L("r") }] };
    case "semicircle":
      return { paths: [{ pts: [...arc(0, 0, 1, 1, 0, Math.PI), [-1, 0]], closed: true, fill: true }, line([0, 0], [0.7, 0.7], true)], labels: [{ at: [0.45, 0.2], text: L("r"), anchor: "start" }] };
    case "ellipse": {
      const [a, b] = clampRatio(p.a, p.b, 5);
      return { paths: [ell(0, 0, a, b), line([0, 0], [a, 0], true), line([0, 0], [0, b], true)], labels: [{ at: [a / 2, -0.12 * a], text: L("a") }, { at: [0.06 * a, b / 2], text: L("b"), anchor: "start" }] };
    }
    case "parallelogram": {
      const dx = Math.sqrt(Math.max(0, p.s ** 2 - p.h ** 2));
      const s = Math.max(p.b + dx, p.h);
      const pts: Pt[] = [[0, 0], [p.b, 0], [p.b + dx, p.h], [dx, p.h]];
      return { paths: [{ pts, closed: true, fill: true }, line([dx, p.h], [dx, 0], true)], labels: [{ at: [p.b / 2, -0.1 * s], text: L("b") }, { at: [dx + 0.03 * s, p.h / 2], text: L("h"), anchor: "start" }, { at: mid([p.b, 0], [p.b + dx, p.h], 0.04 * s), text: L("s"), anchor: "start" }] };
    }
    case "trapezoid": {
      const { a, b, h } = p;
      const x0 = (a - b) / 2;
      const s = Math.max(a, b, h);
      return { paths: [{ pts: [[0, 0], [a, 0], [x0 + b, h], [x0, h]], closed: true, fill: true }, line([x0, h], [x0, 0], true)], labels: [{ at: [a / 2, -0.1 * s], text: L("a") }, { at: [x0 + b / 2, h + 0.06 * s], text: L("b") }, { at: [x0 + 0.03 * s, h / 2], text: L("h"), anchor: "start" }] };
    }
    case "rhombus": {
      const [d1, d2] = clampRatio(p.p, p.q, 5);
      return {
        paths: [{ pts: [[d1 / 2, 0], [0, d2 / 2], [-d1 / 2, 0], [0, -d2 / 2]], closed: true, fill: true }, line([-d1 / 2, 0], [d1 / 2, 0], true), line([0, -d2 / 2], [0, d2 / 2], true)],
        labels: [{ at: [d1 / 4, 0.04 * d1], text: L("p") }, { at: [0.03 * d1, -d2 / 4], text: L("q"), anchor: "start" }],
      };
    }
    case "polygon": {
      const n = Math.max(3, Math.min(64, Math.round(p.n)));
      const pts: Pt[] = Array.from({ length: n }, (_, i) => [Math.cos(-Math.PI / 2 - Math.PI / n + (i * TAU) / n), Math.sin(-Math.PI / 2 - Math.PI / n + (i * TAU) / n)]);
      const ap = Math.cos(Math.PI / n);
      return { paths: [{ pts, closed: true, fill: true }, line([0, 0], [0, -ap], true)], labels: [{ at: [0, -ap - 0.14], text: `${L("s")}, n = ${n}` }, { at: [0.05, -ap / 2], text: "a", anchor: "start" }] };
    }
    case "sector": {
      const t = (Math.min(360, p.t) * Math.PI) / 180;
      const pts: Pt[] = [[0, 0], ...arc(0, 0, 1, 1, 0, t)];
      return { paths: [{ pts, closed: true, fill: true }], labels: [{ at: [0.5, -0.1], text: L("r") }, { at: [0.22 * Math.cos(t / 2), 0.22 * Math.sin(t / 2)], text: `θ = ${f(p.t)}°`, anchor: "start" }] };
    }
    case "annulus": {
      const r = Math.max(0.05, Math.min(0.95, p.r / p.R));
      return { paths: [ell(0, 0, 1, 1), { pts: arc(0, 0, r, r, 0, TAU), closed: true }, line([0, 0], [1, 0], true), line([0, 0], [0, r], true)], labels: [{ at: [0.65, -0.1], text: L("R") }, { at: [0.04, r / 2], text: L("r"), anchor: "start" }] };
    }
    /* ---------------- 3D, oblique: depth goes up-right */
    case "cube":
    case "cuboid": {
      const l = id === "cube" ? 1 : p.l,
        w = id === "cube" ? 1 : p.w,
        h = id === "cube" ? 1 : p.h;
      const m = Math.max(l, w, h);
      const [L1, W1, H1] = [Math.max(l, m / 6), Math.max(w, m / 6), Math.max(h, m / 6)];
      const dx = W1 * 0.5,
        dy = W1 * 0.35;
      const A: Pt = [0, 0], B: Pt = [L1, 0], C: Pt = [L1, H1], D: Pt = [0, H1];
      const o = (q: Pt): Pt => [q[0] + dx, q[1] + dy];
      return {
        paths: [
          { pts: [A, B, C, D], closed: true, fill: true },
          { pts: [B, o(B), o(C), C], closed: true, fill: true },
          { pts: [D, C, o(C), o(D)], closed: true, fill: true },
          line(A, o(A), true), line(o(A), o(B), true), line(o(A), o(D), true),
        ],
        labels: id === "cube" ? [{ at: [L1 / 2, -0.12 * m], text: L("a") }] : [{ at: [L1 / 2, -0.12 * m], text: L("l") }, { at: [L1 + dx / 2 + 0.05 * m, dy / 2 - 0.05 * m], text: L("w"), anchor: "start" }, { at: [-0.05 * m, H1 / 2], text: L("h"), anchor: "end" }],
      };
    }
    case "sphere":
      return { paths: [ell(0, 0, 1, 1), { pts: arc(0, 0, 1, 0.3, Math.PI, TAU) }, { pts: arc(0, 0, 1, 0.3, 0, Math.PI), dashed: true }, line([0, 0], [1, 0], true)], labels: [{ at: [0.5, 0.08], text: L("r") }] };
    case "hemisphere":
      return { paths: [{ pts: [...arc(0, 0, 1, 1, 0, Math.PI), ...arc(0, 0, 1, 0.3, Math.PI, TAU)], closed: true, fill: true }, { pts: arc(0, 0, 1, 0.3, 0, Math.PI), dashed: true }, line([0, 0], [1, 0], true)], labels: [{ at: [0.5, 0.08], text: L("r") }] };
    case "cylinder":
    case "cone":
    case "frustum":
    case "capsule": {
      const R = id === "frustum" ? p.R : p.r;
      const r2 = id === "frustum" ? p.r : id === "cone" ? 0 : p.r;
      const h0 = id === "capsule" ? p.a : p.h;
      const [Rs, hs] = clampRatio(R, h0 / 2, 4);
      const k = Rs / R;
      const rt = r2 * k,
        h = hs * 2,
        e = 0.3;
      const paths: Path[] = [
        { pts: [...arc(0, 0, Rs, Rs * e, Math.PI, TAU), [Rs, 0], [rt, h], ...(rt > 0 ? arc(0, h, rt, rt * e, 0, Math.PI) : []), [-rt, h], [-Rs, 0]], closed: true, fill: true },
        { pts: arc(0, 0, Rs, Rs * e, 0, Math.PI), dashed: true },
      ];
      if (rt > 0) paths.push({ pts: arc(0, h, rt, rt * e, Math.PI, TAU) });
      if (id === "capsule") {
        paths.push({ pts: arc(0, h, rt, rt, 0, Math.PI), fill: true }, { pts: arc(0, 0, Rs, Rs, Math.PI, TAU), fill: true });
      }
      paths.push(line([0, 0], [Rs, 0], true), line([0, 0], [0, h], true));
      const labels: Label[] = [
        { at: [Rs / 2, 0.06 * Rs + 0.02 * h], text: id === "frustum" ? L("R") : L("r") },
        { at: [0.05 * Rs, h / 2], text: id === "capsule" ? L("a") : L("h"), anchor: "start" },
      ];
      if (id === "frustum") labels.push({ at: [0, h + rt * e + 0.08 * Rs], text: L("r") });
      return { paths, labels };
    }
    case "pyramid": {
      const [a, h] = clampRatio(p.a, p.h, 4);
      const dx = a * 0.45,
        dy = a * 0.3;
      const A: Pt = [0, 0], B: Pt = [a, 0], C: Pt = [a + dx, dy], D: Pt = [dx, dy];
      const T: Pt = [(a + dx) / 2, dy / 2 + h];
      const M: Pt = [(a + dx) / 2, dy / 2];
      return {
        paths: [{ pts: [A, B, T], closed: true, fill: true }, { pts: [B, C, T], closed: true, fill: true }, line(A, D, true), line(D, C, true), line(D, T, true), line(M, T, true)],
        labels: [{ at: [a / 2, -0.12 * Math.max(a, h)], text: L("a") }, { at: [M[0] + 0.04 * a, M[1] + h / 2], text: L("h"), anchor: "start" }],
      };
    }
    case "prism": {
      const [a, l] = clampRatio(p.a, p.l, 4);
      const t: Pt[] = [[0, 0], [a, 0], [a / 2, (a * Math.sqrt(3)) / 2]];
      const o = (q: Pt): Pt => [q[0] + l * 0.75, q[1] + l * 0.3];
      return {
        paths: [{ pts: t, closed: true, fill: true }, { pts: [t[1], o(t[1]), o(t[2]), t[2]], closed: true, fill: true }, line(t[0], o(t[0]), true), line(o(t[0]), o(t[1]), true), line(o(t[0]), o(t[2]), true)],
        labels: [{ at: [a / 2, -0.12 * Math.max(a, l)], text: L("a") }, { at: mid(t[1], o(t[1]), 0.05 * l, -0.08 * l), text: L("l"), anchor: "start" }],
      };
    }
    case "torus": {
      const r = Math.max(0.08, Math.min(0.9, p.r / p.R));
      const Ro = 1 + r,
        Ri = Math.max(0.1, 1 - r);
      return {
        paths: [ell(0, 0, Ro, Ro * 0.45), { pts: arc(0, 0.05, Ri, Ri * 0.3, Math.PI * 1.05, Math.PI * 1.95) }, { pts: arc(0, -0.08, Ri * 1.05, Ri * 0.35, Math.PI * 0.1, Math.PI * 0.9) }, line([0, 0], [1, 0], true), { pts: arc(1, 0, r, r * 0.45, 0, TAU), dashed: true }],
        labels: [{ at: [0.5, 0.06], text: L("R") }, { at: [1 + r + 0.05, 0], text: L("r"), anchor: "start" }],
      };
    }
    case "ellipsoid": {
      const [a, b] = clampRatio(p.a, p.c, 4);
      const c2 = (b * p.b) / p.c;
      return {
        paths: [ell(0, 0, a, b), { pts: arc(0, 0, a, Math.min(b, c2) * 0.35, Math.PI, TAU) }, { pts: arc(0, 0, a, Math.min(b, c2) * 0.35, 0, Math.PI), dashed: true }, line([0, 0], [a, 0], true), line([0, 0], [0, b], true)],
        labels: [{ at: [a / 2, 0.05 * a], text: L("a") }, { at: [0.04 * a, b / 2], text: L("c"), anchor: "start" }, { at: [-a * 0.5, -b * 0.55], text: L("b") }],
      };
    }
    case "cap": {
      const R = 1;
      const h = Math.max(0.05, Math.min(2, p.h / p.R));
      const y0 = R - h;
      const a = Math.sqrt(Math.max(0, h * (2 * R - h)));
      const t0 = Math.asin(Math.max(-1, Math.min(1, y0 / R)));
      return {
        paths: [
          { pts: [...arc(0, 0, R, R, t0, Math.PI - t0), ...arc(0, y0, a, a * 0.3, Math.PI, TAU)], closed: true, fill: true },
          { pts: arc(0, y0, a, a * 0.3, 0, Math.PI), dashed: true },
          { pts: arc(0, 0, R, R, Math.PI - t0, TAU + t0), dashed: true },
          line([0, y0], [0, R], true),
          line([0, 0], [R * Math.cos(t0 + 0.4), R * Math.sin(t0 + 0.4)], true),
        ],
        labels: [{ at: [0.05, y0 + h / 2], text: L("h"), anchor: "start" }, { at: [0.35, -0.12], text: L("R") }],
      };
    }
  }
  return { paths: [], labels: [] };
}

export function ShapeSvg({ id, params, sym, label }: { id: string; params: P; sym: (k: string) => string; label: string }) {
  const d = draw(id, params, sym);
  const pts = [...d.paths.flatMap((p) => p.pts), ...d.labels.map((l) => l.at)];
  if (!pts.length) return null;
  const W = 360,
    H = 240,
    pad = 34;
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const s = Math.min((W - 2 * pad) / Math.max(1e-9, x1 - x0), (H - 2 * pad) / Math.max(1e-9, y1 - y0));
  const ox = (W - (x1 - x0) * s) / 2,
    oy = (H - (y1 - y0) * s) / 2;
  const T = (p: Pt): Pt => [ox + (p[0] - x0) * s, H - (oy + (p[1] - y0) * s)];
  const dstr = (p: Path) => p.pts.map((q, i) => `${i ? "L" : "M"}${T(q)[0].toFixed(1)} ${T(q)[1].toFixed(1)}`).join(" ") + (p.closed ? " Z" : "");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full max-w-[440px]" role="img" aria-label={label} style={{ direction: "ltr" }}>
      {d.paths.map((p, i) => (
        <path
          key={i}
          d={dstr(p)}
          className={p.fill ? "fill-brand-primary-light stroke-brand-primary" : p.dashed ? "fill-none stroke-text-tertiary" : "fill-none stroke-brand-primary"}
          strokeWidth={p.dashed ? 1.25 : 2}
          strokeDasharray={p.dashed ? "5 4" : undefined}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
      {d.labels.map((l, i) => {
        const [x, y] = T(l.at);
        return (
          <text key={i} x={x} y={y + 4} textAnchor={l.anchor ?? "middle"} className="fill-text-primary text-[12px] font-medium" paintOrder="stroke" stroke="var(--color-surface-card, #fff)" strokeWidth={3}>
            {l.text}
          </text>
        );
      })}
    </svg>
  );
}
