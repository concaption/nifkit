// Draws laid-out pages as SVG markup (preview and printing) or as a PDF with pdf-lib (loaded on demand).
import { FAMILY, PAPER, layout, type Doc, type Font, type Page } from "./layout";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const r = (n: number) => Math.round(n * 100) / 100;

export function svgMarkup(p: Page) {
  const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r(p.w)} ${r(p.h)}" width="100%" style="display:block;background:#ffffff" role="img">`, `<rect width="100%" height="100%" fill="#ffffff"/>`];
  for (const it of p.items) {
    if (it.t === "rect") parts.push(`<rect x="${r(it.x)}" y="${r(it.y)}" width="${r(it.w)}" height="${r(it.h)}" fill="${esc(it.fill)}"/>`);
    else if (it.t === "line") parts.push(`<line x1="${r(it.x1)}" y1="${r(it.y1)}" x2="${r(it.x2)}" y2="${r(it.y2)}" stroke="${esc(it.color)}" stroke-width="${r(it.w)}"/>`);
    else
      parts.push(
        `<text x="${r(it.x)}" y="${r(it.y)}" font-family="${esc(FAMILY[it.font])}" font-size="${r(it.size)}"${it.bold ? ' font-weight="700"' : ""}${it.italic ? ' font-style="italic"' : ""} fill="${esc(it.color)}" xml:space="preserve">${esc(it.text)}</text>`,
      );
  }
  parts.push("</svg>");
  return parts.join("");
}

/** Prints the pages through a hidden iframe; "Save as PDF" in the dialog gives a vector PDF in any script. */
export function printPages(pages: Page[], paper: "a4" | "letter", title: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;inset-inline-end:0;bottom:0;";
  document.body.appendChild(frame);
  const d = frame.contentDocument!;
  const { w, h } = PAPER[paper];
  d.open();
  d.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>@page{size:${paper === "letter" ? "letter" : "A4"};margin:0}html,body{margin:0;padding:0;background:#fff}.pg{width:${w}pt;height:${h}pt;overflow:hidden;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}.pg svg{width:${w}pt;height:${h}pt}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${pages.map((p) => `<div class="pg">${svgMarkup(p)}</div>`).join("")}</body></html>`,
  );
  d.close();
  const w2 = frame.contentWindow;
  if (!w2) return frame.remove();
  w2.addEventListener("afterprint", () => setTimeout(() => frame.remove(), 100));
  setTimeout(() => frame.remove(), 120_000);
  setTimeout(() => {
    w2.focus();
    w2.print();
  }, 80);
}

const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
export function encodable(ch: string) {
  const c = ch.codePointAt(0)!;
  return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA.includes(ch);
}

/** Real PDF with the standard Helvetica / Times fonts. Text they cannot encode becomes "?" and `lossy` is set. */
export async function pdfBytes(doc: Doc, title: string, author = ""): Promise<{ bytes: Uint8Array; lossy: boolean }> {
  const { PDFDocument, StandardFonts, rgb, LineCapStyle } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  pdf.setTitle(title);
  if (author) pdf.setAuthor(author);
  pdf.setCreator("Nifkit");
  pdf.setProducer("Nifkit");
  const F = {
    sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
    serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  };
  const fonts = {
    sans: await Promise.all(F.sans.map((f) => pdf.embedFont(f))),
    serif: await Promise.all(F.serif.map((f) => pdf.embedFont(f))),
  };
  const pick = (font: Font, bold: boolean, italic: boolean) => fonts[font][(bold ? 1 : 0) + (italic ? 2 : 0)];
  let lossy = false;
  const safe = (s: string) =>
    [...s.replace(/ | | /g, " ")]
      .map((ch) => {
        if (encodable(ch)) return ch;
        lossy = true;
        return "?";
      })
      .join("");
  const pages = layout(doc, (text, size, bold, italic, font) => pick(font, bold, italic).widthOfTextAtSize(safe(text), size));
  const col = (hex: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    const n = m ? parseInt(m[1], 16) : 0x111827;
    return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  };
  for (const p of pages) {
    const pg = pdf.addPage([p.w, p.h]);
    for (const it of p.items) {
      if (it.t === "rect") pg.drawRectangle({ x: it.x, y: p.h - it.y - it.h, width: it.w, height: it.h, color: col(it.fill) });
      else if (it.t === "line") pg.drawLine({ start: { x: it.x1, y: p.h - it.y1 }, end: { x: it.x2, y: p.h - it.y2 }, thickness: it.w, color: col(it.color), lineCap: LineCapStyle.Butt });
      else pg.drawText(safe(it.text), { x: it.x, y: p.h - it.y, size: it.size, font: pick(it.font, it.bold, it.italic), color: col(it.color) });
    }
  }
  return { bytes: await pdf.save(), lossy };
}
