// LaTeX <-> Markdown for the common subset: headings, emphasis, code, links, lists, quotes, figures, tables,
// footnotes, citations and math ($...$ and $$...$$ are kept as-is, which GitHub, Obsidian and most renderers read).
import { marked, type Token, type Tokens } from "marked";
import { escapeLatex, fromLatex, unescapeLatex } from "./table";
import { stripComments } from "./texcount";

/* ---------------- LaTeX -> Markdown ---------------- */

export type ToMdOpts = { mathDollars: boolean; citations: "pandoc" | "keep"; wrapPreamble: boolean };

const HEAD: Record<string, number> = { part: 1, chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4, subparagraph: 5 };
const ACC: Record<string, string> = { "'": "\u0301", "`": "\u0300", "^": "\u0302", '"': "\u0308", "~": "\u0303", "=": "\u0304", ".": "\u0307", v: "\u030c", u: "\u0306", H: "\u030b", c: "\u0327", k: "\u0328", r: "\u030a" };
const NAMED: Record<string, string> = { ss: "ß", ae: "æ", AE: "Æ", oe: "œ", OE: "Œ", o: "ø", O: "Ø", l: "ł", L: "Ł", aa: "å", AA: "Å", i: "ı", ldots: "…", dots: "…", textellipsis: "…", S: "§", P: "¶", copyright: "©", pounds: "£", dag: "†", ddag: "‡", textendash: "–", textemdash: "—", LaTeX: "LaTeX", TeX: "TeX", today: "", textbackslash: "\\", textasciitilde: "~", textasciicircum: "^", textbar: "|", textless: "<", textgreater: ">", textdegree: "°", euro: "€", textregistered: "®", texttrademark: "™" };

function braceEnd(s: string, i: number) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "{") d++;
    else if (s[j] === "}" && --d === 0) return j;
  }
  return s.length;
}

/** Inline LaTeX -> inline Markdown. Math is copied through. */
function inline(s: string, o: ToMdOpts, notes: string[]): string {
  let out = "";
  let i = 0;
  const arg = () => {
    while (s[i] === " ") i++;
    if (s[i] === "[") {
      const j = s.indexOf("]", i);
      i = j < 0 ? s.length : j + 1;
      while (s[i] === " ") i++;
    }
    if (s[i] !== "{") {
      const c = s[i] ?? "";
      i++;
      return c;
    }
    const j = braceEnd(s, i);
    const v = s.slice(i + 1, j);
    i = j + 1;
    return v;
  };
  const optArg = () => {
    while (s[i] === " ") i++;
    if (s[i] !== "[") return "";
    const j = s.indexOf("]", i);
    const v = s.slice(i + 1, j < 0 ? s.length : j);
    i = j < 0 ? s.length : j + 1;
    return v;
  };
  while (i < s.length) {
    const ch = s[i];
    if (ch === "$" || s.startsWith("\\(", i) || s.startsWith("\\[", i)) {
      // Copy math through.
      let open = ch === "$" ? (s[i + 1] === "$" ? "$$" : "$") : s.slice(i, i + 2);
      const close = open === "\\(" ? "\\)" : open === "\\[" ? "\\]" : open;
      let k = i + open.length;
      for (; k < s.length; k++) {
        if (s[k] === "\\" && !s.startsWith(close, k)) {
          k++;
          continue;
        }
        if (s.startsWith(close, k)) break;
      }
      const body = s.slice(i + open.length, k);
      i = k + close.length;
      const display = open === "$$" || open === "\\[";
      if (o.mathDollars) open = display ? "$$" : "$";
      out += display && o.mathDollars ? `\n\n$$\n${body.trim()}\n$$\n\n` : `${o.mathDollars ? open : open}${body}${o.mathDollars ? open : close}`;
      continue;
    }
    if (ch === "\\") {
      const m = /^\\([a-zA-Z]+\*?|.)/.exec(s.slice(i));
      const name = m ? m[1] : "";
      i += m ? m[0].length : 1;
      const base = name.replace(/\*$/, "");
      if (name === "\\") {
        optArg();
        out += "  \n";
      } else if (/^[&%$#_{} ]$/.test(name)) out += name === " " ? " " : name;
      else if (name === ",") out += " ";
      else if (name in ACC) {
        const a = arg().replace(/^\\([ij])$/, "$1").replace(/^\\i$/, "i");
        out += (a.normalize("NFD")[0] ?? "") + ACC[name] + a.slice(1);
        out = out.normalize("NFC");
      } else if (base === "textbf" || base === "bfseries") out += `**${inline(arg(), o, notes)}**`;
      else if (base === "textit" || base === "emph" || base === "textsl") out += `*${inline(arg(), o, notes)}*`;
      else if (base === "texttt" || base === "verb") {
        if (base === "verb") {
          const d = s[i];
          const j = s.indexOf(d, i + 1);
          out += "`" + s.slice(i + 1, j) + "`";
          i = j + 1;
        } else out += "`" + unescapeLatex(arg()) + "`";
      } else if (base === "sout" || base === "st") out += `~~${inline(arg(), o, notes)}~~`;
      else if (base === "underline" || base === "uline") out += `<u>${inline(arg(), o, notes)}</u>`;
      else if (base === "href") {
        const u = arg();
        out += `[${inline(arg(), o, notes)}](${u})`;
      } else if (base === "url") out += `<${arg()}>`;
      else if (base === "footnote") {
        notes.push(inline(arg(), o, notes));
        out += `[^${notes.length}]`;
      } else if (/^(cite|citep|citet|parencite|textcite|autocite|citeauthor|citeyear)$/.test(base)) {
        const pre = optArg();
        const post = optArg();
        const keys = arg();
        void pre;
        if (o.citations === "keep") out += `\\${name}{${keys}}`;
        else {
          const list = keys.split(",").map((k) => "@" + k.trim()).join("; ");
          out += base === "citet" || base === "textcite" ? list.replace(/; /g, " and ") : `[${list}${post ? ", " + post : ""}]`;
        }
      } else if (/^(ref|eqref|autoref|cref|Cref|pageref)$/.test(base)) {
        const k = arg();
        out += o.citations === "pandoc" ? `[@${k}]` : `\\${name}{${k}}`;
      } else if (/^(label|index|hspace|vspace|noindent|centering|newpage|clearpage|maketitle|tableofcontents|small|large|Large|LARGE|huge|Huge|normalsize|footnotesize|scriptsize|tiny|itshape|bfseries|ttfamily|rmfamily|sffamily|par|medskip|bigskip|smallskip|hfill|vfill|linebreak|pagebreak|nopagebreak|protect)$/.test(base)) {
        if (/^(label|index|hspace|vspace)$/.test(base)) arg();
      } else if (base in NAMED) {
        out += NAMED[base];
        if (s[i] === "{" && s[i + 1] === "}") i += 2;
      } else if (base === "textsuperscript") out += `<sup>${inline(arg(), o, notes)}</sup>`;
      else if (base === "textsubscript") out += `<sub>${inline(arg(), o, notes)}</sub>`;
      else {
        // Unknown command: keep the content of its first argument, if it has one.
        if (s[i] === "{" || s[i] === "[") out += inline(arg(), o, notes);
      }
      continue;
    }
    if (ch === "{" || ch === "}") {
      i++;
      continue;
    }
    if (ch === "~") {
      out += "\u00a0";
      i++;
      continue;
    }
    if (s.startsWith("---", i)) {
      out += "—";
      i += 3;
      continue;
    }
    if (s.startsWith("--", i)) {
      out += "–";
      i += 2;
      continue;
    }
    if (s.startsWith("``", i)) {
      out += "“";
      i += 2;
      continue;
    }
    if (s.startsWith("''", i)) {
      out += "”";
      i += 2;
      continue;
    }
    // Markdown specials in running text.
    if (/[*_`]/.test(ch)) {
      out += "\\" + ch;
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function findEnd(s: string, env: string, from: number) {
  // Nesting-aware \end{env}.
  const open = `\\begin{${env}}`, close = `\\end{${env}}`;
  let d = 1, k = from;
  while (k < s.length) {
    const a = s.indexOf(open, k), b = s.indexOf(close, k);
    if (b < 0) return { start: s.length, end: s.length };
    if (a >= 0 && a < b) {
      d++;
      k = a + open.length;
    } else {
      if (--d === 0) return { start: b, end: b + close.length };
      k = b + close.length;
    }
  }
  return { start: s.length, end: s.length };
}

function blocks(s: string, o: ToMdOpts, notes: string[], depth = 0): string {
  const out: string[] = [];
  let i = 0;
  let para = "";
  const flush = () => {
    const t = inline(para, o, notes).replace(/[ \t]*\n[ \t]*/g, (m) => (m.includes("  \n") ? m : " ")).replace(/ {2,}(?!\n)/g, " ").trim();
    if (t) out.push(t);
    para = "";
  };
  while (i < s.length) {
    // Paragraph break.
    const blank = /^\n[ \t]*\n/.exec(s.slice(i));
    if (blank) {
      flush();
      i += blank[0].length;
      continue;
    }
    const head = /^\\(part|chapter|section|subsection|subsubsection|paragraph|subparagraph)\*?\s*(\[[^\]]*\])?\s*\{/.exec(s.slice(i));
    if (head) {
      flush();
      const j = braceEnd(s, i + head[0].length - 1);
      const lvl = HEAD[head[1]];
      out.push("#".repeat(lvl) + " " + inline(s.slice(i + head[0].length, j), o, notes).trim());
      i = j + 1;
      continue;
    }
    const begin = /^\\begin\{([^}]+)\}/.exec(s.slice(i));
    if (begin) {
      flush();
      const env = begin[1];
      const { start, end } = findEnd(s, env, i + begin[0].length);
      const body = s.slice(i + begin[0].length, start);
      const at = i;
      i = end;
      if (/^(itemize|enumerate|description)$/.test(env)) out.push(list(body, env, o, notes, depth));
      else if (/^(verbatim|lstlisting|minted|Verbatim)\*?$/.test(env)) {
        let code = body.replace(/^\s*(\[[^\]]*\])?(\{[^}]*\})?\n/, "");
        const lang = /\blanguage=([A-Za-z+#]+)/.exec(body)?.[1] ?? (env === "minted" ? /^\{([^}]*)\}/.exec(body.replace(/^\[[^\]]*\]/, ""))?.[1] : "") ?? "";
        code = code.replace(/\n$/, "");
        out.push("```" + lang.toLowerCase() + "\n" + code + "\n```");
      } else if (/^(equation|align|gather|multline|eqnarray|displaymath|flalign|alignat)\*?$/.test(env)) {
        const inner = body.replace(/\\label\{[^}]*\}/g, "").trim();
        const e = env.replace(/\*$/, "");
        const tex = e === "equation" || e === "displaymath" ? inner : `\\begin{${e === "eqnarray" ? "aligned" : e === "gather" ? "gathered" : "aligned"}}\n${inner}\n\\end{${e === "eqnarray" ? "aligned" : e === "gather" ? "gathered" : "aligned"}}`;
        out.push(`$$\n${tex}\n$$`);
      } else if (/^(quote|quotation|verse|abstract)$/.test(env)) {
        const inner = blocks(body, o, notes, depth);
        out.push((env === "abstract" ? "**Abstract**\n\n" : "") + inner.split("\n").map((l) => (env === "abstract" ? l : "> " + l).trimEnd()).join("\n"));
      } else if (/^(figure|table)\*?$/.test(env)) {
        out.push(floatToMd(body, o, notes));
      } else if (/^(tabular|tabularx|longtable|tabu)\*?$/.test(env)) {
        out.push(tableToMd(s.slice(at, end), o, notes));
      } else if (env === "document" || env === "center" || env === "minipage" || env === "multicols") {
        out.push(blocks(body.replace(/^\s*(\[[^\]]*\])?(\{[^}]*\})?/, ""), o, notes, depth));
      } else if (env === "thebibliography") {
        out.push("## References\n\n" + body.split(/\\bibitem/).slice(1).map((b) => {
          const k = /^\s*(\[[^\]]*\])?\{([^}]*)\}/.exec(b);
          return `- ${k ? `[${k[2]}] ` : ""}${inline(b.replace(/^\s*(\[[^\]]*\])?\{[^}]*\}/, ""), o, notes).trim()}`;
        }).join("\n"));
      } else out.push(blocks(body, o, notes, depth));
      continue;
    }
    // Display math on its own.
    if (s.startsWith("\\[", i) || s.startsWith("$$", i)) {
      const close = s.startsWith("\\[", i) ? "\\]" : "$$";
      const k = s.indexOf(close, i + 2);
      flush();
      out.push(`$$\n${s.slice(i + 2, k < 0 ? s.length : k).trim()}\n$$`);
      i = k < 0 ? s.length : k + 2;
      continue;
    }
    const skip = /^\\(maketitle|tableofcontents|newpage|clearpage|bibliographystyle\{[^}]*\}|bibliography\{[^}]*\}|printbibliography|label\{[^}]*\})/.exec(s.slice(i));
    if (skip) {
      if (/^\\bibliography\{/.test(skip[0]) || skip[0] === "\\printbibliography") {
        flush();
        out.push("## References");
      }
      i += skip[0].length;
      continue;
    }
    // Keep inline math and arguments whole so blank lines inside them do not split paragraphs.
    para += s[i];
    i++;
  }
  flush();
  return out.join("\n\n");
}

function list(body: string, env: string, o: ToMdOpts, notes: string[], depth: number) {
  const items: string[] = [];
  // Split at top-level \item.
  let d = 0, cur = "", started = false;
  for (let k = 0; k < body.length; k++) {
    if (body.startsWith("\\begin{", k)) d++;
    if (body.startsWith("\\end{", k)) d--;
    if (d === 0 && /^\\item\b/.test(body.slice(k, k + 6))) {
      if (started) items.push(cur);
      cur = "";
      started = true;
      k += 4;
      continue;
    }
    if (started) cur += body[k];
  }
  if (started) items.push(cur);
  const pad = "  ".repeat(depth);
  return items
    .map((it, n) => {
      let label = "";
      const m = /^\s*\[([^\]]*)\]/.exec(it);
      if (m) {
        label = m[1];
        it = it.slice(m[0].length);
      }
      const content = blocks(it, o, notes, depth + 1).trim();
      const [first, ...rest] = content.split("\n");
      const marker = env === "enumerate" ? `${n + 1}.` : "-";
      const lead = env === "description" && label ? `**${inline(label, o, notes)}** ` : "";
      return `${pad}${marker} ${lead}${first ?? ""}` + (rest.length ? "\n" + rest.map((l) => (l.startsWith(pad + "  ") || /^\s*([-*]|\d+\.)\s/.test(l) ? l : `${pad}  ${l}`)).join("\n") : "");
    })
    .join("\n");
}

function floatToMd(body: string, o: ToMdOpts, notes: string[]) {
  const cap = /\\caption\s*(\[[^\]]*\])?\s*\{/.exec(body);
  const caption = cap ? inline(body.slice(cap.index + cap[0].length, braceEnd(body, cap.index + cap[0].length - 1)), o, notes).trim() : "";
  const imgs = [...body.matchAll(/\\includegraphics\s*(\[[^\]]*\])?\s*\{([^}]*)\}/g)].map((m) => `![${caption}](${m[2]})`);
  const tab = /\\begin\{(tabular|tabularx|longtable)\*?\}/.exec(body);
  const parts: string[] = [];
  if (tab) {
    const { end } = findEnd(body, tab[1], tab.index + tab[0].length);
    parts.push(tableToMd(body.slice(tab.index, end), o, notes));
    if (caption) parts.unshift(`*${caption}*`);
  }
  parts.push(...imgs);
  if (!tab && !imgs.length && caption) parts.push(`*${caption}*`);
  return parts.join("\n\n");
}

function tableToMd(code: string, o: ToMdOpts, notes: string[]) {
  const p = fromLatex(code);
  const rows = p.grid.map((r) => r.filter((c) => !c.hidden).map((c) => inline(c.text, o, notes).replace(/\|/g, "\\|").trim()));
  if (!rows.length) return "";
  const n = Math.max(...rows.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...Array(n - r.length).fill("")];
  const sep = Array.from({ length: n }, (_, j) => (p.aligns[j] === "c" ? ":---:" : p.aligns[j] === "r" ? "---:" : "---"));
  return [pad(rows[0]), sep, ...rows.slice(1).map(pad)].map((r) => `| ${r.join(" | ")} |`).join("\n");
}

export function latexToMarkdown(src: string, o: ToMdOpts): string {
  const clean = stripComments(src.replace(/\r\n?/g, "\n"));
  const b = clean.indexOf("\\begin{document}");
  const e = clean.lastIndexOf("\\end{document}");
  const pre = b >= 0 ? clean.slice(0, b) : "";
  const body = b >= 0 ? clean.slice(b + 16, e > b ? e : undefined) : clean;
  const notes: string[] = [];
  let md = blocks(body, o, notes);
  const meta = (cmd: string) => {
    const m = new RegExp(`\\\\${cmd}\\s*(\\[[^\\]]*\\])?\\s*\\{`).exec(pre);
    return m ? inline(pre.slice(m.index + m[0].length, braceEnd(pre, m.index + m[0].length - 1)).replace(/\\and\b/g, ","), o, []).replace(/\s*\n\s*/g, " ").trim() : "";
  };
  const title = meta("title"), author = meta("author"), date = meta("date");
  if (o.wrapPreamble && (title || author)) {
    const y = (v: string) => JSON.stringify(v);
    md = `---\n${title ? `title: ${y(title)}\n` : ""}${author ? `author: ${y(author.replace(/\s+,/g, ","))}\n` : ""}${date ? `date: ${y(date)}\n` : ""}---\n\n` + md;
  } else if (title) md = `# ${title}\n\n` + md;
  if (notes.length) md += "\n\n" + notes.map((n, i) => `[^${i + 1}]: ${n}`).join("\n");
  return md.replace(/\n[ \t]+\n/g, "\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/* ---------------- Markdown -> LaTeX ---------------- */

export type ToLatexDocOpts = { standalone: boolean; topLevel: "section" | "chapter"; code: "verbatim" | "lstlisting"; tables: "booktabs" | "lines" };

const LEVELS = ["part", "chapter", "section", "subsection", "subsubsection", "paragraph", "subparagraph"];

function esc(s: string) {
  return s.replace(/[\\&%$#_{}~^]/g, (ch) => escapeLatex(ch)).replace(/“/g, "``").replace(/”/g, "''").replace(/—/g, "---").replace(/–/g, "--").replace(/…/g, "\\ldots{}");
}

export function markdownToLatex(md: string, o: ToLatexDocOpts): string {
  // Front matter: the title goes to \title, the rest is dropped.
  let title = "";
  const fm = /^---\n([\s\S]*?)\n---\n/.exec(md.replace(/\r\n?/g, "\n"));
  if (fm) {
    const t = /^title:\s*["']?(.*?)["']?\s*$/m.exec(fm[1]);
    if (t) title = t[1];
    md = md.replace(/\r\n?/g, "\n").slice(fm[0].length);
  }
  // Protect math so the Markdown lexer leaves it alone.
  const math: string[] = [];
  const keep = (s: string) => `\u0000M${math.push(s) - 1}\u0000`;
  let src = md
    .replace(/\r\n?/g, "\n")
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(`\\[\n${m.trim()}\n\\]`))
    .replace(/(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s\\$])?)\$(?!\d)/g, (_, a, m) => a + keep(`$${m}$`));
  const restore = (s: string) => s.replace(/\u0000M(\d+)\u0000/g, (_, n) => math[+n]);
  const used = new Set<string>();
  const shift = o.topLevel === "chapter" ? 1 : 2;

  const inl = (tokens: Token[] | undefined): string =>
    (tokens ?? [])
      .map((t): string => {
        switch (t.type) {
          case "text":
            return "tokens" in t && t.tokens ? inl(t.tokens) : esc((t as Tokens.Text).text);
          case "escape":
            return esc((t as Tokens.Escape).text);
          case "strong":
            return `\\textbf{${inl((t as Tokens.Strong).tokens)}}`;
          case "em":
            return `\\emph{${inl((t as Tokens.Em).tokens)}}`;
          case "del":
            used.add("ulem");
            return `\\sout{${inl((t as Tokens.Del).tokens)}}`;
          case "codespan":
            return `\\texttt{${esc((t as Tokens.Codespan).text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'"))}}`;
          case "br":
            return "\\\\\n";
          case "link": {
            const l = t as Tokens.Link;
            used.add("hyperref");
            const text = inl(l.tokens);
            return l.href === l.text || `mailto:${l.text}` === l.href ? `\\url{${l.href}}` : `\\href{${l.href.replace(/[%#]/g, "\\$&")}}{${text}}`;
          }
          case "image": {
            used.add("graphicx");
            const im = t as Tokens.Image;
            return `\\includegraphics[width=\\linewidth]{${im.href}}`;
          }
          case "html":
            return "";
          default:
            return "raw" in t ? esc(String((t as { raw: string }).raw)) : "";
        }
      })
      .join("");

  const blk = (tokens: Token[], depth = 0): string[] => {
    const out: string[] = [];
    for (const t of tokens) {
      switch (t.type) {
        case "heading": {
          const h = t as Tokens.Heading;
          const lvl = Math.min(LEVELS.length - 1, h.depth - 1 + shift);
          out.push(`\\${LEVELS[lvl]}{${inl(h.tokens)}}`);
          break;
        }
        case "paragraph": {
          const p = t as Tokens.Paragraph;
          // A paragraph that is only an image becomes a figure.
          if (p.tokens.length === 1 && p.tokens[0].type === "image") {
            const im = p.tokens[0] as Tokens.Image;
            used.add("graphicx");
            out.push(`\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=0.8\\linewidth]{${im.href}}${im.text ? `\n  \\caption{${esc(im.text)}}` : ""}\n\\end{figure}`);
          } else out.push(inl(p.tokens));
          break;
        }
        case "list": {
          const l = t as Tokens.List;
          const env = l.ordered ? "enumerate" : "itemize";
          const items = l.items.map((it) => {
            const inner = blk(it.tokens, depth + 1).join("\n").split("\n").map((l, k) => (k && l ? "  " + l : l)).join("\n");
            const box = it.task ? (it.checked ? "[$\\boxtimes$] " : "[$\\square$] ") : "";
            if (it.task) used.add("amssymb");
            return `  \\item ${box}${inner}`;
          });
          out.push(`\\begin{${env}}\n${items.join("\n")}\n\\end{${env}}`);
          break;
        }
        case "code": {
          const c = t as Tokens.Code;
          if (o.code === "lstlisting") {
            used.add("listings");
            out.push(`\\begin{lstlisting}${c.lang ? `[language=${c.lang}]` : ""}\n${c.text}\n\\end{lstlisting}`);
          } else out.push(`\\begin{verbatim}\n${c.text}\n\\end{verbatim}`);
          break;
        }
        case "blockquote":
          out.push(`\\begin{quote}\n${blk((t as Tokens.Blockquote).tokens, depth).join("\n\n")}\n\\end{quote}`);
          break;
        case "hr":
          out.push("\\noindent\\rule{\\linewidth}{0.4pt}");
          break;
        case "table": {
          const tb = t as Tokens.Table;
          const spec = tb.align.map((a) => (a === "center" ? "c" : a === "right" ? "r" : "l")).join(o.tables === "lines" ? "|" : "");
          const row = (cells: Tokens.TableCell[]) => cells.map((c) => inl(c.tokens)).join(" & ") + " \\\\";
          const lines =
            o.tables === "booktabs"
              ? ["\\toprule", row(tb.header), "\\midrule", ...tb.rows.map(row), "\\bottomrule"]
              : ["\\hline", row(tb.header), "\\hline", ...tb.rows.map(row), "\\hline"];
          if (o.tables === "booktabs") used.add("booktabs");
          out.push(`\\begin{table}[htbp]\n  \\centering\n  \\begin{tabular}{${o.tables === "lines" ? `|${spec}|` : spec}}\n${lines.map((l) => "    " + l).join("\n")}\n  \\end{tabular}\n\\end{table}`);
          break;
        }
        case "html":
        case "space":
        case "def":
          break;
        case "text":
          out.push("tokens" in t && t.tokens ? inl(t.tokens) : esc((t as Tokens.Text).text));
          break;
        default:
          if ("raw" in t) out.push(esc(String((t as { raw: string }).raw)));
      }
    }
    return out;
  };

  // Footnotes ([^1] ... [^1]: text) and pandoc citations ([@key; @key2], [@sec:x] as a reference).
  const notes = new Map<string, string>();
  src = src.replace(/^\[\^([^\]]+)\]:[ \t]*(.*)$/gm, (_, k, v) => {
    notes.set(k, v);
    return "";
  });
  src = src.replace(/\[\^([^\]]+)\]/g, (m, k) => (notes.has(k) ? keep(`\\footnote{${inl(marked.Lexer.lexInline(notes.get(k)!))}}`) : m));
  src = src.replace(/\[(-?@[^\]]+)\]/g, (_, body: string) => {
    const keys = body.split(/;\s*/).map((k) => k.trim().replace(/^-?@/, "").replace(/,.*$/, ""));
    if (keys.every((k) => /^(sec|eq|fig|tab|lst|ch|thm|lem|def):/.test(k))) return keep(keys.map((k) => (k.startsWith("eq:") ? `\\eqref{${k}}` : `\\ref{${k}}`)).join(", "));
    return keep(`\\cite{${keys.join(",")}}`);
  });
  const tokens = marked.lexer(src, { gfm: true });
  const body = restore(blk(tokens).join("\n\n"));
  if (math.length) used.add("amsmath");
  if (!o.standalone) return body + "\n";
  const pkgs = ["amsmath", "amssymb", "graphicx", "booktabs", "listings", "ulem", "hyperref"].filter((p) => used.has(p));
  return [
    `\\documentclass{${o.topLevel === "chapter" ? "report" : "article"}}`,
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage[T1]{fontenc}",
    ...pkgs.map((p) => (p === "ulem" ? "\\usepackage[normalem]{ulem}" : `\\usepackage{${p}}`)),
    title ? `\n\\title{${restore(inl(marked.Lexer.lexInline(title)))}}\n\\date{}` : "",
    "",
    "\\begin{document}",
    title ? "\\maketitle\n" : "",
    body,
    "",
    "\\end{document}",
    "",
  ]
    .filter((l, i, a) => !(l === "" && a[i - 1] === ""))
    .join("\n");
}
