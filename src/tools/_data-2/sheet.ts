// Spreadsheet read/write for the Excel tools. SheetJS (xlsx) is loaded on demand.

export type SheetData = { name: string; headers: string[]; rows: unknown[][] };
export type BookFormat = "xlsx" | "xls" | "ods";

export const BOOK_MIME: Record<BookFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
};

/** Excel sheet names: max 31 chars, none of : \ / ? * [ ], unique. */
export function safeSheetName(name: string, used: Set<string>) {
  let n = name.replace(/[:\\/?*[\]]/g, " ").trim().slice(0, 31) || "Sheet";
  let i = 2;
  const base = n;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${i++}`;
  used.add(n.toLowerCase());
  return n;
}

/** Build a workbook file. `autoWidth` sizes columns to their content (capped). */
export async function writeBook(sheets: SheetData[], format: BookFormat, autoWidth: boolean, header = true): Promise<Blob> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const s of sheets) {
    const aoa = header && s.headers.length ? [s.headers, ...s.rows] : s.rows;
    const ws = XLSX.utils.aoa_to_sheet(aoa as unknown[][], { cellDates: true });
    if (autoWidth) {
      const cols = Math.max(s.headers.length, ...s.rows.slice(0, 2000).map((r) => r.length));
      ws["!cols"] = Array.from({ length: cols }, (_, i) => {
        let w = header ? String(s.headers[i] ?? "").length : 4;
        for (const r of s.rows.slice(0, 2000)) {
          const v = r[i];
          const len = v === null || v === undefined ? 0 : v instanceof Date ? 19 : String(v).length;
          if (len > w) w = len;
        }
        return { wch: Math.min(60, Math.max(6, w + 2)) };
      });
    }
    if (header && s.headers.length && s.rows.length) ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: s.rows.length, c: Math.max(0, s.headers.length - 1) } }) };
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName(s.name, used));
  }
  const out = XLSX.write(wb, { bookType: format === "xls" ? "biff8" : format, type: "array", compression: true }) as ArrayBuffer;
  return new Blob([out], { type: BOOK_MIME[format] });
}

export type ReadSheet = { name: string; aoa: unknown[][]; hidden: boolean };

/** Read every sheet of a workbook as rows of cell values. `formatted` uses the displayed text instead of raw values. */
export async function readBook(file: File, formatted: boolean): Promise<ReadSheet[]> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { cellDates: true, dense: true });
  return wb.SheetNames.map((name, i) => {
    const ws = wb.Sheets[name];
    const aoa = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: !formatted, defval: null, blankrows: false, dateNF: "yyyy-mm-dd hh:mm:ss" });
    // Drop trailing all-empty columns.
    let width = 0;
    for (const r of aoa) for (let c = r.length - 1; c >= width; c--) if (r[c] !== null && r[c] !== "") {
      width = c + 1;
      break;
    }
    return { name, aoa: aoa.map((r) => r.slice(0, width)), hidden: !!wb.Workbook?.Sheets?.[i]?.Hidden };
  });
}

/** Excel-style cell value -> plain JSON value. Dates become ISO strings (date only when there is no time). */
export function cellJson(v: unknown): unknown {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null;
    const iso = new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.slice(0, 19);
  }
  return v === undefined ? null : v;
}

/** Make header cells unique and non-empty. */
export function uniqueHeaders(row: unknown[], width: number) {
  const seen = new Map<string, number>();
  return Array.from({ length: width }, (_, i) => {
    let h = row[i] === null || row[i] === undefined || String(row[i]).trim() === "" ? `column${i + 1}` : String(cellJson(row[i])).trim();
    const n = seen.get(h) ?? 0;
    seen.set(h, n + 1);
    if (n) h = `${h}_${n + 1}`;
    return h;
  });
}

/** Turn CSV text cells into typed values (numbers, booleans, ISO dates). */
export function typeCell(s: string, dates: boolean): unknown {
  const v = s.trim();
  if (v === "") return null;
  if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][-+]?\d+)?$/.test(v) && v.replace(/[-.]/g, "").length <= 15) return Number(v);
  if (/^(true|false)$/i.test(v)) return v.toLowerCase() === "true";
  if (dates && /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?$/.test(v)) {
    const [d, t = "00:00:00"] = v.split(/[T ]/);
    const [y, m, day] = d.split("-").map(Number);
    const [hh, mm, ss = 0] = t.split(":").map(Number);
    const date = new Date(y, m - 1, day, hh, mm, ss);
    if (!isNaN(date.getTime()) && date.getMonth() === m - 1) return date;
  }
  return s;
}

/** A small two-sheet workbook for the "Try a sample" buttons. */
export async function sampleBook(): Promise<File> {
  const blob = await writeBook(
    [
      {
        name: "Orders",
        headers: ["order_id", "date", "customer", "product", "qty", "unit_price", "paid"],
        rows: [
          [1001, new Date(2026, 10, 2), "Ada Lovelace", "Fountain pen", 2, 18.5, true],
          [1002, new Date(2026, 10, 3), "Linus Torvalds", "Notebook, A5", 5, 4.2, true],
          [1003, new Date(2026, 10, 5), "Grace Hopper", "Blue ink", 1, 6, false],
          [1004, new Date(2026, 10, 9), "Alan Turing", 'Desk lamp "Pro"', 1, 49.99, true],
        ],
      },
      {
        name: "Customers",
        headers: ["customer", "country", "since"],
        rows: [
          ["Ada Lovelace", "UK", 2019],
          ["Linus Torvalds", "FI", 2021],
          ["Grace Hopper", "US", 2018],
          ["Alan Turing", "UK", 2024],
        ],
      },
    ],
    "xlsx",
    true,
  );
  return new File([blob], "sample-orders.xlsx", { type: BOOK_MIME.xlsx });
}

export const BOOK_ACCEPT = ".xlsx,.xlsm,.xlsb,.xls,.ods,.fods,.numbers,.csv";
