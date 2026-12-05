// Markdown formatter: consistent headings, bullets, numbering, spacing and tables. Code blocks are left alone.
export type FormatOpts = {
  bullet: "-" | "*" | "+" | "keep";
  numbering: "sequential" | "ones" | "keep";
  atx: boolean;
  emphasis: boolean;
  spacing: boolean;
  collapse: boolean;
  trailing: boolean;
  tables: boolean;
  tabs: boolean;
};

const isList = (l: string) => /^\s*(?:[-*+]|\d+[.)])\s+/.test(l);
const isHeading = (l: string) => /^\s{0,3}#{1,6}(\s|$)/.test(l);
const isFence = (l: string) => /^\s{0,3}(`{3,}|~{3,})/.test(l);
const isTable = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isQuote = (l: string) => /^\s{0,3}>/.test(l);
const isRule = (l: string) => /^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l);

function width(s: string) {
  let n = 0;
  for (const ch of s) n += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return n;
}

function formatTable(rows: string[]): string[] {
  const split = (r: string) => {
    const inner = r.trim().replace(/^\|/, "").replace(/\|$/, "");
    const cells: string[] = [];
    let cur = "";
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === "\\" && inner[i + 1] === "|") {
        cur += "\\|";
        i++;
      } else if (inner[i] === "|") {
        cells.push(cur.trim());
        cur = "";
      } else cur += inner[i];
    }
    cells.push(cur.trim());
    return cells;
  };
  const cells = rows.map(split);
  const sepIdx = cells.findIndex((r) => r.every((x) => /^:?-+:?$/.test(x)));
  if (sepIdx !== 1) return rows;
  const n = Math.max(...cells.map((r) => r.length));
  const align = cells[1].map((x) => (x.startsWith(":") && x.endsWith(":") ? "c" : x.endsWith(":") ? "r" : x.startsWith(":") ? "l" : ""));
  const w = Array.from({ length: n }, (_, i) => Math.max(3, ...cells.filter((_, j) => j !== 1).map((r) => width(r[i] ?? ""))));
  return cells.map((r, j) => {
    const out = Array.from({ length: n }, (_, i) => {
      if (j === 1) {
        const a = align[i] ?? "";
        const dashes = "-".repeat(Math.max(1, w[i] - (a === "c" ? 2 : a ? 1 : 0)));
        return a === "c" ? `:${dashes}:` : a === "r" ? `${dashes}:` : a === "l" ? `:${dashes}` : dashes;
      }
      const v = r[i] ?? "";
      const pad = w[i] - width(v);
      if (align[i] === "r") return " ".repeat(pad) + v;
      if (align[i] === "c") return " ".repeat(Math.floor(pad / 2)) + v + " ".repeat(Math.ceil(pad / 2));
      return v + " ".repeat(pad);
    });
    return `| ${out.join(" | ")} |`;
  });
}

export function formatMarkdown(src: string, o: FormatOpts): string {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  type Block = { kind: "code" | "heading" | "list" | "table" | "quote" | "rule" | "para" | "blank"; lines: string[] };
  const blocks: Block[] = [];
  const push = (kind: Block["kind"], line: string) => {
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind && kind !== "heading" && kind !== "rule" && kind !== "code") last.lines.push(line);
    else blocks.push({ kind, lines: [line] });
  };
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const fence = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      const block: string[] = [line];
      const marker = fence[1];
      i++;
      while (i < lines.length) {
        block.push(lines[i]);
        const m = lines[i].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
        if (m && m[1][0] === marker[0] && m[1].length >= marker.length) break;
        i++;
      }
      blocks.push({ kind: "code", lines: block });
      continue;
    }
    if (o.trailing) line = /\S {2,}$/.test(line) ? line.replace(/\s+$/, "  ") : line.replace(/\s+$/, "");
    if (o.tabs) line = line.replace(/^\t+/, (m) => "    ".repeat(m.length));
    const next = lines[i + 1];
    if (!line.trim()) push("blank", "");
    else if (o.atx && next !== undefined && /^\s{0,3}(=+|-+)\s*$/.test(next) && !isList(line) && !isHeading(line) && !isTable(line) && !isQuote(line) && (blocks.length === 0 || blocks[blocks.length - 1].kind === "blank" || blocks[blocks.length - 1].kind === "heading")) {
      push("heading", `${next.trim()[0] === "=" ? "#" : "##"} ${line.trim()}`);
      i++;
    } else if (isHeading(line)) {
      let h = line.trim();
      if (o.atx) h = h.replace(/^(#{1,6})(?=[^#\s])/, "$1 ").replace(/\s+#+\s*$/, "").replace(/^(#{1,6})\s+/, "$1 ");
      push("heading", h);
    } else if (/^\s{0,3}#{1,6}[^#\s]/.test(line) && o.atx) push("heading", line.trim().replace(/^(#{1,6})/, "$1 "));
    else if (isRule(line) && !(blocks[blocks.length - 1]?.kind === "para")) push("rule", o.atx ? "---" : line.trim());
    else if (isList(line) || (blocks[blocks.length - 1]?.kind === "list" && /^\s+\S/.test(line))) push("list", line);
    else if (isTable(line)) push("table", line);
    else if (isQuote(line)) push("quote", line);
    else push("para", line);
  }

  const out: string[] = [];
  let lastKind = "";
  for (const b of blocks) {
    let ls = b.lines;
    if (b.kind === "list") {
      const counters = new Map<number, number>();
      ls = ls.map((l) => {
        const m = l.match(/^(\s*)([-*+]|\d+)([.)]?)(\s+)(.*)$/);
        if (!m || !isList(l)) return l;
        const ind = m[1].length;
        for (const k of [...counters.keys()]) if (k > ind) counters.delete(k);
        if (/\d/.test(m[2])) {
          const n = (counters.get(ind) ?? (o.numbering === "sequential" ? parseInt(m[2], 10) - 1 : 0)) + 1;
          counters.set(ind, n);
          const num = o.numbering === "keep" ? m[2] : o.numbering === "ones" ? "1" : String(n);
          return `${m[1]}${num}${m[3]} ${m[5]}`;
        }
        counters.delete(ind);
        return `${m[1]}${o.bullet === "keep" ? m[2] : o.bullet} ${m[5]}`;
      });
    }
    if (b.kind === "table" && o.tables) ls = formatTable(ls);
    if (b.kind === "quote") ls = ls.map((l) => l.replace(/^(\s{0,3})>\s*/, "$1> ").replace(/^(\s*)> $/, "$1>"));
    if (o.emphasis && b.kind !== "code")
      ls = ls.map((l) =>
        l
          .split(/(`+[^`]*`+)/)
          .map((part, i) => (i % 2 ? part : part.replace(/(^|[^\w\\])__(?=\S)(.+?)(?<=\S)__(?!\w)/g, "$1**$2**").replace(/(^|[^\w\\*])_(?=[^\s_])([^_]+?)(?<=[^\s_])_(?!\w)/g, "$1*$2*")))
          .join(""),
      );
    if (b.kind === "blank") {
      if (o.collapse) {
        if (out.length && out[out.length - 1] !== "") out.push("");
      } else out.push(...ls);
      continue;
    }
    if (o.spacing && out.length && out[out.length - 1] !== "" && (b.kind !== "para" || ["heading", "code", "list", "table", "rule", "quote"].includes(lastKind))) out.push("");
    out.push(...ls);
    lastKind = b.kind;
  }
  let res = out.join("\n");
  if (o.collapse) res = res.replace(/^\n+/, "").replace(/\n{3,}/g, "\n\n");
  return res.replace(/\n*$/, "") + "\n";
}
