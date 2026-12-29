// Canvas text helpers: wrapping, fitting to a box, and right-to-left detection.
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
export const isRtl = (s: string) => RTL.test(s);

export function wrapLines(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let w of para.split(/\s+/).filter(Boolean)) {
      while (g.measureText(w).width > max && w.length > 1) {
        let i = w.length - 1;
        while (i > 1 && g.measureText(w.slice(0, i)).width > max) i--;
        if (line) out.push(line);
        line = "";
        out.push(w.slice(0, i));
        w = w.slice(i);
      }
      const next = line ? `${line} ${w}` : w;
      if (!line || g.measureText(next).width <= max) line = next;
      else {
        out.push(line);
        line = w;
      }
    }
    out.push(line);
  }
  return out;
}

export type TextStyle = { font: string; bold?: boolean; italic?: boolean; color: string; align?: "left" | "center" | "right"; lh?: number; max?: number; min?: number; valign?: "top" | "middle" };

/** Draw text as large as fits the box (up to `max` px). Returns the height used. */
export function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, s: TextStyle): number {
  if (!text.trim() || w <= 0 || h <= 0) return 0;
  const lh = s.lh ?? 1.25;
  const face = (n: number) => `${s.italic ? "italic " : ""}${s.bold ? 700 : 400} ${n}px ${s.font}`;
  let lo = Math.max(4, s.min ?? 6);
  let hi = Math.max(lo, Math.floor(s.max ?? h));
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    g.font = face(mid);
    // A size that would split a word in two is too big.
    const broken = text.split(/\s+/).some((t) => g.measureText(t).width > w);
    if (!broken && wrapLines(g, text, w).length * mid * lh <= h) lo = mid;
    else hi = mid - 1;
  }
  g.font = face(lo);
  const lines = wrapLines(g, text, w);
  const used = lines.length * lo * lh;
  const align = s.align ?? "center";
  g.save();
  g.direction = isRtl(text) ? "rtl" : "ltr";
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillStyle = s.color;
  const tx = align === "center" ? x + w / 2 : align === "right" ? x + w : x;
  let ty = (s.valign === "top" ? y : y + (h - used) / 2) + (lo * lh) / 2;
  for (const l of lines) {
    g.fillText(l, tx, ty);
    ty += lo * lh;
  }
  g.restore();
  return used;
}
