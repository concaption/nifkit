// Text-layer helpers on top of pdf.js getTextContent.
import type { PdfjsDoc } from "./core";

type Page = Awaited<ReturnType<PdfjsDoc["getPage"]>>;
export type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL?: boolean; dir?: string };

export async function textItems(page: Page): Promise<TextItem[]> {
  const tc = await page.getTextContent();
  return tc.items.filter((i): i is TextItem & typeof i => "str" in i) as TextItem[];
}

/** Rebuild reading-order lines from positioned items. */
export function itemsToLines(items: TextItem[]): string[] {
  const rows: { y: number; h: number; parts: { x: number; s: string; w: number }[] }[] = [];
  for (const it of items) {
    if (!it.str) continue;
    const x = it.transform[4],
      y = it.transform[5],
      h = Math.abs(it.transform[3]) || it.height || 10;
    let row = rows.find((r) => Math.abs(r.y - y) < Math.min(r.h, h) * 0.5);
    if (!row) rows.push((row = { y, h, parts: [] }));
    row.parts.push({ x, s: it.str, w: it.width });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    let line = "",
      end = -Infinity;
    for (const p of r.parts) {
      const gap = p.x - end;
      if (line && gap > r.h * 0.2 && !line.endsWith(" ") && !p.s.startsWith(" ")) line += gap > r.h * 3 ? "\t" : " ";
      line += p.s;
      end = p.x + p.w;
    }
    return line.replace(/\s+$/, "");
  });
}

/** Join wrapped lines into paragraphs (blank line = paragraph break, hyphenation undone). */
export function linesToParagraphs(lines: string[]) {
  const out: string[] = [];
  let cur = "";
  for (const l of lines) {
    const s = l.trim();
    if (!s) {
      if (cur) out.push(cur);
      cur = "";
      continue;
    }
    if (!cur) cur = s;
    else if (/[A-Za-z]-$/.test(cur)) cur = cur.slice(0, -1) + s;
    else cur += " " + s;
  }
  if (cur) out.push(cur);
  return out;
}

/** Visual rectangle (viewport pixels) for part of a text item: chars [from, to). */
export function itemRect(it: TextItem, vt: number[], from = 0, to = it.str.length) {
  // Combine item transform with viewport transform.
  const m = mul(vt, it.transform);
  const n = Math.max(1, it.str.length);
  const scaleW = Math.hypot(vt[0], vt[1]);
  const w = it.width * scaleW;
  const a = (w * from) / n,
    b = (w * to) / n;
  // Direction of the baseline in viewport space.
  const len = Math.hypot(m[0], m[1]) || 1;
  const ux = m[0] / len,
    uy = m[1] / len;
  const x0 = m[4] + ux * a,
    y0 = m[5] + uy * a;
  const x1 = m[4] + ux * b,
    y1 = m[5] + uy * b;
  // Glyph "up" direction in viewport space is the transformed text-space y axis.
  const vx = m[2],
    vy = m[3];
  const pts = [
    [x0 - vx * 0.22, y0 - vy * 0.22],
    [x1 - vx * 0.22, y1 - vy * 0.22],
    [x0 + vx * 0.95, y0 + vy * 0.95],
    [x1 + vx * 0.95, y1 + vy * 0.95],
  ];
  const xs = pts.map((p) => p[0]),
    ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

function mul(a: number[], b: number[]) {
  return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
}

export type Match = { page: number; rects: { x: number; y: number; w: number; h: number }[]; text: string };

/**
 * Find matches on a page. Returns rects in *unscaled visual points* (viewport scale 1, page rotation applied).
 * `query` is a string (case-insensitive unless `caseSensitive`) or a RegExp.
 */
export async function findOnPage(doc: PdfjsDoc, n: number, query: string | RegExp, caseSensitive = false): Promise<Match[]> {
  const page = await doc.getPage(n);
  const vt = page.getViewport({ scale: 1 }).transform;
  const items = await textItems(page);
  // Search over concatenated text so matches can span items on the same line.
  let full = "";
  const spans: { it: TextItem; start: number }[] = [];
  for (const it of items) {
    spans.push({ it, start: full.length });
    full += it.str + (it.hasEOL ? "\n" : "");
  }
  const re = typeof query === "string" ? new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), caseSensitive ? "g" : "gi") : new RegExp(query.source, query.flags.includes("g") ? query.flags : query.flags + "g");
  const out: Match[] = [];
  if (typeof query === "string" && !query) return out;
  for (let m = re.exec(full); m; m = re.exec(full)) {
    if (!m[0].length) {
      re.lastIndex++;
      continue;
    }
    const s = m.index,
      e = s + m[0].length;
    const rects = [];
    for (const sp of spans) {
      const a = Math.max(s, sp.start),
        b = Math.min(e, sp.start + sp.it.str.length);
      if (a < b) rects.push(itemRect(sp.it, vt, a - sp.start, b - sp.start));
    }
    if (rects.length) out.push({ page: n, rects, text: m[0] });
  }
  page.cleanup();
  return out;
}
