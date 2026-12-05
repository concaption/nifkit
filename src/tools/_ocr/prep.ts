// Turning files into clean images for OCR: photos and screenshots (EXIF rotation honoured), PDF pages
// rendered at about 200 DPI, an optional clean-up that evens out lighting on phone photos of paper
// and whiteboards, and small images enlarged (Tesseract reads best with letters 20-40 px tall).
import { openPdfjs, renderPage } from "../_pdf/core";
import { fileBitmap } from "../kit-image";

const MAX_SIDE = 4000;

export type Source = { name: string; page?: number; canvas: HTMLCanvasElement };

export const isPdfFile = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

async function imageCanvas(f: Blob): Promise<HTMLCanvasElement> {
  let bmp: ImageBitmap | HTMLImageElement;
  try {
    bmp = await fileBitmap(f, { imageOrientation: "from-image" });
  } catch {
    // HEIC and odd formats: let the browser try through an <img>.
    const url = URL.createObjectURL(f);
    try {
      bmp = await new Promise<HTMLImageElement>((ok, bad) => {
        const im = new Image();
        im.onload = () => ok(im);
        im.onerror = bad;
        im.src = url;
      });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  const w = "naturalWidth" in bmp ? bmp.naturalWidth : bmp.width;
  const h = "naturalHeight" in bmp ? bmp.naturalHeight : bmp.height;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w * k));
  cv.height = Math.max(1, Math.round(h * k));
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs: text on transparent reads as black on black
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
  if ("close" in bmp) bmp.close();
  return cv;
}

/** Every image in the files, PDFs split into pages. `onPdf` reports page progress for long PDFs. */
export async function loadSources(files: File[], onPdf?: (done: number, total: number) => void): Promise<Source[]> {
  const out: Source[] = [];
  for (const f of files) {
    if (isPdfFile(f)) {
      const doc = await openPdfjs(new Uint8Array(await f.arrayBuffer()));
      try {
        for (let n = 1; n <= doc.numPages; n++) {
          const page = await doc.getPage(n);
          const vp = page.getViewport({ scale: 1 });
          // About 200 DPI, capped so huge pages stay under the size limit.
          const scale = Math.min(200 / 72, MAX_SIDE / Math.max(vp.width, vp.height));
          out.push({ name: f.name, page: n, canvas: await renderPage(doc, n, scale, { background: "#ffffff" }) });
          onPdf?.(n, doc.numPages);
        }
      } finally {
        doc.destroy();
      }
    } else out.push({ name: f.name, canvas: await imageCanvas(f) });
  }
  return out;
}

export function rotate(src: HTMLCanvasElement, deg: number) {
  const r = ((deg % 360) + 360) % 360;
  if (!r) return src;
  const cv = document.createElement("canvas");
  const side = r === 90 || r === 270;
  cv.width = side ? src.height : src.width;
  cv.height = side ? src.width : src.height;
  const ctx = cv.getContext("2d")!;
  ctx.translate(cv.width / 2, cv.height / 2);
  ctx.rotate((r * Math.PI) / 180);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return cv;
}

/** Box blur of a small grayscale image (separable, in place via a temp row). */
function blur(px: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(Math.max(w, h));
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += px[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[x] = acc / (2 * r + 1);
      acc += px[y * w + Math.min(w - 1, x + r + 1)] - px[y * w + Math.max(0, x - r)];
    }
    px.set(tmp.subarray(0, w), y * w);
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += px[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      tmp[y] = acc / (2 * r + 1);
      acc += px[Math.min(h - 1, y + r + 1) * w + x] - px[Math.max(0, y - r) * w + x];
    }
    for (let y = 0; y < h; y++) px[y * w + x] = tmp[y];
  }
}

/**
 * The image Tesseract sees: rotated, enlarged when small, and (with `clean`) gray with the paper
 * evened out: each pixel is divided by a blurred estimate of the background (removes shadows and
 * uneven light), then the levels are stretched so ink is dark and paper is white.
 */
export function prepare(src: HTMLCanvasElement, o: { rotate: number; clean: boolean }): HTMLCanvasElement {
  const r = rotate(src, o.rotate);
  const k = Math.min(Math.max(r.width, r.height) < 1400 ? 2 : 1, MAX_SIDE / Math.max(r.width, r.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(r.width * k);
  cv.height = Math.round(r.height * k);
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(r, 0, 0, cv.width, cv.height);
  if (!o.clean) return cv;

  const W = cv.width,
    H = cv.height;
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const gray = new Float32Array(W * H);
  for (let i = 0, j = 0; j < gray.length; i += 4, j++) gray[j] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

  // Background estimate on a small copy: max-ish (paper is the bright part), then blurred.
  const s = Math.max(1, Math.round(Math.max(W, H) / 160));
  const sw = Math.ceil(W / s),
    sh = Math.ceil(H / s);
  const bg = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++)
    for (let x = 0; x < sw; x++) {
      let m = 0;
      for (let yy = y * s; yy < Math.min(H, (y + 1) * s); yy++) for (let xx = x * s; xx < Math.min(W, (x + 1) * s); xx++) m = Math.max(m, gray[yy * W + xx]);
      bg[y * sw + x] = m;
    }
  blur(bg, sw, sh, 3);
  blur(bg, sw, sh, 3);

  const out = new Float32Array(W * H);
  const hist = new Uint32Array(256);
  for (let y = 0; y < H; y++) {
    const by = Math.min(sh - 1, Math.floor(y / s));
    for (let x = 0; x < W; x++) {
      const b = Math.max(16, bg[by * sw + Math.min(sw - 1, Math.floor(x / s))]);
      const v = Math.min(255, (gray[y * W + x] / b) * 255);
      out[y * W + x] = v;
      hist[v | 0]++;
    }
  }
  // Stretch: darkest 1% to black, the paper level (the 60th percentile up) to white.
  let lo = 0,
    hi = 255,
    acc = 0;
  const n = W * H;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc < n * 0.01) lo = v;
    if (acc < n * 0.6) hi = v;
  }
  hi = Math.max(hi, lo + 32);
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const v = Math.max(0, Math.min(255, ((out[j] - lo) / (hi - lo)) * 255));
    d[i] = d[i + 1] = d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** A sample "phone photo of a note": off-white paper, uneven light, slightly tilted. */
export async function sampleFile(extra?: { text: string; rtl: boolean }): Promise<File> {
  const cv = document.createElement("canvas");
  cv.width = 1400;
  cv.height = 1000;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createRadialGradient(420, 260, 80, 700, 500, 1000);
  g.addColorStop(0, "#fbf8f0");
  g.addColorStop(1, "#c9c2b2");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.save();
  ctx.translate(700, 500);
  ctx.rotate((-1.6 * Math.PI) / 180);
  ctx.translate(-700, -500);
  ctx.fillStyle = "#1f2433";
  ctx.font = "bold 54px Georgia, 'Times New Roman', serif";
  ctx.fillText("Meeting notes - 4 December", 120, 170);
  ctx.font = "38px Georgia, 'Times New Roman', serif";
  const lines = ["1. Send the signed invoice (No. 4821) by Friday.", "2. Total due: 12,450.00 including tax.", "3. Book the review call for 10:30 on Monday.", "Photos and scans are read on this device;", "nothing is uploaded."];
  lines.forEach((l, i) => ctx.fillText(l, 120, 270 + i * 72));
  if (extra) {
    ctx.font = "44px 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Noto Sans Devanagari', 'Noto Sans Bengali', sans-serif";
    ctx.direction = extra.rtl ? "rtl" : "ltr";
    ctx.textAlign = extra.rtl ? "right" : "left";
    ctx.fillText(extra.text, extra.rtl ? 1280 : 120, 690);
  }
  ctx.restore();
  const blob = await new Promise<Blob>((ok) => cv.toBlob((b) => ok(b!), "image/jpeg", 0.88));
  return new File([blob], "sample-note.jpg", { type: "image/jpeg" });
}
