// Procedural sample images so every mockup can be tried without a file. Text is generic and unbranded.
import { ctx2d, newCanvas, roundRect } from "./canvas";

export type SampleKind = "phone" | "tablet" | "desktop" | "artwork" | "card" | "cardBack" | "cover" | "logo" | "banner";
const SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

function app(w: number, h: number, wide: boolean) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  const u = w / (wide ? 1600 : 800);
  x.fillStyle = "#f5f7fb";
  x.fillRect(0, 0, w, h);
  // Header.
  const hh = 110 * u;
  const g = x.createLinearGradient(0, 0, w, hh);
  g.addColorStop(0, "#4f46e5");
  g.addColorStop(1, "#7c3aed");
  x.fillStyle = g;
  x.fillRect(0, 0, w, hh);
  x.fillStyle = "#ffffff";
  x.font = `700 ${38 * u}px ${SANS}`;
  x.textBaseline = "middle";
  x.fillText("Dashboard", 40 * u, hh / 2 + 8 * u);
  let side = 0;
  if (wide) {
    side = 260 * u;
    x.fillStyle = "#ffffff";
    x.fillRect(0, hh, side, h - hh);
    ["Overview", "Reports", "Customers", "Billing", "Settings"].forEach((s, i) => {
      if (i === 0) {
        x.fillStyle = "#eef2ff";
        roundRect(x, 16 * u, hh + 24 * u, side - 32 * u, 52 * u, 12 * u);
        x.fill();
      }
      x.fillStyle = i === 0 ? "#4338ca" : "#64748b";
      x.font = `${i === 0 ? 600 : 500} ${22 * u}px ${SANS}`;
      x.fillText(s, 40 * u, hh + 50 * u + i * 64 * u);
    });
  }
  const pad = 32 * u;
  const cw = w - side - pad * 2;
  const cols = wide ? 3 : 2;
  const cardW = (cw - pad * (cols - 1)) / cols;
  const stats = [
    ["Revenue", "$48.2k", "#10b981"],
    ["Users", "12,940", "#3b82f6"],
    ["Orders", "1,284", "#f59e0b"],
  ].slice(0, cols);
  stats.forEach(([lab, val, col], i) => {
    const l = side + pad + i * (cardW + pad),
      t = hh + pad;
    x.fillStyle = "#ffffff";
    roundRect(x, l, t, cardW, 150 * u, 20 * u);
    x.fill();
    x.fillStyle = "#64748b";
    x.font = `500 ${20 * u}px ${SANS}`;
    x.fillText(lab, l + 24 * u, t + 40 * u);
    x.fillStyle = "#0f172a";
    x.font = `700 ${40 * u}px ${SANS}`;
    x.fillText(val, l + 24 * u, t + 92 * u);
    x.fillStyle = col;
    roundRect(x, l + 24 * u, t + 122 * u, cardW * 0.5, 8 * u, 4 * u);
    x.fill();
  });
  // Chart card.
  const ct = hh + pad * 2 + 150 * u;
  const chH = Math.min(h - ct - pad, wide ? 520 * u : 420 * u);
  x.fillStyle = "#ffffff";
  roundRect(x, side + pad, ct, cw, chH, 20 * u);
  x.fill();
  x.fillStyle = "#0f172a";
  x.font = `600 ${24 * u}px ${SANS}`;
  x.fillText("Weekly activity", side + pad + 24 * u, ct + 40 * u);
  const bars = wide ? 14 : 8;
  const bw = (cw - 48 * u) / bars;
  for (let i = 0; i < bars; i++) {
    const v = 0.35 + 0.55 * Math.abs(Math.sin(i * 1.7 + 0.6));
    const bh = (chH - 110 * u) * v;
    const bg = x.createLinearGradient(0, ct + chH - 30 * u - bh, 0, ct + chH - 30 * u);
    bg.addColorStop(0, "#818cf8");
    bg.addColorStop(1, "#4f46e5");
    x.fillStyle = bg;
    roundRect(x, side + pad + 24 * u + i * bw + bw * 0.18, ct + chH - 30 * u - bh, bw * 0.64, bh, 8 * u);
    x.fill();
  }
  // List rows below if room.
  let y = ct + chH + pad;
  let k = 0;
  while (y + 90 * u < h - pad) {
    x.fillStyle = "#ffffff";
    roundRect(x, side + pad, y, cw, 80 * u, 16 * u);
    x.fill();
    x.fillStyle = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fecaca"][k % 4];
    x.beginPath();
    x.arc(side + pad + 44 * u, y + 40 * u, 22 * u, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#0f172a";
    x.font = `600 ${21 * u}px ${SANS}`;
    x.fillText(["New order #1042", "Payment received", "Weekly report ready", "3 new reviews"][k % 4], side + pad + 84 * u, y + 32 * u);
    x.fillStyle = "#94a3b8";
    x.font = `${18 * u}px ${SANS}`;
    x.fillText(`${k * 7 + 2} min ago`, side + pad + 84 * u, y + 58 * u);
    y += 96 * u;
    k++;
  }
  return c;
}

function artwork(w: number, h: number) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#fb7185");
  g.addColorStop(0.5, "#f59e0b");
  g.addColorStop(1, "#6366f1");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.globalAlpha = 0.85;
  x.fillStyle = "#fef3c7";
  x.beginPath();
  x.arc(w * 0.5, h * 0.42, Math.min(w, h) * 0.24, 0, Math.PI * 2);
  x.fill();
  x.globalAlpha = 1;
  x.fillStyle = "#1e1b4b";
  for (let i = 0; i < 3; i++) {
    x.beginPath();
    x.moveTo(0, h * (0.7 + i * 0.07));
    for (let k = 0; k <= 10; k++) x.lineTo((k / 10) * w, h * (0.66 + i * 0.07) + Math.sin(k * 1.3 + i) * h * 0.03);
    x.lineTo(w, h);
    x.lineTo(0, h);
    x.closePath();
    x.globalAlpha = 0.45 + i * 0.25;
    x.fill();
  }
  x.globalAlpha = 1;
  x.fillStyle = "#ffffff";
  x.textAlign = "center";
  x.font = `800 ${w * 0.11}px ${SANS}`;
  x.fillText("GOLDEN HOUR", w / 2, h * 0.14);
  x.font = `500 ${w * 0.035}px ${SANS}`;
  x.fillText("SUMMER SOUND FESTIVAL  ·  AUGUST 14-16", w / 2, h * 0.2);
  return c;
}

function card(w: number, h: number, back: boolean) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  if (back) {
    x.fillStyle = "#0f766e";
    x.fillRect(0, 0, w, h);
    x.strokeStyle = "#ccfbf1";
    x.lineWidth = h * 0.02;
    x.beginPath();
    x.arc(w / 2, h * 0.42, h * 0.16, 0, Math.PI * 2);
    x.stroke();
    x.fillStyle = "#ccfbf1";
    x.textAlign = "center";
    x.font = `700 ${h * 0.11}px ${SANS}`;
    x.fillText("FERNWOOD", w / 2, h * 0.78);
    return c;
  }
  x.fillStyle = "#fafaf9";
  x.fillRect(0, 0, w, h);
  x.fillStyle = "#0f766e";
  x.fillRect(0, 0, w * 0.04, h);
  x.fillStyle = "#111827";
  x.font = `700 ${h * 0.11}px ${SANS}`;
  x.fillText("Maya Fernández", w * 0.1, h * 0.3);
  x.fillStyle = "#0f766e";
  x.font = `500 ${h * 0.065}px ${SANS}`;
  x.fillText("Landscape Architect", w * 0.1, h * 0.42);
  x.fillStyle = "#4b5563";
  x.font = `${h * 0.058}px ${SANS}`;
  ["+1 555 0123", "maya@fernwood.example", "fernwood.example"].forEach((s, i) => x.fillText(s, w * 0.1, h * (0.66 + i * 0.1)));
  return c;
}

function cover(w: number, h: number) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#0f172a");
  g.addColorStop(1, "#1e3a8a");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < 120; i++) {
    x.fillStyle = `rgba(255,255,255,${0.2 + ((i * 37) % 60) / 100})`;
    x.beginPath();
    x.arc(((i * 97) % 1000) / 1000 * w, ((i * 53) % 700) / 1000 * h, ((i % 3) + 1) * w * 0.0015, 0, Math.PI * 2);
    x.fill();
  }
  x.fillStyle = "#fbbf24";
  x.beginPath();
  x.arc(w * 0.5, h * 0.58, w * 0.22, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#0f172a";
  x.beginPath();
  x.moveTo(0, h * 0.75);
  x.lineTo(w * 0.35, h * 0.6);
  x.lineTo(w * 0.6, h * 0.72);
  x.lineTo(w * 0.85, h * 0.62);
  x.lineTo(w, h * 0.7);
  x.lineTo(w, h);
  x.lineTo(0, h);
  x.fill();
  x.fillStyle = "#ffffff";
  x.textAlign = "center";
  x.font = `800 ${w * 0.12}px Georgia, serif`;
  x.fillText("THE LAST", w / 2, h * 0.2);
  x.fillText("LIGHTHOUSE", w / 2, h * 0.32);
  x.font = `500 ${w * 0.05}px ${SANS}`;
  x.fillText("ELENA MARSH", w / 2, h * 0.92);
  return c;
}

function logo(w: number) {
  const c = newCanvas(w, w);
  const x = ctx2d(c);
  x.strokeStyle = "#f97316";
  x.lineWidth = w * 0.04;
  x.beginPath();
  x.arc(w / 2, w / 2, w * 0.42, 0, Math.PI * 2);
  x.stroke();
  x.fillStyle = "#f97316";
  x.beginPath();
  x.moveTo(w * 0.22, w * 0.62);
  x.lineTo(w * 0.42, w * 0.34);
  x.lineTo(w * 0.55, w * 0.5);
  x.lineTo(w * 0.64, w * 0.4);
  x.lineTo(w * 0.8, w * 0.62);
  x.closePath();
  x.fill();
  x.fillStyle = "#0ea5e9";
  x.textAlign = "center";
  x.font = `800 ${w * 0.11}px ${SANS}`;
  x.fillText("WILD TRAILS", w / 2, w * 0.78);
  return c;
}

function banner(w: number, h: number) {
  const c = newCanvas(w, h);
  const x = ctx2d(c);
  const g = x.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#0ea5e9");
  g.addColorStop(1, "#6366f1");
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.fillStyle = "rgba(255,255,255,0.12)";
  x.beginPath();
  x.arc(w * 0.82, h * 0.5, h * 0.62, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#fde047";
  x.beginPath();
  x.arc(w * 0.82, h * 0.5, h * 0.34, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = "#ffffff";
  x.textBaseline = "middle";
  x.font = `800 ${h * 0.24}px ${SANS}`;
  x.fillText("Fresh coffee.", w * 0.06, h * 0.36);
  x.font = `500 ${h * 0.11}px ${SANS}`;
  x.fillText("Open every day from 7am", w * 0.06, h * 0.64);
  return c;
}

export function makeSample(kind: SampleKind): HTMLCanvasElement {
  switch (kind) {
    case "phone":
      return app(1179, 2556, false);
    case "tablet":
      return app(1640, 2360, false);
    case "desktop":
      return app(2560, 1440, true);
    case "artwork":
      return artwork(1200, 1600);
    case "card":
      return card(1050, 600, false);
    case "cardBack":
      return card(1050, 600, true);
    case "cover":
      return cover(1000, 1500);
    case "logo":
      return logo(1000);
    case "banner":
      return banner(2400, 760);
  }
}

export function sampleFile(kind: SampleKind, name = `sample-${kind}.png`): Promise<File> {
  return new Promise((res, rej) => makeSample(kind).toBlob((b) => (b ? res(new File([b], name, { type: "image/png" })) : rej(new Error("encode"))), "image/png"));
}
