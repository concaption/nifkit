// Reading and writing workbook files. Runs inside the worker (and in node tests). No DOM APIs here.
import { a1, colName, type Rect } from "./addr";
import { tokenize } from "./formula";
import { XLFN } from "./functions";
import { parseTyped, partsToSerial } from "./numfmt";
import { cleanStyle, isErr, type BookData, type CellData, type Scalar, type SheetData, type Style } from "./types";

export type OutFormat = "xlsx" | "ods" | "xls";

const ERR_CODE: Record<string, number> = { "#NULL!": 0x00, "#DIV/0!": 0x07, "#VALUE!": 0x0f, "#REF!": 0x17, "#NAME?": 0x1d, "#NUM!": 0x24, "#N/A": 0x2a };

const emptySheet = (name: string): SheetData => ({ name, cells: [], colW: [], rowH: [], merges: [], freezeR: 0, freezeC: 0 });

// ---------- delimited text ----------

export function sniffDelimiter(text: string): string {
  const lines = text.split(/\r?\n/, 6).filter(Boolean);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = lines.map((l) => {
      let n = 0;
      let q = false;
      for (const ch of l) {
        if (ch === '"') q = !q;
        else if (ch === d && !q) n++;
      }
      return n;
    });
    const min = Math.min(...counts);
    const score = min > 0 ? min * 10 + (counts.every((c) => c === counts[0]) ? 5 : 0) : 0;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

/** RFC 4180 style parser (quotes, doubled quotes, newlines inside quotes). */
export function parseDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"' && cur === "") q = true;
    else if (ch === delim) {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

/** Typed value for imported text: numbers, dates, booleans; keeps leading-zero codes and long digit strings as text. */
function inferCell(raw: string, styles: Style[], styleIdx: Map<string, number>): { v: Scalar; s: number } | null {
  if (raw === "") return null;
  if (/^0\d+$/.test(raw.trim()) || /^\d{16,}$/.test(raw.trim())) return { v: raw, s: -1 };
  const p = parseTyped(raw);
  if (!p) return { v: raw, s: -1 };
  let s = -1;
  if (p.nf) {
    let i = styleIdx.get(p.nf);
    if (i === undefined) {
      i = styles.length;
      styles.push({ nf: p.nf });
      styleIdx.set(p.nf, i);
    }
    s = i;
  }
  return { v: p.v, s };
}

export function readDelimited(text: string, delim: string, name: string): BookData {
  const rows = parseDelimited(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text, delim);
  const styles: Style[] = [];
  const idx = new Map<string, number>();
  const sheet = emptySheet(name);
  rows.forEach((row, r) =>
    row.forEach((raw, c) => {
      if (raw.startsWith("=") && raw.length > 1) {
        sheet.cells.push([r, c, null, raw.slice(1), -1]);
        return;
      }
      const x = inferCell(raw, styles, idx);
      if (x) sheet.cells.push([r, c, x.v, null, x.s]);
    }),
  );
  if (rows.length) sheet.freezeR = 0;
  return { sheets: [sheet], styles };
}

export function readJson(text: string, name: string): BookData {
  let data: unknown = JSON.parse(text);
  if (!Array.isArray(data) && data && typeof data === "object") data = Object.values(data).find(Array.isArray) ?? [data];
  if (!Array.isArray(data)) throw new Error("json");
  const sheet = emptySheet(name);
  const styles: Style[] = [{ b: true }];
  const val = (x: unknown): Scalar => (x === null || x === undefined ? null : typeof x === "number" || typeof x === "boolean" || typeof x === "string" ? x : JSON.stringify(x));
  if (data.every(Array.isArray)) {
    (data as unknown[][]).forEach((row, r) => row.forEach((x, c) => x !== null && x !== undefined && sheet.cells.push([r, c, val(x), null, -1])));
  } else {
    const keys: string[] = [];
    const seen = new Set<string>();
    for (const o of data) if (o && typeof o === "object") for (const k of Object.keys(o)) if (!seen.has(k)) {
          seen.add(k);
          keys.push(k);
        }
    keys.forEach((k, c) => sheet.cells.push([0, c, k, null, 0]));
    data.forEach((o, i) => {
      if (o && typeof o === "object") keys.forEach((k, c) => {
          const x = val((o as Record<string, unknown>)[k]);
          if (x !== null) sheet.cells.push([i + 1, c, x, null, -1]);
        });
      else if (o !== null && o !== undefined) sheet.cells.push([i + 1, 0, val(o), null, -1]);
    });
    sheet.freezeR = 1;
  }
  return { sheets: [sheet], styles };
}

// ---------- xlsx styles (read) ----------

const BUILTIN_NF: Record<number, string> = {
  0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00", 12: "# ?/?", 13: "# ??/??",
  14: "m/d/yyyy", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM", 19: "h:mm:ss AM/PM", 20: "h:mm", 21: "h:mm:ss", 22: "m/d/yyyy h:mm",
  37: "#,##0 ;(#,##0)", 38: "#,##0 ;[Red](#,##0)", 39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;[Red](#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mm:ss.0", 48: "##0.0E+0", 49: "@",
};

const unxml = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attr = (s: string, name: string) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(s);
  return m ? unxml(m[1]) : undefined;
};
const blocks = (s: string, tag: string) => {
  const out: string[] = [];
  const re = new RegExp(`<(?:\\w+:)?${tag}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${tag}>)`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(m[0]);
  return out;
};
const section = (s: string, tag: string) => {
  const m = new RegExp(`<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:\\w+:)?${tag}>`).exec(s);
  return m ? m[1] : "";
};

const INDEXED = ["#000000", "#FFFFFF", "#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#FF00FF", "#00FFFF"];

function tint(hex: string, t: number): string {
  if (!t) return hex;
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) / 255;
  let g = ((n >> 8) & 255) / 255;
  let b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l = t < 0 ? l * (1 + t) : l * (1 - t) + t;
  const f = (p: number, q: number, x: number) => {
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  if (s === 0) r = g = b = l;
  else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = f(p, q, h + 1 / 3);
    g = f(p, q, h);
    b = f(p, q, h - 1 / 3);
  }
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return ("#" + to(r) + to(g) + to(b)).toUpperCase();
}

function colorOf(tag: string | undefined, theme: string[]): string | undefined {
  if (!tag) return undefined;
  const rgb = attr(tag, "rgb");
  const t = +(attr(tag, "tint") ?? 0);
  if (rgb && rgb.length >= 6) return tint("#" + rgb.slice(-6).toUpperCase(), t);
  const th = attr(tag, "theme");
  if (th !== undefined && theme[+th]) return tint(theme[+th], t);
  const ix = attr(tag, "indexed");
  if (ix !== undefined) {
    const i = +ix;
    if (i < 8) return INDEXED[i];
    if (i < 16) return INDEXED[i - 8];
  }
  return undefined;
}

function parseTheme(x: string): string[] {
  const names = ["lt1", "dk1", "lt2", "dk2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6", "hlink", "folHlink"];
  return names.map((n) => {
    const m = new RegExp(`<a:${n}>([\\s\\S]*?)</a:${n}>`).exec(x);
    if (!m) return "";
    const c = /srgbClr val="([0-9A-Fa-f]{6})"/.exec(m[1]) ?? /lastClr="([0-9A-Fa-f]{6})"/.exec(m[1]);
    return c ? "#" + c[1].toUpperCase() : "";
  });
}

/** Excel cellXfs -> our Style objects (index = xf index). */
function parseStyles(stylesXml: string, themeXml: string): Style[] {
  const theme = themeXml ? parseTheme(themeXml) : [];
  const numFmts = new Map<number, string>();
  for (const b of blocks(section(stylesXml, "numFmts"), "numFmt")) numFmts.set(+(attr(b, "numFmtId") ?? 0), attr(b, "formatCode") ?? "General");
  const fonts = blocks(section(stylesXml, "fonts"), "font").map((f) => {
    const color = colorOf(/<(?:\w+:)?color\b[^>]*>/.exec(f)?.[0], theme);
    const flag = (t: string) => {
      const m = new RegExp(`<(?:\\w+:)?${t}\\b([^>]*)/?>`).exec(f);
      return !!m && attr(m[1] ?? "", "val") !== "0" && attr(m[1] ?? "", "val") !== "false" && attr(m[1] ?? "", "val") !== "none";
    };
    const st: Style = { b: flag("b"), i: flag("i"), u: flag("u"), s: flag("strike") };
    if (color && color !== "#000000") st.color = color;
    return st;
  });
  const fills = blocks(section(stylesXml, "fills"), "fill").map((f) => {
    const pt = attr(f, "patternType");
    if (!pt || pt === "none" || pt === "gray125") return undefined;
    return colorOf(/<(?:\w+:)?fgColor\b[^>]*>/.exec(f)?.[0], theme) ?? colorOf(/<(?:\w+:)?bgColor\b[^>]*>/.exec(f)?.[0], theme);
  });
  const borders = blocks(section(stylesXml, "borders"), "border").map((b) => {
    const side = (n: string) => {
      const m = new RegExp(`<(?:\\w+:)?${n}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${n}>)`).exec(b);
      if (!m || !attr(m[1], "style") || attr(m[1], "style") === "none") return undefined;
      return colorOf(/<(?:\w+:)?color\b[^>]*>/.exec(m[2] ?? "")?.[0], theme) ?? "#000000";
    };
    return { bt: side("top"), br: side("right"), bb: side("bottom"), bl: side("left") ?? side("start") };
  });
  return blocks(section(stylesXml, "cellXfs"), "xf").map((x) => {
    const head = /^<[^>]*>/.exec(x)![0];
    const nfId = +(attr(head, "numFmtId") ?? 0);
    const font = fonts[+(attr(head, "fontId") ?? 0)] ?? {};
    const fill = fills[+(attr(head, "fillId") ?? 0)];
    const border = borders[+(attr(head, "borderId") ?? 0)] ?? {};
    const al = /<(?:\w+:)?alignment\b[^>]*>/.exec(x)?.[0] ?? "";
    const h = attr(al, "horizontal");
    const v = attr(al, "vertical");
    const st: Style = {
      ...font,
      fill,
      ...border,
      nf: numFmts.get(nfId) ?? BUILTIN_NF[nfId],
      ha: h === "center" || h === "centerContinuous" ? "center" : h === "right" ? "right" : h === "left" ? "left" : undefined,
      va: v === "top" ? "top" : v === "center" ? "middle" : undefined,
      wrap: attr(al, "wrapText") === "1" || attr(al, "wrapText") === "true",
    };
    return cleanStyle(st) ?? {};
  });
}

type Zip = { file(p: string): { async(t: "string"): Promise<string> } | null; files: Record<string, unknown> };

async function zipText(zip: Zip, p: string) {
  const f = zip.file(p.replace(/^\//, ""));
  return f ? f.async("string") : "";
}

/** Styles and frozen panes that SheetJS community edition does not read, straight from the xlsx parts. */
async function xlsxExtras(buf: ArrayBuffer): Promise<{ styles: Style[]; sheets: Map<string, { styleOf: Map<string, number>; freezeR: number; freezeC: number }> } | null> {
  try {
    const JSZip = (await import("jszip")).default;
    const zip = (await JSZip.loadAsync(buf)) as unknown as Zip;
    const wbXml = await zipText(zip, "xl/workbook.xml");
    const rels = await zipText(zip, "xl/_rels/workbook.xml.rels");
    const relMap = new Map<string, string>();
    for (const r of blocks(rels, "Relationship")) relMap.set(attr(r, "Id") ?? "", attr(r, "Target") ?? "");
    const styles = parseStyles(await zipText(zip, "xl/styles.xml"), await zipText(zip, "xl/theme/theme1.xml"));
    const sheets = new Map<string, { styleOf: Map<string, number>; freezeR: number; freezeC: number }>();
    for (const sh of blocks(section(wbXml, "sheets"), "sheet")) {
      const name = attr(sh, "name") ?? "";
      const rid = attr(sh, "r:id") ?? "";
      let target = relMap.get(rid) ?? "";
      if (!target) continue;
      target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
      const x = await zipText(zip, target);
      const styleOf = new Map<string, number>();
      const re = /<(?:\w+:)?c\b([^>]*?)\/?>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(x))) {
        const s = attr(m[1], "s");
        if (s && s !== "0") styleOf.set(attr(m[1], "r") ?? "", +s);
      }
      const pane = /<(?:\w+:)?pane\b([^>]*)\/?>/.exec(x)?.[1] ?? "";
      const frozen = /state="frozen(Split)?"/.test(pane);
      sheets.set(name, { styleOf, freezeR: frozen ? Math.round(+(attr(pane, "ySplit") ?? 0)) : 0, freezeC: frozen ? Math.round(+(attr(pane, "xSplit") ?? 0)) : 0 });
    }
    return { styles, sheets };
  } catch {
    return null;
  }
}

// ---------- SheetJS read ----------

const stripFormula = (f: string) => f.replace(/_xlfn\._xlws\.|_xlfn\.|_xlws\./g, "");

export async function readWorkbook(buf: ArrayBuffer, name: string): Promise<BookData> {
  const ext = (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "").toLowerCase();
  const base = name.replace(/\.[^.]+$/, "").slice(0, 31) || "Sheet1";
  if (ext === "csv" || ext === "tsv" || ext === "txt") {
    const text = new TextDecoder("utf-8").decode(buf);
    return readDelimited(text, ext === "tsv" ? "\t" : sniffDelimiter(text), base.replace(/[\\/?*[\]:]/g, " "));
  }
  if (ext === "json") return readJson(new TextDecoder("utf-8").decode(buf), base.replace(/[\\/?*[\]:]/g, " "));
  const XLSX = await import("xlsx");
  const wb = XLSX.read(new Uint8Array(buf), { type: "array", cellFormula: true, cellNF: true, cellStyles: true, cellDates: false, dense: false });
  const extras = ext === "xlsx" || ext === "xlsm" ? await xlsxExtras(buf) : null;
  const styles: Style[] = extras ? extras.styles.slice() : [];
  const nfIdx = new Map<string, number>();
  const nfStyle = (nf: string) => {
    let i = nfIdx.get(nf);
    if (i === undefined) {
      i = styles.length;
      styles.push({ nf });
      nfIdx.set(nf, i);
    }
    return i;
  };
  const sheets: SheetData[] = [];
  for (const sname of wb.SheetNames) {
    const ws = wb.Sheets[sname] as Record<string, unknown>;
    const sd = emptySheet(sname);
    const ex = extras?.sheets.get(sname);
    const seen = new Set<string>();
    for (const addr of Object.keys(ws)) {
      if (addr[0] === "!") continue;
      const cell = ws[addr] as { t: string; v?: unknown; f?: string; w?: string; z?: string | number };
      const { r, c } = XLSX.utils.decode_cell(addr);
      let v: Scalar = null;
      switch (cell.t) {
        case "n":
          v = typeof cell.v === "number" ? cell.v : null;
          break;
        case "s":
          v = String(cell.v ?? "");
          break;
        case "b":
          v = !!cell.v;
          break;
        case "e":
          v = { e: cell.w && cell.w.startsWith("#") ? cell.w : (Object.entries(ERR_CODE).find(([, n]) => n === cell.v)?.[0] ?? "#N/A") };
          break;
        case "d": {
          const d = cell.v instanceof Date ? cell.v : new Date(String(cell.v));
          v = partsToSerial(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
          break;
        }
        default:
          v = null;
      }
      const f = typeof cell.f === "string" && cell.f ? stripFormula(cell.f) : null;
      let s = -1;
      const xi = ex?.styleOf.get(addr);
      if (xi !== undefined && styles[xi] && Object.keys(styles[xi]).length) s = xi;
      else if (!extras && cell.z && cell.z !== "General") s = nfStyle(String(cell.z));
      if (v === null && f === null && s < 0) continue;
      seen.add(addr);
      const cd: CellData = f ? [r, c, null, f, s, v] : [r, c, v, null, s];
      sd.cells.push(cd);
    }
    // styled empty cells SheetJS skipped
    if (ex)
      for (const [addr, xi] of ex.styleOf) {
        if (seen.has(addr) || !styles[xi] || !Object.keys(styles[xi]).length) continue;
        const { r, c } = XLSX.utils.decode_cell(addr);
        sd.cells.push([r, c, null, null, xi]);
      }
    const cols = (ws["!cols"] ?? []) as ({ wpx?: number; wch?: number; width?: number; hidden?: boolean } | undefined)[];
    cols.forEach((ci, i) => {
      if (!ci) return;
      const px = ci.hidden ? 0 : (ci.wpx ?? (ci.wch ? ci.wch * 7 + 5 : ci.width ? ci.width * 7 + 5 : 0));
      if (px && Math.abs(px - 64) > 1) sd.colW.push([i, Math.max(16, Math.round(px * 1.1))]);
    });
    const rows = (ws["!rows"] ?? []) as ({ hpx?: number; hpt?: number; hidden?: boolean } | undefined)[];
    rows.forEach((ri, i) => {
      if (!ri) return;
      const px = ri.hpx ?? (ri.hpt ? (ri.hpt * 4) / 3 : 0);
      if (px && Math.abs(px - 20) > 1) sd.rowH.push([i, Math.max(12, Math.round(px * 1.15))]);
    });
    sd.merges = ((ws["!merges"] ?? []) as { s: { r: number; c: number }; e: { r: number; c: number } }[]).map((m) => ({ r1: m.s.r, c1: m.s.c, r2: m.e.r, c2: m.e.c }));
    if (ex) {
      sd.freezeR = ex.freezeR;
      sd.freezeC = ex.freezeC;
    }
    sheets.push(sd);
  }
  return { sheets: sheets.length ? sheets : [emptySheet("Sheet1")], styles };
}

// ---------- write ----------

function exportFormula(f: string): string {
  let toks;
  try {
    toks = tokenize(f);
  } catch {
    return f;
  }
  return toks.map((t) => (t.t === "func" && XLFN.has(t.name) ? "_xlfn." + t.s.toUpperCase() : t.s)).join("");
}

function sjsCell(v: Scalar, f: string | null, nf?: string): Record<string, unknown> | null {
  let o: Record<string, unknown> | null;
  if (f !== null) {
    try {
      tokenize(f);
    } catch {
      return { t: "s", v: "=" + f };
    }
  }
  if (v === null) o = f !== null ? { t: "n", v: 0 } : null;
  else if (typeof v === "number") o = { t: "n", v };
  else if (typeof v === "boolean") o = { t: "b", v };
  else if (typeof v === "string") o = { t: "s", v };
  else if (isErr(v)) {
    const e = v.e === "#CIRC!" ? "#REF!" : v.e === "#ERROR!" ? "#NAME?" : v.e;
    o = { t: "e", v: ERR_CODE[e] ?? 0x2a, w: e };
  } else o = null;
  if (o && f !== null) o.f = exportFormula(f);
  if (o && nf && nf !== "General") o.z = nf;
  return o;
}

export async function writeWorkbook(book: BookData, fmt: OutFormat): Promise<Uint8Array> {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const sd of book.sheets) {
    const ws: Record<string, unknown> = {};
    let maxR = 0;
    let maxC = 0;
    for (const [r, c, v, f, s, cv] of sd.cells) {
      const nf = s >= 0 ? book.styles[s]?.nf : undefined;
      let o = sjsCell(f !== null ? (cv ?? null) : v, f, nf);
      if (!o && s >= 0) o = { t: "z", z: nf ?? "General" };
      if (!o) continue;
      ws[a1(r, c)] = o;
      if (r > maxR) maxR = r;
      if (c > maxC) maxC = c;
    }
    ws["!ref"] = `A1:${colName(maxC)}${maxR + 1}`;
    const colMax = sd.colW.reduce((m, [c]) => Math.max(m, c), -1);
    if (colMax >= 0) {
      const cols: ({ wpx: number } | undefined)[] = [];
      for (const [c, w] of sd.colW) cols[c] = { wpx: Math.round(w / 1.1) };
      ws["!cols"] = cols;
    }
    if (sd.rowH.length) {
      const rows: ({ hpx: number } | undefined)[] = [];
      for (const [r, h] of sd.rowH) rows[r] = { hpx: Math.round(h / 1.15) };
      ws["!rows"] = rows;
    }
    if (sd.merges.length) ws["!merges"] = sd.merges.map((m) => ({ s: { r: m.r1, c: m.c1 }, e: { r: m.r2, c: m.c2 } }));
    XLSX.utils.book_append_sheet(wb, ws, sd.name);
  }
  const out = XLSX.write(wb, { bookType: fmt === "xls" ? "biff8" : fmt, type: "array", compression: true, bookSST: fmt === "xlsx" }) as ArrayBuffer;
  const bytes = new Uint8Array(out);
  if (fmt !== "xlsx") return bytes;
  return injectXlsxStyles(bytes, book);
}

// ---------- xlsx styles (write) ----------

const BUILTIN_ID: Record<string, number> = Object.fromEntries(Object.entries(BUILTIN_NF).map(([k, v]) => [v, +k]));
const argb = (hex: string) => "FF" + hex.replace("#", "").toUpperCase().padStart(6, "0").slice(-6);

function buildStyles(styles: Style[]): { xml: string; xfOf: number[] } {
  const numFmts: string[] = [];
  const fonts = ['<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const borders = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const fontIdx = new Map<string, number>();
  const fillIdx = new Map<string, number>();
  const borderIdx = new Map<string, number>();
  const nfIdx = new Map<string, number>();
  const xfIdx = new Map<string, number>();
  const xfOf = styles.map((st) => {
    let nfId = 0;
    if (st.nf && st.nf !== "General") {
      if (BUILTIN_ID[st.nf] !== undefined) nfId = BUILTIN_ID[st.nf];
      else {
        let id = nfIdx.get(st.nf);
        if (id === undefined) {
          id = 164 + numFmts.length;
          numFmts.push(`<numFmt numFmtId="${id}" formatCode="${xml(st.nf)}"/>`);
          nfIdx.set(st.nf, id);
        }
        nfId = id;
      }
    }
    let fontId = 0;
    if (st.b || st.i || st.u || st.s || st.color) {
      const f = `<font>${st.b ? "<b/>" : ""}${st.i ? "<i/>" : ""}${st.s ? "<strike/>" : ""}${st.u ? "<u/>" : ""}<sz val="11"/>${st.color ? `<color rgb="${argb(st.color)}"/>` : '<color theme="1"/>'}<name val="Calibri"/><family val="2"/><scheme val="minor"/></font>`;
      let i = fontIdx.get(f);
      if (i === undefined) {
        i = fonts.length;
        fonts.push(f);
        fontIdx.set(f, i);
      }
      fontId = i;
    }
    let fillId = 0;
    if (st.fill) {
      const f = `<fill><patternFill patternType="solid"><fgColor rgb="${argb(st.fill)}"/><bgColor indexed="64"/></patternFill></fill>`;
      let i = fillIdx.get(f);
      if (i === undefined) {
        i = fills.length;
        fills.push(f);
        fillIdx.set(f, i);
      }
      fillId = i;
    }
    let borderId = 0;
    if (st.bt || st.br || st.bb || st.bl) {
      const side = (n: string, c?: string) => (c ? `<${n} style="thin"><color rgb="${argb(c)}"/></${n}>` : `<${n}/>`);
      const f = `<border>${side("left", st.bl)}${side("right", st.br)}${side("top", st.bt)}${side("bottom", st.bb)}<diagonal/></border>`;
      let i = borderIdx.get(f);
      if (i === undefined) {
        i = borders.length;
        borders.push(f);
        borderIdx.set(f, i);
      }
      borderId = i;
    }
    const align = st.ha || st.va || st.wrap ? `<alignment${st.ha ? ` horizontal="${st.ha}"` : ""}${st.va ? ` vertical="${st.va === "middle" ? "center" : st.va}"` : ""}${st.wrap ? ' wrapText="1"' : ""}/>` : "";
    const x = `<xf numFmtId="${nfId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"${nfId ? ' applyNumberFormat="1"' : ""}${fontId ? ' applyFont="1"' : ""}${fillId ? ' applyFill="1"' : ""}${borderId ? ' applyBorder="1"' : ""}${align ? ' applyAlignment="1">' + align + "</xf>" : "/>"}`;
    if (x === xfs[0]) return 0;
    let i = xfIdx.get(x);
    if (i === undefined) {
      i = xfs.length;
      xfs.push(x);
      xfIdx.set(x, i);
    }
    return i;
  });
  const out =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    (numFmts.length ? `<numFmts count="${numFmts.length}">${numFmts.join("")}</numFmts>` : "") +
    `<fonts count="${fonts.length}">${fonts.join("")}</fonts>` +
    `<fills count="${fills.length}">${fills.join("")}</fills>` +
    `<borders count="${borders.length}">${borders.join("")}</borders>` +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="0"/><tableStyles count="0" defaultTableStyle="TableStyleMedium9" defaultPivotStyle="PivotStyleLight16"/></styleSheet>';
  return { xml: out, xfOf };
}

async function injectXlsxStyles(bytes: Uint8Array, book: BookData): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(bytes);
  const { xml: stylesXml, xfOf } = buildStyles(book.styles);
  zip.file("xl/styles.xml", stylesXml);
  for (let i = 0; i < book.sheets.length; i++) {
    const sd = book.sheets[i];
    const p = `xl/worksheets/sheet${i + 1}.xml`;
    const f = zip.file(p);
    if (!f) continue;
    let x = await f.async("string");
    const want = new Map<string, number>();
    for (const [r, c, , , s] of sd.cells) if (s >= 0 && xfOf[s]) want.set(a1(r, c), xfOf[s]);
    x = x.replace(/<c\b([^>]*?)(\/?)>/g, (_m, attrs: string, close: string) => {
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1] ?? "";
      const rest = attrs.replace(/\s+s="\d+"/, "");
      const s = want.get(ref);
      return `<c${rest}${s ? ` s="${s}"` : ""}${close}>`;
    });
    if (sd.freezeR || sd.freezeC) {
      const tl = a1(sd.freezeR, sd.freezeC);
      const pane = `<pane${sd.freezeC ? ` xSplit="${sd.freezeC}"` : ""}${sd.freezeR ? ` ySplit="${sd.freezeR}"` : ""} topLeftCell="${tl}" activePane="${sd.freezeR && sd.freezeC ? "bottomRight" : sd.freezeR ? "bottomLeft" : "topRight"}" state="frozen"/>`;
      const view = `<sheetViews><sheetView workbookViewId="0"${i === 0 ? ' tabSelected="1"' : ""}>${pane}</sheetView></sheetViews>`;
      if (/<sheetViews>[\s\S]*?<\/sheetViews>/.test(x)) x = x.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, view);
      else x = x.replace(/(<sheetFormatPr|<cols>|<sheetData)/, view + "$1");
    }
    zip.file(p, x);
  }
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 6 } });
}

// ---------- text exports (main thread too) ----------

export function rectOfSheet(sd: SheetData): Rect {
  let r2 = -1;
  let c2 = -1;
  for (const [r, c, v, f] of sd.cells) {
    if (v === null && f === null) continue;
    if (r > r2) r2 = r;
    if (c > c2) c2 = c;
  }
  return { r1: 0, c1: 0, r2, c2 };
}
