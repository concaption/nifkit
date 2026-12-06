// Parse the cheat-sheet source format and search across sheets. Pure, unit-checked in node.
import type { SheetSrc } from "./cheats-data";

export type Row = { code: string; desc: string };
export type Section = { title: string; rows: Row[] };
export type Sheet = Omit<SheetSrc, "body"> & { sections: Section[]; count: number };

export function parseSheet(s: SheetSrc): Sheet {
  const sections: Section[] = [];
  let cur: Section | null = null;
  for (const raw of s.body.split("\n")) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) continue;
    if (line.startsWith("## ") && !line.includes(" :: ")) {
      cur = { title: line.slice(3).trim(), rows: [] };
      sections.push(cur);
      continue;
    }
    const i = line.lastIndexOf(" :: ");
    if (i < 0 || !cur) continue;
    cur.rows.push({ code: line.slice(0, i), desc: line.slice(i + 4).trim() });
  }
  return { id: s.id, name: s.name, kind: s.kind, blurb: s.blurb, sections, count: sections.reduce((a, x) => a + x.rows.length, 0) };
}

/** Lowercased query terms (all must match, in code, description, section or sheet name). */
export const terms = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);

export type Hit = { sheet: Sheet; section: Section; row: Row; score: number };

export function search(sheets: Sheet[], q: string, limit = 200): Hit[] {
  const ts = terms(q);
  if (!ts.length) return [];
  const out: Hit[] = [];
  for (const sheet of sheets)
    for (const section of sheet.sections)
      for (const row of section.rows) {
        const code = row.code.toLowerCase();
        const desc = row.desc.toLowerCase();
        const ctx = `${section.title} ${sheet.name} ${sheet.id}`.toLowerCase();
        let score = 0;
        let ok = true;
        for (const t of ts) {
          if (code === t) score += 8;
          else if (code.startsWith(t)) score += 5;
          else if (code.includes(t)) score += 3;
          else if (new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(desc)) score += 2;
          else if (desc.includes(t)) score += 1;
          else if (ctx.includes(t)) score += 0.5;
          else {
            ok = false;
            break;
          }
        }
        if (ok) out.push({ sheet, section, row, score });
      }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, limit);
}

/** Split text into [text, isMatch] parts for highlighting. */
export function highlight(text: string, ts: string[]): [string, boolean][] {
  if (!ts.length) return [[text, false]];
  const re = new RegExp(`(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text
    .split(re)
    .filter((p) => p !== "")
    .map((p) => [p, ts.includes(p.toLowerCase())]);
}

export function sheetMarkdown(s: Sheet): string {
  const esc = (x: string) => x.replace(/\|/g, "\\|");
  const code = (x: string) => (x.includes("`") ? `\`\` ${esc(x)} \`\`` : `\`${esc(x)}\``);
  const parts = [`# ${s.name} cheat sheet`, "", s.blurb, ""];
  for (const sec of s.sections) {
    parts.push(`## ${sec.title}`, "", "| Command | Does |", "| --- | --- |");
    for (const r of sec.rows) parts.push(`| ${code(r.code)} | ${esc(r.desc)} |`);
    parts.push("");
  }
  return parts.join("\n");
}

const html = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A standalone, compact, printable HTML page for one sheet (two columns on paper). */
export function sheetPrintHtml(s: Sheet, footer: string): string {
  const secs = s.sections
    .map((sec) => `<section><h2>${html(sec.title)}</h2><table>${sec.rows.map((r) => `<tr><td class="c">${html(r.code)}</td><td>${html(r.desc)}</td></tr>`).join("")}</table></section>`)
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${html(s.name)} cheat sheet</title><style>
@page{margin:12mm}body{font:10px/1.35 system-ui,sans-serif;color:#111;margin:0}h1{font-size:16px;margin:0 0 2px}p.b{margin:0 0 8px;color:#555}
main{columns:2;column-gap:8mm}section{break-inside:avoid;margin:0 0 8px}h2{font-size:11px;margin:0 0 3px;border-bottom:1px solid #999;padding-bottom:1px}
table{border-collapse:collapse;width:100%}td{vertical-align:top;padding:1px 4px 1px 0;border-bottom:1px solid #eee}td.c{font-family:ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-all;width:45%}
footer{margin-top:6px;color:#888;font-size:8px}</style></head><body><h1>${html(s.name)} cheat sheet</h1><p class="b">${html(s.blurb)}</p><main>${secs}</main><footer>${html(footer)}</footer></body></html>`;
}
