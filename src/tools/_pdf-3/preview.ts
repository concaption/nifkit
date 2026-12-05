// Document model -> an HTML page that looks like the Word document will (white pages on grey,
// same page width, margins, font and heading sizes). Shown in a sandboxed iframe.
import type { Block, Run } from "./layout";
import { escapeHtml as esc } from "../_pdf-2/util";

const runHtml = (r: Run) => {
  let h = esc(r.text);
  if (r.i) h = `<em>${h}</em>`;
  if (r.b) h = `<strong>${h}</strong>`;
  if (r.size) h = `<span style="font-size:${r.size}pt">${h}</span>`;
  return h;
};
const runs = (rs: Run[]) => rs.map(runHtml).join("") || "&nbsp;";
const dir = (rtl: boolean) => (rtl ? ' dir="rtl"' : "");
const al = (a: string) => (a === "center" ? ' class="c"' : a === "end" ? ' class="e"' : "");

export function previewHtml(blocks: Block[], o: { pageW: number; margin: number; font: string; images: Map<number, string>; labels: { page: string; scanned: string } }) {
  const pages: string[][] = [[]];
  let list: { tag: string; id: number } | null = null;
  const out = () => pages[pages.length - 1];
  const closeList = () => {
    if (list) out().push(`</${list.tag}>`);
    list = null;
  };
  for (const b of blocks) {
    if (b.k !== "li") closeList();
    if (b.k === "break") pages.push([]);
    else if (b.k === "h") out().push(`<h${b.level}${dir(b.rtl)}${al(b.align)}>${runs(b.runs)}</h${b.level}>`);
    else if (b.k === "p") out().push(`<p${dir(b.rtl)}${al(b.align)}>${runs(b.runs)}</p>`);
    else if (b.k === "li") {
      const tag = b.ordered ? "ol" : "ul";
      if (!list || list.id !== b.list) {
        closeList();
        out().push(`<${tag}>`);
        list = { tag, id: b.list };
      }
      out().push(`<li${dir(b.rtl)}>${runs(b.runs)}</li>`);
    } else if (b.k === "table") {
      out().push(
        `<table${dir(b.rtl)}>${b.rows
          .map((r, i) => `<tr>${r.map((c) => (b.header && i === 0 ? `<th>${runs(c)}</th>` : `<td>${runs(c)}</td>`)).join("")}</tr>`)
          .join("")}</table>`,
      );
    } else if (b.k === "img") {
      const src = o.images.get(b.page);
      out().push(src ? `<img src="${src}" alt="${esc(o.labels.page)} ${b.page}">` : `<div class="ph">${esc(o.labels.scanned)} ${b.page}</div>`);
    }
  }
  closeList();
  const font = o.font ? `"${o.font.replace(/"/g, "")}", ` : "";
  // 1pt = 4/3 CSS px; the page is scaled down with CSS zoom to fit the frame.
  const W = Math.round((o.pageW * 4) / 3);
  const M = Math.round((o.margin * 4) / 3);
  const css = `html{background:#e5e7eb}body{margin:0;padding:20px 12px;font:11pt/1.38 ${font}Calibri,Carlito,"Segoe UI",Arial,sans-serif;color:#111827}
.pg{box-sizing:border-box;width:${W}px;max-width:100%;min-height:${Math.round(W * 1.29)}px;margin:0 auto 20px;padding:${M}px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.12),0 8px 24px rgba(0,0,0,.06);overflow-wrap:anywhere}
@media (max-width:${W + 24}px){.pg{padding:${Math.round(M / 2)}px;min-height:0}}
h1,h2,h3{margin:1em 0 .35em;line-height:1.2;color:#1f2937}h1{font-size:18pt}h2{font-size:15pt}h3{font-size:12.5pt;color:#374151}
p{margin:0 0 8pt}ul,ol{margin:0 0 8pt;padding-inline-start:28px}li{margin:0 0 3pt}.c{text-align:center}.e{text-align:end}
table{border-collapse:collapse;width:100%;margin:4pt 0 10pt;font-size:10.5pt}td,th{border:1px solid #bfbfbf;padding:3pt 6pt;text-align:start;vertical-align:top}th{background:#f2f2f2}
img{display:block;max-width:100%;margin:0 auto}.ph{display:grid;place-items:center;height:240px;background:#f3f4f6;color:#6b7280;font:13px system-ui,sans-serif;border-radius:6px}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${css}</style></head><body>${pages.map((p) => `<div class="pg">${p.join("")}</div>`).join("")}</body></html>`;
}
