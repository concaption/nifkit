// Block[] -> Markdown (GFM) and plain text.
import { markKey, Marks } from "./dom";
import type { Block, Cell, Para, Run } from "./model";

const mdEsc = (s: string) => s.replace(/([\\`*_[\]<>|])/g, "\\$1");

function mergeRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    const last = out[out.length - 1];
    if ("text" in r && last && "text" in last && markKey(last.m) === markKey(r.m)) out[out.length - 1] = { text: last.text + r.text, m: last.m };
    else out.push("text" in r ? { ...r } : r);
  }
  return out;
}

function wrap(text: string, m: Marks): string {
  if (m.code) {
    const ticks = text.includes("`") ? "``" : "`";
    return `${ticks}${text}${ticks}`;
  }
  let s = mdEsc(text);
  const lead = /^\s*/.exec(s)![0],
    trail = /\s*$/.exec(s)![0];
  s = s.trim();
  if (!s) return text;
  if (m.sup) s = `<sup>${s}</sup>`;
  if (m.sub) s = `<sub>${s}</sub>`;
  if (m.u) s = `<u>${s}</u>`;
  if (m.s) s = `~~${s}~~`;
  if (m.i) s = `*${s}*`;
  if (m.b) s = `**${s}**`;
  return lead + s + trail;
}

export function inlineMd(runs: Run[], nl = "  \n"): string {
  const rs = mergeRuns(runs);
  let out = "";
  let i = 0;
  while (i < rs.length) {
    const r = rs[i];
    const href = "text" in r ? r.m.href : "img" in r ? r.m?.href : undefined;
    if (href) {
      let inner = "";
      while (i < rs.length) {
        const q = rs[i];
        const qh = "text" in q ? q.m.href : "img" in q ? q.m?.href : undefined;
        if (qh !== href) break;
        inner += "text" in q ? wrap(q.text, { ...q.m, href: undefined }) : "img" in q ? `![${mdEsc(q.img.alt ?? "")}](${q.img.src})` : "";
        i++;
      }
      out += `[${inner}](${href.replace(/\s/g, "%20").replace(/\)/g, "%29")})`;
      continue;
    }
    if ("text" in r) out += wrap(r.text, r.m);
    else if ("br" in r) out += nl;
    else out += `![${mdEsc(r.img.alt ?? "")}](${r.img.src})`;
    i++;
  }
  return out;
}

function cellMd(c: Cell) {
  return c.blocks
    .map((b) => (b.k === "p" ? inlineMd(b.runs, "<br>") : ""))
    .filter(Boolean)
    .join("<br>")
    .replace(/\n/g, " ");
}

export function toMarkdown(blocks: Block[]): string {
  const out: string[] = [];
  const counters: number[] = [];
  let prevList = false;
  let prevId = 0;
  for (const b of blocks) {
    if (b.k === "p" && b.list) {
      const L = b.list.level;
      if (!prevList) counters.length = 0;
      else if (L === 0 && b.list.id !== prevId) {
        out.push("");
        counters.length = 0;
      }
      prevId = b.list.id;
      counters.length = L + 1;
      counters[L] = (counters[L] ?? (b.list.start ?? 1) - 1) + 1;
      const pad = "  ".repeat(L);
      const marker = b.list.type === "ol" ? `${counters[L]}. ` : b.list.type === "check" ? `- [${b.list.checked ? "x" : " "}] ` : "- ";
      out.push(pad + marker + inlineMd(b.runs, "  \n" + pad + "   "));
      prevList = true;
      continue;
    }
    if (prevList) out.push("");
    prevList = false;
    if (b.k === "hr") out.push("---", "");
    else if (b.k === "pb") out.push('<div style="page-break-after: always"></div>', "");
    else if (b.k === "table") {
      const rows = b.rows.map((r) => {
        const cells: string[] = [];
        for (const c of r) {
          cells.push(cellMd(c));
          for (let i = 1; i < c.cs; i++) cells.push("");
        }
        return cells;
      });
      const n = Math.max(...rows.map((r) => r.length));
      const line = (r: string[]) => "| " + Array.from({ length: n }, (_, i) => r[i] ?? "").join(" | ") + " |";
      out.push(line(rows[0]), "|" + " --- |".repeat(n), ...rows.slice(1).map(line), "");
    } else {
      const p = b as Para;
      const text = inlineMd(p.runs);
      switch (p.style) {
        case "title":
        case "h1":
          out.push("# " + text, "");
          break;
        case "h2":
        case "h3":
        case "h4":
        case "h5":
        case "h6":
          out.push("#".repeat(+p.style[1]) + " " + text, "");
          break;
        case "quote":
          out.push("> " + text.replace(/\n/g, "\n> "), "");
          break;
        case "code": {
          const raw = p.runs.map((r) => ("text" in r ? r.text : "br" in r ? "\n" : "")).join("");
          out.push("```", raw, "```", "");
          break;
        }
        default:
          out.push(p.align === "center" || p.align === "right" ? `<p align="${p.align}">${text}</p>` : text.replace(/^(\s*)([#>+-]|\d+\.)/, "$1\\$2"), "");
      }
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function paraPlain(p: Para) {
  return p.runs.map((r) => ("text" in r ? r.text : "br" in r ? "\n" : r.img.alt ? `[${r.img.alt}]` : "")).join("");
}

export function toText(blocks: Block[], depth = 0): string {
  const out: string[] = [];
  const counters: number[] = [];
  let prevList = false;
  for (const b of blocks) {
    if (b.k === "p") {
      let prefix = "";
      if (b.list) {
        const L = b.list.level;
        if (!prevList) counters.length = 0;
        counters.length = L + 1;
        counters[L] = (counters[L] ?? (b.list.start ?? 1) - 1) + 1;
        prefix = "    ".repeat(L) + (b.list.type === "ol" ? `${counters[L]}. ` : b.list.type === "check" ? `[${b.list.checked ? "x" : " "}] ` : "- ");
      }
      prevList = !!b.list;
      out.push(prefix + paraPlain(b).replace(/\n/g, "\n" + " ".repeat(prefix.length)));
    } else {
      prevList = false;
      if (b.k === "hr") out.push("----------");
      else if (b.k === "pb") out.push("\f");
      else
        for (const r of b.rows)
          out.push(
            r
              .map((c) => toText(c.blocks, depth + 1).replace(/\s*\n\s*/g, " ").trim())
              .join("\t"),
          );
    }
  }
  return out.join("\n") + (depth ? "" : "\n");
}
