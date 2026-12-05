// PDF text layer -> semantic HTML (headings by font size/weight, paragraphs, lists).
import type { PageText, TextItem } from "./text";
import { escapeHtml } from "./util";

type Line = { items: TextItem[]; y: number; size: number; x: number; text: string; bold: boolean };
type Block = { tag: "h1" | "h2" | "h3" | "p" | "li-ul" | "li-ol"; html: string };

const BULLET = /^\s*([•◦▪▫●○■□‣⁃∙·\-–—*])\s+/;
const NUMBERED = /^\s*(\d{1,3}|[a-zA-Z]|[ivxIVX]{1,4})[.)]\s+/;

function toLines(items: TextItem[]): Line[] {
  const lines: Line[] = [];
  let cur: TextItem[] = [];
  const flush = () => {
    const parts = cur.filter((i) => i.str.length);
    if (parts.length) {
      const size = Math.max(...parts.map((i) => i.size));
      const text = parts.map((i) => i.str).join("");
      if (text.trim()) lines.push({ items: parts, y: parts[0].y, size, x: Math.min(...parts.map((i) => i.x)), text, bold: parts.every((i) => i.bold || !i.str.trim()) });
    }
    cur = [];
  };
  for (const it of items) {
    const prev = cur[cur.length - 1];
    if (prev && Math.abs(it.y - prev.y) > Math.max(2, prev.size * 0.5)) flush();
    // Insert a space when there is a visible gap between two pieces on one line.
    const last = cur[cur.length - 1];
    if (last && it.str && !/\s$/.test(last.str) && !/^\s/.test(it.str) && it.x - (last.x + last.w) > it.size * 0.15) cur.push({ ...it, str: " ", w: 0 });
    cur.push(it);
    if (it.eol) flush();
  }
  flush();
  return lines;
}

function inline(items: TextItem[]) {
  let html = "";
  let mode = "";
  for (const it of items) {
    const want = it.str.trim() ? `${it.bold ? "b" : ""}${it.italic ? "i" : ""}` : mode;
    if (want !== mode) {
      if (mode.includes("i")) html += "</em>";
      if (mode.includes("b")) html += "</strong>";
      if (want.includes("b")) html += "<strong>";
      if (want.includes("i")) html += "<em>";
      mode = want;
    }
    html += escapeHtml(it.str);
  }
  if (mode.includes("i")) html += "</em>";
  if (mode.includes("b")) html += "</strong>";
  return html.replace(/<\/strong>(\s*)<strong>/g, "$1").replace(/<\/em>(\s*)<em>/g, "$1");
}

function bodySize(pages: PageText[]) {
  const w = new Map<number, number>();
  for (const p of pages) for (const i of p.items) {
    const k = Math.round(i.size * 2) / 2;
    w.set(k, (w.get(k) ?? 0) + i.str.length);
  }
  return [...w.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;
}

function pageBlocks(lines: Line[], body: number, headings: boolean, styles: boolean): Block[] {
  const blocks: Block[] = [];
  let para: Line[] = [];
  const flushPara = () => {
    if (!para.length) return;
    let html = "";
    para.forEach((l, k) => {
      let h = styles ? inline(l.items) : escapeHtml(l.text);
      if (k > 0) {
        // Join a word hyphenated across lines.
        if (/[\p{L}]-$/u.test(html) && /^[\p{Ll}]/u.test(l.text.trim())) html = html.slice(0, -1);
        else html += " ";
        h = h.replace(/^\s+/, "");
      }
      html += h.replace(/\s+$/, "");
    });
    blocks.push({ tag: "p", html: html.trim() });
    para = [];
  };
  let prev: Line | null = null;
  for (const l of lines) {
    const ratio = l.size / body;
    const short = l.text.trim().length < 90;
    let tag: Block["tag"] | null = null;
    if (headings && short) {
      if (ratio >= 1.6) tag = "h1";
      else if (ratio >= 1.3) tag = "h2";
      else if (ratio >= 1.12 || (l.bold && ratio >= 0.95 && !/[.,;:]$/.test(l.text.trim()))) tag = "h3";
    }
    if (tag) {
      flushPara();
      const last = blocks[blocks.length - 1];
      // Merge a heading that wraps over two lines.
      if (last?.tag === tag && prev && l.y - prev.y < l.size * 1.6) last.html += " " + escapeHtml(l.text.trim());
      else blocks.push({ tag, html: escapeHtml(l.text.trim()) });
      prev = l;
      continue;
    }
    const bullet = BULLET.exec(l.text);
    const num = bullet ? null : NUMBERED.exec(l.text);
    if (bullet || num) {
      flushPara();
      const text = l.text.slice((bullet || num)![0].length);
      blocks.push({ tag: bullet ? "li-ul" : "li-ol", html: escapeHtml(text.trim()) });
      prev = l;
      continue;
    }
    const lastBlock = blocks[blocks.length - 1];
    const gap = prev ? l.y - prev.y : 0;
    const continuesList = !para.length && lastBlock?.tag.startsWith("li") && prev && gap < l.size * 1.5 && l.x > (prev.x ?? 0) - 1;
    if (continuesList) {
      lastBlock.html += " " + escapeHtml(l.text.trim());
      prev = l;
      continue;
    }
    if (para.length && (gap > l.size * 1.75 || gap < 0 || Math.abs(l.size - para[0].size) > 1.5)) flushPara();
    para.push(l);
    prev = l;
  }
  flushPara();
  return blocks;
}

function render(blocks: Block[]) {
  const out: string[] = [];
  let list = "";
  for (const b of blocks) {
    const lt = b.tag === "li-ul" ? "ul" : b.tag === "li-ol" ? "ol" : "";
    if (list && lt !== list) out.push(`</${list}>`), (list = "");
    if (lt && !list) out.push(`<${lt}>`), (list = lt);
    out.push(lt ? `  <li>${b.html}</li>` : `<${b.tag}>${b.html}</${b.tag}>`);
  }
  if (list) out.push(`</${list}>`);
  return out.join("\n");
}

export const HTML_CSS = `body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f2937}h1,h2,h3{line-height:1.25;margin:1.6em 0 .5em}p{margin:0 0 1em}hr{border:0;border-top:1px solid #e5e7eb;margin:2rem 0}`;


export function buildHtml(pages: PageText[], o: { headings: boolean; styles: boolean; breaks: boolean; title: string }) {
  const body = bodySize(pages);
  const counts = { h: 0, p: 0, li: 0 };
  const parts = pages.map((p) => {
    const blocks = pageBlocks(toLines(p.items), body, o.headings, o.styles);
    for (const b of blocks) {
      if (b.tag === "p") counts.p++;
      else if (b.tag.startsWith("li")) counts.li++;
      else counts.h++;
    }
    const inner = render(blocks);
    return o.breaks ? `<section id="page-${p.n}">\n${inner}\n</section>` : inner;
  });
  const html = parts.join(o.breaks ? "\n<hr>\n" : "\n");
  const doc = `<!doctype html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${escapeHtml(o.title)}</title>\n<style>${HTML_CSS}</style>\n</head>\n<body>\n${html}\n</body>\n</html>\n`;
  return { html, doc, counts };
}
