// Document model -> .docx (Office Open XML) written by hand with jszip. Opens in Word, Google Docs,
// LibreOffice and Pages. Headings use the built-in Heading 1-3 styles so the navigation pane works.
import type { Block, Run } from "./layout";

export type DocxOpts = {
  title: string;
  font: string; // "" = Word default (Calibri)
  pageW: number; // points
  pageH: number;
  margin: number; // points
  /** PNG bytes per page number, for "img" blocks. */
  images: Map<number, Uint8Array>;
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "");
const tw = (pt: number) => Math.round(pt * 20); // twips
const EMU = 12700; // per point

function run(r: Run, rtl: boolean) {
  const pr = [r.b ? "<w:b/><w:bCs/>" : "", r.i ? "<w:i/><w:iCs/>" : "", r.size ? `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>` : "", rtl ? "<w:rtl/>" : ""].join("");
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`;
}

const jc = (a: string, rtl: boolean) => (a === "center" ? `<w:jc w:val="center"/>` : a === "end" ? `<w:jc w:val="${rtl ? "left" : "right"}"/>` : "");

function para(runs: Run[], o: { style?: string; rtl: boolean; align?: string; num?: number; keepNext?: boolean }) {
  const pr = [o.style ? `<w:pStyle w:val="${o.style}"/>` : "", o.keepNext ? "<w:keepNext/>" : "", o.num ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${o.num}"/></w:numPr>` : "", o.rtl ? "<w:bidi/>" : "", jc(o.align ?? "start", o.rtl)].join("");
  return `<w:p>${pr ? `<w:pPr>${pr}</w:pPr>` : ""}${runs.map((r) => run(r, o.rtl)).join("")}</w:p>`;
}

function table(rows: Run[][][], header: boolean, rtl: boolean, width: number) {
  const cols = rows[0]?.length ?? 1;
  const cw = Math.floor(tw(width) / cols);
  const border = `<w:top w:val="single" w:sz="4" w:color="BFBFBF"/><w:left w:val="single" w:sz="4" w:color="BFBFBF"/><w:bottom w:val="single" w:sz="4" w:color="BFBFBF"/><w:right w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideH w:val="single" w:sz="4" w:color="BFBFBF"/><w:insideV w:val="single" w:sz="4" w:color="BFBFBF"/>`;
  const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${cw}"/>`).join("")}</w:tblGrid>`;
  const body = rows
    .map((r, i) => {
      const head = header && i === 0;
      const cells = r
        .map((c) => {
          const runs = head ? c.map((x) => ({ ...x, b: true })) : c;
          return `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/>${head ? `<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>` : ""}</w:tcPr>${para(runs, { rtl, style: "TableText" })}</w:tc>`;
        })
        .join("");
      return `<w:tr>${head ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${cells}</w:tr>`;
    })
    .join("");
  return `<w:tbl><w:tblPr><w:tblW w:w="${cw * cols}" w:type="dxa"/>${rtl ? "<w:bidiVisual/>" : ""}<w:tblBorders>${border}</w:tblBorders><w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>${grid}${body}</w:tbl><w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`;
}

function image(rid: string, id: number, wPt: number, hPt: number) {
  const cx = Math.round(wPt * EMU),
    cy = Math.round(hPt * EMU);
  return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="0"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Page ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="page-${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

function styles(font: string) {
  const f = font ? `<w:rFonts w:ascii="${esc(font)}" w:hAnsi="${esc(font)}" w:cs="${esc(font)}" w:eastAsia="${esc(font)}"/>` : `<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi" w:eastAsiaTheme="minorEastAsia"/>`;
  const fallback = font ? "" : `<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Arial"/>`;
  const h = (n: number, size: number, before: number, color: string) =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${before}" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:color w:val="${color}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${fallback || f}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr>${f}</w:rPr></w:style>${h(1, 36, 360, "1F2937")}${h(2, 30, 280, "1F2937")}${h(3, 25, 220, "374151")}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="60"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
}

function numbering(lists: { id: number; ordered: boolean }[]) {
  const lvl = (ordered: boolean) =>
    ordered
      ? `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr></w:lvl>`
      : `<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:hint="default"/></w:rPr></w:lvl>`;
  // One abstract definition per kind; each list gets its own num so ordered lists restart at 1.
  const abs = `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/>${lvl(false)}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="singleLevel"/>${lvl(true)}</w:abstractNum>`;
  const nums = lists.map((l, k) => `<w:num w:numId="${k + 1}"><w:abstractNumId w:val="${l.ordered ? 1 : 0}"/>${l.ordered ? `<w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride>` : ""}</w:num>`).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abs}${nums}</w:numbering>`;
}

export async function buildDocx(blocks: Block[], o: DocxOpts): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const textW = o.pageW - 2 * o.margin;
  const textH = o.pageH - 2 * o.margin;

  // Lists: map model list ids to numbering ids in order of first use.
  const lists: { id: number; ordered: boolean }[] = [];
  const numOf = new Map<number, number>();
  for (const b of blocks)
    if (b.k === "li" && !numOf.has(b.list)) {
      lists.push({ id: b.list, ordered: b.ordered });
      numOf.set(b.list, lists.length);
    }

  const rels: string[] = [
    `<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    `<Relationship Id="rIdNumbering" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>`,
    `<Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>`,
  ];
  const body: string[] = [];
  let imgId = 0;
  let pendingBreak = false;
  for (const b of blocks) {
    if (b.k === "break") {
      pendingBreak = true;
      continue;
    }
    if (pendingBreak) {
      body.push(`<w:p><w:r><w:br w:type="page"/></w:r></w:p>`);
      pendingBreak = false;
    }
    if (b.k === "h") body.push(para(b.runs, { style: `Heading${b.level}`, rtl: b.rtl, align: b.align }));
    else if (b.k === "p") body.push(para(b.runs, { rtl: b.rtl, align: b.align }));
    else if (b.k === "li") body.push(para(b.runs, { style: "ListParagraph", rtl: b.rtl, num: numOf.get(b.list) }));
    else if (b.k === "table") body.push(table(b.rows, b.header, b.rtl, textW));
    else if (b.k === "img") {
      const png = o.images.get(b.page);
      if (!png) continue;
      imgId++;
      const rid = `rIdImg${imgId}`;
      zip.file(`word/media/page-${b.page}.png`, png);
      rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/page-${b.page}.png"/>`);
      const s = Math.min(textW / b.w, (textH - 4) / b.h);
      body.push(image(rid, imgId, b.w * s, b.h * s));
    }
  }
  if (!body.length) body.push("<w:p/>");

  const landscape = o.pageW > o.pageH;
  const sect = `<w:sectPr><w:pgSz w:w="${tw(o.pageW)}" w:h="${tw(o.pageH)}"${landscape ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${tw(o.margin)}" w:right="${tw(o.margin)}" w:bottom="${tw(o.margin)}" w:left="${tw(o.margin)}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>`;
  const ns = `xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${ns}><w:body>${body.join("")}${sect}</w:body></w:document>`);
  zip.file("word/styles.xml", styles(o.font));
  zip.file("word/numbering.xml", numbering(lists));
  zip.file("word/settings.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:defaultTabStop w:val="720"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`);
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join("")}</Relationships>`);
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(o.title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
  );
  zip.file("docProps/app.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Nifkit</Application></Properties>`);
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", compression: "DEFLATE" });
}
