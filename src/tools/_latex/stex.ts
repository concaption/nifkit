// LaTeX syntax highlighting + completions for CodeMirror 6 (a small StreamLanguage tokenizer, no extra package).
import { StreamLanguage, type StreamParser } from "@codemirror/language";
import type { CompletionContext } from "@codemirror/autocomplete";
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

export function latexLanguage(): Extension {
  const lang = StreamLanguage.define(parser);
  return [lang, lang.data.of({ autocomplete: complete })];
}
