// LaTeX source formatter: environment indentation, aligned & columns in tabular/align-like environments, prose
// wrapping (by width or one sentence per line), trailing spaces and blank lines. Verbatim-like content is untouched.
export type FormatOpts = {
  indent: string; // "  ", "    " or "\t"
  indentDocument: boolean;
  alignAmp: boolean;
  wrap: "none" | "width" | "sentence";
  width: number;
  collapseBlank: boolean;
  itemIndent: boolean;
};

const VERBATIM = /^(verbatim\*?|Verbatim|lstlisting|minted|comment|filecontents\*?)$/;
const ALIGN_ENVS = /^(tabular\*?|tabularx|tabulary|longtable|array|align\*?|alignat\*?|flalign\*?|aligned|alignedat|eqnarray\*?|split|cases|dcases|matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix|gathered|tabu)$/;
const MATHY = /^(equation\*?|align\*?|alignat\*?|gather\*?|multline\*?|flalign\*?|eqnarray\*?|displaymath|math|tikzpicture|figure\*?|table\*?)$/;

/** Split at top-level unescaped & (outside braces). */
function splitAmp(line: string) {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && i + 1 < line.length) {
      cur += ch + line[i + 1];
      i++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    if (ch === "&" && depth === 0) {
      out.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const width = (s: string) => [...s].length;

/** Align the & columns of a block of rows (each row one line). Lines without & (rules, comments) stay as they are. */
export function alignRows(lines: string[]): string[] {
  const rows = lines.map((l) => {
    if (/^\s*%/.test(l) || !/(^|[^\\])&/.test(l)) return null;
    // Keep the row end (\\ plus optional [len], \hline after it) aside.
    const m = /^(.*?)(\s*\\\\(\[[^\]]*\])?\s*(\\(hline|midrule|toprule|bottomrule)\b.*)?)?$/.exec(l)!;
    return { cells: splitAmp(m[1]), end: (m[2] ?? "").trim() };
  });
  const cols: number[] = [];
  for (const r of rows) if (r) r.cells.forEach((c, i) => i < r.cells.length - 1 && (cols[i] = Math.max(cols[i] ?? 0, width(c))));
  return lines.map((l, i) => {
    const r = rows[i];
    if (!r) return l;
    const body = r.cells.map((c, j) => (j < r.cells.length - 1 ? c + " ".repeat((cols[j] ?? 0) - width(c)) : c)).join(" & ").replace(/& (?=[=<>])/g, "&");
    return body.replace(/\s+$/, "") + (r.end ? " " + r.end : "");
  });
}

/** Greedy wrap of a prose line at spaces outside braces and math. */
function wrapLine(line: string, w: number): string[] {
  if (width(line) <= w || /(^|[^\\])%/.test(line)) return [line];
  const words: string[] = [];
  let cur = "", depth = 0, math = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\\" && i + 1 < line.length) {
      cur += ch + line[i + 1];
      i++;
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === "$") math = !math;
    if (ch === " " && depth <= 0 && !math) {
      if (cur) words.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  if (cur) words.push(cur);
  const out: string[] = [];
  let ln = "";
  for (const wd of words) {
    if (ln && width(ln) + 1 + width(wd) > w) {
      out.push(ln);
      ln = wd;
    } else ln = ln ? ln + " " + wd : wd;
  }
  if (ln) out.push(ln);
  return out;
}

function sentences(line: string): string[] {
  if (/(^|[^\\])%/.test(line)) return [line];
  // Break after . ! ? followed by space and a capital or a command, but not after common abbreviations.
  return line
    .replace(/(?<!\b(?:e\.g|i\.e|etc|vs|Fig|Eq|Sec|Dr|Mr|Ms|al|cf))([.!?])\s+(?=[A-Z\\])/g, "$1\n")
    .split("\n");
}

export function formatLatex(src: string, o: FormatOpts): string {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  const stack: string[] = [];
  let verb: string | null = null;
  let block: { env: string; start: number } | null = null;
  const depthNow = () => stack.filter((e) => o.indentDocument || e !== "document").length;
  for (let raw of lines) {
    if (verb) {
      out.push(raw);
      if (raw.includes(`\\end{${verb}}`)) {
        verb = null;
        stack.pop();
      }
      continue;
    }
    raw = raw.replace(/\s+$/, "");
    const t = raw.replace(/^\s+/, "");
    if (!t) {
      if (o.collapseBlank && out.length && out[out.length - 1] === "") continue;
      out.push("");
      continue;
    }
    // Leading \end{...} lines dedent before printing.
    const lead = /^\\end\{([^}]+)\}/.exec(t);
    let closesFirst = 0;
    if (lead) {
      const k = stack.lastIndexOf(lead[1]);
      if (k >= 0) {
        if (block && block.env === lead[1]) {
          if (o.alignAmp) {
            const seg = out.slice(block.start);
            const ind = seg.map((l) => /^\s*/.exec(l)![0]);
            const aligned = alignRows(seg.map((l) => l.trimStart()));
            out.splice(block.start, seg.length, ...aligned.map((l, i) => ind[i] + l));
          }
          block = null;
        }
        stack.splice(k);
        closesFirst = 1;
      }
    }
    const inItemList = o.itemIndent && !/^\\(item|begin|end)\b/.test(t) && ["itemize", "enumerate", "description"].includes(stack[stack.length - 1] ?? "");
    const pad = o.indent.repeat(depthNow() + (inItemList ? 1 : 0));
    // Process the rest of the line for \begin / \end (after the leading \end, if any).
    const rest = closesFirst ? t.slice(lead![0].length) : t;
    for (const m of rest.matchAll(/\\(begin|end)\{([^}]+)\}/g)) {
      if (m[1] === "begin") {
        stack.push(m[2]);
        if (VERBATIM.test(m[2])) verb = m[2];
      } else {
        const k = stack.lastIndexOf(m[2]);
        if (k >= 0) stack.splice(k);
      }
    }
    const inner = stack[stack.length - 1] ?? "";
    const prose = !inner || !(ALIGN_ENVS.test(inner) || MATHY.test(inner) || VERBATIM.test(inner)) ? !/^\\(begin|end|item|section|subsection|chapter|label|caption)\b/.test(t) || /^\\item\b/.test(t) : false;
    let pieces = [t];
    if (prose && o.wrap === "sentence") pieces = sentences(t);
    if (prose && o.wrap === "width") pieces = pieces.flatMap((p) => wrapLine(p, Math.max(20, o.width - pad.length)));
    pieces.forEach((p, i) => out.push(pad + (i > 0 && /^\\item\b/.test(t) ? o.indent : "") + p));
    if (!block && ALIGN_ENVS.test(inner) && /\\begin\{/.test(t) && stack[stack.length - 1] === inner) block = { env: inner, start: out.length };
  }
  while (out.length && out[out.length - 1] === "") out.pop();
  return out.join("\n") + "\n";
}
