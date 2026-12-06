// LaTeX syntax highlighting + completions for CodeMirror 6 (a small StreamLanguage tokenizer, no extra package).
import { StreamLanguage, type StreamParser } from "@codemirror/language";
import type { Completion, CompletionContext, CompletionResult } from "@codemirror/autocomplete";
import type { Extension } from "@codemirror/state";
import { SYMBOLS } from "./symbols";

type St = { math: 0 | 1 | 2; arg: string | null };

const parser: StreamParser<St> = {
  name: "latex",
  startState: () => ({ math: 0, arg: null }),
  token(stream, st) {
    if (stream.match("%")) {
      stream.skipToEnd();
      return "comment";
    }
    if (st.arg) {
      // Environment / reference names right after \begin{, \end{, \ref{, \cite{ ...
      if (stream.match(/^[^}]+/)) return st.arg;
      st.arg = null;
    }
    if (stream.match(/^\\(begin|end)\{/)) {
      st.arg = "typeName";
      stream.backUp(1);
      return "keyword";
    }
    if (stream.match(/^\\(ref|eqref|cite|citep|citet|label|autoref|cref|Cref|pageref|input|include|includegraphics|usepackage|documentclass|bibliography|bibliographystyle)(\[[^\]]*\])?\{/)) {
      st.arg = "string";
      stream.backUp(1);
      return "keyword";
    }
    if (stream.match(/^\\(section|subsection|subsubsection|chapter|part|paragraph|title|author|caption)\*?/)) return "heading";
    if (stream.match("$$")) {
      st.math = st.math === 2 ? 0 : 2;
      return "keyword";
    }
    if (stream.match("$")) {
      st.math = st.math === 1 ? 0 : st.math === 0 ? 1 : st.math;
      return "keyword";
    }
    if (stream.match(/^\\[[\]()]/)) {
      st.math = stream.current()[1] === "[" || stream.current()[1] === "(" ? 2 : 0;
      return "keyword";
    }
    if (stream.match(/^\\([a-zA-Z@]+|.)/)) return st.math ? "atom" : "tagName";
    if (stream.match(/^[{}]/)) return "bracket";
    if (stream.match(/^[&^_]/)) return st.math ? "operator" : "meta";
    if (stream.match(/^[0-9.]+/)) return st.math ? "number" : null;
    stream.next();
    return st.math ? "variableName.special" : null;
  },
  languageData: { commentTokens: { line: "%" }, closeBrackets: { brackets: ["(", "[", "{", "$"] } },
};

const ENVS = ["document", "equation", "equation*", "align", "align*", "gather", "itemize", "enumerate", "description", "figure", "table", "tabular", "center", "abstract", "theorem", "proof", "lemma", "frame", "minipage", "verbatim", "quote", "cases", "pmatrix", "bmatrix", "array", "thebibliography"];
const CMDS = [
  "section{}", "subsection{}", "subsubsection{}", "chapter{}", "paragraph{}", "textbf{}", "textit{}", "emph{}", "underline{}", "texttt{}", "frac{}{}", "sqrt{}", "label{}", "ref{}", "eqref{}", "cite{}", "includegraphics[width=\\linewidth]{}",
  "item ", "caption{}", "centering", "usepackage{}", "documentclass{}", "title{}", "author{}", "date{}", "maketitle", "tableofcontents", "newpage", "footnote{}", "url{}", "href{}{}", "hline", "toprule", "midrule", "bottomrule", "left(", "right)",
  "mathbb{}", "mathcal{}", "mathbf{}", "mathrm{}", "text{}", "sum", "int", "prod", "lim", "infty", "partial", "nabla", "cdot", "times", "leq", "geq", "neq", "approx",
];

function complete(ctx: CompletionContext) {
  const env = ctx.matchBefore(/\\(begin|end)\{[\w*]*/);
  if (env) {
    const start = env.text.indexOf("{") + 1;
    return { from: env.from + start, options: ENVS.map((e) => ({ label: e, type: "type" })) };
  }
  const w = ctx.matchBefore(/\\[a-zA-Z]*/);
  if (!w || (w.from === w.to && !ctx.explicit)) return null;
  const seen = new Set<string>();
  const options = [
    ...CMDS.map((c) => ({ label: "\\" + c.replace(/[{[(].*$/, ""), apply: "\\" + c.replace(/\{\}$/, "{}"), type: "function" })),
    { label: "\\begin", apply: "\\begin{}", type: "keyword" },
    ...SYMBOLS.filter((s) => s.cmd.startsWith("\\") && /^\\[a-zA-Z]+$/.test(s.cmd)).map((s) => ({ label: s.cmd, detail: s.ch, type: "constant" })),
  ].filter((o) => (seen.has(o.label) ? false : (seen.add(o.label), true)));
  return { from: w.from, options, validFor: /^\\[a-zA-Z]*$/ };
}

/** What the workspace knows about the project, for argument completion (labels, citations, packages, paths). */
export type LatexContext = {
  labels: { key: string; file: string; line: number; context: string }[];
  bib: { key: string; title: string; author: string; year: string }[];
  packages: string[];
  environments: string[];
  /** Project paths: .tex files, images and .bib files. */
  paths: string[];
};

const REF_RE = /\\(?:ref|eqref|autoref|Autoref|cref|Cref|pageref|nameref|vref|labelcref|cpageref)\*?\{([^}]*)$/;
const CITE_RE = /\\(?:cite|citep|citet|citealp|citealt|citeauthor|citeyear|citeyearpar|parencite|textcite|autocite|footcite|fullcite|nocite|Cite|Parencite|Textcite|Autocite|smartcite|supercite)\*?(?:\[[^\]]*\]){0,2}\{([^}]*)$/;
const PKG_RE = /\\(?:usepackage|RequirePackage)(?:\[[^\]]*\])?\{([^}]*)$/;
const INPUT_RE = /\\(input|include|subfile|includeonly)\{([^}]*)$/;
const GRAPHICS_RE = /\\includegraphics\*?(?:\[[^\]]*\])?\{([^}]*)$/;
const BIBFILE_RE = /\\(?:bibliography|addbibresource)(?:\[[^\]]*\])?\{([^}]*)$/;

/** Completion of command arguments from the project: \ref, \cite, \usepackage, \input, \includegraphics, \begin. */
function projectComplete(get: () => LatexContext) {
  return (ctx: CompletionContext): CompletionResult | null => {
    const line = ctx.state.doc.lineAt(ctx.pos);
    const before = line.text.slice(0, ctx.pos - line.from);
    // Inside a comma list, complete the last item only.
    const item = (m: RegExpMatchArray, g = 1) => {
      const arg = m[g];
      const last = arg.lastIndexOf(",");
      const lead = arg.slice(last + 1).match(/^\s*/)![0].length;
      return ctx.pos - (arg.length - last - 1) + lead;
    };
    const c = get();
    let m = before.match(REF_RE);
    if (m) {
      const seen = new Set<string>();
      const options: Completion[] = c.labels.filter((l) => (seen.has(l.key) ? false : (seen.add(l.key), true))).map((l) => ({ label: l.key, detail: l.context, info: `${l.file}:${l.line}`, type: "variable" }));
      return { from: item(m), options, validFor: /^[^,}]*$/ };
    }
    m = before.match(CITE_RE);
    if (m) {
      const options: Completion[] = c.bib.map((b) => ({ label: b.key, detail: [b.author, b.year].filter(Boolean).join(" "), info: b.title || undefined, type: "text" }));
      return { from: item(m), options, validFor: /^[^,}]*$/ };
    }
    m = before.match(PKG_RE);
    if (m) return { from: item(m), options: c.packages.map((p) => ({ label: p, type: "namespace" })), validFor: /^[^,}]*$/ };
    m = before.match(INPUT_RE);
    if (m) {
      const tex = c.paths.filter((p) => /\.tex$/i.test(p));
      return { from: item(m, 2), options: tex.map((p) => ({ label: p.replace(/\.tex$/i, ""), detail: ".tex", type: "file" })), validFor: /^[^,}]*$/ };
    }
    m = before.match(GRAPHICS_RE);
    if (m) return { from: item(m), options: c.paths.filter((p) => /\.(png|jpe?g|pdf|eps|svg)$/i.test(p)).map((p) => ({ label: p, type: "file" })), validFor: /^[^}]*$/ };
    m = before.match(BIBFILE_RE);
    if (m) {
      const biblatex = /addbibresource/.test(before);
      return { from: item(m), options: c.paths.filter((p) => /\.bib$/i.test(p)).map((p) => ({ label: biblatex ? p : p.replace(/\.bib$/i, ""), type: "file" })), validFor: /^[^,}]*$/ };
    }
    m = before.match(/\\begin\{([\w*]*)$/);
    if (m) {
      const from = ctx.pos - m[1].length;
      const after = ctx.state.sliceDoc(ctx.pos, Math.min(ctx.state.doc.length, ctx.pos + 1));
      const indent = line.text.match(/^\s*/)![0];
      const names = [...new Set([...c.environments, ...ENVS])];
      return {
        from,
        options: names.map((e) => ({
          label: e,
          type: "type",
          apply: (view, _c, f, to) => {
            // Replace the name (and a closing brace typed by closeBrackets), then add the matching \end.
            const end = after === "}" ? to + 1 : to;
            const body = `${e}}\n${indent}  \n${indent}\\end{${e}}`;
            view.dispatch({ changes: { from: f, to: end, insert: body }, selection: { anchor: f + e.length + 2 + indent.length + 2 } });
          },
        })),
        validFor: /^[\w*]*$/,
      };
    }
    return null;
  };
}

export function latexLanguage(project?: () => LatexContext): Extension {
  const lang = StreamLanguage.define(parser);
  if (!project) return [lang, lang.data.of({ autocomplete: complete })];
  const pc = projectComplete(project);
  // Project-aware argument completion first; command completion only when no argument context matched.
  const both = (ctx: CompletionContext) => pc(ctx) ?? complete(ctx);
  return [lang, lang.data.of({ autocomplete: both })];
}
