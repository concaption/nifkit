// Paragraph styles, defined once and used by the editor CSS, the DOCX/ODT writers and the PDF layout.
import type { PStyle } from "./model";
import { PageSettings, mmToPx } from "./dom";

export type StyleDef = { name: string; id: string; size: number; b?: boolean; i?: boolean; color?: string; before: number; after: number; font?: string; bg?: string; indent?: number; outline?: number };
export const BASE_FONT = "Arial";
export const BASE_SIZE = 11; // pt
export const BASE_LH = 1.15;
export const LINK_COLOR = "#1155cc";

export const PSTYLES: Record<PStyle, StyleDef> = {
  p: { name: "Normal", id: "Normal", size: 11, before: 0, after: 8 },
  title: { name: "Title", id: "Title", size: 26, before: 0, after: 6 },
  h1: { name: "heading 1", id: "Heading1", size: 20, b: true, before: 18, after: 6, outline: 0 },
  h2: { name: "heading 2", id: "Heading2", size: 16, b: true, before: 16, after: 6, outline: 1 },
  h3: { name: "heading 3", id: "Heading3", size: 13, b: true, before: 14, after: 4, outline: 2 },
  h4: { name: "heading 4", id: "Heading4", size: 12, b: true, before: 12, after: 4, outline: 3 },
  h5: { name: "heading 5", id: "Heading5", size: 11, b: true, i: true, before: 12, after: 4, outline: 4 },
  h6: { name: "heading 6", id: "Heading6", size: 11, i: true, before: 12, after: 4, outline: 5 },
  quote: { name: "Quote", id: "Quote", size: 11, i: true, color: "#555555", before: 8, after: 8, indent: 36 },
  code: { name: "Code", id: "Code", size: 10, font: "Courier New", before: 0, after: 8, bg: "#f3f4f6" },
};

export const FONTS = [
  "Arial", "Calibri", "Cambria", "Comic Sans MS", "Courier New", "Garamond", "Georgia", "Helvetica", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana",
];
export const SIZES = [8, 9, 10, 10.5, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];

/** Font stack with sensible fallbacks for fonts that may be missing on the device. */
export function fontStack(f: string) {
  const fb: Record<string, string> = {
    Calibri: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif",
    Cambria: "Cambria, Caladea, Georgia, serif",
    Arial: "Arial, 'Liberation Sans', Helvetica, sans-serif",
    "Times New Roman": "'Times New Roman', 'Liberation Serif', Times, serif",
    "Courier New": "'Courier New', 'Liberation Mono', Courier, monospace",
  };
  return fb[f] ?? `'${f.replace(/'/g, "")}', sans-serif`;
}

/** CSS for document content (editor sheet, print, exported HTML). Fixed colours: this is the user's page, not app chrome. */
export function docCss(scope: string, page: PageSettings, forPrint = false) {
  const s = scope;
  const rule = (st: StyleDef) =>
    `font-size:${st.size}pt;margin:${st.before}pt 0 ${st.after}pt;${st.b ? "font-weight:700;" : "font-weight:400;"}${st.i ? "font-style:italic;" : ""}${st.color ? `color:${st.color};` : ""}${st.font ? `font-family:${fontStack(st.font)};` : ""}`;
  return `
${s}{font-family:${fontStack(BASE_FONT)};font-size:${BASE_SIZE}pt;line-height:${BASE_LH};color:#1f2328;white-space:pre-wrap;overflow-wrap:break-word;tab-size:4;caret-color:#111}
${s} p{${rule(PSTYLES.p)}}
${s} p[data-style=title]{${rule(PSTYLES.title)}}
${s} h1{${rule(PSTYLES.h1)}} ${s} h2{${rule(PSTYLES.h2)}} ${s} h3{${rule(PSTYLES.h3)}} ${s} h4{${rule(PSTYLES.h4)}} ${s} h5{${rule(PSTYLES.h5)}} ${s} h6{${rule(PSTYLES.h6)}}
${s} blockquote{${rule(PSTYLES.quote)}padding-inline-start:12pt;margin-inline-start:24pt;border-inline-start:3px solid #d0d7de}
${s} pre{${rule(PSTYLES.code)}background:${PSTYLES.code.bg};padding:6pt 8pt;border-radius:4px;white-space:pre-wrap}
${s} code{font-family:${fontStack("Courier New")};font-size:0.92em;background:#f3f4f6;padding:0 2px;border-radius:3px}
${s} pre code{background:none;padding:0}
${s} a{color:${LINK_COLOR};text-decoration:underline}
${s} ul,${s} ol{margin:0 0 8pt;padding-inline-start:24pt}
${s} ul{list-style:disc outside} ${s} ul ul{list-style-type:circle} ${s} ul ul ul{list-style-type:square} ${s} ol{list-style:decimal outside} ${s} ol ol{list-style-type:lower-alpha} ${s} ol ol ol{list-style-type:lower-roman}
${s} li{margin:0 0 2pt;padding-inline-start:2pt}
${s} li>ul,${s} li>ol{margin:2pt 0 0}
${s} ul[data-type=check]{list-style:none;padding-inline-start:6pt}
${s} ul[data-type=check]>li{position:relative;padding-inline-start:22pt}
${s} ul[data-type=check]>li::before{content:"";position:absolute;inset-inline-start:2pt;top:0.2em;width:11pt;height:11pt;border:1.5px solid #57606a;border-radius:3px;box-sizing:border-box;${forPrint ? "" : "cursor:pointer;"}}
${s} ul[data-type=check]>li[data-checked=true]{color:#6e7781;text-decoration:line-through}
${s} ul[data-type=check]>li[data-checked=true]::before{background:#1f6feb;border-color:#1f6feb;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 8.5l3 3 6-7' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-size:100%}
${s} table{border-collapse:collapse;width:100%;margin:0 0 8pt;table-layout:fixed}
${s} td,${s} th{border:1px solid #8c959f;padding:4pt 6pt;vertical-align:top;text-align:start}
${s} th{background:#f6f8fa;font-weight:700}
${s} td>*:last-child,${s} th>*:last-child{margin-bottom:0}
${s} td>*:first-child,${s} th>*:first-child{margin-top:0}
${s} hr{border:0;border-top:1px solid #8c959f;margin:8pt 0}
${s} img{max-width:100%;height:auto;vertical-align:bottom}
${s} sup,${s} sub{font-size:0.7em;line-height:0}
${s} .wd-pb{${forPrint ? "break-after:page;height:0;" : `display:block;height:${mmToPx(8)}px;user-select:none;`}}
${s}>*:first-child{margin-top:0}
`;
}
