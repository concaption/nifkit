// Pure text helpers for the code editor: decoding bytes, encodings, line endings and indentation.
// No DOM; unit-tested from the scratch folder.

export type Enc = "utf-8" | "utf-16le" | "utf-16be" | "latin1";
export type Eol = "\n" | "\r\n";

export const ENC_LABEL: Record<Enc, string> = { "utf-8": "UTF-8", "utf-16le": "UTF-16 LE", "utf-16be": "UTF-16 BE", latin1: "Latin-1" };

/** Decode file bytes. Detects BOMs; without one tries strict UTF-8, then falls back to Latin-1 (Windows-1252). */
export function decodeBytes(bytes: Uint8Array, forced?: Enc): { text: string; enc: Enc; bom: boolean } {
  let enc: Enc | undefined = forced;
  let bom = false;
  let start = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf && (!forced || forced === "utf-8")) {
    enc = "utf-8";
    bom = true;
    start = 3;
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe && (!forced || forced === "utf-16le")) {
    enc = "utf-16le";
    bom = true;
    start = 2;
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff && (!forced || forced === "utf-16be")) {
    enc = "utf-16be";
    bom = true;
    start = 2;
  }
  const body = bytes.subarray(start);
  if (!enc) {
    try {
      return { text: new TextDecoder("utf-8", { fatal: true }).decode(body), enc: "utf-8", bom };
    } catch {
      enc = "latin1";
    }
  }
  const label = enc === "latin1" ? "windows-1252" : enc;
  return { text: new TextDecoder(label).decode(body), enc, bom };
}

/** Encode for saving: always UTF-8, optional BOM, with the chosen line ending. `text` uses \n internally. */
export function encodeText(text: string, eol: Eol, bom: boolean): Uint8Array {
  const body = new TextEncoder().encode(eol === "\n" ? text : text.replace(/\n/g, "\r\n"));
  if (!bom) return body;
  const out = new Uint8Array(body.length + 3);
  out.set([0xef, 0xbb, 0xbf]);
  out.set(body, 3);
  return out;
}

/** CRLF when most line breaks are CRLF. */
export function detectEol(text: string): Eol {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  const lf = (text.match(/\n/g) ?? []).length;
  return crlf > 0 && crlf >= lf - crlf ? "\r\n" : "\n";
}

export function normalizeEol(text: string) {
  return text.replace(/\r\n?/g, "\n");
}

/** Binary files have NUL bytes near the start (UTF-16 with a BOM is fine). */
export function looksBinary(bytes: Uint8Array) {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return false;
  const n = Math.min(bytes.length, 8000);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

/** Guess tabs vs spaces and the indent size from the leading whitespace of the lines. */
export function detectIndent(text: string): { useTabs: boolean; size: number } | null {
  let tabs = 0;
  let spaces = 0;
  const diffs = new Map<number, number>();
  let prev = 0;
  const lines = text.split("\n", 5000);
  for (const line of lines) {
    if (!line.trim()) continue;
    const m = /^[ \t]*/.exec(line)![0];
    if (m.startsWith("\t")) {
      tabs++;
      prev = 0;
      continue;
    }
    const n = m.length;
    if (n) spaces++;
    const d = Math.abs(n - prev);
    if (d >= 2 && d <= 8) diffs.set(d, (diffs.get(d) ?? 0) + 1);
    prev = n;
  }
  if (!tabs && !spaces) return null;
  if (tabs > spaces) return { useTabs: true, size: 4 };
  let best = 2;
  let bestN = -1;
  for (const [d, n] of diffs) if (n > bestN || (n === bestN && d < best)) (best = d), (bestN = n);
  return { useTabs: false, size: best };
}

/** Re-indent leading whitespace to tabs or to `size` spaces. */
export function convertIndent(text: string, toTabs: boolean, size: number) {
  return text.replace(/^[ \t]+/gm, (ws) => {
    let col = 0;
    for (const ch of ws) col = ch === "\t" ? col + size - (col % size) : col + 1;
    if (!toTabs) return " ".repeat(col);
    return "\t".repeat(Math.floor(col / size)) + " ".repeat(col % size);
  });
}

export function trimTrailing(text: string) {
  return text.replace(/[ \t]+$/gm, "");
}

/** Next free "untitled-N.ext" style name. */
export function freeName(base: string, ext: string, taken: Set<string>) {
  for (let i = 1; ; i++) {
    const n = `${base}${i === 1 ? "" : `-${i}`}${ext}`;
    if (!taken.has(n)) return n;
  }
}
