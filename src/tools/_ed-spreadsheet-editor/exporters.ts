// Text exports built from the live workbook (current sheet): CSV, TSV, JSON, HTML table, print, clipboard.
import { colName, inRect, type Rect } from "./addr";
import type { Book, Sheet } from "./engine";
import { isDateFormat } from "./numfmt";
import { isErr, type Scalar } from "./types";

export function usedRect(book: Book, s: Sheet): Rect {
  return { r1: 0, c1: 0, r2: Math.max(0, book.usedRows(s) - 1), c2: Math.max(0, book.usedCols(s) - 1) };
}

function quote(v: string, delim: string) {
  return /["\n\r]/.test(v) || v.includes(delim) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toDelimited(book: Book, s: Sheet, delim: string, rect = usedRect(book, s), skipHidden = false): string {
  const lines: string[] = [];
  for (let r = rect.r1; r <= rect.r2; r++) {
    if (skipHidden && s.hidden.has(r)) continue;
    const row: string[] = [];
    for (let c = rect.c1; c <= rect.c2; c++) row.push(quote(book.display(s.id, r, c).text, delim));
    lines.push(row.join(delim));
  }
  return lines.join("\r\n");
}

/** Clipboard flavour: tabs, quotes only when needed (Excel/Sheets style). */
export function toTsv(book: Book, s: Sheet, rect: Rect): string {
  const lines: string[] = [];
  for (let r = rect.r1; r <= rect.r2; r++) {
    if (s.hidden.has(r)) continue;
    const row: string[] = [];
    for (let c = rect.c1; c <= rect.c2; c++) {
      const t = book.display(s.id, r, c).text;
      row.push(/[\t\n"]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
    }
    lines.push(row.join("\t"));
  }
  return lines.join("\n");
}

function jsonValue(book: Book, s: Sheet, r: number, c: number): Scalar | string {
  const v = book.value(s.id, r, c);
  if (isErr(v)) return v.e;
  if (typeof v === "number" && isDateFormat(book.get(s.id, r, c)?.s?.nf)) return book.display(s.id, r, c).text;
  return v;
}

/** First row = keys, other rows = objects. */
export function toJson(book: Book, s: Sheet): string {
  const rect = usedRect(book, s);
  const keys: string[] = [];
  const used = new Set<string>();
  for (let c = rect.c1; c <= rect.c2; c++) {
    let k = book.display(s.id, rect.r1, c).text || colName(c);
    while (used.has(k)) k += "_";
    used.add(k);
    keys.push(k);
  }
  const out: Record<string, unknown>[] = [];
  for (let r = rect.r1 + 1; r <= rect.r2; r++) {
    const o: Record<string, unknown> = {};
    let any = false;
    keys.forEach((k, i) => {
      const v = jsonValue(book, s, r, rect.c1 + i);
      o[k] = v;
      if (v !== null && v !== "") any = true;
    });
    if (any) out.push(o);
  }
  return JSON.stringify(out, null, 2);
}

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** HTML table with inline styles (merges become colspan/rowspan). */
export function toHtmlTable(book: Book, s: Sheet, rect = usedRect(book, s)): string {
  const rows: string[] = [];
  const covered = (r: number, c: number) => s.merges.some((m) => inRect(m, r, c) && !(m.r1 === r && m.c1 === c));
  for (let r = rect.r1; r <= rect.r2; r++) {
    if (s.hidden.has(r)) continue;
    const tds: string[] = [];
    for (let c = rect.c1; c <= rect.c2; c++) {
      if (covered(r, c)) continue;
      const d = book.display(s.id, r, c);
      const st = book.get(s.id, r, c)?.s;
      const css: string[] = [`text-align:${d.align}`];
      if (st?.b) css.push("font-weight:bold");
      if (st?.i) css.push("font-style:italic");
      if (st?.u || st?.s) css.push(`text-decoration:${[st.u && "underline", st.s && "line-through"].filter(Boolean).join(" ")}`);
      if (d.color || st?.color) css.push(`color:${d.color ?? st!.color}`);
      if (st?.fill) css.push(`background:${st.fill}`);
      if (st?.wrap) css.push("white-space:pre-wrap");
      if (st?.va) css.push(`vertical-align:${st.va}`);
      for (const [k, side] of [["bt", "top"], ["br", "right"], ["bb", "bottom"], ["bl", "left"]] as const) if (st?.[k]) css.push(`border-${side}:1px solid ${st[k]}`);
      const m = s.merges.find((x) => x.r1 === r && x.c1 === c);
      const span = m ? `${m.c2 > m.c1 ? ` colspan="${m.c2 - m.c1 + 1}"` : ""}${m.r2 > m.r1 ? ` rowspan="${m.r2 - m.r1 + 1}"` : ""}` : "";
      tds.push(`<td${span} style="${css.join(";")}">${esc(d.text).replace(/\n/g, "<br>")}</td>`);
    }
    rows.push(`<tr>${tds.join("")}</tr>`);
  }
  return `<table style="border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:13px">\n${rows.join("\n")}\n</table>`;
}

export function toHtmlDoc(book: Book, s: Sheet): string {
  return `<!doctype html>\n<html><head><meta charset="utf-8"><title>${esc(s.name)}</title><style>td{border:1px solid #d0d5dd;padding:3px 6px}</style></head><body>\n${toHtmlTable(book, s)}\n</body></html>\n`;
}

/** Print the current sheet through a hidden iframe. */
export function printSheet(book: Book, s: Sheet) {
  const f = document.createElement("iframe");
  f.style.cssText = "position:fixed;width:0;height:0;border:0;inset-inline-start:-9999px";
  document.body.appendChild(f);
  const doc = f.contentDocument!;
  doc.open();
  doc.write(toHtmlDoc(book, s).replace("</style>", "@page{margin:12mm}body{margin:0}</style>"));
  doc.close();
  setTimeout(() => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 1000);
  }, 50);
}
