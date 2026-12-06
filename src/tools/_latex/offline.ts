// "Make LaTeX available offline": download the engine, the format and the common packages, fonts and classes ahead of
// time, by compiling every starter template plus one tiny document per common package. The engine's worker records
// every TeX Live answer in IndexedDB, so afterwards those documents compile with the network off.
import { CancelledError, TexEngine, type EngineKind } from "./engine";
import { WS_TEMPLATES } from "./ws-templates";

/** Packages fetched one by one (a failure in one does not stop the rest). pdfLaTeX-only packages. */
export const OFFLINE_PACKAGES = [
  "algorithm", "algorithm2e", "algpseudocode", "amsmath", "amssymb", "amsthm", "appendix", "babel", "biblatex", "bm", "booktabs", "caption", "chemfig", "circuitikz", "cleveref", "colortbl", "csquotes",
  "enumitem", "etoolbox", "fancyhdr", "fancyvrb", "float", "fontawesome5", "forest", "geometry", "glossaries", "graphicx", "hyperref", "lastpage", "lineno", "lipsum", "listings", "lmodern", "longtable",
  "makecell", "mathtools", "mdframed", "mhchem", "microtype", "multicol", "multirow", "natbib", "parskip", "pdfpages", "pgfplots", "pgfplotstable", "physics", "setspace", "siunitx", "subcaption",
  "tabularx", "tcolorbox", "tikz-cd", "titlesec", "todonotes", "wrapfig", "xcolor",
];

const FONT_DOC = String.raw`\documentclass{article}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{amsmath,amssymb}
\begin{document}
Text \textbf{bold} \textit{italic} \textsl{slanted} \textsc{Small Caps} \textsf{sans \textbf{bold}} \texttt{mono}.
{\small small} {\large large} {\Large Large} {\huge huge}.
$\alpha+\beta=\int_0^1 f(x)\,dx \le \sum_{n} \mathbb{R}\mathcal{C}\mathfrak{g}$, \[ \Bigg( \frac{a}{b} \Bigg) \]
\end{document}
`;

const XE_DOC = String.raw`\documentclass{article}
\usepackage{fontspec}
\usepackage{unicode-math}
\setmainfont{TeX Gyre Termes}
\setsansfont{TeX Gyre Heros}
\setmonofont{TeX Gyre Cursor}
\setmathfont{Latin Modern Math}
\begin{document}
Text \textbf{bold} \textit{italic} \textbf{\textit{bold italic}} \textsf{sans} \texttt{mono}: café, Zürich.
$α + β = ∫_0^1 f(x)\,dx$
\end{document}
`;

const pkgDoc = (p: string) => `\\documentclass{article}\n\\usepackage{${p}}\n\\begin{document}\nx\n\\end{document}\n`;

export type OfflineStep = { done: number; total: number; label: string };

/** Approximate download for the whole offline set (measured 2026-12-06 on a cold cache), shown before starting. */
// pdfTeX: engine 1,874,530 + 614 TeX Live files 31,137,534. XeTeX: engines 3,941,647 + 70 files 35,366,258.
export const OFFLINE_BYTES: Record<EngineKind, number> = { pdftex: 33_012_064, xetex: 39_307_905 };

/** Run the warm-up for the given engines. Rejects with CancelledError when `signal` aborts. */
export async function makeOffline(kinds: EngineKind[], onStep: (s: OfflineStep) => void, signal?: AbortSignal): Promise<{ failed: string[]; bytes: number }> {
  const jobs: { kind: EngineKind; label: string; files: { path: string; data: string }[]; main: string }[] = [];
  for (const kind of kinds) {
    jobs.push({ kind, label: kind === "xetex" ? "XeLaTeX" : "pdfLaTeX", files: [{ path: "main.tex", data: kind === "xetex" ? XE_DOC : FONT_DOC }], main: "main.tex" });
    for (const t of WS_TEMPLATES) if (t.engine === kind && t.id !== "blank") jobs.push({ kind, label: t.id, files: t.files, main: t.main });
    if (kind === "pdftex") for (const p of OFFLINE_PACKAGES) jobs.push({ kind, label: p, files: [{ path: "main.tex", data: pkgDoc(p) }], main: "main.tex" });
  }
  const engines = new Map<EngineKind, TexEngine>();
  const failed: string[] = [];
  const stop = () => engines.forEach((e) => e.terminate());
  signal?.addEventListener("abort", stop);
  try {
    for (let i = 0; i < jobs.length; i++) {
      if (signal?.aborted) throw new CancelledError();
      const j = jobs[i];
      onStep({ done: i, total: jobs.length, label: j.label });
      let e = engines.get(j.kind);
      if (!e) engines.set(j.kind, (e = new TexEngine(j.kind)));
      if (!e.ready) await e.load();
      const r = await e.compile(j.files, j.main, undefined, j.kind === "pdftex" && j.label.length > 0 && OFFLINE_PACKAGES.includes(j.label) ? 1 : 3);
      if (!r.ok) failed.push(j.label);
    }
    onStep({ done: jobs.length, total: jobs.length, label: "" });
    let bytes = 0;
    engines.forEach((e) => (bytes += e.fetchedBytes));
    return { failed, bytes };
  } finally {
    signal?.removeEventListener("abort", stop);
    stop();
  }
}
