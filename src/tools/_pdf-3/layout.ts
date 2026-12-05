// PDF text layer -> a flow document model (headings, paragraphs, lists, tables, page images)
// that the DOCX writer and the preview both read. Pure functions, no DOM.
import type { PageText, TextItem } from "../_pdf-2/text";

export type Run = { text: string; b: boolean; i: boolean; size: number };
export type Align = "start" | "center" | "end";
export type Block =
  | { k: "h"; level: 1 | 2 | 3; runs: Run[]; rtl: boolean; align: Align }
  | { k: "p"; runs: Run[]; rtl: boolean; align: Align }
  | { k: "li"; ordered: boolean; list: number; runs: Run[]; rtl: boolean }
  | { k: "table"; rows: Run[][][]; header: boolean; rtl: boolean }
  | { k: "img"; page: number; w: number; h: number }
  | { k: "break" };

export type LayoutOpts = {
  headings: boolean;
  lists: boolean;
  tables: boolean;
  styles: boolean;
  sizes: boolean;
  headers: boolean; // remove repeating headers, footers and page numbers
  breaks: boolean;
  scanned: boolean; // pages with no text become images
  mode: "edit" | "image";
};

export const DEFAULT_LAYOUT: LayoutOpts = { headings: true, lists: true, tables: true, styles: true, sizes: false, headers: true, breaks: true, scanned: true, mode: "edit" };

export type Counts = { pages: number; headings: number; paragraphs: number; lists: number; tables: number; images: number; words: number; removed: number };

export type Line = { items: TextItem[]; y: number; x: number; end: number; size: number; text: string; bold: boolean };

const BULLET = /^\s*([•◦▪▫●○■□‣⁃∙·\-–—*✓✔➢➤►▶])\s+/;
// "1." "1)" "1.2." "a)" "(a)" "iv." - but not "A. Khan" (a single capital with a full stop is usually an initial).
const NUMBERED = /^\s*(\d{1,3}(\.\d{1,3})*[.)]|[a-z][.)]|[A-Z]\)|\([a-zA-Z0-9]{1,3}\)|[ivx]{1,4}[.)]|[IVX]{2,4}\.)\s+/;
const PAGE_NO = /^\s*((page|p\.?|seite|página|صفحہ|صفحة|पृष्ठ)\s*)?\d{1,4}(\s*(of|\/|de|von|از|من)\s*\d{1,4})?\s*$/i;
const PRESENTATION = /[\uFB50-\uFDFF\uFE70-\uFEFF]/;
const RTL_CHARS = /[֐-ࣿיִ-﷿ﹰ-﻿]/g;

export const isRtl = (s: string) => {
  const rtl = s.match(RTL_CHARS)?.length ?? 0;
  const ltr = s.match(/[A-Za-zÀ-ɏЀ-ӿऀ-ॿ]/g)?.length ?? 0;
  return rtl > 0 && rtl >= ltr;
};

/** Group text items into visual lines, inserting spaces where pieces have a gap between them. */
export function toLines(items: TextItem[]): Line[] {
  // 1. Runs of consecutive items on one baseline (the order pdf.js gives).
  const groups: TextItem[][] = [];
  let cur: TextItem[] = [];
  const close = () => {
    if (cur.some((i) => i.str.trim())) groups.push(cur);
    cur = [];
  };
  for (const it of items) {
    if (!it.str.length) continue;
    const prev = cur[cur.length - 1];
    if (prev && Math.abs(it.y - prev.y) > Math.max(2, Math.min(prev.size, it.size || prev.size) * 0.5)) close();
    cur.push(it);
    if (it.eol) close();
  }
  close();
  // 2. Merge runs that share a baseline but arrived apart (e.g. amounts drawn after a wrapped
  //    description). Only when they do not overlap horizontally, so stacked text never merges.
  const span = (g: TextItem[]) => {
    const r = g.filter((i) => i.str.trim());
    return [Math.min(...r.map((i) => i.x)), Math.max(...r.map((i) => i.x + i.w)), r[0].y, Math.max(...r.map((i) => i.size))];
  };
  const merged: TextItem[][] = [];
  for (const g of groups) {
    const [x0, x1, y, size] = span(g);
    const hit = merged.find((m) => {
      const [a0, a1, my, ms] = span(m);
      return Math.abs(my - y) < Math.max(1.5, Math.min(ms, size) * 0.25) && (x0 >= a1 - 0.5 || x1 <= a0 + 0.5);
    });
    if (hit) {
      const all = [...hit, ...g].sort((p, q) => p.x - q.x);
      hit.length = 0;
      hit.push(...all);
    } else merged.push([...g]);
  }
  // 3. Finish each line: spaces at visible gaps, right-to-left order, measurements.
  const lines: Line[] = [];
  for (const g of merged) {
    let parts: TextItem[] = [];
    for (const it of g) {
      const last = parts[parts.length - 1];
      if (last && !/\s$/.test(last.str) && !/^\s/.test(it.str) && it.x - (last.x + last.w) > it.size * 0.15) parts.push({ ...it, str: " ", w: 0 });
      parts.push(it);
    }
    let text = parts.map((i) => i.str).join("");
    // Arabic/Urdu set with presentation-form glyphs comes out in visual (left-to-right) order. Put the
    // pieces back in reading order (pdf.js already reorders letters inside each piece) and map glyph forms
    // to normal letters.
    if (PRESENTATION.test(text)) {
      parts = parts.reverse().map((i) => ({ ...i, str: i.str.normalize("NFKC") }));
      text = parts.map((i) => i.str).join("");
    }
    const real = parts.filter((i) => i.str.trim());
    if (!real.length) continue;
    lines.push({
      items: parts,
      y: real[0].y,
      x: Math.min(...real.map((i) => i.x)),
      end: Math.max(...real.map((i) => i.x + i.w)),
      size: Math.max(...real.map((i) => i.size)),
      text,
      bold: real.every((i) => i.bold),
    });
  }
  // Top to bottom; pieces of one baseline keep their order.
  return lines.sort((a, b) => (Math.abs(a.y - b.y) < 2 ? 0 : a.y - b.y));
}

/** Most common body font size, weighted by characters. */
export function bodySize(pages: PageText[]) {
  const w = new Map<number, number>();
  for (const p of pages)
    for (const i of p.items) {
      const k = Math.round(i.size * 2) / 2;
      w.set(k, (w.get(k) ?? 0) + i.str.length);
    }
  return [...w.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
}

/** Most used font name, cleaned up for Word ("ABCDEF+TimesNewRomanPS-BoldMT" -> "Times New Roman"). */
export function mainFont(pages: PageText[]) {
  const w = new Map<string, number>();
  for (const p of pages) for (const i of p.items) if (i.font) w.set(i.font, (w.get(i.font) ?? 0) + i.str.length);
  const raw = [...w.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  return cleanFont(raw);
}

export function cleanFont(raw: string) {
  let f = raw.replace(/^[A-Z]{6}\+/, "").split(/[-,]/)[0];
  f = f.replace(/(PS)?MT$/, "").replace(/PS$/, "").replace(/(Bold|Italic|Oblique|Regular|Medium|Light|Semibold|Black)+$/i, "");
  if (!f || /^(g_|f\d|sans-serif|serif|monospace)/i.test(f)) return "";
  if (/^helvetica|^arial/i.test(f)) return "Arial";
  if (/^times/i.test(f)) return "Times New Roman";
  if (/^courier/i.test(f)) return "Courier New";
  return f.replace(/([a-z])([A-Z])/g, "$1 $2").trim();
}

function runsOf(items: TextItem[], styles: boolean, sizes: boolean): Run[] {
  const out: Run[] = [];
  for (const it of items) {
    if (!it.str) continue;
    const r: Run = { text: it.str, b: styles && it.bold, i: styles && it.italic, size: sizes ? Math.round(it.size * 2) / 2 : 0 };
    const last = out[out.length - 1];
    // Spaces take the style of what is around them so runs do not fragment.
    if (last && (last.b === r.b && last.i === r.i && last.size === r.size || !it.str.trim())) last.text += r.text;
    else out.push(r);
  }
  return out;
}

/** Append `next` to `runs` as a continuation line, joining words hyphenated across lines. */
function joinRuns(runs: Run[], next: Run[]) {
  if (!runs.length) return runs.push(...next.map((r) => ({ ...r })));
  const last = runs[runs.length - 1];
  last.text = last.text.replace(/\s+$/, "");
  const firstText = next[0]?.text.replace(/^\s+/, "") ?? "";
  if (/[\p{L}]-$/u.test(last.text) && /^[\p{Ll}]/u.test(firstText)) last.text = last.text.slice(0, -1);
  else if (!/[　-鿿가-힯]$/.test(last.text)) last.text += " ";
  next.forEach((r, k) => runs.push({ ...r, text: k === 0 ? r.text.replace(/^\s+/, "") : r.text }));
}

export const textOf = (runs: Run[]) => runs.map((r) => r.text).join("");

/** Split a line into cells where the gap between pieces is wide. */
export function cellsOf(l: Line) {
  const real = l.items.filter((i) => i.str.trim());
  const cells: TextItem[][] = [];
  let cur: TextItem[] = [];
  let lastEnd = -Infinity;
  for (const it of real) {
    if (cur.length && it.x - lastEnd > Math.max(l.size * 1.4, 9)) {
      cells.push(cur);
      cur = [];
    }
    cur.push(it);
    lastEnd = it.x + it.w;
  }
  if (cur.length) cells.push(cur);
  return cells;
}

/** Normalised text used to spot running headers/footers ("Page 3 of 9" -> "page # of #"). */
const norm = (s: string) => s.trim().toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ");

/** Lines to drop: page numbers and text repeated in the top or bottom band of most pages. */
export function runningLines(pages: { page: PageText; lines: Line[] }[]) {
  const drop = new Set<Line>();
  const band = (p: PageText, l: Line) => l.y < p.height * 0.13 || l.y > p.height * 0.88;
  // A running header or footer repeats at the same place on the page, not just with the same text.
  const key = (p: PageText, l: Line) => `${norm(l.text)}@${l.y < p.height / 2 ? "t" : "b"}${Math.round((l.y < p.height / 2 ? l.y : p.height - l.y) / 6)}`;
  const seen = new Map<string, number>();
  for (const { page, lines } of pages) {
    const keys = new Set(lines.filter((l) => band(page, l) && l.text.length < 140).map((l) => key(page, l)));
    for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const min = Math.max(2, Math.ceil(pages.length * 0.5));
  for (const { page, lines } of pages)
    for (const l of lines) {
      if (!band(page, l)) continue;
      if (PAGE_NO.test(l.text) || (pages.length >= 2 && (seen.get(key(page, l)) ?? 0) >= min)) drop.add(l);
    }
  return drop;
}

/** Most common left edge of the lines on a page (the text margin). */
function leftMargin(lines: Line[]) {
  const w = new Map<number, number>();
  for (const l of lines) {
    const k = Math.round(l.x / 3) * 3;
    w.set(k, (w.get(k) ?? 0) + l.text.length);
  }
  return [...w.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 72;
}

export type Layout = { blocks: Block[]; counts: Counts; margin: number; font: string; body: number };

/**
 * Build the document model. `pages` are the selected pages in order; `scannedPages` lists page
 * numbers with (almost) no text, which become images when `o.scanned` is on.
 */
export function layout(pages: PageText[], o: LayoutOpts): Layout {
  const body = bodySize(pages);
  const font = mainFont(pages);
  const counts: Counts = { pages: pages.length, headings: 0, paragraphs: 0, lists: 0, tables: 0, images: 0, words: 0, removed: 0 };
  const blocks: Block[] = [];
  let listId = 0;
  const analysed = pages.map((page) => {
    const regions = columnRegions(page);
    return { page, regions, lines: regions.flat() };
  });
  const regionStarts = new Set<number>();
  const drop = o.headers ? runningLines(analysed) : new Set<Line>();
  counts.removed = drop.size;
  const margins: number[] = [];

  analysed.forEach(({ page, regions }, pi) => {
    if (pi > 0 && o.breaks) blocks.push({ k: "break" });
    const scanned = page.text.replace(/\s/g, "").length < 12;
    if (o.mode === "image" || (scanned && o.scanned)) {
      blocks.push({ k: "img", page: page.n, w: page.width, h: page.height });
      counts.images++;
      return;
    }
    for (const region of regions) {
    const lines = region.filter((l) => !drop.has(l));
    if (!lines.length) continue;
    regionStarts.add(blocks.length);
    const margin = leftMargin(lines);
    margins.push(margin);
    const right = Math.max(...lines.map((l) => l.end));
    const width = Math.max(1, right - margin);
    const center = margin + width / 2;

    let para: { runs: Run[]; first: Line; last: Line } | null = null;
    let lastList: { ordered: boolean; x: number; id: number } | null = null;
    let prev: Line | null = null;
    const flush = () => {
      if (!para) return;
      const text = textOf(para.runs).trim();
      if (text) {
        const single = para.first === para.last;
        const mid = (para.first.x + para.first.end) / 2;
        const align: Align = single && para.first.x > margin + 24 && Math.abs(mid - center) < 8 ? "center" : single && para.first.x > margin + width * 0.4 && Math.abs(para.first.end - right) < 6 ? "end" : "start";
        blocks.push({ k: "p", runs: trimRuns(para.runs), rtl: isRtl(text), align });
        counts.paragraphs++;
      }
      para = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const gap = prev ? l.y - prev.y : 0;

      // Tables: two or more consecutive lines that split into the same column positions.
      if (o.tables) {
        const t = tableAt(lines, i, o);
        if (t) {
          flush();
          lastList = null;
          blocks.push(t.block);
          counts.tables++;
          i = t.next - 1;
          prev = lines[i];
          continue;
        }
      }

      const ratio = l.size / body;
      const short = l.text.trim().length < 100;
      let level: 1 | 2 | 3 | 0 = 0;
      if (o.headings && short && !PAGE_NO.test(l.text)) {
        if (ratio >= 1.6) level = 1;
        else if (ratio >= 1.3) level = 2;
        else if (ratio >= 1.12 || (l.bold && ratio >= 0.95 && l.text.trim().length < 80 && !/[.,;:]$/.test(l.text.trim()) && (!prev || gap > l.size * 1.3))) level = 3;
      }
      if (level) {
        flush();
        lastList = null;
        const runs = runsOf(l.items, false, o.sizes);
        const last = blocks[blocks.length - 1];
        // A heading that wraps onto a second line.
        if (last?.k === "h" && last.level === level && prev && gap < l.size * 1.6) joinRuns(last.runs, runs);
        else {
          const mid = (l.x + l.end) / 2;
          blocks.push({ k: "h", level, runs: trimRuns(runs), rtl: isRtl(l.text), align: l.x > margin + 24 && Math.abs(mid - center) < 10 ? "center" : "start" });
          counts.headings++;
        }
        prev = l;
        continue;
      }

      if (o.lists) {
        const bullet = BULLET.exec(l.text);
        const num = bullet ? null : NUMBERED.exec(l.text);
        const full = (x: Line) => x.end > right - Math.max(40, width * 0.15);
        const lastBlock = blocks[blocks.length - 1];
        // Bullets drawn as shapes leave only an indent. A list starts with a short indented line followed by
        // another line at the same indent; it goes on while lines keep that indent.
        const inList = !!lastList && !lastList.ordered && Math.abs(lastList.x - l.x) < 3 && gap < l.size * 2.2;
        const indented = !bullet && !num && l.x > margin + 8 && l.x < margin + 60 && (inList || (!full(l) && sameIndent(lines[i + 1], l)));
        // A wrapped item: the item above filled its line, and this line has no marker of its own.
        if (!bullet && !num && lastBlock?.k === "li" && prev && lastList && full(prev) && gap < l.size * 1.8 && l.x > margin + 4 && !para) {
          joinRuns(lastBlock.runs, runsOf(l.items, o.styles, o.sizes));
          prev = l;
          continue;
        }
        if (bullet || num || indented) {
          flush();
          const ordered = !!num;
          if (!lastList || lastList.ordered !== ordered || gap > l.size * 2.6) lastList = { ordered, x: l.x, id: ++listId };
          const cut = (bullet || num)?.[0].length ?? 0;
          const runs = runsOf(l.items, o.styles, o.sizes);
          blocks.push({ k: "li", ordered, list: lastList.id, runs: trimRuns(cutRuns(runs, cut)), rtl: isRtl(l.text) });
          counts.lists++;
          prev = l;
          continue;
        }
      }

      lastList = null;
      if (para) {
        const p = para as { runs: Run[]; first: Line; last: Line };
        const prevShort = p.last.end < right - Math.max(40, width * 0.15);
        const breakHere = gap > l.size * 1.75 || gap < 0 || Math.abs(l.size - p.first.size) > 1.5 || (prevShort && /[.!?:。！？]$/.test(p.last.text.trim())) || l.x > margin + 12 && Math.abs(l.x - p.last.x) > 6;
        if (breakHere) flush();
      }
      const runs = runsOf(l.items, o.styles, o.sizes);
      if (para) {
        joinRuns((para as { runs: Run[] }).runs, runs);
        (para as { last: Line }).last = l;
      } else para = { runs: [...runs.map((r) => ({ ...r }))], first: l, last: l };
      prev = l;
    }
    flush();
    }
  });

  // A paragraph cut by a column end continues at the top of the next column: join the two halves.
  for (let k = blocks.length - 1; k > 0; k--) {
    const a = blocks[k - 1],
      b = blocks[k];
    if (!regionStarts.has(k) || a.k !== "p" || b.k !== "p") continue;
    const end = textOf(a.runs).trim();
    const start = textOf(b.runs).trim();
    if (/[.!?:;。！？]["'”’)]?$/.test(end) || !/^[\p{Ll}\d(]/u.test(start)) continue;
    joinRuns(a.runs, b.runs);
    blocks.splice(k, 1);
    counts.paragraphs--;
  }

  for (const b of blocks) if ("runs" in b) counts.words += countWords(textOf(b.runs));
  for (const b of blocks) if (b.k === "table") for (const r of b.rows) for (const c of r) counts.words += countWords(textOf(c));
  const margin = margins.length ? margins.sort((a, b) => a - b)[Math.floor(margins.length / 2)] : 72;
  return { blocks, counts, margin, font, body };
}

/**
 * Lines of a page in reading order, split into regions: full-width text above the columns, then
 * each column. One region when the page has a single column.
 */
export function columnRegions(page: PageText): Line[][] {
  const all = toLines(page.items);
  const items = page.items.filter((i) => i.str.trim());
  if (items.length < 30 || all.length < 16) return [all];
  const bin = 2;
  const n = Math.ceil(page.width / bin) + 1;
  const cov = new Array<number>(n).fill(0);
  for (const it of items) for (let b = Math.max(0, Math.floor(it.x / bin)); b <= Math.min(n - 1, Math.floor((it.x + it.w) / bin)); b++) cov[b]++;
  // The gutter is a band far emptier than the columns beside it (full-width lines still cross it).
  const lo = Math.floor(n * 0.3),
    hi = Math.ceil(n * 0.7);
  const band = cov.slice(lo, hi + 1).sort((a, b) => a - b);
  const limit = Math.max(1, band[Math.floor(band.length * 0.75)] * 0.2);
  let best: [number, number] | null = null;
  let start = -1;
  for (let b = lo; b <= hi + 1; b++) {
    if (b <= hi && cov[b] <= limit) {
      if (start < 0) start = b;
    } else if (start >= 0) {
      if (!best || b - start > best[1] - best[0]) best = [start, b];
      start = -1;
    }
  }
  if (!best || (best[1] - best[0]) * bin < 8) return [all];
  const g = ((best[0] + best[1]) / 2) * bin;
  const gutter = (best[1] - best[0]) * bin;
  // Sort every line to the left column, the right column, or full width (it runs across the gutter).
  const L: Line[] = [],
    R: Line[] = [],
    span: Line[] = [];
  for (const l of all) {
    const real = l.items.filter((i) => i.str.trim());
    const lefts = real.filter((i) => i.x + i.w <= g + 1);
    const rights = real.filter((i) => i.x >= g - 1);
    if (lefts.length + rights.length < real.length) span.push(l);
    else if (!rights.length) L.push(l);
    else if (!lefts.length) R.push(l);
    else {
      const gap = Math.min(...rights.map((i) => i.x)) - Math.max(...lefts.map((i) => i.x + i.w));
      if (gap < Math.max(6, gutter * 0.7)) span.push(l);
      else {
        L.push(...toLines(l.items.filter((i) => i.x < g)));
        R.push(...toLines(l.items.filter((i) => i.x >= g)));
      }
    }
  }
  if (L.length < 8 || R.length < 8) return [all];
  // Columns of prose have long lines; a table or a form split down the middle does not.
  const median = (ls: Line[]) => ls.map((l) => l.end - l.x).sort((a, b) => a - b)[Math.floor(ls.length / 2)];
  const lx = Math.min(...L.map((l) => l.x));
  const rEnd = Math.max(...R.map((l) => l.end));
  if (median(L) < (g - lx) * 0.6 || median(R) < (rEnd - g) * 0.6) return [all];
  // ...and are mostly words: a column of amounts or codes beside descriptions is a table, not prose.
  const prose = (ls: Line[]) => ls.filter((l) => (l.text.match(/\p{L}{2,}/gu)?.length ?? 0) >= 4).length >= ls.length * 0.6;
  if (!prose(L) || !prose(R)) return [all];
  const byY = (a: Line, b: Line) => a.y - b.y;
  const colTop = Math.min(...L.map((l) => l.y), ...R.map((l) => l.y));
  return [span.filter((l) => l.y < colTop), L.sort(byY), R.sort(byY), span.filter((l) => l.y >= colTop)].filter((r) => r.length);
}

function sameIndent(next: Line | undefined, l: Line) {
  return !!next && Math.abs(next.x - l.x) < 3 && next.y - l.y < l.size * 2 && next.y > l.y;
}

function cutRuns(runs: Run[], n: number): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (n <= 0) out.push(r);
    else if (r.text.length <= n) n -= r.text.length;
    else {
      out.push({ ...r, text: r.text.slice(n) });
      n = 0;
    }
  }
  return out;
}

function trimRuns(runs: Run[]): Run[] {
  const out = runs.filter((r) => r.text.length);
  if (out.length) {
    out[0] = { ...out[0], text: out[0].text.replace(/^\s+/, "") };
    const l = out.length - 1;
    out[l] = { ...out[l], text: out[l].text.replace(/\s+$/, "") };
  }
  return out.filter((r) => r.text.length);
}

const countWords = (s: string) => s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;

/** A table starting at line i, or null. Column boundaries sit midway between the first row's cells, so a
 * centred header still lines up with left-aligned or right-aligned values below it. */
function tableAt(lines: Line[], i: number, o: LayoutOpts): { block: Block; next: number } | null {
  const first = cellsOf(lines[i]);
  if (first.length < 2 || first.length > 12) return null;
  const span = (c: TextItem[]): [number, number] => [c[0].x, Math.max(...c.map((it) => it.x + it.w))];
  const spans = first.map(span);
  const bounds = spans.slice(1).map((sp, k) => (spans[k][1] + sp[0]) / 2);
  const colOf = (c: TextItem[]) => {
    const [a, b] = span(c);
    const mid = (a + b) / 2;
    // Column by the cell's centre; a boundary deep inside the cell (not just clipping an edge, as when a
    // value is wider than its header) means the line is not tabular.
    const deep = Math.max(3, (b - a) * 0.25);
    return bounds.some((x) => x > a + deep && x < b - deep) ? -1 : bounds.filter((x) => x <= mid).length;
  };
  const ncol = first.length;
  const rows: TextItem[][][] = [first];
  let j = i + 1;
  for (; j < lines.length; j++) {
    const l = lines[j];
    const gap = l.y - lines[j - 1].y;
    if (gap <= 0 || gap > Math.max(l.size, lines[j - 1].size) * 2.8) break;
    const cells = cellsOf(l);
    // A wrapped cell: one piece of text, close under the row above, in a column that row already uses.
    if (cells.length === 1 && gap < l.size * 1.8) {
      const k = colOf(cells[0]);
      const host = k > 0 ? rows[rows.length - 1].find((c) => colOf(c) === k) : undefined;
      if (host) {
        host.push({ ...cells[0][0], str: " ", w: 0 }, ...cells[0]);
        continue;
      }
    }
    if (cells.length < 2) break;
    const hit = cells.map(colOf);
    if (hit.some((k) => k < 0) || new Set(hit).size !== hit.length) break;
    rows.push(cells);
  }
  if (rows.length < 2) return null;
  const grid: Run[][][] = rows.map((cells) => {
    const row: Run[][] = Array.from({ length: ncol }, () => []);
    for (const c of cells) {
      const k = Math.max(0, colOf(c));
      const runs = runsOf(c, o.styles, o.sizes);
      if (row[k].length) joinRuns(row[k], runs);
      else row[k] = trimRuns(runs);
    }
    return row;
  });
  const header = rows[0].every((c) => c.every((it) => it.bold || !it.str.trim()));
  const text = grid.map((r) => r.map(textOf).join(" ")).join(" ");
  return { block: { k: "table", rows: grid, header, rtl: isRtl(text) }, next: j };
}
