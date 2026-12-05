// Block[] -> .docx (Office Open XML), written by hand with JSZip. Opens in Word, LibreOffice and Google Docs.
import type JSZipT from "jszip";
import { dataUrlToBytes, HIGHLIGHTS, imageSize, Marks, mmToTwip, PageSettings, sniffImage, xesc } from "./dom";
import type { Block, Cell, Para, Run } from "./model";
import { BASE_FONT, BASE_LH, BASE_SIZE, LINK_COLOR, PSTYLES } from "./styles";

export type LoadedImage = { bytes: Uint8Array; mime: string };
export type ImageLoader = (src: string) => Promise<LoadedImage | null>;
export type DocMeta = { title?: string };

const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
const HL_BY_HEX = Object.fromEntries(Object.entries(HIGHLIGHTS).map(([k, v]) => [v, k]));
const hex6 = (c: string) => c.replace("#", "").toUpperCase();
const EMU = 9525;

/** Default loader: data: URLs only (the browser build passes one that also fetches blob:/http and converts WebP/SVG to PNG). */
export const dataUrlLoader: ImageLoader = async (src) => {
  const d = dataUrlToBytes(src);
  return d ? { bytes: d.bytes, mime: sniffImage(d.bytes) ?? d.mime } : null;
};

class Ctx {
  rels: string[] = [];
  media: { name: string; bytes: Uint8Array }[] = [];
  relSeq = 10;
  picSeq = 0;
  nums: string[] = [];
  abstracts: string[] = [];
  listNum = new Map<number, number>();
  exts = new Set<string>();
  imgCache = new Map<string, { rid: string; w: number; h: number } | null>();
  constructor(public page: PageSettings, public load: ImageLoader) {}
  rel(type: string, target: string, external = false) {
    const id = `rId${++this.relSeq}`;
    this.rels.push(`<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${xesc(target)}"${external ? ' TargetMode="External"' : ""}/>`);
    return id;
  }
  get contentWidthPx() {
    return ((this.page.w - this.page.ml - this.page.mr) / 25.4) * 96;
  }
}

function lvlXml(i: number, fmt: string, text: string, start = 1) {
  return `<w:lvl w:ilvl="${i}"><w:start w:val="${start}"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${xesc(text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
}
const BULLETS = ["\u2022", "\u25E6", "\u25AA"];
const ORD_FMT = ["decimal", "lowerLetter", "lowerRoman"];
const FMT_MAP: Record<string, string> = { "lower-alpha": "lowerLetter", "upper-alpha": "upperLetter", "lower-roman": "lowerRoman", "upper-roman": "upperRoman" };

function numIdFor(ctx: Ctx, p: Para): number {
  const l = p.list!;
  const key = l.type === "ol" ? l.id : -1;
  const have = ctx.listNum.get(key);
  if (have) return have;
  const absId = ctx.abstracts.length;
  const lv: string[] = [];
  for (let i = 0; i < 9; i++) {
    if (l.type === "ol") {
      const fmt = i === 0 && l.fmt ? FMT_MAP[l.fmt] ?? "decimal" : ORD_FMT[i % 3];
      lv.push(lvlXml(i, fmt, `%${i + 1}.`, i === 0 ? l.start ?? 1 : 1));
    } else lv.push(lvlXml(i, "bullet", BULLETS[i % 3]));
  }
  ctx.abstracts.push(`<w:abstractNum w:abstractNumId="${absId}"><w:multiLevelType w:val="hybridMultilevel"/>${lv.join("")}</w:abstractNum>`);
  const numId = ctx.nums.length + 1;
  ctx.nums.push(`<w:num w:numId="${numId}"><w:abstractNumId w:val="${absId}"/></w:num>`);
  ctx.listNum.set(key, numId);
  return numId;
}

function rPr(m: Marks, extra = "") {
  const p: string[] = [];
  if (m.href) p.push('<w:rStyle w:val="Hyperlink"/>');
  else if (m.code) p.push('<w:rStyle w:val="InlineCode"/>');
  if (m.font) p.push(`<w:rFonts w:ascii="${xesc(m.font)}" w:hAnsi="${xesc(m.font)}" w:cs="${xesc(m.font)}" w:eastAsia="${xesc(m.font)}"/>`);
  if (m.b) p.push("<w:b/><w:bCs/>");
  if (m.i) p.push("<w:i/><w:iCs/>");
  if (m.s) p.push("<w:strike/>");
  if (m.color) p.push(`<w:color w:val="${hex6(m.color)}"/>`);
  if (m.size) p.push(`<w:sz w:val="${Math.round(m.size * 2)}"/><w:szCs w:val="${Math.round(m.size * 2)}"/>`);
  if (m.bg && HL_BY_HEX[m.bg.toLowerCase()]) p.push(`<w:highlight w:val="${HL_BY_HEX[m.bg.toLowerCase()]}"/>`);
  if (m.u) p.push('<w:u w:val="single"/>');
  if (m.bg && !HL_BY_HEX[m.bg.toLowerCase()]) p.push(`<w:shd w:val="clear" w:color="auto" w:fill="${hex6(m.bg)}"/>`);
  if (m.sup) p.push('<w:vertAlign w:val="superscript"/>');
  else if (m.sub) p.push('<w:vertAlign w:val="subscript"/>');
  const s = p.join("") + extra;
  return s ? `<w:rPr>${s}</w:rPr>` : "";
}

function textRun(text: string, m: Marks) {
  const parts = text.split("\t");
  const inner = parts.map((t, i) => (i ? "<w:tab/>" : "") + (t ? `<w:t xml:space="preserve">${xesc(t)}</w:t>` : "")).join("");
  return `<w:r>${rPr(m)}${inner}</w:r>`;
}

async function imageRun(ctx: Ctx, src: string, wpx?: number, hpx?: number, alt?: string) {
  let info = ctx.imgCache.get(src);
  if (info === undefined) {
    info = null;
    try {
      const img = await ctx.load(src);
      if (img) {
        const mime = sniffImage(img.bytes) ?? img.mime;
        const ext = { "image/png": "png", "image/jpeg": "jpeg", "image/gif": "gif", "image/bmp": "bmp" }[mime];
        if (ext) {
          const name = `image${ctx.media.length + 1}.${ext}`;
          ctx.media.push({ name, bytes: img.bytes });
          ctx.exts.add(ext);
          const sz = imageSize(img.bytes) ?? { w: 300, h: 200 };
          info = { rid: ctx.rel("image", `media/${name}`), w: sz.w, h: sz.h };
        }
      }
    } catch {
      info = null;
    }
    ctx.imgCache.set(src, info);
  }
  if (!info) return "";
  let w = wpx ?? (hpx ? (hpx * info.w) / info.h : info.w);
  let h = wpx || !hpx ? (w * info.h) / info.w : hpx;
  const max = ctx.contentWidthPx;
  if (w > max) {
    h = (h * max) / w;
    w = max;
  }
  const cx = Math.round(w * EMU),
    cy = Math.round(h * EMU);
  const id = ++ctx.picSeq;
  return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="${id}" name="Picture ${id}" descr="${xesc(alt ?? "")}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Picture ${id}" descr="${xesc(alt ?? "")}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${info.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
}

async function runsXml(ctx: Ctx, runs: Run[], code: boolean) {
  const out: string[] = [];
  let i = 0;
  while (i < runs.length) {
    const r = runs[i];
    const href = "text" in r ? r.m.href : "img" in r ? r.m?.href : undefined;
    if (href) {
      const group: string[] = [];
      while (i < runs.length) {
        const q = runs[i];
        const qh = "text" in q ? q.m.href : "img" in q ? q.m?.href : undefined;
        if (qh !== href) break;
        if ("text" in q) group.push(textRun(q.text, q.m));
        else if ("img" in q) group.push(await imageRun(ctx, q.img.src, q.img.w, q.img.h, q.img.alt));
        i++;
      }
      const attr = href.startsWith("#") ? `w:anchor="${xesc(href.slice(1))}"` : `r:id="${ctx.rel("hyperlink", href, true)}"`;
      out.push(`<w:hyperlink ${attr} w:history="1">${group.join("")}</w:hyperlink>`);
      continue;
    }
    if ("text" in r) out.push(textRun(r.text, code ? { ...r.m, code: false } : r.m));
    else if ("br" in r) out.push("<w:r><w:br/></w:r>");
    else out.push(await imageRun(ctx, r.img.src, r.img.w, r.img.h, r.img.alt));
    i++;
  }
  return out.join("");
}

async function paraXml(ctx: Ctx, p: Para, extraPPr = "") {
  const st = PSTYLES[p.style];
  const pp: string[] = [];
  let prefix = "";
  if (p.list && p.list.type !== "check") pp.push(`<w:pStyle w:val="ListParagraph"/><w:numPr><w:ilvl w:val="${Math.min(8, p.list.level)}"/><w:numId w:val="${numIdFor(ctx, p)}"/></w:numPr>`);
  else if (p.list) {
    pp.push('<w:pStyle w:val="ListParagraph"/>');
    prefix = textRun(p.list.checked ? "\u2612 " : "\u2610 ", {});
  } else if (p.style !== "p") pp.push(`<w:pStyle w:val="${st.id}"/>`);
  if (p.rtl) pp.push("<w:bidi/>");
  if (p.lh) pp.push(`<w:spacing w:line="${Math.round(p.lh * 240)}" w:lineRule="auto"/>`);
  if (p.list?.type === "check") pp.push(`<w:ind w:left="${360 + 720 * p.list.level}" w:hanging="360"/>`);
  else if (p.indent && !p.list) pp.push(`<w:ind w:left="${Math.round(p.indent * 15)}"/>`);
  if (p.align) pp.push(`<w:jc w:val="${p.align === "justify" ? "both" : p.align}"/>`);
  pp.push(extraPPr);
  const ppr = pp.join("");
  return `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${prefix}${await runsXml(ctx, p.runs, p.style === "code")}</w:p>`;
}

type Slot = { cell: Cell; r: number; c: number } | null;
function grid(rows: Cell[][]) {
  const g: Slot[][] = [];
  rows.forEach((row, r) => {
    g[r] ??= [];
    let c = 0;
    for (const cell of row) {
      while (g[r][c]) c++;
      for (let dr = 0; dr < cell.rs && r + dr < rows.length; dr++) {
        g[r + dr] ??= [];
        for (let dc = 0; dc < cell.cs; dc++) g[r + dr][c + dc] = { cell, r, c };
      }
      c += cell.cs;
    }
  });
  const cols = Math.max(1, ...g.map((r) => r.length));
  return { g, cols };
}

async function tableXml(ctx: Ctx, t: Extract<Block, { k: "table" }>, widthTw: number): Promise<string> {
  const { g, cols } = grid(t.rows);
  const colW = Math.floor(widthTw / cols);
  const border = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="8C959F"/>`;
  let x = `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${colW * cols}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${colW}"/>`).join("")}</w:tblGrid>`;
  for (let r = 0; r < g.length; r++) {
    const row = g[r] ?? [];
    const header = t.rows[r]?.length && t.rows[r].every((c) => c.th);
    x += `<w:tr>${header ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}`;
    let c = 0;
    while (c < cols) {
      const s = row[c];
      if (!s) {
        x += `<w:tc><w:tcPr><w:tcW w:w="${colW}" w:type="dxa"/></w:tcPr><w:p/></w:tc>`;
        c++;
        continue;
      }
      const span = s.cell.cs;
      const pr = `<w:tcW w:w="${colW * span}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}`;
      const shd = s.cell.bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex6(s.cell.bg)}"/>` : "";
      if (s.r === r) {
        const vm = s.cell.rs > 1 ? '<w:vMerge w:val="restart"/>' : "";
        const blocks = s.cell.th ? s.cell.blocks.map((b) => (b.k === "p" ? { ...b, runs: b.runs.map((q) => ("text" in q ? { ...q, m: { ...q.m, b: true } } : q)) } : b)) : s.cell.blocks;
        let body = await blocksXml(ctx, blocks, colW * span - 216);
        if (!body.endsWith("</w:p>") && !body.endsWith("<w:p/>")) body += "<w:p/>";
        x += `<w:tc><w:tcPr>${pr}${vm}${shd}</w:tcPr>${body}</w:tc>`;
      } else x += `<w:tc><w:tcPr>${pr}<w:vMerge/>${shd}</w:tcPr><w:p/></w:tc>`;
      c += span;
    }
    x += "</w:tr>";
  }
  return x + "</w:tbl>";
}

async function blocksXml(ctx: Ctx, blocks: Block[], widthTw: number): Promise<string> {
  const out: string[] = [];
  for (const b of blocks) {
    if (b.k === "p") out.push(await paraXml(ctx, b));
    else if (b.k === "hr") out.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="8C959F"/></w:pBdr></w:pPr></w:p>');
    else if (b.k === "pb") out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    else out.push(await tableXml(ctx, b, widthTw));
  }
  return out.join("");
}

function styleXml() {
  const sty = (id: string, name: string, ppr: string, rpr: string, extra = "") =>
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>${extra}<w:qFormat/>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}</w:style>`;
  const parts: string[] = [];
  for (const [k, s] of Object.entries(PSTYLES)) {
    if (k === "p") continue;
    const ppr =
      (k.startsWith("h") ? "<w:keepNext/><w:keepLines/>" : "") +
      (k === "quote" ? '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="D0D7DE"/></w:pBdr>' : "") +
      (s.bg ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex6(s.bg)}"/>` : "") +
      `<w:spacing w:before="${s.before * 20}" w:after="${s.after * 20}"${k === "code" ? ' w:line="240" w:lineRule="auto"' : ""}/>` +
      (s.indent ? `<w:ind w:left="${s.indent * 20}" w:right="${s.indent * 20}"/>` : "") +
      (s.outline != null ? `<w:outlineLvl w:val="${s.outline}"/>` : "");
    const rpr =
      (s.font ? `<w:rFonts w:ascii="${s.font}" w:hAnsi="${s.font}" w:cs="${s.font}"/>` : "") +
      (s.b ? "<w:b/><w:bCs/>" : "") +
      (s.i ? "<w:i/><w:iCs/>" : "") +
      (s.color ? `<w:color w:val="${hex6(s.color)}"/>` : "") +
      `<w:sz w:val="${s.size * 2}"/><w:szCs w:val="${s.size * 2}"/>`;
    parts.push(sty(s.id, s.name, ppr, rpr, k.startsWith("h") ? `<w:uiPriority w:val="9"/>` : ""));
  }
  const n = PSTYLES.p;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${BASE_FONT}" w:hAnsi="${BASE_FONT}" w:cs="${BASE_FONT}" w:eastAsia="${BASE_FONT}"/><w:sz w:val="${BASE_SIZE * 2}"/><w:szCs w:val="${BASE_SIZE * 2}"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="${n.after * 20}" w:line="${Math.round(BASE_LH * 240)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>
${parts.join("\n")}
<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:spacing w:after="40"/><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>
<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>
<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:rPr><w:color w:val="${hex6(LINK_COLOR)}"/><w:u w:val="single"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="InlineCode"><w:name w:val="Inline Code"/><w:basedOn w:val="DefaultParagraphFont"/><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/><w:shd w:val="clear" w:color="auto" w:fill="F3F4F6"/></w:rPr></w:style>
<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>
<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="39"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:left w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:right w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideH w:val="single" w:sz="4" w:space="0" w:color="auto"/><w:insideV w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tblBorders></w:tblPr></w:style>
</w:styles>`;
}

/** Write a .docx. Returns the zip bytes. */
export async function writeDocx(blocks: Block[], page: PageSettings, opts: { load?: ImageLoader; meta?: DocMeta } = {}): Promise<Uint8Array> {
  const JSZip = (await import("jszip")).default as unknown as typeof JSZipT;
  const ctx = new Ctx(page, opts.load ?? dataUrlLoader);
  const widthTw = mmToTwip(page.w - page.ml - page.mr);
  const body = await blocksXml(ctx, blocks, widthTw);
  const land = page.w > page.h;
  const sect = `<w:sectPr><w:pgSz w:w="${mmToTwip(page.w)}" w:h="${mmToTwip(page.h)}"${land ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${mmToTwip(page.mt)}" w:right="${mmToTwip(page.mr)}" w:bottom="${mmToTwip(page.mb)}" w:left="${mmToTwip(page.ml)}" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>`;
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document ${NS}><w:body>${body}${sect}</w:body></w:document>`;
  const zip = new JSZip();
  const imgTypes = [...ctx.exts].map((e) => `<Default Extension="${e}" ContentType="image/${e}"/>`).join("");
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${imgTypes}<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`,
  );
  const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xesc(opts.meta?.title ?? "")}</dc:title><dc:creator></dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`,
  );
  zip.file(
    "docProps/app.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Nifkit Word editor</Application></Properties>`,
  );
  zip.file("word/document.xml", doc);
  zip.file("word/styles.xml", styleXml());
  zip.file(
    "word/settings.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:settings ${NS}><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
  );
  zip.file(
    "word/numbering.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:numbering ${NS}>${ctx.abstracts.join("")}${ctx.nums.join("")}</w:numbering>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${ctx.rels.join("")}</Relationships>`,
  );
  for (const m of ctx.media) zip.file(`word/media/${m.name}`, m.bytes);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
