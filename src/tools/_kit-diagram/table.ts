// The data table behind every diagram: a header row plus string cells, edited in DataGrid, pasted from a
// spreadsheet or imported from CSV. Pure, so parsers run under node --test.
import { parseCsv, toCsv } from "../csv";

export type Table = { cols: string[]; rows: string[][] };

export const MAX_ROWS = 2000;
export const MAX_COLS = 40;

/** Pad or cut every row to the header width. */
export function normalize(t: Table): Table {
  const w = Math.max(1, t.cols.length);
  return { cols: t.cols.slice(0, MAX_COLS), rows: t.rows.slice(0, MAX_ROWS).map((r) => Array.from({ length: Math.min(w, MAX_COLS) }, (_, i) => r[i] ?? "")) };
}

/** Delimiter of pasted text: tab (spreadsheets) first, then the most frequent of , ; | on the first lines. */
export function sniffDelim(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  if (lines.some((l) => l.includes("\t"))) return "\t";
  let best = ",",
    score = 0;
  for (const d of [",", ";", "|"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const min = Math.min(...counts);
    if (min > score) {
      score = min;
      best = d;
    }
  }
  return best;
}

/** Parse CSV/TSV text into a table; the first row is the header. Null when there is nothing to read. */
export function parseTable(text: string, header = true): Table | null {
  const clean = text.replace(/^\uFEFF/, "");
  if (!clean.trim()) return null;
  const grid = parseCsv(clean, sniffDelim(clean)).map((r) => r.map((c) => c.trim()));
  if (!grid.length) return null;
  const width = Math.max(...grid.map((r) => r.length));
  const cols = header ? grid[0] : Array.from({ length: width }, (_, i) => colName(i));
  const rows = header ? grid.slice(1) : grid;
  return normalize({ cols: Array.from({ length: width }, (_, i) => cols[i] || colName(i)), rows });
}

/** Spreadsheet-style column name: A, B, ... Z, AA. */
export function colName(i: number): string {
  let s = "";
  i++;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

export function tableToCsv(t: Table, delim = ","): string {
  return toCsv([t.cols, ...t.rows], delim);
}

/** Paste a block of cells at (row, col); grows the table as needed. Row -1 means the header row. */
export function pasteAt(t: Table, row: number, col: number, text: string): Table {
  const grid = parseCsv(text.replace(/\r?\n$/, ""), text.includes("\t") ? "\t" : sniffDelim(text));
  if (!grid.length) return t;
  const cols = [...t.cols];
  const rows = t.rows.map((r) => [...r]);
  const needCols = Math.min(MAX_COLS, col + Math.max(...grid.map((g) => g.length)));
  while (cols.length < needCols) cols.push(colName(cols.length));
  grid.forEach((g, gi) => {
    const r = row + gi;
    g.forEach((cell, ci) => {
      const c = col + ci;
      if (c >= MAX_COLS) return;
      if (r < 0) cols[c] = cell.trim();
      else {
        if (r >= MAX_ROWS) return;
        while (rows.length <= r) rows.push(Array(cols.length).fill(""));
        rows[r][c] = cell.trim();
      }
    });
  });
  return normalize({ cols, rows });
}

/** Swap rows and columns (the first column becomes the header). */
export function transpose(t: Table): Table {
  const cols = [t.cols[0] ?? "", ...t.rows.map((r) => r[0] ?? "")];
  const rows = t.cols.slice(1).map((name, j) => [name, ...t.rows.map((r) => r[j + 1] ?? "")]);
  return normalize({ cols, rows });
}

/** Rows that have at least one non-empty cell. */
export function filledRows(t: Table): string[][] {
  return t.rows.filter((r) => r.some((c) => c.trim() !== ""));
}
