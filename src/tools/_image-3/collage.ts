// Collage layouts (cells as fractions of the canvas) and the renderer shared by preview and export.

export type Rect = [number, number, number, number]; // x, y, w, h in 0..1
export type Layout = { id: string; cells: Rect[] };

function grid(rows: number, cols: number): Rect[] {
  const out: Rect[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([c / cols, r / rows, 1 / cols, 1 / rows]);
  return out;
}
const col = (x: number, w: number, n: number): Rect[] => Array.from({ length: n }, (_, i) => [x, i / n, w, 1 / n]);
const row = (y: number, h: number, n: number): Rect[] => Array.from({ length: n }, (_, i) => [i / n, y, 1 / n, h]);

export const LAYOUTS: Layout[] = [
  { id: "2h", cells: grid(1, 2) },
  { id: "2v", cells: grid(2, 1) },
  { id: "3h", cells: grid(1, 3) },
  { id: "3v", cells: grid(3, 1) },
  { id: "1l2", cells: [[0, 0, 0.6, 1], ...col(0.6, 0.4, 2)] },
  { id: "1t2", cells: [[0, 0, 1, 0.6], ...row(0.6, 0.4, 2)] },
  { id: "4g", cells: grid(2, 2) },
  { id: "1l3", cells: [[0, 0, 0.62, 1], ...col(0.62, 0.38, 3)] },
  { id: "1t3", cells: [[0, 0, 1, 0.62], ...row(0.62, 0.38, 3)] },
  { id: "4h", cells: grid(1, 4) },
  { id: "2t3", cells: [...row(0, 0.5, 2), ...row(0.5, 0.5, 3)] },
  {
    id: "m5",
    cells: [
      [0, 0, 0.5, 0.62],
      [0.5, 0, 0.5, 0.38],
      [0.5, 0.38, 0.5, 0.62],
      [0, 0.62, 0.25, 0.38],
      [0.25, 0.62, 0.25, 0.38],
    ],
  },
  { id: "6g", cells: grid(2, 3) },
  { id: "6v", cells: grid(3, 2) },
  {
    id: "m6",
    cells: [
      [0, 0, 2 / 3, 2 / 3],
      [2 / 3, 0, 1 / 3, 1 / 3],
      [2 / 3, 1 / 3, 1 / 3, 1 / 3],
      [0, 2 / 3, 1 / 3, 1 / 3],
      [1 / 3, 2 / 3, 1 / 3, 1 / 3],
      [2 / 3, 2 / 3, 1 / 3, 1 / 3],
    ],
  },
  {
    id: "m7",
    cells: [[0.25, 0.25, 0.5, 0.5], [0, 0, 0.5, 0.25], [0.5, 0, 0.5, 0.25], [0, 0.25, 0.25, 0.75], [0.75, 0.25, 0.25, 0.75], [0.25, 0.75, 0.25, 0.25], [0.5, 0.75, 0.25, 0.25]],
  },
  { id: "8g", cells: grid(2, 4) },
  { id: "9g", cells: grid(3, 3) },
  { id: "12g", cells: grid(3, 4) },
  { id: "16g", cells: grid(4, 4) },
];

export type Cell = { img: number | null; ox: number; oy: number; zoom: number };
export type Style = { spacing: number; border: boolean; radius: number; bg: string };

/** Pixel box of a cell inside a W x H canvas. `s` = spacing px; outer border uses the same width when enabled. */
export function cellBox(r: Rect, W: number, H: number, st: Style, k = 1) {
  const s = st.spacing * k;
  const outer = st.border ? s : 0;
  const e = 1e-6;
  const l = r[0] <= e ? outer : s / 2;
  const t = r[1] <= e ? outer : s / 2;
  const rr = r[0] + r[2] >= 1 - e ? outer : s / 2;
  const b = r[1] + r[3] >= 1 - e ? outer : s / 2;
  const x = r[0] * W + l,
    y = r[1] * H + t;
  return { x, y, w: Math.max(1, r[2] * W - l - rr), h: Math.max(1, r[3] * H - t - b) };
}

/** Where the image sits in its cell: cover-fit times zoom, panned by ox/oy in -1..1 of the overflow. */
export function placement(iw: number, ih: number, bw: number, bh: number, c: Cell) {
  const k = Math.max(bw / iw, bh / ih) * c.zoom;
  const dw = iw * k,
    dh = ih * k;
  return { dw, dh, dx: (bw - dw) / 2 + (c.ox * (dw - bw)) / 2, dy: (bh - dh) / 2 + (c.oy * (dh - bh)) / 2, k };
}

export function drawCollage(g: CanvasRenderingContext2D, W: number, H: number, layout: Layout, cells: Cell[], images: { src: CanvasImageSource; w: number; h: number }[], st: Style, k: number, emptyFill?: string) {
  g.clearRect(0, 0, W, H);
  if (st.bg !== "transparent") {
    g.fillStyle = st.bg;
    g.fillRect(0, 0, W, H);
  }
  g.imageSmoothingQuality = "high";
  layout.cells.forEach((r, i) => {
    const b = cellBox(r, W, H, st, k);
    const c = cells[i];
    g.save();
    g.beginPath();
    g.roundRect(b.x, b.y, b.w, b.h, Math.min(st.radius * k, b.w / 2, b.h / 2));
    g.clip();
    const im = c && c.img != null ? images[c.img] : null;
    if (im) {
      const p = placement(im.w, im.h, b.w, b.h, c);
      g.drawImage(im.src, b.x + p.dx, b.y + p.dy, p.dw, p.dh);
    } else if (emptyFill) {
      g.fillStyle = emptyFill;
      g.fillRect(b.x, b.y, b.w, b.h);
    }
    g.restore();
  });
}
