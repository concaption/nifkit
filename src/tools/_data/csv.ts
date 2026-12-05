// CSV helpers for the data pack. RFC 4180 parsing with delimiter detection,
// stringify with quoting options, a linter and column type inference.

export type Delim = "," | ";" | "\t" | "|" | string;
export const DELIMS: { value: string; label: string }[] = [
  { value: ",", label: ", (comma)" },
  { value: ";", label: "; (semicolon)" },
  { value: "\t", label: "Tab" },
  { value: "|", label: "| (pipe)" },
];

export function stripBom(s: string) {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}

/** Parse CSV text into rows of cells. Blank lines are dropped. */
export function parseCsv(input: string, delim: string = ","): string[][] {
  const text = stripBom(input);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const d = delim || ",";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") q = true;
    else if (text.startsWith(d, i)) {
      row.push(cell);
      cell = "";
      i += d.length - 1;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

/** Guess the delimiter from the first few lines, ignoring quoted text. */
export function guessDelim(s: string): string {
  const sample = stripBom(s).slice(0, 20000);
  const lines: string[] = [];
  let cur = "";
  let q = false;
  for (const ch of sample) {
    if (ch === '"') q = !q;
    if (!q && (ch === "\n" || ch === "\r")) {
      if (cur) lines.push(cur);
      cur = "";
      if (lines.length >= 10) break;
    } else if (!q) cur += ch;
  }
  if (cur) lines.push(cur);
  if (!lines.length) return ",";
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const first = counts[0];
    if (!first) continue;
    const consistent = counts.filter((c) => c === first).length / counts.length;
    const score = first * consistent;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export type QuoteMode = "minimal" | "all" | "nonnumeric" | "none";

export function cellToString(v: unknown): string {
  return v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
}

export function quoteCell(s: string, delim: string, mode: QuoteMode = "minimal") {
  if (mode === "none") return s;
  const needs = s.includes('"') || s.includes("\n") || s.includes("\r") || s.includes(delim) || /^\s|\s$/.test(s);
  if (mode === "all" || needs || (mode === "nonnumeric" && s !== "" && !isNumeric(s))) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: unknown[][], delim = ",", opts: { quote?: QuoteMode; eol?: "\n" | "\r\n" } = {}): string {
  const mode = opts.quote ?? "minimal";
  return rows.map((r) => r.map((v) => quoteCell(cellToString(v), delim, mode)).join(delim)).join(opts.eol ?? "\n");
}

export function isNumeric(s: string) {
  const t = s.trim();
  return t !== "" && /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t);
}

/** Parse numbers that may carry thousands separators, currency or percent signs. */
export function toNumber(s: string): number | null {
  let t = s.trim();
  if (!t) return null;
  t = t.replace(/^[$€£¥₹]|[$€£¥₹%]$/g, "").replace(/(?<=\d),(?=\d{3}(\D|$))/g, "").replace(/\s/g, "");
  if (!isNumeric(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export type ColType = "empty" | "integer" | "number" | "boolean" | "date" | "text";

const BOOL = /^(true|false|yes|no|y|n|0|1)$/i;
const DATE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$|^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/;

export function isMissing(s: string | undefined) {
  return s === undefined || s.trim() === "";
}

/** Infer the type of a column from its non-empty values. */
export function inferType(values: string[]): ColType {
  const vals = values.filter((v) => !isMissing(v)).map((v) => v.trim());
  if (!vals.length) return "empty";
  if (vals.every((v) => /^[-+]?\d+$/.test(v) && !/^[-+]?0\d/.test(v))) {
    if (vals.every((v) => v === "0" || v === "1") && vals.length > 1) return "boolean";
    return "integer";
  }
  if (vals.every((v) => toNumber(v) !== null)) return "number";
  if (vals.every((v) => BOOL.test(v)) && vals.some((v) => /^[a-z]/i.test(v))) return "boolean";
  if (vals.every((v) => DATE.test(v) && !Number.isNaN(Date.parse(v.replace(" ", "T")) || 0))) return "date";
  return "text";
}

/** A parsed table: header row plus data rows, all padded to the same width. */
export type Table = { headers: string[]; rows: string[][] };

export function toTable(rows: string[][], hasHeader: boolean): Table {
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const pad = (r: string[]) => (r.length < width ? [...r, ...Array(width - r.length).fill("")] : r);
  if (!rows.length) return { headers: [], rows: [] };
  if (hasHeader) {
    const h = pad(rows[0]).map((x, i) => x.trim() || `column_${i + 1}`);
    return { headers: uniqueNames(h), rows: rows.slice(1).map(pad) };
  }
  return { headers: Array.from({ length: width }, (_, i) => `column_${i + 1}`), rows: rows.map(pad) };
}

export function uniqueNames(names: string[]) {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = seen.get(n) ?? 0;
    seen.set(n, k + 1);
    return k ? `${n}_${k + 1}` : n;
  });
}

export function tableToCsv(t: Table, delim = ",", opts: { quote?: QuoteMode; eol?: "\n" | "\r\n"; header?: boolean } = {}) {
  return toCsv(opts.header === false ? t.rows : [t.headers, ...t.rows], delim, opts);
}

export function delimExt(d: string) {
  return d === "\t" ? "tsv" : "csv";
}

/** Compare cell values: numbers numerically, otherwise natural text order. */
const collator = typeof Intl !== "undefined" ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }) : null;
export function compareCells(a: string, b: string) {
  const ea = isMissing(a);
  const eb = isMissing(b);
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1; // empties last
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na - nb;
  return collator ? collator.compare(a, b) : a < b ? -1 : a > b ? 1 : 0;
}

export type CsvIssue =
  | { kind: "unclosedQuote"; line: number }
  | { kind: "strayQuote"; line: number; row: number }
  | { kind: "ragged"; line: number; row: number; got: number; want: number }
  | { kind: "emptyHeader"; col: number }
  | { kind: "duplicateHeader"; col: number; name: string }
  | { kind: "blankLine"; line: number }
  | { kind: "bom" }
  | { kind: "mixedEol"; crlf: number; lf: number }
  | { kind: "whitespace"; line: number; row: number; col: number };

/** Lint CSV text. Returns issues plus row/column counts. Lines and rows are 1-based. */
export function lintCsv(input: string, delim: string, hasHeader: boolean, limit = 5000) {
  const issues: CsvIssue[] = [];
  if (input.charCodeAt(0) === 0xfeff) issues.push({ kind: "bom" });
  const text = stripBom(input);
  const crlf = (text.match(/\r\n/g) || []).length;
  const lf = (text.match(/(?<!\r)\n/g) || []).length;
  if (crlf && lf) issues.push({ kind: "mixedEol", crlf, lf });
  let line = 1;
  let rowStart = 1;
  let row: string[] = [];
  let cell = "";
  let q = false;
  let wasQuoted = false;
  let quoteLine = 1;
  const rows: { cells: string[]; line: number }[] = [];
  const push = () => {
    row.push(cell);
    if (row.length === 1 && row[0] === "" && !wasQuoted) issues.push({ kind: "blankLine", line: rowStart });
    else rows.push({ cells: row, line: rowStart });
    row = [];
    cell = "";
    wasQuoted = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          q = false;
          const nx = text[i + 1];
          if (nx !== undefined && !text.startsWith(delim, i + 1) && nx !== "\n" && nx !== "\r") issues.push({ kind: "strayQuote", line, row: rows.length + 1 });
        }
      } else {
        if (ch === "\n") line++;
        cell += ch;
      }
    } else if (ch === '"') {
      if (cell === "") {
        q = true;
        wasQuoted = true;
        quoteLine = line;
      } else {
        issues.push({ kind: "strayQuote", line, row: rows.length + 1 });
        cell += ch;
      }
    } else if (text.startsWith(delim, i)) {
      row.push(cell);
      cell = "";
      wasQuoted = false;
      i += delim.length - 1;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      push();
      line++;
      rowStart = line;
    } else cell += ch;
  }
  if (q) issues.push({ kind: "unclosedQuote", line: quoteLine });
  if (cell || row.length) push();
  const want = rows[0]?.cells.length ?? 0;
  if (hasHeader && rows[0]) {
    const seen = new Map<string, number>();
    rows[0].cells.forEach((h, i) => {
      const n = h.trim();
      if (!n) issues.push({ kind: "emptyHeader", col: i + 1 });
      else if (seen.has(n)) issues.push({ kind: "duplicateHeader", col: i + 1, name: n });
      else seen.set(n, i);
    });
  }
  rows.forEach((r, idx) => {
    if (r.cells.length !== want) issues.push({ kind: "ragged", line: r.line, row: idx + 1, got: r.cells.length, want });
    r.cells.forEach((c, ci) => {
      if (c !== c.trim() && c.trim() !== "") issues.push({ kind: "whitespace", line: r.line, row: idx + 1, col: ci + 1 });
    });
  });
  return { issues: issues.slice(0, limit), total: issues.length, rows: rows.length, cols: want };
}
