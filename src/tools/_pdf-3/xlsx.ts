// Spreadsheet writer (.xlsx by hand with jszip) plus CSV/TSV and number parsing shared with the preview.
import type { Sheet } from "./sheets";

export type Dec = "auto" | "dot" | "comma";
/** Number formats: 0 general, 2 "0.00", 3 "#,##0", 4 "#,##0.00", 9 "0%", 10 "0.00%". */
export type Num = { v: number; fmt: 0 | 2 | 3 | 4 | 9 | 10 };

const CURRENCY = /^(?:[$€£¥₹₨₩₱₦]|Rs\.?|PKR|USD|EUR|GBP|INR|SAR|AED|BDT|IDR|BRL|R\$|MXN)\s*/i;
const CURRENCY_END = /\s*(?:[$€£¥₹₨]|PKR|USD|EUR|GBP|INR|SAR|AED|BDT|IDR|BRL|MXN)$/i;

/** A cell that is a number ("1,240.50", "(12.00)", "$127", "91%", "1.234,56"), or null to keep it as text. */
export function parseNumber(raw: string, dec: Dec = "auto"): Num | null {
  let t = raw.trim();
  if (!t || t.length > 24) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) (neg = true), (t = t.slice(1, -1).trim());
  if (t.startsWith("-") || t.startsWith("−")) (neg = !neg), (t = t.slice(1).trim());
  else if (t.startsWith("+")) t = t.slice(1).trim();
  t = t.replace(CURRENCY, "").replace(CURRENCY_END, "");
  if (t.startsWith("-")) (neg = !neg), (t = t.slice(1).trim());
  if (/\d-$/.test(t)) (neg = !neg), (t = t.slice(0, -1));
  const pct = t.endsWith("%");
  if (pct) t = t.slice(0, -1).trim();
  if (!/^[\d.,\s']+$/.test(t) || !/\d/.test(t)) return null;
  t = t.replace(/[\s']/g, "");
  const comma = dec === "comma" || (dec === "auto" && (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) || /^\d+,\d{1,2}$/.test(t)));
  let sep = false,
    frac = false,
    n: number;
  if (comma) {
    if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$/.test(t)) return null;
    sep = t.includes(".");
    frac = t.includes(",");
    n = Number(t.replace(/\./g, "").replace(",", "."));
  } else {
    if (!/^\d{1,3}(,\d{3})+(\.\d+)?$|^\d+(\.\d+)?$|^\.\d+$/.test(t)) return null;
    sep = t.includes(",");
    frac = t.includes(".");
    n = Number(t.replace(/,/g, ""));
  }
  // Leading zeros (IDs, account and phone numbers) and very long digit runs stay text.
  if (/^0\d/.test(t) || t.replace(/\D/g, "").length > 15 || !Number.isFinite(n)) return null;
  if (neg) n = -n;
  if (pct) return { v: n / 100, fmt: frac ? 10 : 9 };
  return { v: n, fmt: sep ? (frac ? 4 : 3) : frac ? 2 : 0 };
}

export function colName(i: number) {
  let s = "";
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
  return s;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

export type XlsxOpts = { numbers: boolean; dec: Dec; header: boolean; title: string };

/** Style index per number format (see styles.xml below). */
const STYLE: Record<Num["fmt"], number> = { 0: 0, 2: 2, 3: 3, 4: 4, 9: 5, 10: 6 };

function sheetXml(s: Sheet, opts: XlsxOpts) {
  const o = { ...opts, header: opts.header && s.header !== false };
  const width = Math.max(1, ...s.rows.map((r) => r.length));
  const chars = new Array<number>(width).fill(4);
  let rtl = 0,
    ltr = 0;
  // One look per column: if any number in a column has thousands separators or decimals, all of them do.
  const sep = new Array<boolean>(width).fill(false),
    frac = new Array<boolean>(width).fill(false);
  if (o.numbers)
    s.rows.forEach((r, ri) => {
      if (o.header && ri === 0) return;
      r.forEach((v, ci) => {
        const n = v ? parseNumber(v, o.dec) : null;
        if (n && (n.fmt === 3 || n.fmt === 4)) sep[ci] = true;
        if (n && (n.fmt === 2 || n.fmt === 4)) frac[ci] = true;
      });
    });
  const rows = s.rows
    .map((r, ri) => {
      const head = o.header && ri === 0;
      const cells = r
        .map((v, ci) => {
          if (!v) return "";
          chars[ci] = Math.max(chars[ci], [...v].length);
          if (RTL.test(v)) rtl++;
          else ltr++;
          const ref = `${colName(ci)}${ri + 1}`;
          const num = o.numbers && !head ? parseNumber(v, o.dec) : null;
          if (num) {
            const f: Num["fmt"] = num.fmt === 9 || num.fmt === 10 ? num.fmt : sep[ci] ? (frac[ci] ? 4 : 3) : frac[ci] ? 2 : 0;
            return `<c r="${ref}"${STYLE[f] ? ` s="${STYLE[f]}"` : ""}><v>${num.v}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"${head ? ' s="1"' : ""}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  const cols = chars.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(8, c + 2))}" customWidth="1"/>`).join("");
  const freeze = o.header && s.rows.length > 1 ? `<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>` : "";
  const filter = o.header && s.rows.length > 1 ? `<autoFilter ref="A1:${colName(width - 1)}${s.rows.length}"/>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"${rtl > ltr ? ' rightToLeft="1"' : ""}>${freeze}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${rows}</sheetData>${filter}</worksheet>`;
}

export async function buildXlsx(sheets: Sheet[], o: XlsxOpts): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const list = sheets.length ? sheets : [{ name: "Sheet1", rows: [], pages: [] }];
  list.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s, o)));
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${list.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>${
      o.header ? `<definedNames>${list.map((s, i) => (s.rows.length > 1 ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(s.name.replace(/'/g, "''"))}'!$A$1:$${colName(Math.max(1, ...s.rows.map((r) => r.length)) - 1)}$${s.rows.length}</definedName>` : "")).join("")}</definedNames>` : ""
    }</workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  // cellXfs: 0 general, 1 bold header (grey fill), 2 "0.00", 3 "#,##0", 4 "#,##0.00", 5 "0%", 6 "0.00%".
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="9" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  );
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(o.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
  );
  zip.file("docProps/app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Nifkit</Application></Properties>`);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", compression: "DEFLATE" });
}

/** CSV (comma, quoted when needed) or TSV for pasting into a spreadsheet. */
export function toDelimited(rows: string[][], sep: "," | "\t") {
  return rows
    .map((r) =>
      r
        .map((v) => {
          const s = sep === "\t" ? v.replace(/[\t\r\n]+/g, " ") : v;
          return sep === "," && /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(sep),
    )
    .join("\r\n");
}
