// LaTeX table model: grid of cells with column/row spans -> tabular code, and tabular code -> grid.
export type Cell = { text: string; cs: number; rs: number; hidden?: boolean };
export type Align = "l" | "c" | "r";
export type Borders = "all" | "rows" | "outer" | "header" | "none" | "booktabs";
export type TableOpts = {
  aligns: Align[];
  borders: Borders;
  header: boolean;
  boldHeader: boolean;
  escape: boolean;
  caption: string;
  label: string;
  float: boolean;
  position: string;
  center: boolean;
  indent: string;
};

export const newCell = (text = ""): Cell => ({ text, cs: 1, rs: 1 });

export function gridFrom(rows: string[][]): Cell[][] {
  const w = Math.max(1, ...rows.map((r) => r.length));
  return rows.map((r) => Array.from({ length: w }, (_, i) => newCell(r[i] ?? "")));
}

/** Recompute which cells are covered by a span (hidden). */
export function normalize(g: Cell[][]): Cell[][] {
  const out = g.map((r) => r.map((c) => ({ ...c, hidden: false })));
  for (let r = 0; r < out.length; r++)
    for (let c = 0; c < out[r].length; c++) {
      const cell = out[r][c];
      if (cell.hidden) continue;
      cell.cs = Math.max(1, Math.min(cell.cs, out[r].length - c));
      cell.rs = Math.max(1, Math.min(cell.rs, out.length - r));
      for (let i = 0; i < cell.rs; i++) for (let j = 0; j < cell.cs; j++) if (i || j) out[r + i][c + j].hidden = true;
    }
  return out;
}

const ESC: Record<string, string> = { "\\": "\\textbackslash{}", "&": "\\&", "%": "\\%", $: "\\$", "#": "\\#", _: "\\_", "{": "\\{", "}": "\\}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}" };

/** Escape LaTeX special characters in text, leaving $...$ math untouched. */
export function escapeLatex(s: string) {
  return s
    .split(/(\$[^$]*\$)/)
    .map((part, i) => (i % 2 ? part : part.replace(/[\\&%$#_{}~^]/g, (ch) => ESC[ch])))
    .join("");
}

export function unescapeLatex(s: string) {
  return s
    .replace(/\\textbackslash\{\}/g, "\\")
    .replace(/\\textasciitilde\{\}/g, "~")
    .replace(/\\textasciicircum\{\}/g, "^")
    .replace(/\\([&%$#_{}])/g, "$1");
}

function colSpec(aligns: Align[], b: Borders) {
  const v = b === "all" || b === "outer";
  const inner = b === "all" ? "|" : "";
  return (v ? "|" : "") + aligns.join(inner) + (v ? "|" : "");
}

/** Column spec for a \\multicolumn starting at column c spanning cs columns (keeps the table's vertical lines). */
function mcSpec(a: Align, c: number, cs: number, n: number, b: Borders) {
  const v = b === "all" || b === "outer";
  return (v && c === 0 ? "|" : "") + a + (b === "all" || (b === "outer" && c + cs === n) ? "|" : "");
}

/** Rule line between row r-1 and r (r = 0 is the top, r = rows is the bottom). */
function rule(g: Cell[][], r: number, o: TableOpts): string {
  const rows = g.length;
  const b = o.borders;
  const top = r === 0, bottom = r === rows;
  if (b === "booktabs") {
    if (top) return "\\toprule";
    if (bottom) return "\\bottomrule";
    if (o.header && r === 1) return "\\midrule";
    return "";
  }
  if (b === "none") return "";
  if (b === "header") return o.header && r === 1 ? "\\hline" : "";
  if (b === "outer") return top || bottom ? "\\hline" : o.header && r === 1 ? "\\hline" : "";
  // all / rows: a line under every row, except across cells spanning that boundary (\cline the rest).
  if (top || bottom) return "\\hline";
  const n = g[0].length;
  const free: boolean[] = Array(n).fill(true);
  for (let rr = 0; rr < r; rr++)
    for (let c = 0; c < n; c++) {
      const cell = g[rr][c];
      if (!cell.hidden && rr + cell.rs > r) for (let j = 0; j < cell.cs; j++) free[c + j] = false;
    }
  if (free.every(Boolean)) return "\\hline";
  const parts: string[] = [];
  let s = -1;
  for (let c = 0; c <= n; c++) {
    if (c < n && free[c]) {
      if (s < 0) s = c;
    } else if (s >= 0) {
      parts.push(`\\cline{${s + 1}-${c}}`);
      s = -1;
    }
  }
  return parts.join(" ");
}

export function usesMultirow(g: Cell[][]) {
  return g.some((r) => r.some((c) => !c.hidden && c.rs > 1));
}

/** Generate the table code. */
export function toLatex(grid: Cell[][], o: TableOpts): string {
  const g = normalize(grid);
  const n = g[0]?.length ?? 0;
  if (!n) return "";
  const aligns = Array.from({ length: n }, (_, i) => o.aligns[i] ?? "l");
  const I = o.indent;
  const lines: string[] = [];
  const base = o.float || o.center ? I : "";
  const fmtText = (s: string, r: number) => {
    let t = o.escape ? escapeLatex(s.trim()) : s.trim();
    if (t && o.header && o.boldHeader && r === 0) t = `\\textbf{${t}}`;
    return t;
  };
  for (let r = 0; r <= g.length; r++) {
    const rl = rule(g, r, o);
    if (rl) lines.push(base + I + rl);
    if (r === g.length) break;
    const cells: string[] = [];
    for (let c = 0; c < n; c++) {
      const cell = g[r][c];
      if (cell.hidden) {
        // A cell covered from above by a multirow still needs its slot (once per spanned block).
        const owner = ownerOf(g, r, c);
        if (owner && owner.r < r && owner.c === c) {
          const oc = g[owner.r][owner.c];
          cells.push(oc.cs > 1 ? `\\multicolumn{${oc.cs}}{${mcSpec(aligns[c], c, oc.cs, n, o.borders)}}{}` : "");
        }
        continue;
      }
      let t = fmtText(cell.text, r);
      if (cell.rs > 1) t = `\\multirow{${cell.rs}}{*}{${t}}`;
      if (cell.cs > 1) t = `\\multicolumn{${cell.cs}}{${mcSpec(aligns[c], c, cell.cs, n, o.borders)}}{${t}}`;
      cells.push(t);
    }
    lines.push(base + I + cells.join(" & ") + " \\\\");
  }
  const body = [`${base}\\begin{tabular}{${colSpec(aligns, o.borders)}}`, ...lines, `${base}\\end{tabular}`];
  const out: string[] = [];
  const pre = o.float ? I : "";
  if (o.float) out.push(`\\begin{table}${o.position ? `[${o.position}]` : ""}`);
  if (o.center) out.push(o.float ? `${pre}\\centering` : "\\begin{center}");
  if (o.float && o.caption) out.push(`${pre}\\caption{${o.caption}}`);
  if (o.float && o.label) out.push(`${pre}\\label{${o.label}}`);
  out.push(...body);
  if (o.center && !o.float) out.push("\\end{center}");
  if (o.float) out.push("\\end{table}");
  return out.join("\n");
}

function ownerOf(g: Cell[][], r: number, c: number) {
  for (let rr = r; rr >= 0; rr--)
    for (let cc = c; cc >= 0; cc--) {
      const x = g[rr][cc];
      if (!x.hidden && rr + x.rs > r && cc + x.cs > c) return { r: rr, c: cc };
    }
  return null;
}

/** Packages the generated code needs. */
export function packagesFor(grid: Cell[][], o: TableOpts) {
  const p: string[] = [];
  if (o.borders === "booktabs") p.push("booktabs");
  if (usesMultirow(normalize(grid))) p.push("multirow");
  return p;
}

// ---------- parsing tabular code back into a grid ----------

/** Split at top-level occurrences of `sep` (outside braces, not escaped). */
function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && i + 1 < s.length) {
      if (depth === 0 && s.startsWith(sep, i) && sep.startsWith("\\")) {
        out.push(cur);
        cur = "";
        i += sep.length - 1;
        continue;
      }
      cur += ch + s[i + 1];
      i++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (depth === 0 && s.startsWith(sep, i)) {
      out.push(cur);
      cur = "";
      i += sep.length - 1;
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/** Read a {group} starting at index i (which must point at "{"). */
function group(s: string, i: number): [string, number] {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  throw new Error("unbalanced");
}

export function parseColSpec(spec: string): Align[] {
  const out: Align[] = [];
  for (let i = 0; i < spec.length; i++) {
    const ch = spec[i];
    if ("lcr".includes(ch)) out.push(ch as Align);
    else if ("pmbXX".includes(ch)) {
      out.push("l");
      if (spec[i + 1] === "{") i = group(spec, i + 1)[1] - 1;
    } else if ((ch === "@" || ch === ">" || ch === "<" || ch === "!") && spec[i + 1] === "{") i = group(spec, i + 1)[1] - 1;
    else if (ch === "*" && spec[i + 1] === "{") {
      const [n, a] = group(spec, i + 1);
      const [inner, b] = group(spec, a);
      for (let k = 0; k < +n; k++) out.push(...parseColSpec(inner));
      i = b - 1;
    }
  }
  return out;
}

export type Parsed = { grid: Cell[][]; aligns: Align[]; borders: Borders; caption: string; label: string; float: boolean; header: boolean; boldHeader: boolean };

export function fromLatex(code: string): Parsed {
  const src = code.replace(/(^|[^\\])%.*$/gm, "$1");
  const m = src.match(/\\begin\{(tabular\*?|tabularx|longtable|array)\}/);
  if (!m) throw new Error("no-tabular");
  let i = m.index! + m[0].length;
  if (m[1] === "tabular*" || m[1] === "tabularx") i = group(src, src.indexOf("{", i))[1];
  while (src[i] === "[") i = src.indexOf("]", i) + 1;
  const [spec, after] = group(src, src.indexOf("{", i));
  const end = src.indexOf(`\\end{${m[1]}}`, after);
  if (end < 0) throw new Error("no-end");
  let body = src.slice(after, end);
  const booktabs = /\\(toprule|midrule|bottomrule)/.test(body);
  const vlines = spec.includes("|");
  const hlineCount = (body.match(/\\hline/g) ?? []).length;
  body = body.replace(/\\(hline|toprule|midrule|bottomrule|endhead|endfirsthead|endfoot|endlastfoot)\b(\[[^\]]*\])?/g, "").replace(/\\(cline|cmidrule)(\([^)]*\))?\{[^}]*\}/g, "");
  const rawRows = splitTop(body, "\\\\").map((r) => r.replace(/^\s*\[[^\]]*\]/, ""));
  if (rawRows.length && !rawRows[rawRows.length - 1].trim()) rawRows.pop();
  const aligns = parseColSpec(spec);
  const n = Math.max(aligns.length, 1);
  const grid: Cell[][] = [];
  let bold = 0;
  for (const raw of rawRows) {
    const row: Cell[] = [];
    let col = 0;
    const parts = splitTop(raw, "&");
    for (const p0 of parts) {
      let p = p0.trim();
      let cs = 1, rs = 1;
      const mc = p.match(/^\\multicolumn\s*\{(\d+)\}/);
      if (mc) {
        cs = +mc[1];
        const [, a] = group(p, p.indexOf("{", mc[0].length));
        p = group(p, p.indexOf("{", a))[0].trim();
      }
      const mr = p.match(/^\\multirow\s*(\[[^\]]*\])?\s*\{(\d+)\}/);
      if (mr) {
        rs = +mr[2];
        let k = mr[0].length;
        const [, a] = group(p, p.indexOf("{", k));
        k = a;
        p = group(p, p.indexOf("{", k))[0].trim();
      }
      const b = p.match(/^\\textbf\{([\s\S]*)\}$/);
      if (b && grid.length === 0) {
        p = b[1];
        bold++;
      }
      row.push({ text: unescapeLatex(p), cs, rs });
      for (let j = 1; j < cs; j++) row.push(newCell(""));
      col += cs;
    }
    while (row.length < n) row.push(newCell(""));
    grid.push(row.slice(0, Math.max(n, row.length)));
  }
  const width = Math.max(n, ...grid.map((r) => r.length));
  for (const r of grid) while (r.length < width) r.push(newCell(""));
  while (aligns.length < width) aligns.push("l");
  const borders: Borders = booktabs ? "booktabs" : vlines && hlineCount >= grid.length ? "all" : !vlines && hlineCount >= grid.length ? "rows" : vlines ? "outer" : hlineCount ? "header" : "none";
  const cap = src.match(/\\caption\{([^}]*)\}/);
  const lab = src.match(/\\label\{([^}]*)\}/);
  return {
    grid: grid.length ? grid : [[newCell("")]],
    aligns,
    borders,
    caption: cap?.[1] ?? "",
    label: lab?.[1] ?? "",
    float: /\\begin\{table\*?\}/.test(src),
    header: booktabs || hlineCount > 0,
    boldHeader: bold > 0 && bold >= (grid[0]?.filter((c) => c.text).length ?? 1),
  };
}
