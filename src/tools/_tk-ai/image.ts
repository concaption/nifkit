"use client";
// Images for Gemini: shrink big ones before sending (faster, cheaper, same answer), and make samples.
import { filePart, type Part } from "./gemini";

/** Scale down to at most `max` px on the long side and re-encode as JPEG when that saves bytes. Falls back to the original. */
export async function imagePart(file: File, max = 2000): Promise<Part> {
  if (file.size < 600_000 && !/heic|heif/i.test(file.type)) return filePart(file);
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * k);
    cv.height = Math.round(bmp.height * k);
    const g = cv.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close();
    const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, "image/jpeg", 0.88));
    if (blob && blob.size < file.size) return filePart(blob, "image/jpeg");
  } catch {
    /* the browser cannot decode it (HEIC outside Safari): send the original, Gemini reads it */
  }
  return filePart(file);
}

/** A small web page screenshot drawn on a canvas (a pricing card), for screenshot-to-html and the image describer. */
export async function sampleScreenshot(): Promise<File> {
  const w = 900;
  const h = 560;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#f4f6fb";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#111827";
  g.font = "bold 30px system-ui, sans-serif";
  g.fillText("Simple pricing", 40, 64);
  g.fillStyle = "#6b7280";
  g.font = "16px system-ui, sans-serif";
  g.fillText("Start free. Upgrade when your team grows.", 40, 94);
  const plans = [
    ["Starter", "$0", ["1 project", "Community support"], false],
    ["Pro", "$19", ["10 projects", "Email support", "Custom domain"], true],
    ["Team", "$49", ["Unlimited projects", "Priority support", "SSO"], false],
  ] as const;
  plans.forEach(([name, price, feats, hot], i) => {
    const x = 40 + i * 280;
    const y = 130;
    g.fillStyle = "#ffffff";
    g.strokeStyle = hot ? "#4f46e5" : "#e5e7eb";
    g.lineWidth = hot ? 3 : 1.5;
    g.beginPath();
    g.roundRect(x, y, 250, 380, 16);
    g.fill();
    g.stroke();
    g.fillStyle = "#111827";
    g.font = "600 20px system-ui, sans-serif";
    g.fillText(name, x + 24, y + 44);
    g.font = "bold 40px system-ui, sans-serif";
    g.fillText(price, x + 24, y + 100);
    g.fillStyle = "#6b7280";
    g.font = "15px system-ui, sans-serif";
    g.fillText("/ month", x + 24 + g.measureText(price).width * 2.3, y + 100);
    feats.forEach((f, k) => {
      g.fillStyle = "#10b981";
      g.fillText("✓", x + 24, y + 150 + k * 32);
      g.fillStyle = "#374151";
      g.fillText(f, x + 48, y + 150 + k * 32);
    });
    g.fillStyle = hot ? "#4f46e5" : "#eef2ff";
    g.beginPath();
    g.roundRect(x + 24, y + 310, 202, 44, 10);
    g.fill();
    g.fillStyle = hot ? "#ffffff" : "#4f46e5";
    g.font = "600 16px system-ui, sans-serif";
    g.fillText(hot ? "Start free trial" : "Choose plan", x + 66, y + 338);
  });
  const blob = await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), "image/png"));
  return new File([blob], "pricing-screenshot.png", { type: "image/png" });
}
