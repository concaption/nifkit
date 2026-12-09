// Canvas renderer for the sky dome: background by twilight, grids, ecliptic, constellation figures and names,
// stars sized by magnitude and tinted by colour index, Sun, Moon (lit shape) and planets, horizon, cardinal points.
// Three palettes: normal, night (red only, keeps dark adaptation) and print (white paper, black ink).
import { type BodyPos, type Mat, type Sky, apply, bvColor, project, twilight, unit } from "./sky";

export type Palette = "normal" | "night" | "print";
export type Layers = { lines: boolean; conNames: boolean; starNames: boolean; planets: boolean; altaz: boolean; equ: boolean; ecliptic: boolean; daylight: boolean; below: boolean };
export type View = { zoom: number; x: number; y: number; rot: number };
export type Hit = { kind: "star" | "body" | "con"; id: string | number; x: number; y: number; r: number };
export type DrawInput = {
  sky: Sky;
  m: Mat;
  bodies: BodyPos[];
  ecliptic: [number, number, number][];
  sunAlt: number;
  limit: number;
  layers: Layers;
  view: View;
  palette: Palette;
  lang: string;
  labels: { N: string; E: string; S: string; W: string; NE: string; SE: string; SW: string; NW: string; body: (id: string) => string };
  highlight?: { kind: "star" | "body" | "con"; id: string | number } | null;
  /** Extra caption drawn at the bottom (exports). */
  caption?: string;
};

type P = { bg: string; horizon: string; ground: string; grid: string; eq: string; ecl: string; line: string; con: string; star: (bv: number, a: number) => string; text: string; card: string; sun: string; moonLit: string; moonDark: string; planet: string; hl: string };

function palette(p: Palette, sky: "day" | "civil" | "nautical" | "astro" | "night", daylight: boolean): P {
  if (p === "night")
    return {
      bg: "#000000",
      horizon: "rgba(255,40,40,0.75)",
      ground: "rgba(60,0,0,0.55)",
      grid: "rgba(255,40,40,0.18)",
      eq: "rgba(255,40,40,0.2)",
      ecl: "rgba(255,90,40,0.35)",
      line: "rgba(255,40,40,0.38)",
      con: "rgba(255,70,70,0.6)",
      star: (_bv, a) => `rgba(255,50,40,${a})`,
      text: "rgba(255,80,70,0.9)",
      card: "rgba(255,80,70,0.95)",
      sun: "#ff3020",
      moonLit: "#ff5040",
      moonDark: "#300000",
      planet: "#ff6040",
      hl: "#ff2020",
    };
  if (p === "print")
    return {
      bg: "#ffffff",
      horizon: "#111111",
      ground: "rgba(0,0,0,0.06)",
      grid: "rgba(0,0,0,0.16)",
      eq: "rgba(20,60,160,0.25)",
      ecl: "rgba(180,110,0,0.55)",
      line: "rgba(0,0,0,0.45)",
      con: "rgba(0,0,0,0.6)",
      star: (_bv, a) => `rgba(0,0,0,${Math.min(1, a + 0.2)})`,
      text: "#111111",
      card: "#000000",
      sun: "#c88400",
      moonLit: "#ffffff",
      moonDark: "#999999",
      planet: "#b5179e",
      hl: "#d1001f",
    };
  const bgs = { day: "#3b78c4", civil: "#1d3d72", nautical: "#0f2048", astro: "#0a1430", night: "#060a18" };
  const bg = daylight ? bgs[sky] : bgs.night;
  return {
    bg,
    horizon: "rgba(160,200,255,0.8)",
    ground: "rgba(4,10,6,0.72)",
    grid: "rgba(140,180,255,0.14)",
    eq: "rgba(120,200,255,0.18)",
    ecl: "rgba(255,200,90,0.45)",
    line: "rgba(130,170,255,0.42)",
    con: "rgba(170,200,255,0.62)",
    star: (bv, a) => {
      const [r, g, b] = bvColor(bv);
      return `rgba(${r},${g},${b},${a})`;
    },
    text: "rgba(225,235,255,0.92)",
    card: "rgba(200,220,255,0.95)",
    sun: "#ffd54a",
    moonLit: "#f4f1e6",
    moonDark: "#2a2f3a",
    planet: "#ffb86b",
    hl: "#ff5a6e",
  };
}

const D2R = Math.PI / 180;

/** Draws the chart and returns hit targets (screen pixels). */
export function draw(ctx: CanvasRenderingContext2D, W: number, H: number, inp: DrawInput): Hit[] {
  const { sky, m, layers, view, limit } = inp;
  const tw = twilight(inp.sunAlt);
  const P = palette(inp.palette, tw, layers.daylight);
  const hits: Hit[] = [];
  const R = (Math.min(W, H) / 2) * 0.92 * view.zoom;
  const cx = W / 2 - view.x * R;
  const cy = H / 2 - view.y * R;
  const S = (h: [number, number, number]): [number, number, number] => {
    const [x, y, r] = project(h, view.rot);
    return [cx + x * R, cy + y * R, r];
  };
  const maxR = layers.below ? 1.6 : 1.0;
  const vis = (h: [number, number, number]) => (layers.below ? h[2] > -0.6 : h[2] > -0.002);

  ctx.save();
  ctx.fillStyle = inp.palette === "print" ? "#ffffff" : inp.palette === "night" ? "#000000" : "#050812";
  ctx.fillRect(0, 0, W, H);
  // Sky disc.
  ctx.beginPath();
  ctx.arc(cx, cy, R * (layers.below ? 1.6 : 1), 0, Math.PI * 2);
  ctx.fillStyle = P.bg;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R * maxR, 0, Math.PI * 2);
  ctx.clip();

  const poly = (pts: [number, number, number][], close = false) => {
    let pen = false;
    ctx.beginPath();
    for (const h of pts) {
      if (!vis(h)) {
        pen = false;
        continue;
      }
      const [x, y] = S(h);
      if (pen) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      pen = true;
    }
    if (close) ctx.closePath();
    ctx.stroke();
  };

  // Alt-az grid.
  if (layers.altaz) {
    ctx.strokeStyle = P.grid;
    ctx.lineWidth = 1;
    for (const alt of [30, 60]) {
      const r = Math.tan(((90 - alt) * D2R) / 2) * R;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let az = 0; az < 360; az += 30) {
      const pts: [number, number, number][] = [];
      for (let alt = 0; alt <= 80; alt += 10) pts.push(hor(alt, az));
      poly(pts);
    }
  }
  // Equatorial grid (J2000): RA every 2 h, Dec every 30 deg.
  if (layers.equ) {
    ctx.strokeStyle = P.eq;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    for (let ra = 0; ra < 360; ra += 30) {
      const pts: [number, number, number][] = [];
      for (let de = -80; de <= 80; de += 4) pts.push(apply(m, ...unit(ra, de)));
      poly(pts);
    }
    for (const de of [-60, -30, 0, 30, 60]) {
      const pts: [number, number, number][] = [];
      for (let ra = 0; ra <= 360; ra += 4) pts.push(apply(m, ...unit(ra, de)));
      ctx.lineWidth = de === 0 ? 1.4 : 1;
      poly(pts);
    }
    ctx.setLineDash([]);
  }
  if (layers.ecliptic) {
    ctx.strokeStyle = P.ecl;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 4]);
    poly(inp.ecliptic.map((v) => apply(m, v[0], v[1], v[2])));
    ctx.setLineDash([]);
  }
  // Constellation figures.
  if (layers.lines) {
    ctx.lineWidth = 1;
    for (const l of sky.lines) {
      const hl = inp.highlight?.kind === "con" && inp.highlight.id === l.id;
      ctx.strokeStyle = hl ? P.hl : P.line;
      ctx.lineWidth = hl ? 2 : 1;
      for (const s of l.segs) {
        const pts: [number, number, number][] = [];
        for (let k = 0; k < s.length; k += 3) pts.push(apply(m, s[k], s[k + 1], s[k + 2]));
        poly(pts);
      }
    }
  }
  // Stars.
  const scale = Math.max(0.75, Math.min(1.6, R / 330));
  for (let i = 0; i < sky.n; i++) {
    const mg = sky.mag[i];
    if (mg > limit) break; // sorted brightest first
    const h = apply(m, sky.vec[i * 3], sky.vec[i * 3 + 1], sky.vec[i * 3 + 2]);
    if (!vis(h)) continue;
    const [x, y] = S(h);
    if (x < -4 || y < -4 || x > W + 4 || y > H + 4) continue;
    const r = Math.max(0.55, (limit + 1.2 - mg) * 0.62) * scale * (inp.palette === "print" ? 0.9 : 1);
    const a = h[2] < 0 ? 0.35 : Math.min(1, 0.45 + (limit - mg) * 0.18);
    ctx.fillStyle = P.star(sky.bv[i], a);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (mg < 4.5 || sky.names.has(i)) hits.push({ kind: "star", id: i, x, y, r: Math.max(r, 5) });
  }
  // Constellation names.
  if (layers.conNames) {
    ctx.font = `${Math.round(11 * scale + 1)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const c of sky.cons) {
      if (c.rank > (view.zoom > 1.6 ? 3 : 2)) continue;
      const h = apply(m, ...c.v);
      if (!vis(h) || h[2] < 0.03) continue;
      const [x, y] = S(h);
      const hl = inp.highlight?.kind === "con" && inp.highlight.id === c.id;
      ctx.fillStyle = hl ? P.hl : P.con;
      const name = (c.n[inp.lang] ?? c.n.en ?? c.id).toUpperCase();
      ctx.fillText(name, x, y);
      hits.push({ kind: "con", id: c.id, x, y, r: 14 });
    }
  }
  // Star names.
  if (layers.starNames) {
    ctx.font = `${Math.round(11 * scale + 1)}px system-ui, sans-serif`;
    ctx.textAlign = "start";
    ctx.textBaseline = "middle";
    ctx.fillStyle = P.text;
    const lim = view.zoom > 2.5 ? 3.2 : view.zoom > 1.5 ? 2.3 : 1.6;
    for (const [i, nm] of sky.names) {
      if (!nm.name || sky.mag[i] > lim || sky.mag[i] > limit) continue;
      const h = apply(m, sky.vec[i * 3], sky.vec[i * 3 + 1], sky.vec[i * 3 + 2]);
      if (!vis(h) || h[2] < 0) continue;
      const [x, y] = S(h);
      ctx.fillText(nm.name, x + 6 * scale, y - 6 * scale);
    }
  }
  // Sun, Moon, planets.
  if (layers.planets) {
    for (const b of inp.bodies) {
      const h = apply(m, ...b.v);
      if (!vis(h)) continue;
      const [x, y] = S(h);
      const hl = inp.highlight?.kind === "body" && inp.highlight.id === b.id;
      let r = 4 * scale;
      if (b.id === "Sun") {
        r = 9 * scale;
        ctx.fillStyle = P.sun;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.id === "Moon") {
        r = 8 * scale;
        moon(ctx, x, y, r, b.phase ?? 0, P);
      } else {
        r = Math.max(2.5, (2.2 - b.mag * 0.5)) * scale;
        ctx.fillStyle = P.planet;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        if (inp.palette !== "print") {
          ctx.strokeStyle = P.planet;
          ctx.globalAlpha = 0.35;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(x, y, r + 3, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = hl ? P.hl : P.card;
      ctx.font = `600 ${Math.round(11.5 * scale + 1)}px system-ui, sans-serif`;
      ctx.textAlign = "start";
      ctx.textBaseline = "middle";
      ctx.fillText(inp.labels.body(b.id), x + r + 4, y);
      hits.push({ kind: "body", id: b.id, x, y, r: Math.max(r + 3, 9) });
    }
  }
  // Highlight ring.
  const hlHit = inp.highlight && hits.find((t) => t.kind === inp.highlight!.kind && t.id === inp.highlight!.id);
  if (hlHit) {
    ctx.strokeStyle = P.hl;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hlHit.x, hlHit.y, hlHit.r + 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Ground below the horizon.
  if (layers.below) {
    ctx.fillStyle = P.ground;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.6, 0, Math.PI * 2);
    ctx.arc(cx, cy, R, 0, Math.PI * 2, true);
    ctx.fill("evenodd");
  }
  ctx.restore();

  // Horizon ring and cardinal points.
  ctx.strokeStyle = P.horizon;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  const card: [string, number][] = [
    [inp.labels.N, 0],
    [inp.labels.NE, 45],
    [inp.labels.E, 90],
    [inp.labels.SE, 135],
    [inp.labels.S, 180],
    [inp.labels.SW, 225],
    [inp.labels.W, 270],
    [inp.labels.NW, 315],
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [lab, az] of card) {
    const a = (az - view.rot) * D2R;
    const major = az % 90 === 0;
    const rr = R + (major ? 14 : 12) * Math.max(1, scale * 0.9);
    const x = cx - Math.sin(a) * rr;
    const y = cy - Math.cos(a) * rr;
    ctx.font = `${major ? 700 : 500} ${Math.round((major ? 14 : 10.5) * Math.max(1, scale * 0.9))}px system-ui, sans-serif`;
    ctx.fillStyle = inp.palette === "print" ? "#111" : P.card;
    if (!layers.below || Math.abs(view.zoom - 1) < 0.01) ctx.fillText(lab, x, y);
  }
  if (inp.caption) {
    ctx.font = `500 ${Math.round(13 * Math.max(1, scale * 0.8))}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = inp.palette === "print" ? "#333" : "rgba(220,230,255,0.8)";
    ctx.fillText(inp.caption, W / 2, H - 8);
  }
  ctx.restore();
  return hits;
}

function hor(alt: number, az: number): [number, number, number] {
  const a = alt * D2R;
  const z = az * D2R;
  return [Math.cos(a) * Math.cos(z), -Math.cos(a) * Math.sin(z), Math.sin(a)];
}

/** The Moon's lit shape for a phase angle (0 new, 180 full). Lit limb on the right while waxing (northern view). */
function moon(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, P: P) {
  const a = ((angle % 360) + 360) % 360;
  ctx.fillStyle = P.moonDark;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  const k = Math.cos(a * D2R); // 1 new, -1 full
  const waxing = a < 180;
  ctx.fillStyle = P.moonLit;
  ctx.beginPath();
  // Lit half-disc on the lit side, then the terminator ellipse.
  ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing);
  ctx.ellipse(x, y, Math.abs(k) * r, r, 0, Math.PI / 2, -Math.PI / 2, waxing ? k > 0 : k < 0);
  ctx.fill();
  ctx.strokeStyle = P.moonLit;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
}
