// Canvas and file helpers for the image-3 pack (upscaler, compress-to-size, HEIC, enhancer, passport, polaroid, collage).
import { baseName } from "../kit";

export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

const isAppleWebKit = () =>
  typeof navigator !== "undefined" && (/^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent) || /iP(hone|ad|od)/.test(navigator.userAgent));

/** Largest canvas area we draw to. Safari (and every iOS browser) caps canvases at 16.7 MP. */
export function maxPixels() {
  return isAppleWebKit() ? 16_777_216 : 100_000_000;
}

export function makeCanvas(w: number, h: number) {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  return cv;
}

export function ctx2d(cv: HTMLCanvasElement) {
  return cv.getContext("2d", { willReadFrequently: true })!;
}

/** Decode an image file with EXIF orientation applied. Falls back to <img> where createImageBitmap is missing. */
export async function openBitmap(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export const dims = (b: ImageBitmap | HTMLImageElement | HTMLCanvasElement) =>
  b instanceof HTMLImageElement ? { w: b.naturalWidth, h: b.naturalHeight } : { w: b.width, h: b.height };

export function closeBitmap(b: ImageBitmap | HTMLImageElement | null | undefined) {
  if (b && "close" in b) b.close();
}

export function canvasToBlob(cv: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, quality));
}

/** Encode a canvas, flattening onto `bg` for JPEG. Throws "unsupported" when the browser silently falls back to PNG. */
export async function encode(cv: HTMLCanvasElement, type: string, quality = 0.92, bg = "#ffffff"): Promise<Blob> {
  let src = cv;
  if (type === "image/jpeg") {
    src = makeCanvas(cv.width, cv.height);
    const c = src.getContext("2d")!;
    c.fillStyle = bg;
    c.fillRect(0, 0, cv.width, cv.height);
    c.drawImage(cv, 0, 0);
  }
  const blob = await canvasToBlob(src, type, quality);
  if (blob.type && blob.type !== type) throw new Error("unsupported");
  return blob;
}

export function outName(name: string, type: string, suffix: string) {
  return `${baseName(name)}${suffix}.${EXT[type] ?? "png"}`;
}

export const yieldUI = () => new Promise<void>((r) => setTimeout(r, 0));

/** Zip named blobs (jszip loaded on demand). Duplicate names get -2, -3. */
export async function zipBlobs(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of files) {
    let n = f.name,
      k = 1;
    while (used.has(n)) n = f.name.replace(/(\.[^.]+)?$/, `-${++k}$1`);
    used.add(n);
    zip.file(n, f.blob);
  }
  return zip.generateAsync({ type: "blob" });
}

export function isImageFile(f: File) {
  return f.type.startsWith("image/") || /\.(heic|heif|avif|jxl|jpe?g|png|webp|gif|bmp)$/i.test(f.name);
}

/** Can this browser encode `type` from a canvas? (Safari cannot write WebP before 16, nobody but Chrome writes AVIF.) */
export async function canEncode(type: string) {
  const cv = makeCanvas(2, 2);
  try {
    const b = await canvasToBlob(cv, type, 0.8);
    return b.type === type;
  } catch {
    return false;
  }
}

/** Draw `img` into a W x H canvas: cover (crop to fill) or contain (pad with bg). */
export function drawFit(img: CanvasImageSource, sw: number, sh: number, W: number, H: number, fit: "cover" | "contain", bg = "") {
  const cv = makeCanvas(W, H);
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
  }
  const k = fit === "cover" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
  g.drawImage(img, (W - sw * k) / 2, (H - sh * k) / 2, sw * k, sh * k);
  return cv;
}

/* ---------- procedurally painted samples (no text, nothing fetched) ---------- */

function toFile(cv: HTMLCanvasElement, name: string, type = "image/jpeg", q = 0.9): Promise<File> {
  return canvasToBlob(cv, type, q).then((b) => new File([b], name, { type }));
}

/** A landscape photo: sunset, hills, lake, trees. `variant` shifts the palette so several samples differ. */
export function paintLandscape(w = 1600, h = 1067, variant = 0) {
  const cv = makeCanvas(w, h);
  const x = cv.getContext("2d")!;
  x.scale(w / 1200, h / 800);
  const skies = [
    ["#2b5fa8", "#f2a65a", "#f7d08a"],
    ["#14324f", "#6b8fb8", "#d9e4ee"],
    ["#5a3c78", "#e0708a", "#f8c6a0"],
    ["#1f6f8b", "#8fd3c8", "#f2f2d0"],
  ][variant % 4];
  let g = x.createLinearGradient(0, 0, 0, 520);
  g.addColorStop(0, skies[0]);
  g.addColorStop(0.6, skies[1]);
  g.addColorStop(1, skies[2]);
  x.fillStyle = g;
  x.fillRect(0, 0, 1200, 800);
  x.fillStyle = "rgba(255,244,214,0.95)";
  x.beginPath();
  x.arc(820 - variant * 120, 400 - variant * 30, 70, 0, Math.PI * 2);
  x.fill();
  const hills: [string, number[]][] = [
    ["#5b4a7a", [0, 470, 180, 330, 360, 430, 560, 290, 760, 420, 980, 320, 1200, 440]],
    ["#2f4f4f", [0, 560, 220, 450, 470, 540, 700, 430, 940, 530, 1200, 470]],
  ];
  for (const [col, pts] of hills) {
    x.fillStyle = col;
    x.beginPath();
    x.moveTo(0, 800);
    for (let i = 0; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1] + variant * 10);
    x.lineTo(1200, 800);
    x.fill();
  }
  g = x.createLinearGradient(0, 580, 0, 800);
  g.addColorStop(0, "#3d7ea6");
  g.addColorStop(1, "#1d3f5e");
  x.fillStyle = g;
  x.fillRect(0, 600, 1200, 200);
  x.fillStyle = "rgba(255,244,214,0.5)";
  for (let i = 0; i < 9; i++) x.fillRect(770 - i * 6 - variant * 120, 620 + i * 18, 100 + i * 12, 4);
  x.fillStyle = "#1f3a2a";
  for (const [tx, s] of [
    [110, 1],
    [170, 0.8],
    [1040, 1.1],
    [1110, 0.85],
  ]) {
    x.beginPath();
    x.moveTo(tx, 600 - 190 * s);
    x.lineTo(tx - 45 * s, 605);
    x.lineTo(tx + 45 * s, 605);
    x.fill();
  }
  return cv;
}

/** A head-and-shoulders portrait on a pale, slightly uneven wall: for the passport and enhancer samples. */
export function paintPortrait(w = 1200, h = 1500, dull = false) {
  const cv = makeCanvas(w, h);
  const x = cv.getContext("2d")!;
  x.scale(w / 1200, h / 1500);
  const g = x.createRadialGradient(600, 500, 100, 600, 700, 1000);
  g.addColorStop(0, dull ? "#cfc8b8" : "#eef0f2");
  g.addColorStop(1, dull ? "#a9a291" : "#d5d9de");
  x.fillStyle = g;
  x.fillRect(0, 0, 1200, 1500);
  // Shoulders
  x.fillStyle = dull ? "#3e4a5a" : "#2c3e57";
  x.beginPath();
  x.moveTo(150, 1500);
  x.bezierCurveTo(180, 1150, 380, 1080, 600, 1070);
  x.bezierCurveTo(820, 1080, 1020, 1150, 1050, 1500);
  x.fill();
  // Neck
  x.fillStyle = dull ? "#b58f73" : "#d9a585";
  x.fillRect(530, 900, 140, 200);
  // Head
  x.beginPath();
  x.ellipse(600, 700, 210, 270, 0, 0, Math.PI * 2);
  x.fill();
  // Hair
  x.fillStyle = "#2a1d17";
  x.beginPath();
  x.ellipse(600, 540, 225, 150, 0, Math.PI, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.ellipse(600, 520, 220, 120, 0, 0, Math.PI * 2);
  x.fill();
  // Eyes, brows, nose, mouth
  x.fillStyle = "#fff";
  for (const ex of [520, 680]) {
    x.beginPath();
    x.ellipse(ex, 690, 34, 18, 0, 0, Math.PI * 2);
    x.fill();
  }
  x.fillStyle = "#3a2a20";
  for (const ex of [520, 680]) {
    x.beginPath();
    x.arc(ex, 690, 13, 0, Math.PI * 2);
    x.fill();
    x.fillRect(ex - 45, 640, 90, 10);
  }
  x.strokeStyle = dull ? "#8d6a52" : "#b07a5c";
  x.lineWidth = 6;
  x.beginPath();
  x.moveTo(600, 700);
  x.lineTo(585, 790);
  x.lineTo(612, 795);
  x.stroke();
  x.strokeStyle = "#9b4a45";
  x.lineWidth = 8;
  x.beginPath();
  x.arc(600, 830, 55, 0.15 * Math.PI, 0.85 * Math.PI);
  x.stroke();
  return cv;
}

export const sampleLandscape = (variant = 0, w = 1600, h = 1067) => toFile(paintLandscape(w, h, variant), `sample-${variant + 1}.jpg`);
export const samplePortrait = (dull = false) => toFile(paintPortrait(1200, 1500, dull), dull ? "sample-dull-portrait.jpg" : "sample-portrait.jpg", "image/jpeg", 0.88);

/** A small, soft, JPEG-heavy image: good for showing what an upscaler does. */
export async function sampleSmall(): Promise<File> {
  const big = paintLandscape(1200, 800, 0);
  const cv = makeCanvas(320, 213);
  cv.getContext("2d")!.drawImage(big, 0, 0, 320, 213);
  return toFile(cv, "sample-small.jpg", "image/jpeg", 0.7);
}
