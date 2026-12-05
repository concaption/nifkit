// SVG builders for generated backgrounds, mesh gradients and patterns (group C).
// Everything is plain SVG so it can be previewed as an <img>, saved as .svg, or rasterized.
import { rng } from "./color";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
export const svgUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
/** Compact data URI for CSS url() (keeps it readable, escapes what CSS/URLs need). */
export const cssSvgUri = (svg: string) =>
  `url("data:image/svg+xml,${svg.replace(/\s+/g, " ").replace(/"/g, "'").replace(/%/g, "%25").replace(/#/g, "%23").replace(/</g, "%3C").replace(/>/g, "%3E")}")`;

export function wrap(W: number, H: number, defs: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs>${defs}</defs>${body}</svg>`;
}

/** Film grain overlay as an SVG filter + rect. amount 0..1. */
export function grain(W: number, H: number, amount: number, id = "grain") {
  if (amount <= 0) return { defs: "", body: "" };
  return {
    defs: `<filter id="${id}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`,
    body: `<rect width="${W}" height="${H}" filter="url(#${id})" opacity="${+amount.toFixed(3)}" style="mix-blend-mode:overlay"/>`,
  };
}

export type MeshPoint = { x: number; y: number; r: number; color: string };
/** Mesh gradient: soft radial blobs over a base colour, blurred together. x, y, r in percent. */
export function meshSvg(W: number, H: number, bg: string, pts: MeshPoint[], blur: number, grainAmt: number) {
  const m = Math.max(W, H);
  const g = grain(W, H, grainAmt);
  const defs =
    pts.map((p, i) => `<radialGradient id="m${i}"><stop offset="0" stop-color="${esc(p.color)}"/><stop offset="1" stop-color="${esc(p.color)}" stop-opacity="0"/></radialGradient>`).join("") +
    (blur > 0 ? `<filter id="mb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${+((blur / 100) * m * 0.15).toFixed(1)}"/></filter>` : "") +
    g.defs;
  const body =
    `<rect width="${W}" height="${H}" fill="${esc(bg)}"/><g${blur > 0 ? ' filter="url(#mb)"' : ""}>` +
    pts.map((p, i) => `<circle cx="${+((p.x / 100) * W).toFixed(1)}" cy="${+((p.y / 100) * H).toFixed(1)}" r="${+((p.r / 100) * m).toFixed(1)}" fill="url(#m${i})"/>`).join("") +
    `</g>` +
    g.body;
  return wrap(W, H, defs, body);
}
/** CSS approximation of a mesh: stacked radial-gradients. */
export function meshCss(bg: string, pts: MeshPoint[]) {
  return `background-color: ${bg};\nbackground-image:\n${pts.map((p) => `  radial-gradient(circle at ${p.x}% ${p.y}%, ${p.color} 0%, transparent ${Math.round(p.r)}%)`).join(",\n")};`;
}

export function randomMesh(seed: number, palette: string[], count: number): MeshPoint[] {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => ({ x: Math.round(r() * 100), y: Math.round(r() * 100), r: Math.round(35 + r() * 35), color: palette[i % palette.length] }));
}

/* ---------- Patterns ---------- */
export type PatternKind = "dots" | "grid" | "stripes" | "diagonal" | "checks" | "waves" | "zigzag" | "triangles" | "hexagons" | "plus" | "circles" | "diamonds" | "cross";
export const PATTERNS: PatternKind[] = ["dots", "grid", "stripes", "diagonal", "checks", "waves", "zigzag", "triangles", "hexagons", "plus", "circles", "diamonds", "cross"];

/** One tile of a pattern. s = tile size, k = thickness/scale (1..), fg colour. Returns tile width/height and body. */
export function tile(kind: PatternKind, s: number, k: number, fg: string): { w: number; h: number; body: string } {
  const c = esc(fg);
  const sw = +(k).toFixed(2);
  switch (kind) {
    case "dots":
      return { w: s, h: s, body: `<circle cx="${s / 2}" cy="${s / 2}" r="${Math.min(s / 2, k * 1.5)}" fill="${c}"/>` };
    case "grid":
      return { w: s, h: s, body: `<path d="M${s} 0V${s}M0 ${s}H${s}" stroke="${c}" stroke-width="${sw}" fill="none"/>` };
    case "stripes":
      return { w: s, h: s, body: `<rect width="${s}" height="${Math.min(s, k * 2)}" fill="${c}"/>` };
    case "diagonal":
      return { w: s, h: s, body: `<path d="M0 ${s}L${s} 0M${-s / 2} ${s / 2}L${s / 2} ${-s / 2}M${s / 2} ${s * 1.5}L${s * 1.5} ${s / 2}" stroke="${c}" stroke-width="${sw}"/>` };
    case "checks":
      return { w: s * 2, h: s * 2, body: `<rect width="${s}" height="${s}" fill="${c}"/><rect x="${s}" y="${s}" width="${s}" height="${s}" fill="${c}"/>` };
    case "waves":
      return { w: s * 2, h: s, body: `<path d="M0 ${s / 2}Q${s / 2} ${s / 2 - s / 3} ${s} ${s / 2}T${s * 2} ${s / 2}" stroke="${c}" stroke-width="${sw}" fill="none"/>` };
    case "zigzag":
      return { w: s, h: s, body: `<path d="M0 ${s * 0.7}L${s / 2} ${s * 0.3}L${s} ${s * 0.7}" stroke="${c}" stroke-width="${sw}" fill="none" stroke-linejoin="miter"/>` };
    case "triangles":
      return { w: s, h: s, body: `<path d="M0 ${s}L${s / 2} 0L${s} ${s}Z" fill="${c}"/>` };
    case "hexagons": {
      const r = s / 2, h = Math.sqrt(3) * r;
      const hex = (cx: number, cy: number) => `M${cx - r} ${cy}L${cx - r / 2} ${cy - h / 2}L${cx + r / 2} ${cy - h / 2}L${cx + r} ${cy}L${cx + r / 2} ${cy + h / 2}L${cx - r / 2} ${cy + h / 2}Z`;
      return { w: 3 * r, h, body: `<path d="${hex(r, h / 2)}${hex(2.5 * r, 0)}${hex(2.5 * r, h)}" stroke="${c}" stroke-width="${sw}" fill="none"/>`.replace(/(\d+\.\d{3})\d+/g, "$1") };
    }
    case "plus": {
      const a = s * 0.3;
      return { w: s, h: s, body: `<path d="M${s / 2} ${s / 2 - a}V${s / 2 + a}M${s / 2 - a} ${s / 2}H${s / 2 + a}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>` };
    }
    case "circles":
      return { w: s, h: s, body: `<circle cx="${s / 2}" cy="${s / 2}" r="${s * 0.35}" stroke="${c}" stroke-width="${sw}" fill="none"/>` };
    case "diamonds":
      return { w: s, h: s, body: `<path d="M${s / 2} ${s * 0.1}L${s * 0.9} ${s / 2}L${s / 2} ${s * 0.9}L${s * 0.1} ${s / 2}Z" fill="${c}"/>` };
    case "cross": {
      const a = s * 0.25;
      return { w: s, h: s, body: `<path d="M${s / 2 - a} ${s / 2 - a}L${s / 2 + a} ${s / 2 + a}M${s / 2 + a} ${s / 2 - a}L${s / 2 - a} ${s / 2 + a}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>` };
    }
  }
}

/** A single repeating tile as standalone SVG (for CSS backgrounds). */
export function tileSvg(kind: PatternKind, s: number, k: number, fg: string, bg: string | null, opacity = 1) {
  const t = tile(kind, s, k, fg);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${t.w}" height="${t.h}" viewBox="0 0 ${t.w} ${t.h}">${bg ? `<rect width="100%" height="100%" fill="${esc(bg)}"/>` : ""}<g opacity="${opacity}">${t.body}</g></svg>`;
}

/** Full-size pattern image using <pattern> (supports rotation). */
export function patternSvg(W: number, H: number, kind: PatternKind, s: number, k: number, fg: string, bg: string | null, rotate: number, opacity = 1) {
  const t = tile(kind, s, k, fg);
  const defs = `<pattern id="p" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse"${rotate ? ` patternTransform="rotate(${rotate})"` : ""}><g opacity="${opacity}">${t.body}</g></pattern>`;
  return wrap(W, H, defs, `${bg ? `<rect width="${W}" height="${H}" fill="${esc(bg)}"/>` : ""}<rect width="${W}" height="${H}" fill="url(#p)"/>`);
}

/* ---------- Other backgrounds ---------- */
export function gradientSvg(W: number, H: number, colors: string[], angle: number, grainAmt: number) {
  const a = ((angle - 90) * Math.PI) / 180;
  const x = Math.cos(a) / 2, y = Math.sin(a) / 2;
  const g = grain(W, H, grainAmt);
  const defs = `<linearGradient id="lg" x1="${0.5 - x}" y1="${0.5 - y}" x2="${0.5 + x}" y2="${0.5 + y}">${colors.map((c, i) => `<stop offset="${colors.length > 1 ? i / (colors.length - 1) : 0}" stop-color="${esc(c)}"/>`).join("")}</linearGradient>${g.defs}`;
  return wrap(W, H, defs, `<rect width="${W}" height="${H}" fill="url(#lg)"/>${g.body}`);
}

export function blobsSvg(W: number, H: number, bg: string, colors: string[], seed: number, count: number, blur: number, grainAmt: number) {
  const r = rng(seed), m = Math.max(W, H);
  const g = grain(W, H, grainAmt);
  const blobs = Array.from({ length: count }, (_, i) => {
    const cx = r() * W, cy = r() * H, rad = m * (0.12 + r() * 0.22), n = 7;
    const pts = Array.from({ length: n }, (_, j) => {
      const ang = (j / n) * Math.PI * 2, rr = rad * (0.7 + r() * 0.5);
      return [cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr];
    });
    // Closed Catmull-Rom -> cubic Bezier.
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let j = 0; j < n; j++) {
      const p0 = pts[(j - 1 + n) % n], p1 = pts[j], p2 = pts[(j + 1) % n], p3 = pts[(j + 2) % n];
      d += `C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)} ${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)} ${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return `<path d="${d}Z" fill="${esc(colors[i % colors.length])}" opacity="0.9"/>`;
  }).join("");
  const defs = (blur > 0 ? `<filter id="bb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${+((blur / 100) * m * 0.1).toFixed(1)}"/></filter>` : "") + g.defs;
  return wrap(W, H, defs, `<rect width="${W}" height="${H}" fill="${esc(bg)}"/><g${blur > 0 ? ' filter="url(#bb)"' : ""}>${blobs}</g>${g.body}`);
}

export function wavesSvg(W: number, H: number, bg: string, colors: string[], seed: number, layers: number, amp: number, grainAmt: number) {
  const r = rng(seed);
  const g = grain(W, H, grainAmt);
  const body = Array.from({ length: layers }, (_, i) => {
    const base = H * (0.35 + (0.6 * (i + 1)) / (layers + 1));
    const A = (amp / 100) * H * 0.15 * (0.6 + r() * 0.8);
    const freq = 1 + r() * 2, ph = r() * Math.PI * 2;
    const steps = 48;
    let d = `M0 ${H}L0 ${(base + Math.sin(ph) * A).toFixed(1)}`;
    for (let k = 1; k <= steps; k++) {
      const x = (k / steps) * W;
      d += `L${x.toFixed(1)} ${(base + Math.sin(ph + (k / steps) * Math.PI * 2 * freq) * A).toFixed(1)}`;
    }
    return `<path d="${d}L${W} ${H}Z" fill="${esc(colors[i % colors.length])}" opacity="${(0.55 + (0.45 * (i + 1)) / layers).toFixed(2)}"/>`;
  }).join("");
  return wrap(W, H, g.defs, `<rect width="${W}" height="${H}" fill="${esc(bg)}"/>${body}${g.body}`);
}
