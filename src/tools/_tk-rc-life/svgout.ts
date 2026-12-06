// SVG outputs shared by brand-logos and icon-search: recolour, React component, data URI, PNG.

/** Set the fill (or currentColor) of a one-colour icon SVG and give it explicit size attributes. */
export function colourSvg(svg: string, colour: string, size?: number): string {
  let s = svg.replace(/<title>[\s\S]*?<\/title>/, (m) => m); // keep the title for accessibility
  s = s.replace(/<svg\b([^>]*)>/, (_, attrs: string) => {
    let a = attrs.replace(/\s(width|height)="[^"]*"/g, "");
    if (/\sfill="/.test(a)) a = a.replace(/\sfill="[^"]*"/, ` fill="${colour}"`);
    else a += ` fill="${colour}"`;
    if (size) a += ` width="${size}" height="${size}"`;
    return `<svg${a}>`;
  });
  return s.replace(/currentColor/g, colour);
}

/** PascalCase component name from a brand or icon name ("Next.js" -> "NextJsIcon"). */
export function componentName(name: string): string {
  const base = name
    .normalize("NFKD")
    .replace(/[^\w\s.+-]/g, "")
    .replace(/\+/g, " Plus ")
    .replace(/\./g, " ")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join("");
  const safe = /^[A-Za-z]/.test(base) ? base : `I${base}`;
  return `${safe || "Logo"}Icon`;
}

const camelAttr = (a: string) => (a === "class" ? "className" : a.replace(/[-:]([a-z])/g, (_, c: string) => c.toUpperCase()));

/** A React (TSX) component that renders the SVG and passes props through. */
export function toReact(svg: string, name: string): string {
  const comp = componentName(name);
  const m = svg.match(/<svg\b([^>]*)>([\s\S]*)<\/svg>/);
  if (!m) return "";
  const attrs = m[1].replace(/\s([a-zA-Z:-]+)=/g, (_, a: string) => ` ${camelAttr(a)}=`).trim();
  const inner = m[2]
    .replace(/\s([a-zA-Z:-]+)=/g, (_, a: string) => ` ${camelAttr(a)}=`)
    .replace(/style="([^"]*)"/g, (_, css: string) => `style={{${css.split(";").filter(Boolean).map((d) => { const [k, ...v] = d.split(":"); return `${k.trim().replace(/-([a-z])/g, (_x, c: string) => c.toUpperCase())}: "${v.join(":").trim()}"`; }).join(", ")}}}`)
    .trim();
  return `import type { SVGProps } from "react";\n\nexport function ${comp}(props: SVGProps<SVGSVGElement>) {\n  return (\n    <svg ${attrs} {...props}>\n      ${inner}\n    </svg>\n  );\n}\n`;
}

/** Compact, URL-safe `data:image/svg+xml` URI (for CSS backgrounds and <img src>). */
export function dataUri(svg: string): string {
  const min = svg.replace(/\s+/g, " ").replace(/> </g, "><").trim();
  return `data:image/svg+xml,${encodeURIComponent(min).replace(/%20/g, " ").replace(/%3D/g, "=").replace(/%3A/g, ":").replace(/%2F/g, "/").replace(/%22/g, "'")}`;
}

/** PNG of an SVG at `size` px (square), optional padding (fraction of the side) and background. */
export async function svgPng(svg: string, size: number, padding = 0, bg: string | null = null): Promise<Blob> {
  const s = svg.replace(/\s(width|height)="[^"]*"/g, "").replace(/<svg\b/, `<svg width="${size}" height="${size}"`);
  const url = URL.createObjectURL(new Blob([s], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("svg"));
      img.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const ctx = cv.getContext("2d")!;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, size, size);
    }
    const p = Math.round(size * padding);
    ctx.drawImage(img, p, p, size - p * 2, size - p * 2);
    return await new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Relative luminance (0-1) of a #rrggbb colour, to pick a readable preview background. */
export function luminance(hex: string): number {
  const h = hex.replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(h)) return 0.5;
  const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
