// Markdown / plain text -> .docx for the docs pack, built on the `docx` package and marked's lexer.
// Both libraries are loaded on demand by buildDocx().
import type * as Docx from "docx";
import type { Token, Tokens } from "marked";

export type PageSize = "a4" | "letter" | "legal" | "a5";
export type DocOptions = {
  font: string;
  size: number; // pt
  headingFont: string;
  accent: string; // hex without #
  codeFont: string;
  page: PageSize;
  landscape: boolean;
  margin: number; // inches
  lineSpacing: number; // 1, 1.15, 1.5, 2
  paragraphSpacing: number; // pt after each paragraph
  title: string;
  justify?: boolean;
};

export const DEFAULT_DOC: DocOptions = {
  font: "Calibri",
  size: 11,
  headingFont: "Calibri",
  accent: "1F3864",
  codeFont: "Consolas",
  page: "a4",
  landscape: false,
  margin: 1,
  lineSpacing: 1.15,
  paragraphSpacing: 8,
  title: "",
};

export const FONTS = ["Calibri", "Arial", "Helvetica", "Times New Roman", "Georgia", "Cambria", "Garamond", "Verdana", "Tahoma", "Trebuchet MS", "Segoe UI", "Aptos", "Courier New", "Consolas"];

// Twips (1/1440 in).
const PAGES: Record<PageSize, [number, number]> = {
  a4: [11906, 16838],
  letter: [12240, 15840],
  legal: [12240, 20160],
  a5: [8391, 11906],
};

type D = typeof Docx;
type Run = Docx.ParagraphChild;
type Fmt = { bold?: boolean; italics?: boolean; strike?: boolean; code?: boolean; link?: string };

async function imageRun(D: D, href: string, alt: string, maxWidthPx: number): Promise<Run | null> {
  const m = /^data:image\/(png|jpe?g|gif|bmp);base64,(.+)$/i.exec(href);
  if (!m) return null;
  try {
    const bin = Uint8Array.from(atob(m[2]), (ch) => ch.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bin]));
    let { width, height } = bmp;
    bmp.close();
    if (width > maxWidthPx) ((height = Math.round((height * maxWidthPx) / width)), (width = maxWidthPx));
    const type = m[1].toLowerCase().replace("jpeg", "jpg") as "png" | "jpg" | "gif" | "bmp";
    return new D.ImageRun({ type, data: bin, transformation: { width, height }, altText: { name: alt || "image", description: alt, title: alt } });
  } catch {
    return null;
  }
}

/** Markdown text -> docx paragraphs and tables. */
async function mdBlocks(D: D, md: string, o: DocOptions, maxImg: number) {
  const { marked } = await import("marked");
  const tokens = marked.lexer(md, { gfm: true });
  const out: (Docx.Paragraph | Docx.Table)[] = [];
  let listInstance = 0;
  const half = (pt: number) => Math.round(pt * 2);

  const inline = async (toks: Token[] | undefined, f: Fmt = {}): Promise<Run[]> => {
    const runs: Run[] = [];
    for (const tk of toks ?? []) {
      const t = tk as Tokens.Generic;
      switch (tk.type) {
        case "strong":
          runs.push(...(await inline(t.tokens, { ...f, bold: true })));
          break;
        case "em":
          runs.push(...(await inline(t.tokens, { ...f, italics: true })));
          break;
        case "del":
          runs.push(...(await inline(t.tokens, { ...f, strike: true })));
          break;
        case "codespan":
          runs.push(new D.TextRun({ text: decode(t.text), font: o.codeFont, shading: { type: D.ShadingType.CLEAR, fill: "F2F2F2", color: "auto" }, bold: f.bold, italics: f.italics }));
          break;
        case "br":
          runs.push(new D.TextRun({ text: "", break: 1 }));
          break;
        case "link": {
          const children = (await inline(t.tokens, { ...f, link: t.href })) as Docx.TextRun[];
          if (/^(https?:|mailto:)/i.test(t.href)) runs.push(new D.ExternalHyperlink({ link: t.href, children }));
          else runs.push(...children);
          break;
        }
        case "image": {
          const img = await imageRun(D, t.href, t.text, maxImg);
          runs.push(img ?? new D.TextRun({ text: `[${t.text || "image"}]`, italics: true, color: "808080" }));
          break;
        }
        case "text":
        case "escape":
          if (t.tokens?.length) runs.push(...(await inline(t.tokens, f)));
          else runs.push(textRun(D, decode(t.text), f, o));
          break;
        case "html":
          // Keep <br> as a line break; other inline HTML is shown as written.
          if (/^<br\s*\/?>$/i.test(t.text.trim())) runs.push(new D.TextRun({ text: "", break: 1 }));
          else runs.push(textRun(D, t.text, f, o));
          break;
        default:
          if ("text" in t) runs.push(textRun(D, decode(String(t.text)), f, o));
      }
    }
    return runs;
  };

  const para = (children: Run[], extra: Partial<Docx.IParagraphOptions> = {}) => new D.Paragraph({ children, alignment: o.justify ? D.AlignmentType.JUSTIFIED : undefined, ...extra });

  const block = async (tk: Token, quoteDepth: number, listLevel: number) => {
    const t = tk as Tokens.Generic;
    const quote = quoteDepth ? { indent: { left: 360 * quoteDepth }, border: { left: { style: D.BorderStyle.SINGLE, size: 12, color: "BFBFBF", space: 8 } } } : {};
    switch (tk.type) {
      case "heading": {
        const levels = [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3, D.HeadingLevel.HEADING_4, D.HeadingLevel.HEADING_5, D.HeadingLevel.HEADING_6];
        out.push(para(await inline(t.tokens), { heading: levels[(t.depth as number) - 1], ...quote }));
        break;
      }
      case "paragraph":
        out.push(para(await inline(t.tokens), quote));
        break;
      case "text":
        out.push(para(await inline(t.tokens ?? [{ type: "text", raw: t.text, text: t.text }] as Token[]), quote));
        break;
      case "code": {
        const lines = String(t.text).split("\n");
        lines.forEach((line, i) =>
          out.push(
            new D.Paragraph({
              children: [new D.TextRun({ text: line || " ", font: o.codeFont, size: half(Math.max(8, o.size - 1.5)) })],
              shading: { type: D.ShadingType.CLEAR, fill: "F4F4F4", color: "auto" },
              spacing: { before: i === 0 ? 120 : 0, after: i === lines.length - 1 ? 160 : 0, line: 240 },
              indent: { left: 200 + 360 * quoteDepth, right: 200 },
            }),
          ),
        );
        break;
      }
      case "blockquote":
        for (const c of t.tokens ?? []) await block(c, quoteDepth + 1, listLevel);
        break;
      case "hr":
        out.push(new D.Paragraph({ children: [], border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: "BFBFBF", space: 1 } }, spacing: { after: 200 } }));
        break;
      case "list": {
        const ordered = t.ordered as boolean;
        const inst = ++listInstance;
        for (const item of t.items as Tokens.ListItem[]) {
          let first = true;
          for (const c of item.tokens) {
            if (c.type === "list") {
              await block(c, quoteDepth, listLevel + 1);
              continue;
            }
            const ct = c as Tokens.Generic;
            const runs = c.type === "text" || c.type === "paragraph" ? await inline(ct.tokens ?? [{ type: "text", raw: ct.text, text: ct.text } as Token]) : [];
            if (c.type !== "text" && c.type !== "paragraph") {
              await block(c, quoteDepth, listLevel);
              continue;
            }
            if (first && item.task) runs.unshift(new D.TextRun({ text: item.checked ? "☑ " : "☐ " }));
            const level = Math.min(8, listLevel);
            out.push(
              para(runs, {
                ...(first
                  ? ordered
                    ? { numbering: { reference: "md-ol", level, instance: inst } }
                    : { numbering: { reference: "md-ul", level } }
                  : { indent: { left: 720 * (level + 1) } }),
                spacing: { after: 60 },
              }),
            );
            first = false;
          }
        }
        break;
      }
      case "table": {
        const head = t.header as Tokens.TableCell[];
        const rows = t.rows as Tokens.TableCell[][];
        const align = (a: string | null) => (a === "center" ? D.AlignmentType.CENTER : a === "right" ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT);
        const border = { style: D.BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
        const cell = async (c: Tokens.TableCell, isHead: boolean) =>
          new D.TableCell({
            children: [new D.Paragraph({ children: await inline(c.tokens, isHead ? { bold: true } : {}), alignment: align(c.align), spacing: { before: 40, after: 40 } })],
            shading: isHead ? { type: D.ShadingType.CLEAR, fill: "F2F2F2", color: "auto" } : undefined,
            margins: { left: 100, right: 100 },
            borders: { top: border, bottom: border, left: border, right: border },
          });
        const tr = [new D.TableRow({ tableHeader: true, children: await Promise.all(head.map((c) => cell(c, true))) })];
        for (const r of rows) tr.push(new D.TableRow({ children: await Promise.all(r.map((c) => cell(c, false))) }));
        out.push(new D.Table({ rows: tr, width: { size: 100, type: D.WidthType.PERCENTAGE } }));
        out.push(new D.Paragraph({ children: [] }));
        break;
      }
      case "html": {
        const text = String(t.text).replace(/<[^>]+>/g, "").trim();
        if (text) out.push(para([textRun(D, decode(text), {}, o)], quote));
        break;
      }
      case "space":
        break;
      default:
        if ("text" in t && String(t.text).trim()) out.push(para([textRun(D, String(t.text), {}, o)], quote));
    }
  };
  for (const tk of tokens) await block(tk, 0, 0);
  return out;
}

function textRun(D: D, text: string, f: Fmt, o: DocOptions) {
  return new D.TextRun({ text, bold: f.bold, italics: f.italics, strike: f.strike, style: f.link ? "Hyperlink" : undefined, font: f.code ? o.codeFont : undefined });
}

function decode(s: string) {
  return s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: "\u00a0" })[e as string] ?? _);
}

/** Plain text -> paragraphs. Blank lines separate paragraphs; single breaks become line breaks or new paragraphs. */
function textBlocks(D: D, text: string, singleBreak: "line" | "paragraph", o: DocOptions) {
  const norm = text.replace(/\r\n?/g, "\n");
  const blocks = singleBreak === "paragraph" ? norm.split("\n") : norm.split(/\n[ \t]*\n/);
  return blocks.map((b) => {
    const lines = b.split("\n");
    const children: Run[] = [];
    lines.forEach((line, i) => {
      // Keep leading spaces and tabs as written.
      const parts = line.split("\t");
      parts.forEach((p, j) => {
        if (j) children.push(new D.TextRun({ text: "", children: [new D.Tab()] }));
        children.push(new D.TextRun({ text: p, break: i > 0 && j === 0 ? 1 : undefined }));
      });
    });
    return new D.Paragraph({ children, alignment: o.justify ? D.AlignmentType.JUSTIFIED : undefined });
  });
}

export async function buildDocx(src: string, mode: "markdown" | "text", o: DocOptions, singleBreak: "line" | "paragraph" = "line"): Promise<Blob> {
  const D = await import("docx");
  const [pw, ph] = PAGES[o.page];
  const margin = Math.round(o.margin * 1440);
  const contentTwips = (o.landscape ? ph : pw) - margin * 2;
  const maxImg = Math.max(100, Math.round((contentTwips / 1440) * 96));
  const children = mode === "markdown" ? await mdBlocks(D, src, o, maxImg) : textBlocks(D, src, singleBreak, o);
  const half = (pt: number) => Math.round(pt * 2);
  const heading = (pt: number, color = o.accent) => ({ run: { font: o.headingFont, size: half(pt), bold: true, color }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true } });
  const levels = (format: (typeof D.LevelFormat)[keyof typeof D.LevelFormat], texts: string[]) =>
    Array.from({ length: 9 }, (_, i) => ({
      level: i,
      format,
      text: texts[i % texts.length].replace("%1", `%${i + 1}`),
      alignment: D.AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 720 * (i + 1), hanging: 360 } } },
    }));
  const doc = new D.Document({
    title: o.title || undefined,
    creator: "Nifkit",
    styles: {
      default: {
        document: { run: { font: o.font, size: half(o.size) }, paragraph: { spacing: { after: Math.round(o.paragraphSpacing * 20), line: Math.round(240 * o.lineSpacing) } } },
        heading1: heading(o.size * 2),
        heading2: heading(o.size * 1.6),
        heading3: heading(o.size * 1.3),
        heading4: heading(o.size * 1.15),
        heading5: heading(o.size, "404040"),
        heading6: heading(o.size, "595959"),
        hyperlink: { run: { color: "0563C1", underline: { type: D.UnderlineType.SINGLE } } },
      },
    },
    numbering: {
      config: [
        { reference: "md-ul", levels: levels(D.LevelFormat.BULLET, ["•", "◦", "▪"]) },
        { reference: "md-ol", levels: levels(D.LevelFormat.DECIMAL, ["%1.", "%1.", "%1."]).map((l, i) => ({ ...l, format: [D.LevelFormat.DECIMAL, D.LevelFormat.LOWER_LETTER, D.LevelFormat.LOWER_ROMAN][i % 3] })) },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: pw, height: ph, orientation: o.landscape ? D.PageOrientation.LANDSCAPE : D.PageOrientation.PORTRAIT }, margin: { top: margin, bottom: margin, left: margin, right: margin } } },
        children: children.length ? children : [new D.Paragraph({ children: [] })],
      },
    ],
  });
  return D.Packer.toBlob(doc);
}
