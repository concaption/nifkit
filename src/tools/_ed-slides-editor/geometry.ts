// Shape outlines as SVG path strings in a w x h box. Used by the DOM view (SVG) and the canvas renderer (Path2D).
import type { Geom, LineObj, Para, ShapeObj } from "./model";

const f = (n: number) => Math.round(n * 100) / 100;

export function shapePath(geom: Geom, w: number, h: number, radius = 0.16): string {
  switch (geom) {
    case "roundRect": {
      const r = Math.max(0, Math.min(0.5, radius)) * Math.min(w, h);
      return `M${f(r)} 0H${f(w - r)}A${f(r)} ${f(r)} 0 0 1 ${f(w)} ${f(r)}V${f(h - r)}A${f(r)} ${f(r)} 0 0 1 ${f(w - r)} ${f(h)}H${f(r)}A${f(r)} ${f(r)} 0 0 1 0 ${f(h - r)}V${f(r)}A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0Z`;
    }
    case "ellipse": {
      const rx = w / 2,
        ry = h / 2;
      return `M0 ${f(ry)}A${f(rx)} ${f(ry)} 0 1 1 ${f(w)} ${f(ry)}A${f(rx)} ${f(ry)} 0 1 1 0 ${f(ry)}Z`;
    }
    case "triangle":
      return `M${f(w / 2)} 0L${f(w)} ${f(h)}H0Z`;
    case "diamond":
      return `M${f(w / 2)} 0L${f(w)} ${f(h / 2)}L${f(w / 2)} ${f(h)}L0 ${f(h / 2)}Z`;
    case "hexagon": {
      const k = Math.min(w / 4, h / 2);
      return `M${f(k)} 0H${f(w - k)}L${f(w)} ${f(h / 2)}L${f(w - k)} ${f(h)}H${f(k)}L0 ${f(h / 2)}Z`;
    }
    case "star5": {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.382 : 1;
        pts.push(`${f(w / 2 + (Math.cos(a) * r * w) / 2)} ${f(h / 2 + ((Math.sin(a) * r * h) / 2) * 1.05 + h * 0.025)}`);
      }
      return `M${pts.join("L")}Z`;
    }
    case "rightArrow": {
      const head = Math.min(w * 0.45, h);
      const t = h * 0.25;
      return `M0 ${f(t)}H${f(w - head)}V0L${f(w)} ${f(h / 2)}L${f(w - head)} ${f(h)}V${f(h - t)}H0Z`;
    }
    default:
      return `M0 0H${f(w)}V${f(h)}H0Z`;
  }
}

export function shapeD(o: ShapeObj) {
  return shapePath(o.geom, Math.max(0, o.w), Math.max(0, o.h), o.radius);
}

/** Line endpoints in the object's own box (before rotation). */
export function lineEnds(o: Pick<LineObj, "w" | "h" | "flipH" | "flipV">) {
  const x1 = o.flipH ? o.w : 0,
    x2 = o.flipH ? 0 : o.w;
  const y1 = o.flipV ? o.h : 0,
    y2 = o.flipV ? 0 : o.h;
  return { x1, y1, x2, y2 };
}

/** Filled triangle for an arrow head at (x, y) pointing along angle a. */
export function arrowHead(x: number, y: number, a: number, sw: number) {
  const len = Math.max(6, sw * 4),
    half = Math.max(3.5, sw * 2.2);
  const bx = x - Math.cos(a) * len,
    by = y - Math.sin(a) * len;
  const px = -Math.sin(a) * half,
    py = Math.cos(a) * half;
  return `M${f(x)} ${f(y)}L${f(bx + px)} ${f(by + py)}L${f(bx - px)} ${f(by - py)}Z`;
}

/** Line path, shortened at arrowed ends so the stroke does not poke through the head. */
export function linePaths(o: LineObj) {
  const { x1, y1, x2, y2 } = lineEnds(o);
  const a = Math.atan2(y2 - y1, x2 - x1);
  const cut = Math.max(6, o.strokeW * 4) * 0.8;
  const sx = o.head ? x1 + Math.cos(a) * cut : x1,
    sy = o.head ? y1 + Math.sin(a) * cut : y1;
  const ex = o.tail ? x2 - Math.cos(a) * cut : x2,
    ey = o.tail ? y2 - Math.sin(a) * cut : y2;
  return {
    line: `M${f(sx)} ${f(sy)}L${f(ex)} ${f(ey)}`,
    heads: [o.head ? arrowHead(x1, y1, a + Math.PI, o.strokeW) : "", o.tail ? arrowHead(x2, y2, a, o.strokeW) : ""].filter(Boolean),
  };
}

export function dashArray(dash: string | undefined, w: number) {
  if (dash === "dash") return `${w * 4} ${w * 3}`;
  if (dash === "dot") return `${w} ${w * 2}`;
  return undefined;
}

// ---- paragraph indents (shared by the DOM view and the canvas renderer) ----
export const LEVEL_INDENT = 27; // pt per list level
export const LINE = 1.2; // single line spacing as a multiple of the font size

export function paraSize(p: Para) {
  return p.runs.find((r) => r.text)?.size ?? p.runs[0]?.size ?? p.end?.size ?? 18;
}

/** Where the bullet sits and where the text starts, from the paragraph's left edge. */
export function paraIndent(p: Para) {
  const lvl = (p.level ?? 0) * LEVEL_INDENT;
  if (!p.bullet || p.bullet === "none") return { bullet: lvl, text: lvl };
  return { bullet: lvl, text: lvl + Math.max(14, paraSize(p) * 0.95) };
}

/** Bullet label for paragraph i in a list (numbers restart after a non-numbered paragraph or a level change). */
export function bulletLabels(paras: Para[]) {
  const out: string[] = [];
  const counters: number[] = [];
  paras.forEach((p, i) => {
    const lvl = p.level ?? 0;
    if (p.bullet === "num") {
      const prev = paras[i - 1];
      if (!prev || prev.bullet !== "num" || (prev.level ?? 0) < lvl) counters[lvl] = 0;
      counters[lvl] = (counters[lvl] ?? 0) + 1;
      counters.length = lvl + 1;
      out.push(`${counters[lvl]}.`);
    } else {
      if (p.bullet !== "disc" || (p.level ?? 0) <= lvl) counters.length = Math.min(counters.length, lvl);
      out.push(p.bullet === "disc" ? ["•", "–", "◦", "•", "–"][lvl % 5] : "");
    }
  });
  return out;
}
