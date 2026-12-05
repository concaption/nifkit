// Table helpers for the outreach-2 lead tools: chunked CSV parsing and serializing so 50k+ row files do not
// freeze the tab, plus column guessing. Uses the shared RFC 4180 rules from ../csv (same quoting).
import { guessDelim, toCsv } from "../csv";

export type Table = { headers: string[]; rows: string[][] };
export { guessDelim };

export const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * RFC 4180 parse that yields to the browser every `slice` characters. Same output as parseCsv in ../csv.
 * `onProgress` gets 0..1. `signal.aborted` stops early (returns what was parsed).
 */
export async function parseCsvAsync(text: string, delim = ",", onProgress?: (p: number) => void, slice = 400_000): Promise<string[][]> {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const n = text.length;
  for (let start = 0; start < n; start += slice) {
    const end = Math.min(n, start + slice);
    for (let i = start; i < end; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            cell += '"';
            i++;
          } else q = false;
        } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) {
        row.push(cell);
        cell = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else cell += ch;
    }
    if (end < n) {
      onProgress?.(end / n);
      await yieldNow();
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  onProgress?.(1);
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

/** Map over items in chunks, yielding between chunks. */
export async function mapChunked<T, R>(items: T[], fn: (x: T, i: number) => R, onProgress?: (p: number) => void, chunk = 2500): Promise<R[]> {
  const out = new Array<R>(items.length);
  for (let s = 0; s < items.length; s += chunk) {
    const e = Math.min(items.length, s + chunk);
    for (let i = s; i < e; i++) out[i] = fn(items[i], i);
    if (e < items.length) {
      onProgress?.(e / items.length);
      await yieldNow();
    }
  }
  onProgress?.(1);
  return out;
}

/** Table -> CSV text, built in chunks. */
export async function tableToCsvAsync(table: Table, delim = ","): Promise<string> {
  const parts: string[] = [toCsv([table.headers], delim)];
  const chunk = 5000;
  for (let s = 0; s < table.rows.length; s += chunk) {
    parts.push(toCsv(table.rows.slice(s, s + chunk), delim));
    if (s + chunk < table.rows.length) await yieldNow();
  }
  return parts.filter((p, i) => i === 0 || p).join("\n");
}

export function tableToCsv(table: Table, delim = ","): string {
  return toCsv([table.headers, ...table.rows], delim);
}

export const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/;
const looksEmail = (s: string) => /\S+@\S+\.\S+/.test(s);

/** Turn parsed rows into a table. A plain one-column list without a header row gets one named `fallbackHeader`. */
export function rowsToTable(rows: string[][], fallbackHeader = "email"): Table {
  if (!rows.length) return { headers: [], rows: [] };
  const first = rows[0];
  const width = Math.max(...rows.slice(0, 50).map((r) => r.length));
  // A one-column paste only has a header when its first line reads like one ("email", "Company name").
  const oneColHeader = /^(e-?mail|emails?|email ?address|work ?email|domains?|websites?|urls?|company|company ?name|companies|organi[sz]ation|account|names?|full ?name|first ?name|last ?name|leads?|contacts?|subjects?|subject ?lines?)$/i;
  const headerLike = !first.some((c) => looksEmail(c) || /^https?:\/\//i.test(c.trim())) && (width > 1 || oneColHeader.test(first[0].trim()));
  if (headerLike) {
    const headers = first.map((h, i) => h.trim() || `column_${i + 1}`);
    const w = headers.length;
    return { headers, rows: rows.slice(1).map((r) => (r.length === w ? r : r.length > w ? r.slice(0, w) : [...r, ...Array(w - r.length).fill("")])) };
  }
  const headers = width === 1 ? [fallbackHeader] : Array.from({ length: width }, (_, i) => (i === 0 ? fallbackHeader : `column_${i + 1}`));
  return { headers, rows: rows.map((r) => (r.length === width ? r : [...r, ...Array(width - r.length).fill("")])) };
}

/** Pick a delimiter: a one-column list stays one column even if it contains commas inside quotes. */
export const ONE_COLUMN = "\u0001";

/** Delimiters outside quotes on one line. */
function countOutside(line: string, d: string) {
  let n = 0;
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === d && !q) n++;
  }
  return n;
}

/**
 * Pick the delimiter that splits the first lines into the same number of columns. A plain list (one value per
 * line, values may contain commas like "Acme, Inc.") gets ONE_COLUMN so it is not split.
 */
export function pickDelim(text: string) {
  const lines = text.slice(0, 20000).split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  if (!lines.length) return ",";
  let best = ONE_COLUMN;
  let bestCols = 1;
  for (const d of [",", "\t", ";", "|"]) {
    const first = countOutside(lines[0], d);
    if (!first) continue;
    const same = lines.filter((l) => countOutside(l, d) === first).length;
    if (same >= Math.max(1, Math.ceil(lines.length * 0.8)) && first + 1 > bestCols) {
      best = d;
      bestCols = first + 1;
    }
  }
  return best;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const KINDS: Record<string, string[]> = {
  email: ["email", "emailaddress", "workemail", "businessemail", "mail", "email1", "contactemail", "personalemail", "e-mail"],
  first: ["firstname", "first", "fname", "givenname", "forename", "prenom"],
  last: ["lastname", "last", "lname", "surname", "familyname", "nom"],
  full: ["fullname", "name", "contactname", "contact", "person", "leadname"],
  company: ["company", "companyname", "organization", "organisation", "account", "accountname", "business", "employer", "org"],
  domain: ["domain", "companydomain", "emaildomain", "websitedomain"],
  website: ["website", "url", "companywebsite", "companyurl", "site", "web", "homepage"],
  title: ["title", "jobtitle", "position", "role", "designation"],
};

/** Index of the column that most likely holds `kind`, or -1. Falls back to content sniffing for emails. */
export function findCol(headers: string[], kind: keyof typeof KINDS | string, rows?: string[][]): number {
  const keys = KINDS[kind] ?? [norm(kind)];
  const h = headers.map(norm);
  for (const k of keys) {
    const i = h.indexOf(norm(k));
    if (i >= 0) return i;
  }
  for (const k of keys) {
    const i = h.findIndex((x) => x.length > 2 && x.includes(norm(k)) && !(kind === "first" || kind === "last" ? x.includes("company") : false));
    if (i >= 0) return i;
  }
  if (kind === "email" && rows?.length) {
    const sample = rows.slice(0, 50);
    let best = -1;
    let bestN = 0;
    headers.forEach((_, i) => {
      const n = sample.filter((r) => EMAIL_RE.test((r[i] ?? "").trim())).length;
      if (n > bestN) {
        best = i;
        bestN = n;
      }
    });
    return best;
  }
  return -1;
}

/** Domain from an email, URL or bare domain. Lowercased, no www. Empty when none. */
export function domainOf(raw: string): string {
  let s = (raw ?? "").trim().toLowerCase();
  if (!s) return "";
  const at = s.lastIndexOf("@");
  if (at >= 0) s = s.slice(at + 1);
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^www\d?\./, "");
  s = s.split(/[/?#:\s>]/)[0].replace(/\.+$/, "");
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) || /^[^\s.]+(\.[^\s.]+)+$/.test(s) ? s : "";
}

/** "file.csv" -> "file-suffix.csv" (or a default name). */
export function outName(fileName: string | null | undefined, suffix: string, ext = "csv") {
  const base = (fileName || "leads").replace(/\.[^.]+$/, "");
  return `${base}${suffix}.${ext}`;
}
