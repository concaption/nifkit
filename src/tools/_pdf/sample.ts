// Sample files for the "Try a sample" button of every PDF tool (pdf and pdf-2 packs).
// Everything is generated in the browser on click: PDFs with pdf-lib, images with a canvas,
// DOCX and PPTX as small Office Open XML zips with jszip. Nothing is fetched.
import { loadPdfLib } from "./core";

export type SampleOpts = {
  /** Number of pages (1-12). Default 4. */
  pages?: number;
  /** Insert an empty page as page 3 (for blank-page removal). */
  blank?: boolean;
  /** Add fillable form fields on page 1 (name, email, checkbox, dropdown). */
  form?: boolean;
  /** Embed a small CSV attachment. */
  attach?: boolean;
  /** Put a large photo (JPEG) on page 1 so compression has something to do. */
  photo?: boolean;
  /** 1 = a slightly edited copy (other numbers, one extra paragraph) for compare tools. */
  variant?: 0 | 1;
  /** Title on page 1, also used for the file name. */
  title?: string;
  /** Different accent colours per document (merge samples). */
  hue?: number;
  /** Open password: the sample is encrypted (AES-256) with it. */
  password?: string;
  /** Restriction-only protection: opens without a password, but copying, editing and printing are blocked. */
  restrict?: boolean;
  /** Page numbers to print in the coloured band instead of 1..n (for front/back scan samples). */
  labels?: number[];
  /** Page size in points. Default A4 portrait. */
  size?: [number, number];
  /** Add a highlight and a sticky note (for flatten). */
  comments?: boolean;
  file?: string;
};

const LOREM = [
  "Revenue grew steadily through the quarter, led by the new self-serve plan and a strong month of renewals.",
  "Support response times improved after the team moved to a shared inbox with clear ownership for each request.",
  "Next quarter focuses on onboarding: fewer steps to the first result, better defaults and a short guided tour.",
  "Costs stayed flat. Hosting moved to a cheaper region and two unused subscriptions were cancelled.",
  "Customer feedback asked for exports, a dark mode and faster search. All three are planned for the spring release.",
];

const PAGE_TITLES = ["Summary", "Highlights", "Numbers", "Next steps", "Team notes", "Appendix A", "Appendix B", "Appendix C", "Appendix D", "Appendix E", "Appendix F", "Appendix G"];

function hsl(h: number, s: number, l: number): [number, number, number] {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)];
}

/** A photo-like JPEG drawn on a canvas (sky, hills, sun). */
export async function samplePhoto(w = 1600, h = 1000, hue = 205, type = "image/jpeg"): Promise<Blob> {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, `hsl(${hue} 70% 62%)`);
  sky.addColorStop(1, `hsl(${(hue + 30) % 360} 80% 88%)`);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "hsl(45 95% 70%)";
  g.beginPath();
  g.arc(w * 0.72, h * 0.3, h * 0.11, 0, Math.PI * 2);
  g.fill();
  for (let i = 0; i < 3; i++) {
    g.fillStyle = `hsl(${(hue + 120 + i * 12) % 360} ${40 + i * 10}% ${42 - i * 9}%)`;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 20) g.lineTo(x, h * (0.55 + i * 0.12) + Math.sin(x / (140 + i * 60) + i * 2) * h * 0.06);
    g.lineTo(w, h);
    g.fill();
  }
  // Grain so the JPEG is a realistic size.
  const img = g.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return new Promise((res) => cv.toBlob((b) => res(b!), type, 0.95));
}

/** Image files for image-to-PDF tools. */
export async function sampleImages(n = 3): Promise<File[]> {
  const out: File[] = [];
  for (let i = 0; i < n; i++) {
    const portrait = i % 2 === 1;
    const b = await samplePhoto(portrait ? 900 : 1400, portrait ? 1300 : 900, (200 + i * 70) % 360);
    out.push(new File([b], `photo-${i + 1}.jpg`, { type: "image/jpeg" }));
  }
  return out;
}

/** The sample PDF as bytes. */
export async function makeSamplePdf(o: SampleOpts = {}): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
  const doc = await PDFDocument.create();
  const title = o.title ?? "Quarterly report";
  doc.setTitle(title);
  doc.setAuthor("Nifkit sample");
  doc.setSubject("Example document generated in your browser");
  doc.setKeywords(["sample", "report"]);
  doc.setCreator("Nifkit");
  doc.setProducer("pdf-lib");
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [W, H] = o.size ?? [595.28, 841.89];
  const n = Math.max(1, Math.min(12, o.pages ?? 4));
  const v = o.variant ?? 0;
  const baseHue = o.hue ?? 230;
  const ink = rgb(0.13, 0.15, 0.2);
  const muted = rgb(0.42, 0.45, 0.52);
  const M = 56;

  const wrap = (text: string, size: number, width: number, f = font) => {
    const lines: string[] = [];
    let line = "";
    for (const w of text.split(" ")) {
      const next = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(next, size) > width && line) {
        lines.push(line);
        line = w;
      } else line = next;
    }
    if (line) lines.push(line);
    return lines;
  };

  let photo: Awaited<ReturnType<typeof doc.embedJpg>> | null = null;
  if (o.photo) photo = await doc.embedJpg(new Uint8Array(await (await samplePhoto(1600, 1000, baseHue - 25)).arrayBuffer()));

  for (let i = 0; i < n; i++) {
    if (o.blank && i === 2) doc.addPage([W, H]);
    const p = doc.addPage([W, H]);
    const num = o.labels?.[i] ?? i + 1;
    const [r, g, b] = hsl((baseHue + (num - 1) * 47) % 360, 65, 52);
    const accent = rgb(r, g, b);
    // Coloured band with a big page number, so pages are easy to tell apart in thumbnails.
    p.drawRectangle({ x: 0, y: H - 120, width: W, height: 120, color: accent });
    p.drawText(String(num), { x: W - M - bold.widthOfTextAtSize(String(num), 64), y: H - 98, size: 64, font: bold, color: rgb(1, 1, 1), opacity: 0.85 });
    p.drawText(i === 0 ? title : PAGE_TITLES[i] ?? `Section ${i + 1}`, { x: M, y: H - 72, size: 26, font: bold, color: rgb(1, 1, 1) });
    p.drawText(i === 0 ? "Acme Studio  -  Q3 2026" : title, { x: M, y: H - 98, size: 11, font, color: rgb(1, 1, 1), opacity: 0.9 });
    let y = H - 160;
    const para = (s: string, size = 11, f = font, color = ink) => {
      for (const l of wrap(s, size, W - 2 * M, f)) {
        p.drawText(l, { x: M, y, size, font: f, color });
        y -= size * 1.5;
      }
      y -= size * 0.6;
    };
    if (i === 0) {
      para(v ? "This quarter went better than planned." : "This quarter went to plan.", 15, bold);
      para(LOREM[0]);
      para(LOREM[1]);
      if (v) para("Added after review: churn fell to 2.1 percent, the lowest this year.");
      para("Contact: jane.doe@example.com  -  +1 (555) 013-2048  -  https://example.com/report", 10, font, muted);
      if (photo) {
        const pw = W - 2 * M;
        const ph = (pw * photo.height) / photo.width;
        p.drawImage(photo, { x: M, y: y - ph, width: pw, height: ph });
        y -= ph + 20;
      }
      if (o.form) {
        y -= 6;
        p.drawText("Feedback form", { x: M, y, size: 13, font: bold, color: ink });
        y -= 26;
        const form = doc.getForm();
        const label = (s: string) => p.drawText(s, { x: M, y: y + 6, size: 10, font, color: muted });
        label("Full name");
        const name = form.createTextField("name");
        name.setText("Jane Doe");
        name.addToPage(p, { x: M + 90, y, width: 220, height: 22, font });
        y -= 32;
        label("Email");
        const em = form.createTextField("email");
        em.addToPage(p, { x: M + 90, y, width: 220, height: 22, font });
        y -= 32;
        label("Plan");
        const dd = form.createDropdown("plan");
        dd.addOptions(["Free", "Pro", "Team"]);
        dd.select("Pro");
        dd.addToPage(p, { x: M + 90, y, width: 120, height: 22, font });
        y -= 32;
        const cb = form.createCheckBox("subscribe");
        cb.check();
        cb.addToPage(p, { x: M + 90, y, width: 16, height: 16 });
        label("Newsletter");
        y -= 30;
      }
      // Small bar chart.
      if (!photo && !o.form) {
        const vals = v ? [42, 58, 51, 77] : [42, 55, 61, 73];
        const ch = 120;
        p.drawText("Monthly revenue (k)", { x: M, y, size: 10, font: bold, color: muted });
        y -= ch + 14;
        vals.forEach((val, k) => {
          const bh = (val / 80) * ch;
          p.drawRectangle({ x: M + k * 70, y, width: 44, height: bh, color: accent, opacity: 0.25 + k * 0.2 });
          p.drawText(String(val), { x: M + k * 70 + 12, y: y + bh + 4, size: 9, font, color: ink });
        });
        p.drawLine({ start: { x: M, y }, end: { x: M + 270, y }, thickness: 0.8, color: muted });
        y -= 30;
      }
    } else if (i === 2) {
      para("Key numbers", 15, bold);
      const rows = [
        ["Metric", "Q2", "Q3"],
        ["Revenue", "$118k", v ? "$131k" : "$127k"],
        ["Customers", "1,940", "2,210"],
        ["Churn", "2.8%", v ? "2.1%" : "2.4%"],
        ["NPS", "41", "47"],
      ];
      rows.forEach((row, k) => {
        if (k === 0) p.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 22, color: accent, opacity: 0.15 });
        row.forEach((cell, j) => p.drawText(cell, { x: M + 8 + j * 160, y, size: 11, font: k === 0 ? bold : font, color: ink }));
        y -= 26;
        p.drawLine({ start: { x: M, y: y + 14 }, end: { x: W - M, y: y + 14 }, thickness: 0.4, color: muted, opacity: 0.4 });
      });
      y -= 10;
      para(LOREM[3]);
    } else {
      para(PAGE_TITLES[i] ?? "Notes", 15, bold);
      for (let k = 0; k < 3; k++) para(LOREM[(i + k) % LOREM.length]);
      for (const item of ["Ship the onboarding tour", "Publish the pricing update", "Hire a second support lead"]) {
        p.drawCircle({ x: M + 4, y: y + 4, size: 2.2, color: accent });
        p.drawText(item, { x: M + 16, y, size: 11, font, color: ink });
        y -= 18;
      }
      y -= 10;
      if (i === n - 1) {
        y -= 30;
        p.drawLine({ start: { x: M, y }, end: { x: M + 200, y }, thickness: 0.8, color: muted });
        p.drawText("Signature", { x: M, y: y - 14, size: 9, font, color: muted });
      }
    }
    if (o.comments && i === 0) {
      const { PDFName, PDFString } = await loadPdfLib();
      const ctx = doc.context;
      const hl = ctx.obj({ Type: "Annot", Subtype: "Highlight", Rect: [M - 2, H - 166, M + 220, H - 146], QuadPoints: [M - 2, H - 146, M + 220, H - 146, M - 2, H - 166, M + 220, H - 166], C: [1, 0.9, 0.2], CA: 0.6, Contents: PDFString.of("Nice result") });
      const note = ctx.obj({ Type: "Annot", Subtype: "Text", Rect: [W - M - 24, H - 170, W - M, H - 146], C: [1, 0.8, 0.2], Contents: PDFString.of("Check these numbers with finance."), Name: "Comment" });
      p.node.set(PDFName.of("Annots"), ctx.obj([ctx.register(hl), ctx.register(note)]));
    }
  }
  if (o.attach) {
    const csv = "month,revenue\nJuly,42000\nAugust,55000\nSeptember,61000\n";
    await doc.attach(new TextEncoder().encode(csv), "revenue.csv", { mimeType: "text/csv", description: "Monthly revenue", creationDate: new Date(), modificationDate: new Date() });
  }
  let bytes = await doc.save();
  if (o.password || o.restrict) {
    const { encryptPdf } = await import("../_pdf-2/util");
    const open = !o.password;
    bytes = await encryptPdf(bytes, { user: o.password ?? "", owner: (o.password ?? "sample") + "-owner", perms: { print: open ? "none" : "high", copy: !open, modify: !open, annotate: !open, fillForms: !open, assemble: !open, accessibility: true } });
  }
  return bytes;
}

export async function samplePdf(o: SampleOpts = {}): Promise<File> {
  const bytes = await makeSamplePdf(o);
  const name = o.file ?? `${(o.title ?? "Quarterly report").toLowerCase().replace(/[^a-z0-9]+/g, "-")}${o.variant ? "-v2" : ""}.pdf`;
  return new File([bytes as BlobPart], name, { type: "application/pdf" });
}

/** A `sample` prop for FileDrop: one PDF. */
export const pdfSample = (o: SampleOpts = {}) => () => samplePdf(o).then((f) => [f]);

/** Several short, differently coloured PDFs (merge, Bates, page counter). */
export const pdfSamples = () =>
  Promise.all([
    samplePdf({ title: "Proposal", pages: 3, hue: 230 }),
    samplePdf({ title: "Invoice", pages: 1, hue: 150 }),
    samplePdf({ title: "Appendix", pages: 2, hue: 20, size: [612, 792] }),
  ]);

// ---- Office samples (minimal, valid OOXML) ----

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A short Word document: headings, styled runs, a list-like set of paragraphs and a table. */
export async function sampleDocx(): Promise<File> {
  const JSZip = (await import("jszip")).default;
  const z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  const style = (id: string, name: string, size: number, bold = true) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:rPr>${bold ? "<w:b/>" : ""}<w:sz w:val="${size}"/></w:rPr></w:style>`;
  z.file("word/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:rPr><w:sz w:val="22"/></w:rPr></w:style>${style("Title", "Title", 52)}${style("Heading1", "heading 1", 32)}${style("Heading2", "heading 2", 26)}</w:styles>`);
  const p = (text: string, styleId?: string) => `<w:p>${styleId ? `<w:pPr><w:pStyle w:val="${styleId}"/></w:pPr>` : ""}<w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
  const rich = `<w:p><w:r><w:t xml:space="preserve">Revenue grew </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">12 percent</w:t></w:r><w:r><w:t xml:space="preserve"> while costs stayed </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>flat</w:t></w:r><w:r><w:t>.</w:t></w:r></w:p>`;
  const cell = (s: string, b = false) => `<w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr><w:p><w:r>${b ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t>${esc(s)}</w:t></w:r></w:p></w:tc>`;
  const rows = [["Metric", "Q2", "Q3"], ["Revenue", "$118k", "$127k"], ["Customers", "1,940", "2,210"], ["Churn", "2.8%", "2.4%"]];
  const table = `<w:tbl><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>${rows.map((r, i) => `<w:tr>${r.map((c) => cell(c, i === 0)).join("")}</w:tr>`).join("")}</w:tbl>`;
  const body = [
    p("Quarterly report", "Title"),
    p("Acme Studio, Q3 2026"),
    p("Summary", "Heading1"),
    rich,
    p(LOREM[1]),
    p("Key numbers", "Heading2"),
    table,
    p("Next steps", "Heading1"),
    p(LOREM[2]),
    p(LOREM[4]),
  ].join("");
  z.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`);
  const blob = await z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  return new File([blob], "quarterly-report.docx", { type: blob.type });
}

/** A three-slide PowerPoint deck: title slide, bullet slide, a simple bar chart drawn with shapes. */
export async function samplePptx(): Promise<File> {
  const JSZip = (await import("jszip")).default;
  const z = new JSZip();
  const EMU = 12700; // per point
  const W = 960 * EMU,
    H = 540 * EMU;
  const NS = `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"`;
  let id = 2;
  const box = (x: number, y: number, w: number, h: number, fill: string | null, paras: { text: string; size: number; bold?: boolean; color?: string }[] = [], align = "l") =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id++}" name="s${id}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x * EMU}" y="${y * EMU}"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : "<a:noFill/>"}</p:spPr>${
      paras.length
        ? `<p:txBody><a:bodyPr wrap="square" anchor="t"/><a:lstStyle/>${paras.map((q) => `<a:p><a:pPr algn="${align}"/><a:r><a:rPr lang="en-US" sz="${q.size * 100}" b="${q.bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${q.color ?? "1F2937"}"/></a:solidFill></a:rPr><a:t>${esc(q.text)}</a:t></a:r></a:p>`).join("")}</p:txBody>`
        : ""
    }</p:sp>`;
  const slide = (shapes: string, bg = "FFFFFF") => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="${bg}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld></p:sld>`;
  const slides = [
    slide(box(60, 180, 840, 90, null, [{ text: "Quarterly review", size: 54, bold: true, color: "FFFFFF" }]) + box(60, 280, 840, 50, null, [{ text: "Acme Studio  -  Q3 2026", size: 24, color: "C7D2FE" }]), "3730A3"),
    slide(
      box(0, 0, 960, 90, "4F46E5", [{ text: "Highlights", size: 32, bold: true, color: "FFFFFF" }]) +
        box(60, 130, 840, 340, null, ["Revenue up 12 percent", "2,210 customers, 270 new", "Churn down to 2.4 percent", "Onboarding tour ships in October"].map((text) => ({ text: `•  ${text}`, size: 26 }))),
    ),
    slide(
      box(0, 0, 960, 90, "0F766E", [{ text: "Monthly revenue", size: 32, bold: true, color: "FFFFFF" }]) +
        [42, 55, 61, 73].map((v, i) => box(150 + i * 180, 470 - v * 4.5, 110, v * 4.5, ["99F6E4", "5EEAD4", "2DD4BF", "14B8A6"][i], [{ text: `${v}k`, size: 18, bold: true }], "ctr")).join("") +
        box(130, 472, 700, 2, "64748B"),
    ),
  ];
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`);
  z.file("ppt/_rels/presentation.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${slides.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`).join("")}</Relationships>`);
  z.file("ppt/presentation.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation ${NS}><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${W}" cy="${H}"/><p:notesSz cx="${H}" cy="${W}"/></p:presentation>`);
  slides.forEach((s, i) => {
    z.file(`ppt/slides/slide${i + 1}.xml`, s);
    z.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`);
  });
  const blob = await z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  return new File([blob], "quarterly-review.pptx", { type: blob.type });
}
