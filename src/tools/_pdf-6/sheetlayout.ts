// Lay a spreadsheet grid out on PDF pages: column widths from content, font scaled down to fit the page
// width, long text wrapped, numbers right aligned, the header row repeated on every page, and columns that
// still do not fit split into groups printed one after another. Pure (text measuring is passed in).

export type Measure = (text: string, size: number, bold: boolean) => number;
export type LayoutOpts = {
  pageW: number;
  pageH: number;
  margin: number;
  /** Largest and smallest font size to try. */
  maxFont?: number;
  minFont?: number;
  /** First row is a header (bold, repeated on each page). */
  header?: boolean;
  /** Space reserved at the top (title) and bottom (footer). */
  top?: number;
  bottom?: number;
};
export type CellBox = { x: number; y: number; w: number; h: number; lines: string[]; align: "start" | "end"; header: boolean; row: number; col: number };
export type PageOut = { cells: CellBox[]; group: number; groups: number; rows: [number, number] };
export type Layout = { pages: PageOut[]; font: number; numeric: boolean[]; colW: number[] };

const NUM = /^[-+(]?[$€£¥₹]?\s?[\d.,\s]+%?\)?$|^[-+]?\d+(\.\d+)?[eE][-+]?\d+$/;
export const isNumeric = (s: string) => s.trim() !== "" && /\d/.test(s) && NUM.test(s.trim());

/** Columns where most non-empty body cells look like numbers. */
export function numericColumns(rows: string[][], header: boolean) {
  const w = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: w }, (_, c) => {
    let n = 0,
      num = 0;
    for (let r = header ? 1 : 0; r < rows.length; r++) {
      const v = (rows[r][c] ?? "").trim();
      if (!v) continue;
      n++;
      if (isNumeric(v)) num++;
    }
    return n > 0 && num / n >= 0.7;
  });
}

/** Greedy word wrap; words longer than the width are broken by characters. */
export function wrapText(text: string, width: number, size: number, bold: boolean, measure: Measure): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/ +/)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, size, bold) <= width) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      line = "";
      if (measure(word, size, bold) <= width) {
        line = word;
        continue;
      }
      let chunk = "";
      for (const ch of word) {
        if (chunk && measure(chunk + ch, size, bold) > width) {
          out.push(chunk);
          chunk = "";
        }
        chunk += ch;
      }
      line = chunk;
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

const PAD = 0.45; // cell padding, in font sizes
const LINE = 1.25; // line height, in font sizes

export function layoutSheet(rows: string[][], measure: Measure, o: LayoutOpts): Layout {
  const maxF = o.maxFont ?? 10,
    minF = o.minFont ?? 6;
  const header = o.header ?? true;
  const usableW = o.pageW - 2 * o.margin;
  const top = o.margin + (o.top ?? 0),
    bottom = o.pageH - o.margin - (o.bottom ?? 0);
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const numeric = numericColumns(rows, header);
  // Natural width per column at 1pt (longest cell, capped so one long text column cannot take everything).
  const natural = (size: number) =>
    Array.from({ length: cols }, (_, c) => {
      let w = 0;
      rows.forEach((r, i) => {
        const v = r[c] ?? "";
        const longest = v.split(/\r?\n/).reduce((m, part) => Math.max(m, measure(part, size, header && i === 0)), 0);
        w = Math.max(w, longest);
      });
      return Math.min(w, size * 40) + 2 * PAD * size + 0.5; // +0.5 so rounding never wraps a cell that fits
    });
  // Largest font (in half points) where all columns fit; at minFont, columns may still overflow.
  let font = maxF;
  let widths = natural(font);
  while (font > minF && widths.reduce((s, x) => s + x, 0) > usableW) {
    font = Math.max(minF, font - 0.5);
    widths = natural(font);
  }
  const minCol = font * 3;
  widths = widths.map((w) => Math.max(minCol, w));
  // Group columns into page-width groups.
  const groups: number[][] = [];
  let cur: number[] = [],
    sum = 0;
  widths.forEach((w, c) => {
    const ww = Math.min(w, usableW);
    if (cur.length && sum + ww > usableW) {
      groups.push(cur);
      cur = [];
      sum = 0;
    }
    cur.push(c);
    sum += ww;
  });
  if (cur.length) groups.push(cur);
  // Within a group, if columns are narrower than the page, keep natural widths; if a single column is
  // wider than the page, clamp it (its text wraps).
  const colW = widths.map((w) => Math.min(w, usableW));

  const pages: PageOut[] = [];
  const lineH = font * LINE;
  const pad = font * PAD;
  for (let g = 0; g < groups.length; g++) {
    const gc = groups[g];
    const xs: number[] = [];
    let x = o.margin;
    for (const c of gc) {
      xs.push(x);
      x += colW[c];
    }
    const rowBox = (r: number, y: number) => {
      const isHead = header && r === 0;
      const cells = gc.map((c, k) => ({
        x: xs[k],
        y,
        w: colW[c],
        h: 0,
        lines: wrapText(rows[r][c] ?? "", colW[c] - 2 * pad, font, isHead, measure),
        align: numeric[c] && !isHead ? ("end" as const) : ("start" as const),
        header: isHead,
        row: r,
        col: c,
      }));
      const h = Math.max(...cells.map((cl) => cl.lines.length)) * lineH + 2 * pad - (lineH - font);
      cells.forEach((cl) => (cl.h = h));
      return { cells, h };
    };
    const head = header && rows.length ? rowBox(0, top) : null;
    let page: PageOut | null = null;
    let y = top;
    const start = () => {
      page = { cells: [], group: g, groups: groups.length, rows: [Infinity, -1] };
      pages.push(page);
      y = top;
      if (head) {
        page.cells.push(...head.cells.map((cl) => ({ ...cl, y })));
        y += head.h;
      }
    };
    start();
    for (let r = header ? 1 : 0; r < rows.length; r++) {
      let box = rowBox(r, y);
      // A row taller than a whole page is cut to fit (rare: huge text cells).
      const room = bottom - top - (head?.h ?? 0);
      if (box.h > room) {
        const keep = Math.max(1, Math.floor((room - 2 * pad + (lineH - font)) / lineH));
        box.cells.forEach((cl) => (cl.lines = cl.lines.slice(0, keep)));
        box = { cells: box.cells.map((cl) => ({ ...cl, h: room })), h: room };
      }
      if (y + box.h > bottom && page!.rows[1] >= 0) start();
      const p = page!;
      p.cells.push(...box.cells.map((cl) => ({ ...cl, y })));
      p.rows = [Math.min(p.rows[0], r), Math.max(p.rows[1], r)];
      y += box.h;
    }
  }
  return { pages, font, numeric, colW };
}
