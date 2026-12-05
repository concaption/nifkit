// Example files for the image-4 tools, drawn in the browser (no text, nothing to translate).
import { ctx2d, newCanvas } from "../_image-2/canvas";
import { makeSample, sampleAs, sampleGif } from "../_image-2/sample";
import { dibIconPayload, encodeIco } from "./codecs";

const toBlob = (cv: HTMLCanvasElement, type = "image/png") => new Promise<Blob>((r, j) => cv.toBlob((b) => (b ? r(b) : j(new Error("sample"))), type, 0.9));

function scaled(src: HTMLCanvasElement, w: number, h = w) {
  const cv = newCanvas(w, h);
  const x = ctx2d(cv);
  x.imageSmoothingQuality = "high";
  x.drawImage(src, 0, 0, w, h);
  return cv;
}

/** A badge-style icon on a transparent background. */
function iconArt(size = 256) {
  const cv = newCanvas(size, size);
  const x = ctx2d(cv);
  const s = size / 256;
  const g = x.createLinearGradient(0, 0, size, size);
  g.addColorStop(0, "#6366f1");
  g.addColorStop(1, "#ec4899");
  x.fillStyle = g;
  x.beginPath();
  x.roundRect(16 * s, 16 * s, 224 * s, 224 * s, 52 * s);
  x.fill();
  x.fillStyle = "#ffffff";
  x.beginPath();
  x.moveTo(128 * s, 56 * s);
  for (let i = 1; i <= 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = (i % 2 ? 34 : 78) * s;
    x.lineTo(128 * s + Math.cos(a) * r, 134 * s + Math.sin(a) * r);
  }
  x.fill();
  return cv;
}

/** Stickers with soft shadows on a transparent canvas, for the transparency tools. */
export async function transparentSample(): Promise<File> {
  const cv = newCanvas(900, 600);
  const x = ctx2d(cv);
  x.shadowColor = "rgba(0,0,0,0.35)";
  x.shadowBlur = 30;
  x.shadowOffsetY = 12;
  x.drawImage(iconArt(300), 90, 140);
  x.fillStyle = "#22c55e";
  x.beginPath();
  x.arc(620, 300, 150, 0, Math.PI * 2);
  x.fill();
  x.shadowColor = "transparent";
  x.fillStyle = "rgba(255,255,255,0.85)";
  x.beginPath();
  x.arc(620, 300, 80, 0, Math.PI * 2);
  x.fill();
  return new File([await toBlob(cv)], "stickers.png", { type: "image/png" });
}

/** A logo with a wide white margin, for the trim tool. */
export async function marginSample(): Promise<File> {
  const cv = newCanvas(1200, 900);
  const x = ctx2d(cv);
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 1200, 900);
  x.drawImage(makeSample("logo"), 330, 240, 500, 350);
  return new File([await toBlob(cv)], "logo-with-margin.png", { type: "image/png" });
}

/** A four-size .ico: 256 and 48 as PNG entries, 32 and 16 as 32-bit bitmaps, like real Windows icons. */
export async function icoSample(): Promise<File> {
  const art = iconArt(256);
  const entries = [];
  for (const s of [256, 48, 32, 16]) {
    const cv = s === 256 ? art : scaled(art, s);
    const data = s >= 48 ? new Uint8Array(await (await toBlob(cv)).arrayBuffer()) : dibIconPayload({ w: s, h: s, data: ctx2d(cv).getImageData(0, 0, s, s).data });
    entries.push({ w: s, h: s, data });
  }
  return new File([encodeIco(entries) as BlobPart], "sample.ico", { type: "image/x-icon" });
}

/** A two-page uncompressed TIFF (photo, then logo), so the page option has something to show. */
export async function tiffSample(): Promise<File> {
  const pages = [scaled(makeSample("photo"), 600, 400), scaled(makeSample("logo"), 600, 420)];
  const blob = multiPageTiff(pages.map((cv) => ({ w: cv.width, h: cv.height, rgba: ctx2d(cv).getImageData(0, 0, cv.width, cv.height).data })));
  return new File([blob], "sample.tiff", { type: "image/tiff" });
}

/** Minimal baseline TIFF writer: little-endian, RGBA 8-bit, one uncompressed strip per page. */
export function multiPageTiff(pages: { w: number; h: number; rgba: Uint8ClampedArray }[]): Blob {
  const TAGS = 11;
  const ifdSize = 2 + TAGS * 12 + 4;
  const parts: Uint8Array[] = [];
  let offset = 8;
  const header = new Uint8Array(8);
  const hv = new DataView(header.buffer);
  header.set([0x49, 0x49, 42, 0]);
  hv.setUint32(4, 8, true);
  parts.push(header);
  pages.forEach((p, n) => {
    const extra = 8; // BitsPerSample values (4 x uint16)
    const dataOff = offset + ifdSize + extra;
    const ifd = new Uint8Array(ifdSize + extra);
    const v = new DataView(ifd.buffer);
    v.setUint16(0, TAGS, true);
    const tags: [number, number, number, number][] = [
      [256, 4, 1, p.w], // ImageWidth
      [257, 4, 1, p.h], // ImageLength
      [258, 3, 4, offset + ifdSize], // BitsPerSample -> offset
      [259, 3, 1, 1], // Compression none
      [262, 3, 1, 2], // RGB
      [273, 4, 1, dataOff], // StripOffsets
      [277, 3, 1, 4], // SamplesPerPixel
      [278, 4, 1, p.h], // RowsPerStrip
      [279, 4, 1, p.w * p.h * 4], // StripByteCounts
      [284, 3, 1, 1], // Planar chunky
      [338, 3, 1, 2], // ExtraSamples: unassociated alpha
    ];
    tags.forEach(([tag, type, count, val], i) => {
      const o = 2 + i * 12;
      v.setUint16(o, tag, true);
      v.setUint16(o + 2, type, true);
      v.setUint32(o + 4, count, true);
      if (type === 3 && count === 1) v.setUint16(o + 8, val, true);
      else v.setUint32(o + 8, val, true);
    });
    const next = n < pages.length - 1 ? dataOff + p.w * p.h * 4 : 0;
    v.setUint32(2 + TAGS * 12, next, true);
    for (let k = 0; k < 4; k++) v.setUint16(ifdSize + k * 2, 8, true);
    parts.push(ifd, new Uint8Array(p.rgba.buffer, p.rgba.byteOffset, p.rgba.byteLength));
    offset = dataOff + p.w * p.h * 4;
  });
  return new Blob(parts as BlobPart[], { type: "image/tiff" });
}

export type SourceKind = "png" | "jpg" | "webp" | "bmp" | "gif" | "ico" | "tiff" | "heic";

/** The example file for an "X to Y" converter, or undefined when the browser cannot make one (HEIC). */
export function sampleFor(from: SourceKind): (() => Promise<File[]>) | undefined {
  const one = (p: Promise<File | null>) => async () => {
    const f = await p.catch(() => null);
    return f ? [f] : [];
  };
  switch (from) {
    case "png":
      return () => transparentSample().then((f) => [f]);
    case "jpg":
      return () => one(sampleAs("image/jpeg"))();
    case "webp":
      return () => one(sampleAs("image/webp"))();
    case "bmp":
      return () => one(sampleAs("image/bmp"))();
    case "gif":
      return () => sampleGif().then((f) => [f]);
    case "ico":
      return () => icoSample().then((f) => [f]);
    case "tiff":
      return () => tiffSample().then((f) => [f]);
    default:
      return undefined;
  }
}
