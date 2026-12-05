// Draw laid-out spreadsheet pages with pdf-lib (passed in, so node tests can run it too).
import { layoutSheet, type Layout } from "./sheetlayout";

type PdfLib = typeof import("pdf-lib");

export type SheetIn = { name: string; rows: string[][] };
export type SheetPdfOpts = {
  pageW: number;
  pageH: number;
  margin?: number;
  header?: boolean;
  gridlines?: boolean;
  zebra?: boolean;
  /** Sheet name at the top of every page. */
  title?: boolean;
  /** Page numbers in the footer. */
  pageNumbers?: boolean;
  minFont?: number;
  maxFont?: number;
  /** "Page {n} of {m}" style label; {n} and {m} are replaced. */
  pageLabel?: string;
};

export async function sheetsToPdf(lib: PdfLib, sheets: SheetIn[], o: SheetPdfOpts) {
  const { PDFDocument, StandardFonts, rgb } = lib;
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(reg.getCharacterSet());
  const missing = new Set<string>();
  // Helvetica covers Latin-1 and a few extras (WinAnsi); anything else is replaced and reported.
  const clean = (s: string) => {
    let out = "";
    for (const ch of s) {
      const cp = ch.codePointAt(0)!;
      if (ch === "\n" || ok.has(cp)) out += ch;
      else if (cp === 0x09) out += " ";
      else {
        missing.add(ch);
        out += "?";
      }
    }
    return out;
  };
  const measure = (t: string, size: number, b: boolean) => (b ? bold : reg).widthOfTextAtSize(t, size);
  const margin = o.margin ?? 36;
  const titleH = o.title ? 18 : 0;
  const footH = o.pageNumbers ? 16 : 0;
  const ink = rgb(0.1, 0.11, 0.14);
  const grid = rgb(0.75, 0.77, 0.8);
  const headFill = rgb(0.92, 0.93, 0.95);
  const zebraFill = rgb(0.97, 0.975, 0.98);
  const grey = rgb(0.45, 0.47, 0.52);
  const layouts: { sheet: SheetIn; lay: Layout }[] = [];
  for (const sheet of sheets) {
    const rows = sheet.rows.map((r) => r.map((v) => clean(v ?? "")));
    layouts.push({ sheet: { ...sheet, rows }, lay: layoutSheet(rows, measure, { pageW: o.pageW, pageH: o.pageH, margin, header: o.header, top: titleH, bottom: footH, minFont: o.minFont, maxFont: o.maxFont }) });
  }
  const total = layouts.reduce((s, l) => s + l.lay.pages.length, 0);
  let pageNo = 0;
  for (const { sheet, lay } of layouts) {
    const f = lay.font;
    const pad = f * 0.45;
    for (const pg of lay.pages) {
      pageNo++;
      const p = doc.addPage([o.pageW, o.pageH]);
      const Y = (y: number) => o.pageH - y; // layout y runs down from the top
      if (o.title) {
        const name = clean(sheet.name) + (pg.groups > 1 ? `  (${pg.group + 1}/${pg.groups})` : "");
        p.drawText(name, { x: margin, y: Y(margin) - 11, size: 10, font: bold, color: grey });
      }
      for (const cl of pg.cells) {
        const zebra = o.zebra && !cl.header && cl.row % 2 === (o.header === false ? 1 : 0);
        if (cl.header) p.drawRectangle({ x: cl.x, y: Y(cl.y + cl.h), width: cl.w, height: cl.h, color: headFill });
        else if (zebra) p.drawRectangle({ x: cl.x, y: Y(cl.y + cl.h), width: cl.w, height: cl.h, color: zebraFill });
        if (o.gridlines !== false) p.drawRectangle({ x: cl.x, y: Y(cl.y + cl.h), width: cl.w, height: cl.h, borderColor: grid, borderWidth: 0.4 });
        const font = cl.header ? bold : reg;
        cl.lines.forEach((line, i) => {
          if (!line) return;
          const tw = font.widthOfTextAtSize(line, f);
          const x = cl.align === "end" ? cl.x + cl.w - pad - tw : cl.x + pad;
          p.drawText(line, { x, y: Y(cl.y + pad + f * 0.8 + i * f * 1.25), size: f, font, color: ink });
        });
      }
      if (o.pageNumbers) {
        const label = (o.pageLabel ?? "Page {n} of {m}").replace("{n}", String(pageNo)).replace("{m}", String(total));
        const s = clean(label);
        p.drawText(s, { x: o.pageW - margin - reg.widthOfTextAtSize(s, 8), y: margin - 4, size: 8, font: reg, color: grey });
      }
    }
  }
  if (!pageNo) doc.addPage([o.pageW, o.pageH]);
  return { bytes: await doc.save(), missing: [...missing], pages: pageNo, fonts: layouts.map((l) => l.lay.font) };
}
