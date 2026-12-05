// texcount-style word counting for LaTeX source: words in running text, in headings and in captions are counted
// separately; inline and display math are counted as formulas, not words; commands, comments, labels, references
// and the preamble are ignored. Gives a per-section breakdown.
export type Bucket = { title: string; level: number; text: number; headers: number; captions: number; footnotes: number; inline: number; display: number; headings: number; floats: number };
export type CountResult = { total: Bucket; sections: Bucket[]; chars: number; hasDocument: boolean };
export type CountOpts = { includeFootnotes: boolean; includeBibliography: boolean; countNumbers: boolean };

type Ctx = "text" | "header" | "caption" | "footnote" | "float" | "ignore";

const LEVEL: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, subparagraph: 6 };
const HEADERS = new Set([...Object.keys(LEVEL), "title", "subtitle", "frametitle", "framesubtitle"]);
// Commands whose arguments are not prose (n = number of brace arguments to skip).
const SKIP: Record<string, number> = {
  label: 1, ref: 1, eqref: 1, pageref: 1, autoref: 1, cref: 1, Cref: 1, nameref: 1, cite: 1, citep: 1, citet: 1, citeauthor: 1, citeyear: 1, parencite: 1, textcite: 1, autocite: 1, nocite: 1,
  usepackage: 1, documentclass: 1, input: 1, include: 1, includegraphics: 1, bibliography: 1, bibliographystyle: 1, addbibresource: 1, url: 1, href: 1, hypersetup: 1,
  newcommand: 2, renewcommand: 2, providecommand: 2, newenvironment: 3, renewenvironment: 3, setlength: 2, addtolength: 2, setcounter: 2, addtocounter: 2, vspace: 1, hspace: 1, "vspace*": 1, "hspace*": 1,
  color: 1, textcolor: 1, pagestyle: 1, thispagestyle: 1, pagenumbering: 1, newtheorem: 2, graphicspath: 1, geometry: 1, linespread: 1, setlist: 1, definecolor: 3, author: 1, date: 1, address: 1, signature: 1,
  multicolumn: 2, multirow: 2, cline: 1, cmidrule: 1, rule: 2, raisebox: 1, resizebox: 2, scalebox: 1, makebox: 0, fontsize: 2, selectfont: 0, usetheme: 1, usecolortheme: 1, setbeamertemplate: 1,
};
const MATH_ENVS = new Set(["equation", "equation*", "align", "align*", "alignat", "alignat*", "gather", "gather*", "multline", "multline*", "flalign", "flalign*", "eqnarray", "eqnarray*", "displaymath", "math", "dmath", "dmath*"]);
const IGNORE_ENVS = new Set(["verbatim", "verbatim*", "lstlisting", "minted", "comment", "tikzpicture", "filecontents", "filecontents*", "Verbatim"]);
const FLOAT_ENVS = new Set(["figure", "figure*", "table", "table*", "wrapfigure", "wraptable", "subfigure"]);

const empty = (title: string, level: number): Bucket => ({ title, level, text: 0, headers: 0, captions: 0, footnotes: 0, inline: 0, display: 0, headings: 0, floats: 0 });

/** Remove % comments (not \%). */
export function stripComments(s: string) {
  return s
    .split("\n")
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        if (line[i] === "\\") i++;
        else if (line[i] === "%") return line.slice(0, i);
      }
      return line;
    })
    .join("\n");
}

function matchBrace(s: string, i: number) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "{") d++;
    else if (s[j] === "}" && --d === 0) return j;
  }
  return s.length - 1;
}
function matchBracket(s: string, i: number) {
  let d = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") {
      j++;
      continue;
    }
    if (s[j] === "{") d++;
    else if (s[j] === "}") d--;
    else if (s[j] === "]" && d === 0) return j;
  }
  return s.length - 1;
}

export function countLatex(src: string, o: CountOpts): CountResult {
  const clean = stripComments(src.replace(/\r\n?/g, "\n"));
  const b = clean.indexOf("\\begin{document}");
  const e = clean.lastIndexOf("\\end{document}");
  const hasDocument = b >= 0;
  // The title, which sits in the preamble, counts as a heading.
  const pre = hasDocument ? clean.slice(0, b) : "";
  let body = hasDocument ? clean.slice(b + "\\begin{document}".length, e > b ? e : undefined) : clean;
  if (!o.includeBibliography) body = body.replace(/\\begin\{thebibliography\}[\s\S]*?\\end\{thebibliography\}/g, " ");

  const total = empty("", -1);
  let cur = empty("", -1);
  const sections: Bucket[] = [cur];
  const bump = (k: keyof Omit<Bucket, "title" | "level">, n = 1) => {
    cur[k] += n;
    total[k] += n;
  };
  let chars = 0;
  const wordRe = o.countNumbers ? /[\p{L}\p{N}]/u : /\p{L}/u;

  const addWord = (w: string, ctx: Ctx) => {
    if (!wordRe.test(w)) return;
    if (ctx === "text") bump("text");
    else if (ctx === "header") bump("headers");
    else if (ctx === "caption") bump("captions");
    else if (ctx === "footnote") bump(o.includeFootnotes ? "text" : "footnotes");
    if (ctx !== "ignore" && ctx !== "float") chars += w.length;
  };

  const walk = (s: string, ctx: Ctx) => {
    let word = "";
    const flush = () => {
      if (word) addWord(word, ctx);
      word = "";
    };
    let i = 0;
    const skipOpt = () => {
      while (true) {
        let j = i;
        while (j < s.length && /\s/.test(s[j]) && s[j] !== "\n") j++;
        if (s[j] === "[") i = matchBracket(s, j) + 1;
        else if (s[j] === "*") i = j + 1;
        else return;
      }
    };
    const readArg = (): string | null => {
      let j = i;
      while (j < s.length && /\s/.test(s[j])) j++;
      if (s[j] !== "{") {
        // A single token argument (e.g. \cite x) is rare; treat as none.
        return null;
      }
      const k = matchBrace(s, j);
      i = k + 1;
      return s.slice(j + 1, k);
    };
    while (i < s.length) {
      const ch = s[i];
      if (ch === "\\") {
        flush();
        const m = /^\\([a-zA-Z@]+\*?|.)/.exec(s.slice(i, i + 60));
        const name = m ? m[1] : "";
        i += m ? m[0].length : 1;
        if (name === "(" || name === "[") {
          const close = name === "(" ? "\\)" : "\\]";
          const k = s.indexOf(close, i);
          if (ctx !== "ignore") bump(name === "(" ? "inline" : "display");
          i = k < 0 ? s.length : k + 2;
          continue;
        }
        if (name === "begin") {
          const env = readArg() ?? "";
          const endTag = `\\end{${env}}`;
          if (MATH_ENVS.has(env) || IGNORE_ENVS.has(env)) {
            const k = s.indexOf(endTag, i);
            if (MATH_ENVS.has(env) && ctx !== "ignore") bump("display");
            i = k < 0 ? s.length : k + endTag.length;
            continue;
          }
          if (FLOAT_ENVS.has(env)) {
            const k = s.indexOf(endTag, i);
            const inner = s.slice(i, k < 0 ? s.length : k);
            if (ctx !== "ignore") bump("floats");
            walk(inner, "float");
            i = k < 0 ? s.length : k + endTag.length;
            continue;
          }
          skipOpt();
          // Environment arguments like tabular's column spec are not words.
          if (/^(tabular|tabularx|array|longtable|minipage|multicols|tabu)\*?$/.test(env)) {
            if (env === "tabularx" || env === "minipage" || env === "multicols") readArg();
            readArg();
          }
          continue;
        }
        if (name === "end") {
          readArg();
          continue;
        }
        const base = name.replace(/\*$/, "");
        if (HEADERS.has(base)) {
          skipOpt();
          const arg = readArg();
          if (arg != null) {
            if (base in LEVEL && ctx !== "ignore") {
              cur = empty(arg.replace(/\\[a-zA-Z]+\s*/g, "").replace(/[{}$]/g, "").trim(), LEVEL[base]);
              sections.push(cur);
            }
            if (ctx !== "ignore") bump("headings");
            walk(arg, ctx === "ignore" ? "ignore" : "header");
          }
          continue;
        }
        if (base === "caption") {
          skipOpt();
          const arg = readArg();
          if (arg != null) walk(arg, ctx === "ignore" ? "ignore" : "caption");
          continue;
        }
        if (base === "footnote" || base === "footnotetext") {
          skipOpt();
          const arg = readArg();
          if (arg != null) walk(arg, ctx === "ignore" ? "ignore" : "footnote");
          continue;
        }
        if (base in SKIP) {
          skipOpt();
          for (let k = 0; k < SKIP[base]; k++) {
            skipOpt();
            if (readArg() == null) break;
          }
          continue;
        }
        if (name.length === 1) {
          // \% \& \_ etc. are part of words; \\ and \, are separators.
          if (/[%&_#$]/.test(name)) word += name;
          continue;
        }
        // Any other command: drop it, keep counting inside its arguments.
        skipOpt();
        continue;
      }
      if (ch === "$") {
        flush();
        const display = s[i + 1] === "$";
        const close = display ? "$$" : "$";
        let k = i + close.length;
        for (; k < s.length; k++) {
          if (s[k] === "\\") {
            k++;
            continue;
          }
          if (s.startsWith(close, k)) break;
        }
        if (ctx !== "ignore") bump(display ? "display" : "inline");
        i = k + close.length;
        continue;
      }
      // Decimal points and thousands separators inside numbers (3.14, 1,000) keep the number one word.
      if ((ch === "." || ch === ",") && /\d$/.test(word) && /\d/.test(s[i + 1] ?? "")) {
        word += ch;
        i++;
        continue;
      }
      if (/[\p{L}\p{N}'’\-]/u.test(ch) && !(ch === "-" && !word)) {
        word += ch;
        i++;
        continue;
      }
      flush();
      i++;
    }
    flush();
  };

  // \title in the preamble counts as a heading.
  const tm = /\\title\s*(\[[^\]]*\])?\s*\{/.exec(pre);
  if (tm) {
    const j = tm.index + tm[0].length - 1;
    const k = matchBrace(pre, j);
    bump("headings");
    walk(pre.slice(j + 1, k), "header");
  }
  walk(body, "text");
  const used = sections.filter((x, i) => i > 0 || x.text + x.headers + x.captions + x.footnotes + x.inline + x.display + x.floats > 0);
  return { total, sections: used, chars, hasDocument };
}
