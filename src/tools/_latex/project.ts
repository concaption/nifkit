// Pure helpers for a LaTeX project (a flat list of files with folder paths): main-file and engine detection, labels,
// bibliography keys, outline, include graph and Overleaf-compatible ZIP import/export. No DOM, no React.
import type { EngineKind } from "./engine";

export type WsFile = { path: string; data: string | Uint8Array };

export const TEXT_EXT = /\.(tex|bib|cls|sty|bst|bbx|cbx|lbx|dbx|txt|md|csv|dat|tsv|def|cfg|clo|ltx|fd|ist|gnuplot|tikz|pgf|latexmkrc|json|xml|yaml|yml|lua|py|r|m)$/i;
export const IMAGE_EXT = /\.(png|jpe?g|gif|svg|webp|bmp)$/i;
export const GRAPHIC_EXT = /\.(png|jpe?g|pdf|eps)$/i;

export const isText = (f: WsFile | undefined): f is WsFile & { data: string } => !!f && typeof f.data === "string";
export const dirOf = (p: string) => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const baseOf = (p: string) => p.slice(p.lastIndexOf("/") + 1);

/** Normalise a user-typed or zipped path: forward slashes, no leading ./ or /, no .. segments, safe characters. */
export function cleanPath(p: string) {
  const out: string[] = [];
  for (const seg of p.replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") {
      out.pop();
      continue;
    }
    out.push(seg.replace(/[\u0000-\u001f<>:"|?*]/g, "_"));
  }
  return out.join("/");
}

/** Join a path relative to a directory (as \input does from the main file's folder). */
export function joinPath(dir: string, rel: string) {
  return cleanPath(rel.startsWith("/") ? rel : dir ? dir + "/" + rel : rel);
}

export function stripComments(line: string) {
  // A % not preceded by a backslash starts a comment.
  const m = line.match(/(^|[^\\])(\\\\)*%/);
  return m ? line.slice(0, (m.index ?? 0) + m[0].length - 1) : line;
}

/** The `% !TEX root = ...` / `% !TEX program = ...` magic comments in the first lines of a file. */
export function magic(src: string) {
  const out: { root?: string; program?: string } = {};
  for (const l of src.split("\n", 20)) {
    const m = l.match(/^\s*%\s*!\s*TEX\s+(root|program|TS-program)\s*=\s*(.+?)\s*$/i);
    if (m) {
      if (/root/i.test(m[1])) out.root = m[2];
      else out.program = m[2].toLowerCase();
    }
  }
  return out;
}

const isDocRoot = (s: string) => /^[^%\n]*\\documentclass/m.test(s) && /^[^%\n]*\\begin\s*\{document\}/m.test(s);

/** Pick the main file: a `% !TEX root` target, then main.tex (shallowest), then any file with \documentclass and \begin{document}. */
export function detectMain(files: WsFile[]): string | null {
  const tex = files.filter((f) => isText(f) && /\.tex$/i.test(f.path)) as (WsFile & { data: string })[];
  const has = (p: string) => tex.some((f) => f.path === p);
  for (const f of tex) {
    const r = magic(f.data).root;
    if (r) {
      const p = joinPath(dirOf(f.path), r);
      if (has(p)) return p;
      if (has(p + ".tex")) return p + ".tex";
    }
  }
  const depth = (p: string) => p.split("/").length;
  const roots = tex.filter((f) => isDocRoot(f.data)).sort((a, b) => depth(a.path) - depth(b.path) || a.path.localeCompare(b.path));
  const mains = tex.filter((f) => baseOf(f.path).toLowerCase() === "main.tex").sort((a, b) => depth(a.path) - depth(b.path));
  const goodMain = mains.find((f) => isDocRoot(f.data));
  if (goodMain) return goodMain.path;
  if (roots.length) return roots[0].path;
  if (mains.length) return mains[0].path;
  return tex[0]?.path ?? null;
}

/** XeLaTeX when the file asks for it (magic comment) or loads fontspec / unicode-math / polyglossia. */
export function detectEngine(files: WsFile[], main: string | null): EngineKind {
  const f = files.find((x) => x.path === main);
  if (!isText(f)) return "pdftex";
  const prog = magic(f.data).program;
  if (prog) return /xe/.test(prog) ? "xetex" : "pdftex";
  return /\\usepackage(\[[^\]]*\])?\{[^}]*\b(fontspec|unicode-math|polyglossia|xeCJK|xltxtra)\b/.test(f.data) ? "xetex" : "pdftex";
}

// ---- Scanning --------------------------------------------------------------------------------------------------
export type Label = { key: string; file: string; line: number; context: string };
export type BibEntry = { key: string; type: string; title: string; author: string; year: string; file: string; line: number };
export type Heading = { level: number; title: string; file: string; line: number; star: boolean };

const LEVELS: Record<string, number> = { part: 0, chapter: 1, section: 2, subsection: 3, subsubsection: 4, paragraph: 5, frametitle: 3 };

export function scanLabels(files: WsFile[]): Label[] {
  const out: Label[] = [];
  for (const f of files) {
    if (!isText(f) || !/\.(tex|ltx)$/i.test(f.path)) continue;
    const lines = f.data.split("\n");
    let ctx = "";
    lines.forEach((raw, i) => {
      const l = stripComments(raw);
      const h = l.match(/\\(part|chapter|section|subsection|subsubsection|caption|begin)\*?(?:\[[^\]]*\])?\{([^}]*)\}/);
      if (h) ctx = h[1] === "begin" ? h[2] : h[2].trim();
      for (const m of l.matchAll(/\\label\{([^}]+)\}/g)) out.push({ key: m[1].trim(), file: f.path, line: i + 1, context: ctx });
    });
  }
  return out;
}

/** Read the value of one BibTeX field from an entry body (braces or quotes, nested braces allowed). */
function field(body: string, name: string) {
  const m = new RegExp(`(?:^|[,\\s])${name}\\s*=\\s*`, "i").exec(body);
  if (!m) return "";
  let i = m.index + m[0].length;
  const open = body[i];
  let val = "";
  if (open === "{" || open === '"') {
    let depth = 0;
    for (i++; i < body.length; i++) {
      const ch = body[i];
      if (open === '"' && ch === '"' && depth === 0) break;
      if (ch === "{") depth++;
      else if (ch === "}") {
        if (depth === 0 && open === "{") break;
        depth--;
      }
      val += ch;
    }
  } else val = (body.slice(i).match(/^[\w.-]+/) ?? [""])[0];
  return val.replace(/[{}]/g, "").replace(/\\[a-zA-Z]+\s*/g, "").replace(/\s+/g, " ").trim();
}

export function scanBib(files: WsFile[]): BibEntry[] {
  const out: BibEntry[] = [];
  for (const f of files) {
    if (!isText(f) || !/\.bib$/i.test(f.path)) continue;
    const src = f.data as string;
    const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const type = m[1].toLowerCase();
      if (type === "comment" || type === "string" || type === "preamble") continue;
      const next = src.slice(re.lastIndex).search(/\n\s*@\w+\s*[{(]/);
      const body = next < 0 ? src.slice(re.lastIndex) : src.slice(re.lastIndex, re.lastIndex + next);
      const line = src.slice(0, m.index).split("\n").length;
      const author = field(body, "author") || field(body, "editor");
      const short = author
        .split(/\s+and\s+/i)
        .map((a) => (a.includes(",") ? a.split(",")[0] : a.split(" ").pop() ?? a).trim())
        .filter(Boolean);
      out.push({ key: m[2], type, title: field(body, "title"), author: short.length > 2 ? short[0] + " et al." : short.join(", "), year: field(body, "year") || field(body, "date").slice(0, 4), file: f.path, line });
    }
  }
  return out;
}

/** Files a .tex file pulls in with \input / \include / \subfile, resolved against the project. */
export function includesOf(f: WsFile & { data: string }, files: WsFile[], root: string): string[] {
  const out: string[] = [];
  const base = dirOf(root);
  for (const raw of f.data.split("\n")) {
    const l = stripComments(raw);
    for (const m of l.matchAll(/\\(input|include|subfile|subfileinclude)\s*\{([^}]+)\}/g)) {
      const name = m[2].trim();
      // The engine runs in the project root (as Overleaf does); also try the main file's and the including file's folder.
      for (const cand of [cleanPath(name), joinPath(base, name), joinPath(dirOf(f.path), name)]) {
        const hit = files.find((x) => x.path === cand || x.path === cand + ".tex");
        if (hit) {
          out.push(hit.path);
          break;
        }
      }
    }
  }
  return out;
}

/** .tex files in reading order starting at the main file (each once), then any .tex not reached. */
export function texOrder(files: WsFile[], main: string | null): string[] {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (p: string) => {
    if (seen.has(p)) return;
    seen.add(p);
    const f = files.find((x) => x.path === p);
    if (!isText(f)) return;
    order.push(p);
    for (const inc of includesOf(f, files, main ?? p)) visit(inc);
  };
  if (main) visit(main);
  return order;
}

/** Section headings across the document, following \input / \include from the main file. */
export function outline(files: WsFile[], main: string | null): Heading[] {
  const out: Heading[] = [];
  const seen = new Set<string>();
  const walk = (p: string) => {
    if (seen.has(p)) return;
    seen.add(p);
    const f = files.find((x) => x.path === p);
    if (!isText(f)) return;
    f.data.split("\n").forEach((raw, i) => {
      const l = stripComments(raw);
      const re = /\\(part|chapter|section|subsection|subsubsection|paragraph|frametitle|input|include|subfile)(\*?)\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
      for (const m of l.matchAll(re)) {
        if (m[1] === "input" || m[1] === "include" || m[1] === "subfile") {
          const hit = includesOf({ path: p, data: m[0] }, files, main ?? p)[0];
          if (hit) walk(hit);
          continue;
        }
        out.push({ level: LEVELS[m[1]], title: m[3].replace(/\\[a-zA-Z]+\s*/g, "").replace(/[{}]/g, "").trim() || "...", file: p, line: i + 1, star: m[2] === "*" });
      }
    });
  };
  if (main) walk(main);
  return out;
}

// ---- ZIP -------------------------------------------------------------------------------------------------------
const JUNK = /(^|\/)(__MACOSX|\.DS_Store|Thumbs\.db|\.git)(\/|$)|(^|\/)\._/;
// Build products that should not come back in as sources.
const PRODUCT = /\.(aux|log|out|toc|lof|lot|bbl|blg|fls|fdb_latexmk|synctex\.gz|nav|snm|vrb|xdv|run\.xml|bcf)$/i;

/** Read an Overleaf-style project ZIP into files, keeping folders. A single top folder wrapping everything is dropped. */
export async function importZip(buf: ArrayBuffer | Blob): Promise<WsFile[]> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buf);
  const entries = Object.values(zip.files).filter((e) => !e.dir && !JUNK.test(e.name) && !PRODUCT.test(e.name));
  const paths = entries.map((e) => cleanPath(e.name));
  const tops = new Set(paths.map((p) => p.split("/")[0]));
  const strip = tops.size === 1 && paths.every((p) => p.includes("/")) ? [...tops][0].length + 1 : 0;
  const out: WsFile[] = [];
  for (let i = 0; i < entries.length; i++) {
    const path = paths[i].slice(strip);
    if (!path) continue;
    const bytes = await entries[i].async("uint8array");
    out.push({ path, data: TEXT_EXT.test(path) ? decodeText(bytes) : bytes });
  }
  return out;
}

export function decodeText(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("latin1").decode(bytes);
  }
}

/** The same tree as a ZIP (empty folders kept), optionally with the compiled PDF next to the main file. */
export async function exportZip(files: WsFile[], folders: string[] = [], extra?: WsFile): Promise<Blob> {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  for (const d of folders) if (!files.some((f) => f.path.startsWith(d + "/"))) zip.folder(d);
  for (const f of files) zip.file(f.path, f.data);
  if (extra && !files.some((f) => f.path === extra.path)) zip.file(extra.path, extra.data);
  return zip.generateAsync({ type: "blob", compression: "DEFLATE" });
}

// ---- Completion data -------------------------------------------------------------------------------------------
export const PACKAGES = [
  "algorithm", "algorithm2e", "algorithmicx", "algpseudocode", "amsfonts", "amsmath", "amssymb", "amsthm", "appendix", "array", "babel", "beamerposter", "biblatex", "blindtext", "bm", "booktabs",
  "breakurl", "calc", "caption", "changepage", "chemfig", "circuitikz", "cite", "cleveref", "color", "colortbl", "comment", "csquotes", "currvita", "dcolumn", "diagbox", "doi", "enumitem", "epigraph",
  "epstopdf", "eso-pic", "etoolbox", "euler", "everypage", "fancybox", "fancyhdr", "fancyvrb", "float", "floatrow", "fontawesome", "fontawesome5", "fontenc", "fontspec", "footmisc", "forest", "fullpage",
  "geometry", "glossaries", "graphicx", "hyperref", "ifthen", "imakeidx", "import", "indentfirst", "inputenc", "lastpage", "latexsym", "lineno", "lipsum", "listings", "lmodern", "longtable", "makecell",
  "makeidx", "marginnote", "marvosym", "mathpazo", "mathptmx", "mathrsfs", "mathtools", "mdframed", "mhchem", "microtype", "minted", "multicol", "multirow", "natbib", "nicefrac", "nomencl", "paracol",
  "parskip", "pdflscape", "pdfpages", "pgf", "pgfplots", "pgfplotstable", "physics", "polyglossia", "qrcode", "ragged2e", "relsize", "rotating", "scrlayer-scrpage", "sectsty", "setspace", "siunitx",
  "soul", "standalone", "stmaryrd", "subcaption", "subfig", "subfiles", "tabularx", "tabu", "tcolorbox", "textcomp", "thmtools", "tikz", "tikz-cd", "titlesec", "titling", "tocbibind", "todonotes",
  "transparent", "ulem", "unicode-math", "units", "url", "verbatim", "wrapfig", "xcolor", "xeCJK", "xparse", "xspace", "xstring", "xltabular", "zref",
];

export const ENVIRONMENTS = [
  "abstract", "align", "align*", "alignat", "aligned", "appendices", "array", "block", "bmatrix", "cases", "center", "columns", "column", "corollary", "definition", "description", "document", "enumerate",
  "equation", "equation*", "example", "figure", "figure*", "flalign", "flushleft", "flushright", "frame", "gather", "gather*", "itemize", "lemma", "lstlisting", "minipage", "multicols", "multline",
  "pmatrix", "proof", "proposition", "quote", "quotation", "remark", "split", "subequations", "subfigure", "table", "table*", "tabular", "tabularx", "thebibliography", "theorem", "tikzpicture", "titlepage",
  "verbatim", "vmatrix", "wrapfigure", "alertblock", "exampleblock", "axis", "longtable", "landscape", "small", "footnotesize", "algorithm", "algorithmic",
];
