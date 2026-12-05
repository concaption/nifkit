// Favicon helpers (group B): ICO encoder, icon drawing, favicon set builder.
import { canvasBlob } from "./ui";

/** Build a .ico file that embeds PNG images (supported by all current browsers and Windows Vista+). */
export async function encodeIco(images: { size: number; png: Blob }[]): Promise<Blob> {
  const datas = await Promise.all(images.map(async (i) => new Uint8Array(await i.png.arrayBuffer())));
  const head = new DataView(new ArrayBuffer(6 + 16 * images.length));
  head.setUint16(0, 0, true);
  head.setUint16(2, 1, true);
  head.setUint16(4, images.length, true);
  let offset = 6 + 16 * images.length;
  images.forEach((img, i) => {
    const o = 6 + 16 * i;
    head.setUint8(o, img.size >= 256 ? 0 : img.size);
    head.setUint8(o + 1, img.size >= 256 ? 0 : img.size);
    head.setUint8(o + 2, 0);
    head.setUint8(o + 3, 0);
    head.setUint16(o + 4, 1, true);
    head.setUint16(o + 6, 32, true);
    head.setUint32(o + 8, datas[i].length, true);
    head.setUint32(o + 12, offset, true);
    offset += datas[i].length;
  });
  return new Blob([head.buffer as ArrayBuffer, ...datas.map((d) => d.buffer as ArrayBuffer)], { type: "image/x-icon" });
}

export type Shape = "square" | "rounded" | "circle";

export function shapePath(ctx: CanvasRenderingContext2D, size: number, shape: Shape, radius = 0.22) {
  ctx.beginPath();
  if (shape === "circle") ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  else if (shape === "rounded") {
    const r = size * radius;
    ctx.moveTo(r, 0);
    ctx.arcTo(size, 0, size, size, r);
    ctx.arcTo(size, size, 0, size, r);
    ctx.arcTo(0, size, 0, 0, r);
    ctx.arcTo(0, 0, size, 0, r);
    ctx.closePath();
  } else ctx.rect(0, 0, size, size);
}

/** A function that paints the icon onto a square canvas of the given size. */
export type Painter = (ctx: CanvasRenderingContext2D, size: number, opaque: boolean) => void;

export async function paint(p: Painter, size: number, opaque = false) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  p(ctx, size, opaque);
  return canvasBlob(cv);
}

export type FaviconFile = { name: string; blob: Blob; size?: number };

/** favicon.ico (16/32/48), PNGs 16/32/48/180/192/512, site.webmanifest. */
export async function buildFaviconSet(p: Painter, opts: { appName: string; themeColor: string; svg?: string }): Promise<FaviconFile[]> {
  const png = async (s: number, opaque = false) => paint(p, s, opaque);
  const [p16, p32, p48] = await Promise.all([png(16), png(32), png(48)]);
  const files: FaviconFile[] = [
    { name: "favicon.ico", blob: await encodeIco([{ size: 16, png: p16 }, { size: 32, png: p32 }, { size: 48, png: p48 }]) },
    { name: "favicon-16x16.png", blob: p16, size: 16 },
    { name: "favicon-32x32.png", blob: p32, size: 32 },
    { name: "favicon-48x48.png", blob: p48, size: 48 },
    { name: "apple-touch-icon.png", blob: await png(180, true), size: 180 },
    { name: "android-chrome-192x192.png", blob: await png(192), size: 192 },
    { name: "android-chrome-512x512.png", blob: await png(512), size: 512 },
  ];
  if (opts.svg) files.push({ name: "favicon.svg", blob: new Blob([opts.svg], { type: "image/svg+xml" }) });
  const manifest = {
    name: opts.appName,
    short_name: opts.appName,
    icons: [
      { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    theme_color: opts.themeColor,
    background_color: opts.themeColor,
    display: "standalone",
  };
  files.push({ name: "site.webmanifest", blob: new Blob([JSON.stringify(manifest, null, 2)], { type: "application/manifest+json" }) });
  return files;
}

export function faviconHtml(themeColor: string, hasSvg: boolean) {
  return [
    `<link rel="icon" href="/favicon.ico" sizes="48x48">`,
    hasSvg ? `<link rel="icon" href="/favicon.svg" type="image/svg+xml">` : `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">`,
    hasSvg ? `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">` : `<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    `<link rel="manifest" href="/site.webmanifest">`,
    `<meta name="theme-color" content="${themeColor}">`,
  ].join("\n");
}

export async function zipFiles(files: FaviconFile[], name: string) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (const f of files) zip.file(f.name, f.blob);
  return { blob: await zip.generateAsync({ type: "blob" }), name };
}
