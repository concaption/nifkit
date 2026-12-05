// Sample PDFs for the pdf-6 tools, generated in the browser (pdf-lib is passed in, so node tests can build them too).
type PdfLib = typeof import("pdf-lib");

/** A two-page article with headings, lists, code, a table, a link and a running footer. */
export async function buildMdSample(lib: PdfLib): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFString } = lib;
  const doc = await PDFDocument.create();
  doc.setTitle("Getting started with Nifkit");
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ital = await doc.embedFont(StandardFonts.HelveticaOblique);
  const mono = await doc.embedFont(StandardFonts.Courier);
  const W = 595.28,
    H = 841.89,
    M = 64;
  const ink = rgb(0.12, 0.13, 0.17);
  const grey = rgb(0.45, 0.47, 0.52);
  const pages = [doc.addPage([W, H]), doc.addPage([W, H])];
  let p = pages[0];
  let y = H - 90;
  const wrap = (text: string, size: number, f = reg, width = W - 2 * M) => {
    const out: string[] = [];
    let line = "";
    for (const w of text.split(" ")) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = w;
      } else line = next;
    }
    if (line) out.push(line);
    return out;
  };
  const text = (s: string, x: number, size: number, f = reg, color = ink) => p.drawText(s, { x, y, size, font: f, color });
  const para = (s: string, size = 11, f = reg) => {
    for (const l of wrap(s, size, f)) {
      text(l, M, size, f);
      y -= size * 1.45;
    }
    y -= size * 0.7;
  };
  const heading = (s: string, size: number) => {
    y -= size * 0.4;
    text(s, M, size, bold);
    y -= size * 1.6;
  };

  heading("Getting started with Nifkit", 24);
  // A paragraph with bold and italic words drawn as separate runs.
  const parts: [string, typeof reg][] = [
    ["Nifkit is a set of ", reg],
    ["free browser tools", bold],
    [" that run on your device, so they are ", reg],
    ["safe", ital],
    [" for private files.", reg],
  ];
  let x = M;
  for (const [s, f] of parts) {
    text(s, x, 11, f);
    x += f.widthOfTextAtSize(s, 11);
  }
  y -= 11 * 2.2;
  para("This sample shows what the converter can recognise: headings by size, paragraphs that wrap across lines, lists, a code block, a table, links and a footer that repeats on every page and is left out of the result.");

  heading("Why convert PDF to Markdown", 16);
  for (const item of ["Edit the text in any editor or wiki.", "Feed clean text to search or AI tools.", "Keep headings and lists without the page layout."]) {
    text("•", M + 6, 11);
    text(item, M + 20, 11);
    y -= 17;
  }
  y -= 8;
  heading("Steps", 13);
  ["Drop a PDF on the page.", "Check the preview on the right.", "Copy the Markdown or download the .md file."].forEach((s, i) => {
    text(`${i + 1}.`, M + 4, 11);
    text(s, M + 20, 11);
    y -= 17;
  });
  y -= 8;
  para("Long words at the end of a line are joined back together when the PDF split them with a hyphen, like this infor-");
  y += 11 * 0.7;
  para("mation sentence.");

  // Second page.
  p = pages[1];
  y = H - 90;
  heading("Example code", 16);
  for (const l of ["function greet(name) {", "  return `Hello, ${name}!`;", "}"]) {
    text(l, M + 10, 10, mono);
    y -= 14;
  }
  y -= 14;
  heading("Plans compared", 16);
  const rows = [
    ["Plan", "Tools", "Price"],
    ["Free", "All", "0"],
    ["Team", "All plus sharing", "0"],
  ];
  for (const [k, r] of rows.entries()) {
    r.forEach((cell, j) => text(cell, M + j * 150, 11, k === 0 ? bold : reg));
    y -= 20;
  }
  y -= 14;
  para("Read more on the website or send feedback any time.");
  // A link over "the website".
  const lx = M + reg.widthOfTextAtSize("Read more on ", 11);
  const lw = reg.widthOfTextAtSize("the website", 11);
  const ly = y + 11 * 2.15;
  const annot = doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [lx, ly - 2, lx + lw, ly + 10], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of("https://nifkit.com") } });
  p.node.set(PDFName.of("Annots"), doc.context.obj([doc.context.register(annot)]));

  pages.forEach((pg, i) => {
    pg.drawText("Nifkit sample document", { x: M, y: 36, size: 9, font: reg, color: grey });
    pg.drawText(`Page ${i + 1} of ${pages.length}`, { x: W - M - 60, y: 36, size: 9, font: reg, color: grey });
  });
  return doc.save();
}

/** An image-only "scan": one JPEG per page, no text layer (for OCR PDF). */
export async function buildScanSample(lib: PdfLib, jpgs: { bytes: Uint8Array; w: number; h: number }[]): Promise<Uint8Array> {
  const doc = await lib.PDFDocument.create();
  doc.setTitle("Scanned note");
  for (const j of jpgs) {
    const img = await doc.embedJpg(j.bytes);
    // A4 width, height from the image's aspect ratio.
    const W = 595.28,
      H = (W * j.h) / j.w;
    doc.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
  }
  return doc.save();
}
