// Store screenshot slides: caption + subtitle over a background, with the screenshot in a device frame.
import { ctx2d, iw, ih, newCanvas, roundRect, type Img } from "./canvas";
import { phone, tabletFlat } from "./devices";

export type Preset = { id: string; w: number; h: number; device: "phone" | "tablet"; store: "apple" | "google" };
export const PRESETS: Preset[] = [
  { id: "ios69", w: 1320, h: 2868, device: "phone", store: "apple" },
  { id: "ios65", w: 1284, h: 2778, device: "phone", store: "apple" },
  { id: "ios55", w: 1242, h: 2208, device: "phone", store: "apple" },
  { id: "ipad13", w: 2064, h: 2752, device: "tablet", store: "apple" },
  { id: "ipad129", w: 2048, h: 2732, device: "tablet", store: "apple" },
  { id: "playPhone", w: 1080, h: 1920, device: "phone", store: "google" },
  { id: "play7", w: 1200, h: 1920, device: "tablet", store: "google" },
  { id: "play10", w: 1600, h: 2560, device: "tablet", store: "google" },
];

export type Slide = { id: number; img: Img; name: string; caption: string; subtitle: string };
export type SlideOpts = {
  w: number;
  h: number;
  device: "phone" | "tablet" | "none";
  bgMode: "solid" | "gradient";
  c1: string;
  c2: string;
  textColor: string;
  position: "top" | "bottom";
  fontSize: number;
  bleed: boolean;
  frameColor: string;
};
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif";

function wrap(x: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (x.measureText(next).width > max && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
  }
  return out;
}

/** Renders one slide. `p` scales the exact store size down for previews (1 = export size). */
export function renderSlide(sl: Slide, o: SlideOpts, p: number, dir: "ltr" | "rtl" = "ltr") {
  const W = Math.round(o.w * p),
    H = Math.round(o.h * p);
  const c = newCanvas(W, H);
  const x = ctx2d(c);
  if (o.bgMode === "gradient") {
    const g = x.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, o.c1);
    g.addColorStop(1, o.c2);
    x.fillStyle = g;
  } else x.fillStyle = o.c1;
  x.fillRect(0, 0, W, H);
  // Text block.
  const fs = (W * o.fontSize) / 100;
  const margin = W * 0.07;
  x.direction = dir;
  x.textAlign = "center";
  x.textBaseline = "top";
  x.fillStyle = o.textColor;
  x.font = `800 ${fs}px ${SANS}`;
  const capLines = sl.caption.trim() ? wrap(x, sl.caption.trim(), W - margin * 2) : [];
  x.font = `500 ${fs * 0.52}px ${SANS}`;
  const subLines = sl.subtitle.trim() ? wrap(x, sl.subtitle.trim(), W - margin * 2) : [];
  const textH = capLines.length * fs * 1.12 + (subLines.length ? fs * 0.4 + subLines.length * fs * 0.52 * 1.3 : 0);
  const topPad = H * 0.055;
  const textTop = o.position === "top" ? topPad : H - topPad - textH;
  let y = textTop;
  x.font = `800 ${fs}px ${SANS}`;
  for (const l of capLines) {
    x.fillText(l, W / 2, y);
    y += fs * 1.12;
  }
  if (subLines.length) {
    y += fs * 0.4;
    x.font = `500 ${fs * 0.52}px ${SANS}`;
    x.globalAlpha = 0.85;
    for (const l of subLines) {
      x.fillText(l, W / 2, y);
      y += fs * 0.52 * 1.3;
    }
    x.globalAlpha = 1;
  }
  // Device area.
  const gap = H * 0.04;
  const top = o.position === "top";
  const areaTop = top ? textTop + textH + gap : o.bleed ? -H * 0.12 : topPad;
  const areaBottom = top ? (o.bleed ? H * 1.12 : H - topPad) : textTop - gap;
  const areaH = Math.max(H * 0.2, areaBottom - areaTop);
  const areaW = W - margin * 2 * (o.device === "tablet" ? 0.6 : 1.4);
  const aspect = iw(sl.img) / ih(sl.img);
  let sw = areaW,
    sh = sw / aspect;
  const frameK = o.device === "none" ? 1 : o.device === "phone" ? 1.07 : 1.09;
  if (sh * frameK > areaH) {
    sh = areaH / frameK;
    sw = sh * aspect;
  }
  sw = Math.max(4, Math.round(sw));
  sh = Math.max(4, Math.round(sh));
  let dev: HTMLCanvasElement;
  if (o.device === "phone") dev = phone(sl.img, sw, sh, o.frameColor);
  else if (o.device === "tablet") dev = tabletFlat(sl.img, sw, sh, o.frameColor);
  else {
    dev = newCanvas(sw, sh);
    const dx = ctx2d(dev);
    roundRect(dx, 0, 0, sw, sh, Math.min(sw, sh) * 0.05);
    dx.clip();
    dx.drawImage(sl.img, 0, 0, sw, sh);
  }
  const dl = (W - dev.width) / 2;
  const dt = top ? areaTop : areaBottom - dev.height;
  x.save();
  x.shadowColor = "rgba(0,0,0,0.28)";
  x.shadowBlur = W * 0.04;
  x.shadowOffsetY = W * 0.015;
  x.drawImage(dev, dl, dt);
  x.restore();
  return c;
}
