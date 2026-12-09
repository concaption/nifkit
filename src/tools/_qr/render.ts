// Styled QR code renderer: the `qrcode` package supplies the module matrix; this draws it as SVG with a choice of
// dot shape, corner ("eye") shape, optional centre logo and an optional "Scan me" frame. PNG comes from drawing
// that SVG onto a canvas, so both downloads match exactly.
import QRCode from "qrcode";

export type Dots = "square" | "rounded" | "dots";
export type Eyes = "square" | "rounded" | "circle";
export type QrStyle = { ecc: "L" | "M" | "Q" | "H"; margin: number; fg: string; bg: string | null; dots: Dots; eyes: Eyes; logo?: string; caption?: string };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** SVG markup for `text`, sized in modules (viewBox), or throws when the text does not fit a QR code. */
export function qrSvg(text: string, s: QrStyle): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: s.logo ? "H" : s.ecc });
  const n = qr.modules.size;
  const dark = (r: number, c: number) => !!qr.modules.data[r * n + c];
  const m = s.margin;
  const W = n + m * 2;
  const framed = !!s.caption;
  const band = framed ? Math.max(5, Math.round(W * 0.2)) : 0;
  const pad = framed ? 1.5 : 0;
  const VW = W + pad * 2;
  const VH = W + pad * 2 + band;
  const inEye = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // Modules hidden under the logo are left out, so the logo sits on a clean patch.
  const box = W * 0.22;
  const lo = (n - box) / 2 - 0.6;
  const hi = (n + box) / 2 + 0.6;
  const underLogo = (r: number, c: number) => !!s.logo && r + 1 > lo && r < hi && c + 1 > lo && c < hi;

  const ox = pad + m;
  const oy = pad + m;
  let body = "";
  if (s.dots === "square") {
    let d = "";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (!dark(r, c) || inEye(r, c) || underLogo(r, c)) continue;
        let run = 1;
        while (c + run < n && dark(r, c + run) && !inEye(r, c + run) && !underLogo(r, c + run)) run++;
        d += `M${ox + c} ${oy + r}h${run}v1h-${run}z`;
        c += run - 1;
      }
    body = `<path d="${d}" fill="${s.fg}" shape-rendering="crispEdges"/>`;
  } else {
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (!dark(r, c) || inEye(r, c) || underLogo(r, c)) continue;
        body += s.dots === "dots" ? `<circle cx="${ox + c + 0.5}" cy="${oy + r + 0.5}" r="0.45"/>` : `<rect x="${ox + c + 0.04}" y="${oy + r + 0.04}" width="0.92" height="0.92" rx="0.32"/>`;
      }
    body = `<g fill="${s.fg}">${body}</g>`;
  }

  const [outerR, innerR] = s.eyes === "circle" ? [3, 1.5] : s.eyes === "rounded" ? [1.8, 0.8] : [0, 0];
  let eyes = "";
  for (const [r, c] of [
    [0, 0],
    [0, n - 7],
    [n - 7, 0],
  ]) {
    const x = ox + c;
    const y = oy + r;
    eyes += `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="${outerR}" fill="none" stroke="${s.fg}" stroke-width="1"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="${innerR}" fill="${s.fg}"/>`;
  }

  let logo = "";
  if (s.logo) {
    const lp = box * 0.12;
    const lx = pad + (W - box) / 2;
    logo = `<rect x="${lx - lp}" y="${lx - lp}" width="${box + lp * 2}" height="${box + lp * 2}" rx="${lp}" fill="${s.bg ?? "#ffffff"}"/><image href="${s.logo}" x="${lx}" y="${lx}" width="${box}" height="${box}" preserveAspectRatio="xMidYMid meet"/>`;
  }

  let frame = "";
  let bgRect = s.bg ? `<rect width="${VW}" height="${VH}" fill="${s.bg}"/>` : "";
  if (framed) {
    const r = 2.2;
    const ink = s.bg ?? "#ffffff";
    bgRect = `<rect x="0.3" y="0.3" width="${VW - 0.6}" height="${VH - 0.6}" rx="${r}" fill="${s.bg ?? "#ffffff"}" stroke="${s.fg}" stroke-width="0.6"/>`;
    frame = `<path d="M0.3 ${W + pad * 2}H${VW - 0.3}V${VH - 0.3 - r}a${r} ${r} 0 0 1 -${r} ${r}H${0.3 + r}a${r} ${r} 0 0 1 -${r} -${r}z" fill="${s.fg}"/><text x="${VW / 2}" y="${W + pad * 2 + band / 2}" fill="${ink}" font-family="Inter, Arial, Helvetica, sans-serif" font-weight="700" font-size="${band * 0.42}" text-anchor="middle" dominant-baseline="central">${esc(s.caption!)}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}" width="${VW * 10}" height="${VH * 10}">${bgRect}${body}${eyes}${logo}${frame}</svg>`;
}

/** Draw the SVG at `width` pixels wide onto a canvas. */
export async function qrCanvas(svg: string, width: number): Promise<HTMLCanvasElement> {
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg)!;
  const h = Math.round((width * +vb[2]) / +vb[1]);
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = rej;
      img.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = width;
    cv.height = h;
    const x = cv.getContext("2d")!;
    x.imageSmoothingEnabled = false;
    x.drawImage(img, 0, 0, width, h);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}
