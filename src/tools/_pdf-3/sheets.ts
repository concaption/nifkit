// PDF text -> spreadsheet tables. Two ways in:
// - "tables": the tables layout.ts finds (aligned columns), everything else ignored.
// - "grid":   every line of the page, split into columns found across the whole page (bank statements,
//             price lists, reports without ruled tables). Wrapped lines are joined to the row above.
import type { PageText, TextItem } from "../_pdf-2/text";
import { cellsOf, layout, runningLines, textOf, toLines, DEFAULT_LAYOUT, type Line } from "./layout";

export type Table = { page: number; rows: string[][]; header?: boolean };
export type SheetOpts = {
  mode: "auto" | "tables" | "grid";
  sheets: "table" | "page" | "one";
  joinPages: boolean; // tables that continue on the next page become one sheet
  joinWrapped: boolean; // grid mode: a line with text only in a later column continues the row above
  headers: boolean; // drop running headers, footers and page numbers
};
/** `header`: false when the first row is plainly data (not bold in the PDF). */
export type Sheet = { name: string; rows: string[][]; pages: number[]; header?: boolean };

/** Text of a group of items, with spaces where pieces have a visible gap. */
function cellText(items: TextItem[]) {
  let s = "";
  let lastEnd = -Infinity;
  for (const it of items) {
    if (s && !/\s$/.test(s) && !/^\s/.test(it.str) && it.x - lastEnd > it.size * 0.15) s += " ";
    s += it.str;
    lastEnd = it.x + it.w;
  }
  return s.replace(/\s+/g, " ").trim();
}

/** Lines per page with running headers/footers removed (when asked). */
function cleanPages(pages: PageText[], headers: boolean) {
  const analysed = pages.map((page) => ({ page, lines: toLines(page.items) }));
  const drop = headers ? runningLines(analysed) : new Set<Line>();
  return analysed.map(({ page, lines }) => ({ page, lines: lines.filter((l) => !drop.has(l)) }));
}

/** Tables found by the document layout analysis. */
function detectedTables(pages: PageText[], headers: boolean): Table[] {
  const { blocks } = layout(pages, { ...DEFAULT_LAYOUT, headings: false, lists: false, tables: true, styles: false, sizes: false, headers, breaks: true, scanned: false, mode: "edit" });
  const out: Table[] = [];
  let pi = 0;
  for (const b of blocks) {
    if (b.k === "break") pi++;
    else if (b.k === "table") out.push({ page: pages[pi]?.n ?? pi + 1, header: b.header, rows: b.rows.map((r) => r.map((c) => textOf(c).replace(/\s+/g, " ").trim())) });
  }
  return out;
}

/** Column ranges of a page: the union of the spans of cells on lines that have 2+ cells. */
function columnsOf(cells: TextItem[][][]): [number, number][] {
  const spans: [number, number][] = [];
  for (const line of cells) if (line.length >= 2) for (const c of line) spans.push([c[0].x, Math.max(...c.map((i) => i.x + i.w))]);
  spans.sort((a, b) => a[0] - b[0]);
  const cols: [number, number][] = [];
  for (const s of spans) {
    const last = cols[cols.length - 1];
    if (last && s[0] <= last[1] + 2) last[1] = Math.max(last[1], s[1]);
    else cols.push([...s]);
  }
  return cols;
}

function gridOf(lines: Line[], joinWrapped: boolean): string[][] {
  const cells = lines.map(cellsOf);
  const cols = columnsOf(cells);
  if (cols.length < 2) return lines.map((l) => [cellText(l.items.filter((i) => i.str.trim()))]).filter((r) => r[0]);
  const colOf = (c: TextItem[]) => {
    const mid = (c[0].x + Math.max(...c.map((i) => i.x + i.w))) / 2;
    let best = 0,
      dist = Infinity;
    cols.forEach(([a, b], k) => {
      const d = mid < a ? a - mid : mid > b ? mid - b : 0;
      if (d < dist) (dist = d), (best = k);
    });
    return best;
  };
  const rows: string[][] = [];
  let prevLine: Line | null = null;
  lines.forEach((l, i) => {
    const row = new Array<string>(cols.length).fill("");
    for (const c of cells[i]) {
      const k = colOf(c);
      row[k] = row[k] ? `${row[k]} ${cellText(c)}` : cellText(c);
    }
    const used = row.map((v, k) => (v ? k : -1)).filter((k) => k >= 0);
    const last = rows[rows.length - 1];
    // A wrapped description: text only in one later column, right under the previous row.
    if (joinWrapped && last && prevLine && used.length === 1 && used[0] > 0 && !row[0] && l.y - prevLine.y < l.size * 1.8 && last[used[0]]) {
      last[used[0]] += ` ${row[used[0]]}`;
    } else if (used.length) rows.push(row);
    prevLine = l;
  });
  // Drop columns that ended up empty.
  const keep = cols.map((_, k) => rows.some((r) => r[k]));
  return rows.map((r) => r.filter((_, k) => keep[k]));
}

function gridTables(pages: PageText[], o: SheetOpts): Table[] {
  return cleanPages(pages, o.headers)
    .map(({ page, lines }) => ({ page: page.n, rows: gridOf(lines, o.joinWrapped) }))
    .filter((t) => t.rows.length);
}

const sameRow = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v.trim().toLowerCase() === (b[i] ?? "").trim().toLowerCase());

/** Join a table with the next one when it continues on the following page (same columns). */
function joinAcrossPages(tables: Table[]): (Table & { pages: number[] })[] {
  const out: (Table & { pages: number[] })[] = [];
  for (const t of tables) {
    const last = out[out.length - 1];
    const lastPage = last?.pages[last.pages.length - 1];
    if (last && lastPage !== undefined && t.page === lastPage + 1 && last.rows[0]?.length === t.rows[0]?.length) {
      // Skip the repeated header row.
      const rows = sameRow(t.rows[0], last.rows[0]) ? t.rows.slice(1) : t.rows;
      last.rows.push(...rows);
      last.pages.push(t.page);
    } else out.push({ ...t, rows: t.rows.map((r) => [...r]), pages: [t.page] });
  }
  return out;
}

export type Extracted = { sheets: Sheet[]; used: "tables" | "grid"; tableCount: number };

export function extractSheets(pages: PageText[], o: SheetOpts, names: { table: string; page: string; sheet: string }): Extracted {
  let used: "tables" | "grid" = o.mode === "grid" ? "grid" : "tables";
  let tables = used === "tables" ? detectedTables(pages, o.headers) : gridTables(pages, o);
  if (o.mode === "auto" && !tables.length) {
    used = "grid";
    tables = gridTables(pages, o);
  }
  const tableCount = tables.length;
  let sheets: Sheet[];
  if (o.sheets === "one") {
    const rows: string[][] = [];
    tables.forEach((t, k) => {
      if (k) rows.push([]);
      rows.push(...t.rows);
    });
    sheets = rows.length ? [{ name: names.sheet.replace("{n}", "1"), rows, pages: [...new Set(tables.map((t) => t.page))] }] : [];
  } else if (o.sheets === "page" || used === "grid") {
    const byPage = new Map<number, string[][]>();
    for (const t of tables) {
      const rows = byPage.get(t.page) ?? [];
      if (rows.length) rows.push([]);
      rows.push(...t.rows);
      byPage.set(t.page, rows);
    }
    const list = [...byPage.entries()].map(([page, rows]) => ({ page, rows }));
    const joined = o.joinPages ? joinAcrossPages(list) : list.map((t) => ({ ...t, pages: [t.page] }));
    sheets = joined.map((t) => ({ name: (t.pages.length > 1 ? `${names.page.replace("{n}", String(t.pages[0]))}-${t.pages[t.pages.length - 1]}` : names.page.replace("{n}", String(t.page))), rows: t.rows, pages: t.pages }));
  } else {
    const joined = o.joinPages ? joinAcrossPages(tables) : tables.map((t) => ({ ...t, pages: [t.page] }));
    sheets = joined.map((t, k) => ({ name: names.table.replace("{n}", String(k + 1)), rows: t.rows, pages: t.pages, header: t.header }));
  }
  return { sheets: uniqueNames(sheets), used, tableCount };
}

/** Excel sheet names: max 31 characters, no []:*?/\ and unique (case-insensitive). */
function uniqueNames(sheets: Sheet[]) {
  const seen = new Set<string>();
  return sheets.map((s) => {
    const base = s.name.replace(/[[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Sheet";
    let name = base,
      n = 2;
    while (seen.has(name.toLowerCase())) name = `${base.slice(0, 27)} (${n++})`;
    seen.add(name.toLowerCase());
    return { ...s, name };
  });
}
