// Draws business card sides onto a canvas. Layout is in PDF points and scaled, so the preview, the 300 DPI PNG and
// the print PDF all come from the same code.
import { BLEED, SAFE, SIZES, shortUrl, type CardData, type SizeId } from "./card";

export type Template = "classic" | "modern" | "bold" | "minimal";
export type BackMode = "logo" | "qr" | "blank";
export type Style = { template: Template; accent: string; ink: string; font: "sans" | "serif" | "rounded"; size: SizeId };
export type Qr = { size: number; data: Uint8Array | boolean[] };

const FAMILY = {
  sans: "'Helvetica Neue', Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  rounded: "'Trebuchet MS', 'Segoe UI', sans-serif",
};

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

/** Relative luminance of a hex colour, 0..1. */
export function luminance(hex: string) {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
/** Text colour that reads on a background. */
export const onColor = (bg: string) => (luminance(bg) > 0.4 ? "#111418" : "#ffffff");

type Ctx = CanvasRenderingContext2D;

type Painter = {
  ctx: Ctx;
  W: number; // trim width in pt
  H: number;
  rtl: boolean;
  text(s: string, x: number, y: number, size: number, opts?: { weight?: number; color?: string; align?: "start" | "center" | "end"; maxW?: number; family?: string; spacing?: number }): number;
  rect(x: number, y: number, w: number, h: number, color: string): void;
};

function painter(ctx: Ctx, size: SizeId, s: Style, rtl: boolean): Painter {
  const { w: W, h: H } = SIZES[size];
  return {
    ctx,
    W,
    H,
    rtl,
    text(str, x, y, px, o = {}) {
      if (!str) return 0;
      let fs = px;
      const fam = o.family ?? FAMILY[s.font];
      const set = () => (ctx.font = `${o.weight ?? 400} ${fs}px ${fam}`);
      set();
      if (o.maxW) while (fs > 4 && ctx.measureText(str).width > o.maxW) (fs -= 0.25), set();
      ctx.fillStyle = o.color ?? s.ink;
      ctx.textBaseline = "alphabetic";
      const align = o.align ?? "start";
      ctx.direction = RTL.test(str) ? "rtl" : "ltr";
      const flip = rtl && align !== "center";
      const ax = rtl ? W - x : x;
      ctx.textAlign = align === "center" ? "center" : (align === "start") !== flip ? "left" : "right";
      if ("letterSpacing" in ctx && o.spacing) (ctx as Ctx & { letterSpacing: string }).letterSpacing = `${o.spacing}px`;
      ctx.fillText(str, ax, y);
      if ("letterSpacing" in ctx) (ctx as Ctx & { letterSpacing: string }).letterSpacing = "0px";
      return ctx.measureText(str).width;
    },
    rect(x, y, w, h, color) {
      ctx.fillStyle = color;
      ctx.fillRect(rtl ? W - x - w : x, y, w, h);
    },
  };
}

function contacts(d: CardData) {
  return [d.phone, d.email, d.website && shortUrl(d.website), d.address.replace(/\s*\n\s*/g, ", ")].map((x) => x.trim()).filter(Boolean);
}

function drawLogo(ctx: Ctx, img: CanvasImageSource & { width: number; height: number }, cx: number, cy: number, maxW: number, maxH: number) {
  const k = Math.min(maxW / img.width, maxH / img.height);
  const w = img.width * k;
  const h = img.height * k;
  ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
  return { w, h };
}

type Logo = (CanvasImageSource & { width: number; height: number }) | null;

/**
 * Paint one side. `scale` is device pixels per point; `bleed` adds BLEED points of background on every side
 * (content is laid out against the trim box either way).
 */
export function drawSide(canvas: HTMLCanvasElement, side: "front" | "back", d: CardData, s: Style, back: BackMode, logo: Logo, qr: Qr | null, scale: number, bleed: boolean) {
  const { w: W, h: H } = SIZES[s.size];
  const b = bleed ? BLEED : 0;
  canvas.width = Math.round((W + 2 * b) * scale);
  canvas.height = Math.round((H + 2 * b) * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, b * scale, b * scale);
  const rtl = RTL.test(d.name + d.company + d.title);
  const p = painter(ctx, s.size, s, rtl);
  const bgFill = (c: string) => {
    ctx.fillStyle = c;
    ctx.fillRect(-b, -b, W + 2 * b, H + 2 * b);
  };
  const accentInk = onColor(s.accent);
  const muted = s.ink + "b3";

  if (side === "back") {
    if (back === "qr" && qr) {
      bgFill("#ffffff");
      const box = H - 2 * SAFE - 12;
      const q = qr.size + 4; // quiet zone of 2 modules each side
      const m = box / q;
      const x0 = (W - box) / 2;
      const y0 = SAFE;
      ctx.fillStyle = "#111418";
      for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.data[r * qr.size + c]) ctx.fillRect(x0 + (c + 2) * m, y0 + (r + 2) * m, m + 0.02, m + 0.02);
      p.text(d.company || d.name, W / 2, H - SAFE - 1, 7, { align: "center", color: "#111418", weight: 600, maxW: W - 2 * SAFE });
    } else if (back === "logo") {
      bgFill(s.accent);
      const hasLine = !!d.tagline.trim();
      if (logo) drawLogo(ctx, logo, W / 2, H / 2 - (hasLine ? 8 : 0), W * 0.5, H * 0.42);
      else p.text(d.company || d.name, W / 2, H / 2 + 5 - (hasLine ? 6 : 0), 16, { align: "center", color: accentInk, weight: 700, maxW: W - 2 * SAFE });
      if (hasLine) p.text(d.tagline, W / 2, H / 2 + (logo ? H * 0.21 + 6 : 14), 7.5, { align: "center", color: accentInk, maxW: W - 2 * SAFE, spacing: 0.4 });
    } else bgFill("#ffffff");
    return;
  }

  const lines = contacts(d);
  const S = SAFE + 2;
  switch (s.template) {
    case "classic": {
      bgFill("#ffffff");
      p.rect(-b, -b, 5 + b, H + 2 * b, s.accent);
      if (logo) drawLogo(ctx, logo, rtl ? S + 22 : W - S - 22, S + 12, 44, 24);
      else p.text(d.company, W - S, S + 8, 8, { align: "end", weight: 700, color: s.accent, maxW: W * 0.4 });
      p.text(d.name, S + 4, H * 0.42, 15, { weight: 700, maxW: W - 2 * S - 4 });
      p.text(d.title, S + 4, H * 0.42 + 12, 8, { color: muted, maxW: W - 2 * S - 4 });
      lines.slice(0, 4).forEach((l, i) => p.text(l, S + 4, H - S - (Math.min(4, lines.length) - 1 - i) * 9.5, 7, { maxW: W - 2 * S - 4 }));
      break;
    }
    case "modern": {
      bgFill("#ffffff");
      const band = W * 0.34;
      p.rect(-b, -b, band + b, H + 2 * b, s.accent);
      if (logo) drawLogo(ctx, logo, rtl ? W - band / 2 : band / 2, H / 2 - (d.company ? 6 : 0), band * 0.66, H * 0.4);
      if (d.company) p.text(d.company, band / 2, logo ? H / 2 + H * 0.2 + 4 : H / 2 + 3, logo ? 7 : 10, { align: "center", color: accentInk, weight: 700, maxW: band - 14 });
      const x = band + 12;
      const mw = W - x - S;
      p.text(d.name, x, S + 18, 13, { weight: 700, maxW: mw });
      p.text(d.title, x, S + 29, 7.5, { color: s.accent, weight: 600, maxW: mw });
      lines.slice(0, 4).forEach((l, i) => p.text(l, x, H - S - (Math.min(4, lines.length) - 1 - i) * 9.5, 6.8, { maxW: mw }));
      break;
    }
    case "bold": {
      bgFill(s.accent);
      const ink = accentInk;
      const soft = ink + "cc";
      p.text(d.name, W / 2, H * 0.4, 17, { align: "center", weight: 800, color: ink, maxW: W - 2 * S });
      p.text(d.title + (d.title && d.company ? "  |  " : "") + d.company, W / 2, H * 0.4 + 13, 7.5, { align: "center", color: soft, maxW: W - 2 * S, spacing: 0.3 });
      const row = lines.slice(0, 2).join("   ");
      const row2 = lines.slice(2, 4).join("   ");
      p.text(row, W / 2, H - S - (row2 ? 10 : 0), 6.8, { align: "center", color: ink, maxW: W - 2 * S });
      if (row2) p.text(row2, W / 2, H - S, 6.8, { align: "center", color: ink, maxW: W - 2 * S });
      break;
    }
    case "minimal": {
      bgFill("#ffffff");
      if (logo) drawLogo(ctx, logo, W / 2, S + 12, 60, 22);
      const top = logo ? H * 0.5 : H * 0.42;
      p.text(d.name, W / 2, top, 13, { align: "center", weight: 600, maxW: W - 2 * S, spacing: 0.6 });
      p.rect(W / 2 - 12, top + 6, 24, 1.2, s.accent);
      p.text(d.title, W / 2, top + 17, 7, { align: "center", color: muted, maxW: W - 2 * S });
      p.text(lines.slice(0, 3).join("  ·  "), W / 2, H - S, 6.3, { align: "center", color: muted, maxW: W - 2 * S });
      break;
    }
  }
}

/** Draw the trim line and the safe area on top of a preview (not on exports). */
export function drawGuides(canvas: HTMLCanvasElement, size: SizeId, scale: number, bleed: boolean) {
  const { w: W, h: H } = SIZES[size];
  const b = bleed ? BLEED : 0;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(scale, 0, 0, scale, b * scale, b * scale);
  ctx.lineWidth = 0.6;
  ctx.setLineDash([3, 2]);
  ctx.strokeStyle = "#e11d48";
  ctx.strokeRect(0, 0, W, H);
  ctx.strokeStyle = "#0ea5e9";
  ctx.strokeRect(SAFE, SAFE, W - 2 * SAFE, H - 2 * SAFE);
  ctx.setLineDash([]);
}
