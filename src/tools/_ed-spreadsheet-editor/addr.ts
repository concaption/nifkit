// A1 addressing helpers. Rows and columns are 0-based internally.
export const MAXR = 1048576;
export const MAXC = 16384;

export type Rect = { r1: number; c1: number; r2: number; c2: number };

export function colName(c: number): string {
  let s = "";
  let n = c + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function colIndex(s: string): number {
  let n = 0;
  for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export const a1 = (r: number, c: number) => colName(c) + (r + 1);

/** Numeric key of a cell inside one sheet. */
export const key = (r: number, c: number) => r * MAXC + c;
export const keyR = (k: number) => Math.floor(k / MAXC);
export const keyC = (k: number) => k % MAXC;

export function norm(r: Rect): Rect {
  return { r1: Math.min(r.r1, r.r2), c1: Math.min(r.c1, r.c2), r2: Math.max(r.r1, r.r2), c2: Math.max(r.c1, r.c2) };
}

export function rectA1(r: Rect): string {
  return r.r1 === r.r2 && r.c1 === r.c2 ? a1(r.r1, r.c1) : `${a1(r.r1, r.c1)}:${a1(r.r2, r.c2)}`;
}

export const inRect = (rc: Rect, r: number, c: number) => r >= rc.r1 && r <= rc.r2 && c >= rc.c1 && c <= rc.c2;
export const overlaps = (a: Rect, b: Rect) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;

/** Parse what a person types in the name box: "B7", "a1:c4", "C:C", "3:5", "Sheet2!A1", "'My sheet'!B2:D9". */
export function parseRefText(s: string): { sheet?: string; rect: Rect } | null {
  const m = /^\s*(?:(?:'((?:[^']|'')+)'|([^!:'\s]+))!)?(.+?)\s*$/.exec(s);
  if (!m) return null;
  const sheet = m[1] ? m[1].replace(/''/g, "'") : m[2];
  const body = m[3].replace(/\$/g, "").toUpperCase();
  let rect: Rect | null = null;
  let x: RegExpExecArray | null;
  if ((x = /^([A-Z]{1,3})(\d{1,7})(?::([A-Z]{1,3})(\d{1,7}))?$/.exec(body))) {
    const r1 = +x[2] - 1, c1 = colIndex(x[1]);
    rect = x[3] ? { r1, c1, r2: +x[4] - 1, c2: colIndex(x[3]) } : { r1, c1, r2: r1, c2: c1 };
  } else if ((x = /^([A-Z]{1,3}):([A-Z]{1,3})$/.exec(body))) {
    rect = { r1: 0, c1: colIndex(x[1]), r2: MAXR - 1, c2: colIndex(x[2]) };
  } else if ((x = /^(\d{1,7}):(\d{1,7})$/.exec(body))) {
    rect = { r1: +x[1] - 1, c1: 0, r2: +x[2] - 1, c2: MAXC - 1 };
  }
  if (!rect) return null;
  rect = norm(rect);
  if (rect.r1 < 0 || rect.c1 < 0 || rect.r2 >= MAXR || rect.c2 >= MAXC) return null;
  return { sheet, rect };
}

/** Quote a sheet name for use in a formula when needed. */
export function quoteSheet(name: string): string {
  if (/^[\p{L}_][\p{L}\p{N}_.]*$/u.test(name) && !/^[A-Za-z]{1,3}\d+$/.test(name) && !/^(TRUE|FALSE)$/i.test(name) && !/^R\d*C\d*$/i.test(name)) return name;
  return `'${name.replace(/'/g, "''")}'`;
}
