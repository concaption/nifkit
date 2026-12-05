// Procedurally drawn sample images so single-image tools can show a result
// before the user picks a file. No text is drawn (nothing to translate).
import { ctx2d, newCanvas } from "./canvas";

export type SampleKind = "photo" | "product" | "logo" | "green" | "screen" | "mobile" | "chart";

function rr(x: CanvasRenderingContext2D, X: number, Y: number, w: number, h: number, r: number) {
  x.beginPath();
  x.roundRect(X, Y, w, h, r);
}

function photo() {
  const cv = newCanvas(1200, 800);
  const x = ctx2d(cv);
  let g = x.createLinearGradient(0, 0, 0, 520);
  g.addColorStop(0, "#2b5fa8");
  g.addColorStop(0.6, "#f2a65a");
  g.addColorStop(1, "#f7d08a");
  x.fillStyle = g;
  x.fillRect(0, 0, 1200, 800);
  x.fillStyle = "#fff4d6";
  x.beginPath();
  x.arc(820, 400, 70, 0, Math.PI * 2);
  x.fill();
  const hills: [string, number[]][] = [
    ["#5b4a7a", [0, 470, 180, 330, 360, 430, 560, 290, 760, 420, 980, 320, 1200, 440]],
    ["#2f4f4f", [0, 560, 220, 450, 470, 540, 700, 430, 940, 530, 1200, 470]],
  ];
  for (const [col, pts] of hills) {
    x.fillStyle = col;
    x.beginPath();
    x.moveTo(0, 800);
    for (let i = 0; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]);
    x.lineTo(1200, 800);
    x.fill();
  }
  g = x.createLinearGradient(0, 580, 0, 800);
  g.addColorStop(0, "#3d7ea6");
  g.addColorStop(1, "#1d3f5e");
  x.fillStyle = g;
  x.fillRect(0, 600, 1200, 200);
  x.fillStyle = "rgba(255,244,214,0.55)";
  for (let i = 0; i < 9; i++) x.fillRect(770 - i * 6, 620 + i * 18, 100 + i * 12, 4);
  x.fillStyle = "#1f3a2a";
  for (const [tx, s] of [[110, 1], [170, 0.8], [1040, 1.1], [1110, 0.85]]) {
    x.beginPath();
    x.moveTo(tx, 600 - 190 * s);
    x.lineTo(tx - 45 * s, 605);
    x.lineTo(tx + 45 * s, 605);
    x.fill();
  }
  return cv;
}

function product(bg: string) {
  const cv = newCanvas(1000, 1000);
  const x = ctx2d(cv);
  x.fillStyle = bg;
  x.fillRect(0, 0, 1000, 1000);
  // Mug body, handle, shadow.
  x.fillStyle = "rgba(0,0,0,0.12)";
  x.beginPath();
  x.ellipse(500, 790, 250, 40, 0, 0, Math.PI * 2);
  x.fill();
  x.lineWidth = 46;
  x.strokeStyle = "#e4572e";
  x.beginPath();
  x.arc(700, 520, 100, -Math.PI / 2, Math.PI / 2);
  x.stroke();
  const g = x.createLinearGradient(290, 0, 710, 0);
  g.addColorStop(0, "#c8401f");
  g.addColorStop(0.45, "#f0714f");
  g.addColorStop(1, "#b5361a");
  x.fillStyle = g;
  rr(x, 290, 330, 420, 460, 50);
  x.fill();
  x.fillStyle = "#fff8f0";
  x.beginPath();
  x.ellipse(500, 340, 210, 36, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#6b3e26";
  x.beginPath();
  x.ellipse(500, 346, 180, 26, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "rgba(255,255,255,0.85)";
  x.beginPath();
  x.arc(500, 560, 80, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#e4572e";
  x.beginPath();
  x.moveTo(500, 505);
  x.lineTo(550, 600);
  x.lineTo(450, 600);
  x.fill();
  return cv;
}

function logo() {
  const cv = newCanvas(1000, 700);
  const x = ctx2d(cv);
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 1000, 700);
  x.fillStyle = "#1b2a4a";
  x.beginPath();
  x.arc(330, 350, 170, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#ffffff";
  x.beginPath();
  x.arc(330, 350, 90, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#f28c28";
  rr(x, 560, 180, 120, 340, 24);
  x.fill();
  x.fillStyle = "#1b2a4a";
  rr(x, 720, 260, 120, 260, 24);
  x.fill();
  x.lineWidth = 10;
  x.strokeStyle = "#1b2a4a";
  x.beginPath();
  x.moveTo(140, 600);
  x.bezierCurveTo(380, 540, 620, 660, 860, 590);
  x.stroke();
  return cv;
}

function green() {
  const cv = newCanvas(1200, 800);
  const x = ctx2d(cv);
  const g = x.createRadialGradient(600, 380, 80, 600, 400, 760);
  g.addColorStop(0, "#22c447");
  g.addColorStop(1, "#11952f");
  x.fillStyle = g;
  x.fillRect(0, 0, 1200, 800);
  // A simple figure: head, shoulders, shirt.
  x.fillStyle = "#2d3e6e";
  rr(x, 380, 520, 440, 320, 140);
  x.fill();
  x.fillStyle = "#e9b48f";
  rr(x, 560, 450, 80, 90, 20);
  x.fill();
  x.beginPath();
  x.ellipse(600, 360, 115, 135, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#3a2618";
  x.beginPath();
  x.ellipse(600, 290, 125, 85, 0, Math.PI, Math.PI * 2);
  x.fill();
  x.fillStyle = "#f4f1ea";
  x.beginPath();
  x.moveTo(560, 520);
  x.lineTo(600, 600);
  x.lineTo(640, 520);
  x.fill();
  return cv;
}

function page(w: number, h: number, mobile: boolean) {
  const cv = newCanvas(w, h);
  const x = ctx2d(cv);
  x.fillStyle = "#f7f8fb";
  x.fillRect(0, 0, w, h);
  const pad = mobile ? 40 : 96;
  // Header bar.
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, w, mobile ? 110 : 88);
  x.fillStyle = "#4f46e5";
  rr(x, pad, mobile ? 36 : 26, 40, 40, 10);
  x.fill();
  x.fillStyle = "#d5d8e3";
  if (!mobile) for (let i = 0; i < 4; i++) (rr(x, w - pad - 520 + i * 120, 38, 90, 14, 7), x.fill());
  else for (let i = 0; i < 3; i++) (rr(x, w - pad - 44, 40 + i * 12, 44, 6, 3), x.fill());
  // Hero.
  const top = mobile ? 170 : 170;
  x.fillStyle = "#1e1b4b";
  rr(x, pad, top, mobile ? w - pad * 2 : 560, mobile ? 44 : 54, 12);
  x.fill();
  rr(x, pad, top + (mobile ? 64 : 76), mobile ? (w - pad * 2) * 0.7 : 420, mobile ? 44 : 54, 12);
  x.fill();
  x.fillStyle = "#9aa1b9";
  for (let i = 0; i < 3; i++) (rr(x, pad, top + (mobile ? 140 : 170) + i * 28, (mobile ? w - pad * 2 : 520) * (i === 2 ? 0.6 : 1), 14, 7), x.fill());
  x.fillStyle = "#4f46e5";
  rr(x, pad, top + (mobile ? 250 : 290), mobile ? w - pad * 2 : 200, 56, 14);
  x.fill();
  // Illustration card.
  const ix = mobile ? pad : w / 2 + 40,
    iy = mobile ? top + 340 : 150,
    iw = mobile ? w - pad * 2 : w / 2 - 40 - pad,
    ih = mobile ? 300 : 360;
  const g = x.createLinearGradient(ix, iy, ix + iw, iy + ih);
  g.addColorStop(0, "#818cf8");
  g.addColorStop(1, "#f472b6");
  x.fillStyle = g;
  rr(x, ix, iy, iw, ih, 24);
  x.fill();
  x.fillStyle = "rgba(255,255,255,0.85)";
  rr(x, ix + iw * 0.12, iy + ih * 0.2, iw * 0.76, ih * 0.6, 16);
  x.fill();
  x.fillStyle = "#c7d2fe";
  for (let i = 0; i < 5; i++) {
    const bh = ih * 0.12 + ((i * 37) % 5) * ih * 0.07;
    rr(x, ix + iw * 0.2 + i * iw * 0.12, iy + ih * 0.72 - bh, iw * 0.07, bh, 6);
    x.fill();
  }
  // Feature cards.
  const cols = mobile ? 1 : 3;
  const cw = (w - pad * 2 - (cols - 1) * 32) / cols;
  const cy = mobile ? iy + ih + 48 : 600;
  for (let i = 0; i < 3; i++) {
    const cx = mobile ? pad : pad + i * (cw + 32);
    const yy = mobile ? cy + i * 190 : cy;
    x.fillStyle = "#ffffff";
    rr(x, cx, yy, cw, 160, 18);
    x.fill();
    x.fillStyle = ["#fde68a", "#bbf7d0", "#bfdbfe"][i];
    rr(x, cx + 24, yy + 24, 44, 44, 12);
    x.fill();
    x.fillStyle = "#d5d8e3";
    rr(x, cx + 24, yy + 90, cw * 0.7, 12, 6);
    x.fill();
    rr(x, cx + 24, yy + 114, cw * 0.5, 12, 6);
    x.fill();
  }
  return cv;
}

function chart() {
  const cv = newCanvas(1000, 640);
  const x = ctx2d(cv);
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 1000, 640);
  x.strokeStyle = "#e5e7eb";
  x.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    x.beginPath();
    x.moveTo(80, 100 + i * 110);
    x.lineTo(940, 100 + i * 110);
    x.stroke();
  }
  const cols = ["#d62728", "#2ca02c", "#1f77b4", "#ff7f0e", "#9467bd", "#8c564b"];
  const vals = [0.7, 0.55, 0.85, 0.4, 0.65, 0.3];
  vals.forEach((v, i) => {
    x.fillStyle = cols[i];
    rr(x, 120 + i * 135, 540 - v * 430, 90, v * 430, 8);
    x.fill();
  });
  // Red/green status dots.
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i % 2 ? "#16a34a" : "#dc2626";
    x.beginPath();
    x.arc(165 + i * 135, 590, 14, 0, Math.PI * 2);
    x.fill();
  }
  return cv;
}

export function makeSample(kind: SampleKind): HTMLCanvasElement {
  switch (kind) {
    case "product":
      return product("#eef1f6");
    case "logo":
      return logo();
    case "green":
      return green();
    case "screen":
      return page(1440, 900, false);
    case "mobile":
      return page(780, 1500, true);
    case "chart":
      return chart();
    default:
      return photo();
  }
}

/** The sample as a PNG File, so tools can treat it like a user's upload. */
export function sampleFile(kind: SampleKind): Promise<File> {
  const cv = makeSample(kind);
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(new File([b], "sample.png", { type: "image/png" })) : rej(new Error("sample"))), "image/png"));
}

/** A small animated GIF (a sun crossing the sample landscape), for the GIF frame extractor. */
export async function sampleGif(): Promise<File> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const base = photo();
  const W = 360,
    H = 240;
  const cv = newCanvas(W, H);
  const x = ctx2d(cv);
  const gif = GIFEncoder();
  for (let i = 0; i < 8; i++) {
    x.drawImage(base, 0, 0, W, H);
    x.fillStyle = "#fff4d6";
    x.beginPath();
    x.arc(60 + i * 34, 70 + Math.abs(i - 3.5) * 8, 18, 0, Math.PI * 2);
    x.fill();
    const data = x.getImageData(0, 0, W, H).data;
    const palette = quantize(data, 128);
    gif.writeFrame(applyPalette(data, palette), W, H, { palette, delay: 150, repeat: 0 });
  }
  gif.finish();
  return new File([gif.bytes() as BlobPart], "sample.gif", { type: "image/gif" });
}

/** A 24-bit BMP of a canvas (browsers cannot encode BMP, so it is written by hand). */
function bmpBlob(cv: HTMLCanvasElement): Blob {
  const { width: w, height: h } = cv;
  const px = ctx2d(cv).getImageData(0, 0, w, h).data;
  const row = Math.ceil((w * 3) / 4) * 4;
  const size = 54 + row * h;
  const buf = new ArrayBuffer(size);
  const v = new DataView(buf);
  v.setUint16(0, 0x4d42, true);
  v.setUint32(2, size, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, row * h, true);
  const out = new Uint8Array(buf);
  for (let y = 0; y < h; y++) {
    const o = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out[o + x * 3] = px[i + 2];
      out[o + x * 3 + 1] = px[i + 1];
      out[o + x * 3 + 2] = px[i];
    }
  }
  return new Blob([buf], { type: "image/bmp" });
}

/**
 * The sample photo in a given input format, for the "X to Y" converters. Returns null when the browser
 * cannot make that format (AVIF encoding is rare), so the tool can hide the sample button.
 */
export async function sampleAs(mime: string, kind: SampleKind = "photo"): Promise<File | null> {
  if (mime === "image/gif") return sampleGif();
  const cv = makeSample(kind);
  const ext: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif", "image/bmp": "bmp" };
  if (mime === "image/bmp") {
    const small = newCanvas(600, 400);
    ctx2d(small).drawImage(cv, 0, 0, 600, 400);
    return new File([bmpBlob(small)], "sample.bmp", { type: mime });
  }
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, mime, 0.9));
  if (!blob || blob.type !== mime) return null;
  return new File([blob], `sample.${ext[mime]}`, { type: mime });
}
