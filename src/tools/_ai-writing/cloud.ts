// Word cloud layout: words sized by frequency, placed along an Archimedean spiral without overlaps.
export type Placed = { text: string; size: number; x: number; y: number; w: number; h: number; rotate: boolean; color: string };

export const CLOUD_COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626", "#4f46e5", "#65a30d", "#c026d3"];
export const CLOUD_FONT = "600 {s}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export function layoutCloud(items: { term: string; count: number }[], width: number, height: number, opts: { rotate?: boolean; minSize?: number; maxSize?: number } = {}): Placed[] {
  const { rotate = true, minSize = 13, maxSize = 72 } = opts;
  if (!items.length || typeof document === "undefined") return [];
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [];
  const max = items[0].count;
  const min = items[items.length - 1].count;
  const placed: Placed[] = [];
  const pad = 2;
  const hit = (x: number, y: number, w: number, h: number) =>
    x < 0 || y < 0 || x + w > width || y + h > height || placed.some((p) => x < p.x + p.w + pad && x + w + pad > p.x && y < p.y + p.h + pad && y + h + pad > p.y);
  items.forEach((it, i) => {
    const k = max === min ? 1 : (Math.sqrt(it.count) - Math.sqrt(min)) / (Math.sqrt(max) - Math.sqrt(min));
    let size = Math.round(minSize + k * (maxSize - minSize));
    for (let attempt = 0; attempt < 3; attempt++) {
      ctx.font = CLOUD_FONT.replace("{s}", String(size));
      const tw = Math.ceil(ctx.measureText(it.term).width);
      const th = Math.ceil(size * 1.05);
      const rot = rotate && i > 0 && i % 3 === 2;
      const w = rot ? th : tw;
      const h = rot ? tw : th;
      // Spiral out from the centre.
      for (let s = 0; s < 3000; s++) {
        const a = s * 0.18;
        const r = 2.2 * a;
        const cx = width / 2 + r * Math.cos(a) * (width / height) - w / 2;
        const cy = height / 2 + r * Math.sin(a) - h / 2;
        if (!hit(cx, cy, w, h)) {
          placed.push({ text: it.term, size, x: cx, y: cy, w, h, rotate: rot, color: CLOUD_COLORS[i % CLOUD_COLORS.length] });
          return;
        }
      }
      size = Math.max(minSize, Math.round(size * 0.75));
    }
  });
  return placed;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function cloudSvg(p: Placed[], width: number, height: number, background?: string) {
  const body = p
    .map((w) => {
      const cx = w.x + w.w / 2;
      const cy = w.y + w.h / 2;
      const tr = w.rotate ? ` transform="rotate(-90 ${cx.toFixed(1)} ${cy.toFixed(1)})"` : "";
      return `<text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" font-size="${w.size}" fill="${w.color}" text-anchor="middle" dominant-baseline="central"${tr}>${esc(w.text)}</text>`;
    })
    .join("\n  ");
  const bg = background ? `<rect width="100%" height="100%" fill="${background}"/>\n  ` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-weight="600">\n  ${bg}${body}\n</svg>\n`;
}

export async function cloudPng(p: Placed[], width: number, height: number, scale = 2): Promise<Blob | null> {
  const c = document.createElement("canvas");
  c.width = width * scale;
  c.height = height * scale;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const w of p) {
    ctx.save();
    ctx.font = CLOUD_FONT.replace("{s}", String(w.size));
    ctx.fillStyle = w.color;
    ctx.translate(w.x + w.w / 2, w.y + w.h / 2);
    if (w.rotate) ctx.rotate(-Math.PI / 2);
    ctx.fillText(w.text, 0, 0);
    ctx.restore();
  }
  return new Promise((res) => c.toBlob(res, "image/png"));
}
