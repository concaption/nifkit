// Canvas drawing shared by the live preview, the real-time recorder and the text-to-PNG step of the export.
// Geometry and order follow ffargs.ts so the preview matches the ffmpeg render.
import { DEFAULT_TEXT, type Clip, type Placed } from "./model";

export type Box = { x: number; y: number; w: number; h: number };

/** CSS filter string for a clip (blur is a % of the frame height). */
export function cssFilter(c: Clip, frameH: number) {
  const f: string[] = [];
  if (Math.abs(c.brightness - 1) > 1e-3) f.push(`brightness(${c.brightness})`);
  if (Math.abs(c.contrast - 1) > 1e-3) f.push(`contrast(${c.contrast})`);
  if (Math.abs(c.saturation - 1) > 1e-3) f.push(`saturate(${c.saturation})`);
  if (c.grayscale) f.push("grayscale(1)");
  if (c.blur > 0) f.push(`blur(${((c.blur / 100) * frameH).toFixed(2)}px)`);
  return f.length ? f.join(" ") : "none";
}

/** Source rectangle after crop, and the displayed (rotated) size. */
export function cropRect(c: Clip, sw: number, sh: number) {
  const x = sw * c.cropL;
  const y = sh * c.cropT;
  const w = Math.max(1, sw * (1 - c.cropL - c.cropR));
  const h = Math.max(1, sh * (1 - c.cropT - c.cropB));
  const rot = c.rotate === 90 || c.rotate === 270;
  return { x, y, w, h, ew: rot ? h : w, eh: rot ? w : h };
}

/** Where a visual clip lands in a W x H frame (centre + scale). Main track uses fit/fill; overlays use x/y/scale. */
export function placement(c: Clip, isMain: boolean, sw: number, sh: number, W: number, H: number) {
  const r = cropRect(c, sw, sh);
  let s: number;
  let cx: number;
  let cy: number;
  if (isMain) {
    s = c.fit === "fill" ? Math.max(W / r.ew, H / r.eh) : Math.min(W / r.ew, H / r.eh);
    cx = W / 2;
    cy = H / 2;
  } else {
    s = (c.scale * W) / r.ew;
    cx = c.x * W;
    cy = c.y * H;
  }
  const box: Box = { x: cx - (r.ew * s) / 2, y: cy - (r.eh * s) / 2, w: r.ew * s, h: r.eh * s };
  return { r, s, cx, cy, box };
}

/** Draw one picture source (video frame or image) for a clip. */
export function drawPicture(g: CanvasRenderingContext2D, src: CanvasImageSource, sw: number, sh: number, c: Clip, isMain: boolean, W: number, H: number, alpha: number, filters = true) {
  if (!sw || !sh || alpha <= 0) return null;
  const { r, s, cx, cy, box } = placement(c, isMain, sw, sh, W, H);
  g.save();
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (filters) g.filter = cssFilter(c, H);
  g.translate(cx, cy);
  // ffmpeg order: rotate (transpose) first, then flip. The canvas applies the last call first.
  g.scale(c.flipH ? -1 : 1, c.flipV ? -1 : 1);
  g.rotate((c.rotate * Math.PI) / 180);
  const dw = r.w * s;
  const dh = r.h * s;
  try {
    g.drawImage(src, r.x, r.y, r.w, r.h, -dw / 2, -dh / 2, dw, dh);
  } catch {
    /* frame not ready */
  }
  g.restore();
  return box;
}

export const FONTS = [
  { value: "Inter, system-ui, sans-serif", label: "Sans" },
  { value: "Arial, Helvetica, sans-serif", label: "Arial" },
  { value: "Georgia, serif", label: "Georgia" },
  { value: "'Times New Roman', Times, serif", label: "Times" },
  { value: "'Courier New', monospace", label: "Courier" },
  { value: "Impact, 'Arial Black', sans-serif", label: "Impact" },
  { value: "'Trebuchet MS', sans-serif", label: "Trebuchet" },
  { value: "Verdana, sans-serif", label: "Verdana" },
];

function hexA(hex: string, a: number) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const v = m ? parseInt(m[1], 16) : 0;
  return `rgba(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255},${a})`;
}

let measureCtx: CanvasRenderingContext2D | null = null;
function measurer() {
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  return measureCtx!;
}

/** Text layout: lines, font and the bounding box in a W x H frame. */
export function textLayout(c: Clip, W: number, H: number, g?: CanvasRenderingContext2D) {
  const st = c.textStyle ?? DEFAULT_TEXT;
  const px = Math.max(4, st.size * H);
  const font = `${st.italic ? "italic " : ""}${st.bold ? 700 : 400} ${px}px ${st.font}`;
  const ctx = g ?? measurer();
  ctx.save();
  ctx.font = font;
  const lines = (st.text || " ").split("\n");
  const widths = lines.map((l) => ctx.measureText(l).width);
  ctx.restore();
  const lh = px * 1.22;
  const pad = st.box ? px * 0.35 : 0;
  const w = Math.max(...widths) + pad * 2;
  const h = lines.length * lh + pad * 2;
  const box: Box = { x: c.x * W - w / 2, y: c.y * H - h / 2, w, h };
  return { st, px, font, lines, widths, lh, pad, box };
}

/** Draw a text clip. */
export function drawText(g: CanvasRenderingContext2D, c: Clip, W: number, H: number, alpha: number) {
  if (alpha <= 0) return null;
  const L = textLayout(c, W, H, g);
  const { st, box } = L;
  g.save();
  g.globalAlpha = Math.max(0, Math.min(1, alpha));
  if (st.box) {
    g.fillStyle = hexA(st.boxColor, st.boxOpacity);
    const r = Math.min(L.px * 0.25, box.h / 2);
    g.beginPath();
    if (g.roundRect) g.roundRect(box.x, box.y, box.w, box.h, r);
    else g.rect(box.x, box.y, box.w, box.h);
    g.fill();
  }
  g.font = L.font;
  g.textBaseline = "middle";
  g.lineJoin = "round";
  L.lines.forEach((line, i) => {
    const y = box.y + L.pad + L.lh * (i + 0.5);
    let x: number;
    if (st.align === "left") {
      g.textAlign = "left";
      x = box.x + L.pad;
    } else if (st.align === "right") {
      g.textAlign = "right";
      x = box.x + box.w - L.pad;
    } else {
      g.textAlign = "center";
      x = box.x + box.w / 2;
    }
    if (st.outline) {
      g.strokeStyle = "rgba(0,0,0,0.85)";
      g.lineWidth = Math.max(1, L.px * 0.09);
      g.strokeText(line, x, y);
    }
    g.fillStyle = st.color;
    g.fillText(line, x, y);
  });
  g.restore();
  return box;
}

/** A full-frame transparent PNG of a text clip at export size (opacity and fades are applied by ffmpeg). */
export async function textPng(c: Clip, W: number, H: number): Promise<Blob> {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  drawText(g, { ...c, opacity: 1 }, W, H, 1);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
}

/** Opacity of a main-track clip at time t, including transitions (fade: blend; fadeblack: out then in). */
export function mainAlpha(list: Placed[], i: number, t: number) {
  const pl = list[i];
  let a = 1;
  const c = pl.clip;
  const r = t - pl.start;
  if (c.fadeIn > 0 && r < c.fadeIn) a = Math.min(a, r / c.fadeIn);
  if (c.fadeOut > 0 && pl.end - t < c.fadeOut) a = Math.min(a, (pl.end - t) / c.fadeOut);
  // Incoming transition
  if (pl.trans > 0 && r < pl.trans) {
    const p = r / pl.trans;
    a *= c.transition?.type === "fadeblack" ? Math.max(0, 2 * p - 1) : p;
  }
  // Outgoing into the next clip's transition
  const next = list[i + 1];
  if (next && next.trans > 0 && t >= next.start) {
    const p = (t - next.start) / next.trans;
    if (next.clip.transition?.type === "fadeblack") a *= Math.max(0, 1 - 2 * p);
  }
  return Math.max(0, Math.min(1, a));
}

/** Audio gain for a main clip in a transition (crossfade for both types, like acrossfade). */
export function mainAudioGain(list: Placed[], i: number, t: number) {
  const pl = list[i];
  let g = 1;
  if (pl.trans > 0 && t - pl.start < pl.trans) g *= (t - pl.start) / pl.trans;
  const next = list[i + 1];
  if (next && next.trans > 0 && t >= next.start) g *= 1 - (t - next.start) / next.trans;
  return Math.max(0, Math.min(1, g));
}
