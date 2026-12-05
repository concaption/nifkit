// Business card geometry, vCard text and print layout. Pure functions (no DOM), all lengths in PDF points (1/72 in).

export const MM = 72 / 25.4;

export type SizeId = "us" | "eu" | "jp";
export const SIZES: Record<SizeId, { w: number; h: number; label: string }> = {
  us: { w: 3.5 * 72, h: 2 * 72, label: "3.5 x 2 in" },
  eu: { w: 85 * MM, h: 55 * MM, label: "85 x 55 mm" },
  jp: { w: 91 * MM, h: 55 * MM, label: "91 x 55 mm" },
};
export const PAPER = { a4: { w: 595.28, h: 841.89 }, letter: { w: 612, h: 792 } } as const;
export type PaperId = keyof typeof PAPER;

export const BLEED = 3 * MM; // 3 mm on every side
export const SAFE = 4 * MM; // keep text this far inside the trim line

export type CardData = {
  name: string;
  title: string;
  company: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  tagline: string;
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\;");

/** vCard 3.0 (the version phones read most reliably). Empty fields are left out. */
export function vcard(d: CardData): string {
  const parts = d.name.trim().split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  const first = parts.length > 1 ? parts.slice(0, -1).join(" ") : (parts[0] ?? "");
  const out = ["BEGIN:VCARD", "VERSION:3.0", `N:${esc(last)};${esc(first)};;;`, `FN:${esc(d.name.trim())}`];
  if (d.company.trim()) out.push(`ORG:${esc(d.company.trim())}`);
  if (d.title.trim()) out.push(`TITLE:${esc(d.title.trim())}`);
  if (d.phone.trim()) out.push(`TEL;TYPE=WORK,VOICE:${d.phone.trim()}`);
  if (d.email.trim()) out.push(`EMAIL;TYPE=INTERNET:${d.email.trim()}`);
  if (d.website.trim()) out.push(`URL:${normUrl(d.website.trim())}`);
  if (d.address.trim()) out.push(`ADR;TYPE=WORK:;;${esc(d.address.trim().replace(/\s*\n\s*/g, ", "))};;;;`);
  out.push("END:VCARD");
  return out.join("\r\n");
}

export function normUrl(s: string) {
  return /^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`;
}

/** Website as printed on the card: no scheme, no trailing slash. */
export function shortUrl(s: string) {
  return s.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

export type Slot = { x: number; y: number; col: number; row: number };

/**
 * Cards on a sheet, butted edge to edge and centred. For the back side the columns are mirrored, so a duplex
 * print flipped on the long edge lines each back up with its front.
 */
export function sheetLayout(size: SizeId, paper: PaperId, back = false) {
  const c = SIZES[size];
  const p = PAPER[paper];
  const margin = 10 * MM; // room for crop marks and printer margins
  const cols = Math.max(1, Math.floor((p.w - 2 * margin) / c.w));
  const rows = Math.max(1, Math.floor((p.h - 2 * margin) / c.h));
  const x0 = (p.w - cols * c.w) / 2;
  const y0 = (p.h - rows * c.h) / 2;
  const slots: Slot[] = [];
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const cc = back ? cols - 1 - col : col;
      slots.push({ x: x0 + cc * c.w, y: y0 + row * c.h, col, row });
    }
  return { cols, rows, x0, y0, w: c.w, h: c.h, page: p, slots };
}

/** Crop mark segments [x1, y1, x2, y2] for a grid of trim boxes, drawn outside the grid only. */
export function cropMarks(x0: number, y0: number, cols: number, rows: number, w: number, h: number, gap = 2 * MM, len = 5 * MM) {
  const out: [number, number, number, number][] = [];
  const xs = Array.from({ length: cols + 1 }, (_, i) => x0 + i * w);
  const ys = Array.from({ length: rows + 1 }, (_, i) => y0 + i * h);
  const right = x0 + cols * w;
  const bottom = y0 + rows * h;
  for (const x of xs) {
    out.push([x, y0 - gap, x, y0 - gap - len]);
    out.push([x, bottom + gap, x, bottom + gap + len]);
  }
  for (const y of ys) {
    out.push([x0 - gap, y, x0 - gap - len, y]);
    out.push([right + gap, y, right + gap + len, y]);
  }
  return out;
}

/** Pixel size of a card at a DPI, optionally with bleed on every side. */
export function pixels(size: SizeId, dpi: number, bleed: boolean) {
  const c = SIZES[size];
  const b = bleed ? BLEED : 0;
  return { w: Math.round(((c.w + 2 * b) / 72) * dpi), h: Math.round(((c.h + 2 * b) / 72) * dpi), bleed: Math.round((b / 72) * dpi) };
}
