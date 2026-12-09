// Shared 3D kit: images in. Decodes a picked image to a Gray grid (canvas, main thread) and draws the sample photo.
import { grayFromRgba, type Gray } from "./heightfield";

export type LoadedImage = { gray: Gray; url: string; name: string; w: number; h: number };

/** Decodes an image file, scaled so the longest side is at most `maxSide` px. Caller revokes `url`. */
export async function loadImage(file: Blob & { name?: string }, maxSide = 1200): Promise<LoadedImage> {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(2, Math.round(bmp.width * s)), h = Math.max(2, Math.round(bmp.height * s));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const px = ctx.getImageData(0, 0, w, h).data;
  return { gray: grayFromRgba(px, w, h), url: URL.createObjectURL(file), name: file.name ?? "image", w, h };
}

/** A soft landscape (sky, sun, layered hills, birds) drawn in code: good tones for reliefs and lithophanes. */
export async function sampleImageFile(): Promise<File> {
  const w = 800, h = 600;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#1d2b53");
  sky.addColorStop(0.55, "#f2a65a");
  sky.addColorStop(1, "#fbe3b0");
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const sun = g.createRadialGradient(w * 0.62, h * 0.5, 10, w * 0.62, h * 0.5, 160);
  sun.addColorStop(0, "rgba(255,255,240,1)");
  sun.addColorStop(0.35, "rgba(255,240,200,0.9)");
  sun.addColorStop(1, "rgba(255,220,160,0)");
  g.fillStyle = sun;
  g.fillRect(0, 0, w, h);
  const hills: [string, number, number, number][] = [
    ["#7a4e6b", 0.58, 70, 0.011],
    ["#4f3557", 0.68, 55, 0.017],
    ["#2c2140", 0.8, 45, 0.023],
    ["#140f22", 0.9, 30, 0.031],
  ];
  hills.forEach(([col, base, amp, f], k) => {
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 4) g.lineTo(x, h * base - amp * Math.sin(x * f + k * 1.7) - amp * 0.5 * Math.sin(x * f * 2.3 + k));
    g.lineTo(w, h);
    g.closePath();
    g.fillStyle = col;
    g.fill();
  });
  g.strokeStyle = "#1b1530";
  g.lineWidth = 3;
  g.lineCap = "round";
  for (const [x, y, s] of [
    [210, 170, 1],
    [250, 150, 0.8],
    [285, 185, 0.7],
  ]) {
    g.beginPath();
    g.moveTo(x - 14 * s, y);
    g.quadraticCurveTo(x - 6 * s, y - 9 * s, x, y);
    g.quadraticCurveTo(x + 6 * s, y - 9 * s, x + 14 * s, y);
    g.stroke();
  }
  const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"));
  return new File([blob], "sample-sunset.png", { type: "image/png" });
}
