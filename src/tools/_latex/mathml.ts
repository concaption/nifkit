// Presentation MathML -> LaTeX. Works on any DOM-like tree (the browser's DOMParser, or xmldom in tests).
// If the MathML carries a TeX annotation (KaTeX, MathJax and Word output often do), that is used directly.
import { OPS, mathRun } from "./unicode";

export type MNode = { nodeType: number; nodeName: string; localName?: string | null; childNodes: ArrayLike<MNode>; textContent: string | null; getAttribute?: (n: string) => string | null };

const VARIANT: Record<string, string> = { bold: "mathbf", "double-struck": "mathbb", script: "mathcal", "bold-script": "mathcal", fraktur: "mathfrak", "sans-serif": "mathsf", monospace: "mathtt", normal: "mathrm", "bold-italic": "boldsymbol", italic: "mathit" };
const OVER: Record<string, string> = { "¯": "bar", "‾": "overline", "^": "hat", "ˆ": "hat", "~": "tilde", "˜": "tilde", "→": "vec", "⃗": "vec", "˙": "dot", "¨": "ddot", "ˇ": "check", "˘": "breve", "⏞": "overbrace", "⏟": "underbrace", "_": "underline", "̲": "underline" };
const FENCE: Record<string, string> = { "(": "(", ")": ")", "[": "[", "]": "]", "{": "\\{", "}": "\\}", "|": "|", "‖": "\\|", "⟨": "\\langle", "⟩": "\\rangle", "⌊": "\\lfloor", "⌋": "\\rfloor", "⌈": "\\lceil", "⌉": "\\rceil", "": "." };
const MATRIX: Record<string, string> = { "()": "pmatrix", "[]": "bmatrix", "{}": "Bmatrix", "||": "vmatrix", "‖‖": "Vmatrix" };

const name = (n: MNode) => (n.localName ?? n.nodeName).replace(/^.*:/, "").toLowerCase();
const kids = (n: MNode) => Array.from(n.childNodes).filter((c) => c.nodeType === 1);
const attr = (n: MNode, a: string) => n.getAttribute?.(a) ?? null;
const text = (n: MNode) => (n.textContent ?? "").trim();

/** Wrap in braces unless it is a single token. */
const g = (s: string) => (/^(\\[a-zA-Z]+|[^\s{}\\])$/.test(s) ? s : `{${s}}`);

function join(parts: string[]) {
  let out = "";
  for (const p of parts) {
    if (!p) continue;
    if ((/\\[a-zA-Z]+$/.test(out) || /[\^_][a-zA-Z0-9]$/.test(out)) && /^[a-zA-Z0-9]/.test(p)) out += " ";
    out += p;
  }
  return out;
}

function tokenText(s: string) {
  return mathRun(s);
}

export function mathmlNodeToLatex(n: MNode): string {
  const tag = name(n);
  const c = kids(n);
  const conv = (x: MNode | undefined) => (x ? mathmlNodeToLatex(x) : "");
  const row = (xs: MNode[]) => rowToLatex(xs);
  switch (tag) {
    case "math":
    case "mrow":
    case "mstyle":
    case "mpadded":
    case "merror":
    case "mtd":
      return row(c);
    case "semantics": {
      const ann = c.find((x) => name(x) === "annotation" && /tex/i.test(attr(x, "encoding") ?? ""));
      return ann ? text(ann) : conv(c[0]);
    }
    case "annotation":
    case "annotation-xml":
      return "";
    case "mi": {
      const t = text(n);
      const v = attr(n, "mathvariant");
      if ([...t].length > 1) return OPS.has(t) ? `\\${t}` : `\\mathrm{${t}}`;
      if (v && v !== "italic" && VARIANT[v] && /^[A-Za-z0-9]$/.test(t)) return `\\${VARIANT[v]}{${t}}`;
      return tokenText(t);
    }
    case "mn":
      return tokenText(text(n));
    case "mo": {
      const t = text(n);
      if (t === "⁡" || t === "⁢" || t === "⁣") return "";
      if (OPS.has(t)) return `\\${t}`;
      if (t === "{") return "\\{";
      if (t === "}") return "\\}";
      return tokenText(t);
    }
    case "mtext": {
      const t = n.textContent ?? "";
      return t.trim() ? `\\text{${t.replace(/[\\{}]/g, (x) => "\\" + x)}}` : "\\ ";
    }
    case "ms":
      return `\\text{"${text(n)}"}`;
    case "mspace": {
      const w = parseFloat(attr(n, "width") ?? "0");
      return w >= 2 ? "\\qquad " : w >= 1 ? "\\quad " : w > 0.2 ? "\\; " : w > 0 ? "\\," : "";
    }
    case "msup":
      return `${g(conv(c[0]))}^${g(conv(c[1]))}`;
    case "msub":
      return `${g(conv(c[0]))}_${g(conv(c[1]))}`;
    case "msubsup":
      return `${g(conv(c[0]))}_${g(conv(c[1]))}^${g(conv(c[2]))}`;
    case "mfrac": {
      if (attr(n, "linethickness") === "0" || attr(n, "linethickness") === "0px") return `\\genfrac{}{}{0pt}{}{${conv(c[0])}}{${conv(c[1])}}`;
      return `\\frac{${conv(c[0])}}{${conv(c[1])}}`;
    }
    case "msqrt":
      return `\\sqrt{${row(c)}}`;
    case "mroot":
      return `\\sqrt[${conv(c[1])}]{${conv(c[0])}}`;
    case "mover":
    case "munder": {
      const base = conv(c[0]);
      const mark = text(c[1] ?? n);
      const acc = name(c[1] ?? n) === "mo" ? OVER[mark] : undefined;
      if (acc && tag === "mover") return `\\${acc === "bar" && [...text(c[0])].length > 1 ? "overline" : acc}{${base}}`;
      if (tag === "munder" && (mark === "_" || mark === "̲")) return `\\underline{${base}}`;
      if (tag === "munder" && mark === "⏟") return `\\underbrace{${base}}`;
      const isOp = name(c[0]) === "mo" || OPS.has(text(c[0]));
      if (isOp) return `${base}${tag === "mover" ? "^" : "_"}${g(conv(c[1]))}`;
      return `\\${tag === "mover" ? "overset" : "underset"}{${conv(c[1])}}{${base}}`;
    }
    case "munderover": {
      const base = conv(c[0]);
      if (name(c[0]) === "mo" || OPS.has(text(c[0]))) return `${base}_${g(conv(c[1]))}^${g(conv(c[2]))}`;
      return `\\overset{${conv(c[2])}}{\\underset{${conv(c[1])}}{${base}}}`;
    }
    case "mtable":
      return tableBody(n, "matrix");
    case "mtr":
    case "mlabeledtr":
      return c.map(conv).join(" & ");
    case "mfenced": {
      const open = attr(n, "open") ?? "(";
      const close = attr(n, "close") ?? ")";
      const sep = attr(n, "separators") ?? ",";
      const body = c.map(conv).join(sep.trim() ? sep.trim()[0] + " " : " ");
      return `\\left${FENCE[open] ?? open}${body}\\right${FENCE[close] ?? close}`;
    }
    case "menclose": {
      const nota = attr(n, "notation") ?? "longdiv";
      if (/box|roundedbox/.test(nota)) return `\\boxed{${row(c)}}`;
      if (/updiagonalstrike|downdiagonalstrike/.test(nota)) return `\\cancel{${row(c)}}`;
      if (/horizontalstrike/.test(nota)) return `\\sout{${row(c)}}`;
      return row(c);
    }
    case "mphantom":
      return `\\phantom{${row(c)}}`;
    case "mmultiscripts":
      return conv(c[0]) + (c[1] ? `_${g(conv(c[1]))}` : "") + (c[2] ? `^${g(conv(c[2]))}` : "");
    case "none":
      return "";
    default:
      return row(c) || tokenText(text(n));
  }
}

function tableBody(n: MNode, env: string) {
  const rows = kids(n).filter((r) => /^(mtr|mlabeledtr)$/.test(name(r)));
  const body = rows.map((r) => kids(r).filter((d) => name(d) === "mtd").map(mathmlNodeToLatex).join(" & ")).join(" \\\\\n");
  return `\\begin{${env}}\n${body}\n\\end{${env}}`;
}

/** A row of siblings: detects fence pairs around a table (pmatrix etc.) and stretchy fences. */
function rowToLatex(xs: MNode[]): string {
  const parts: string[] = [];
  const fences = new Set<number>();
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    // ( mtable ) -> pmatrix
    if (name(x) === "mo" && i + 2 < xs.length && name(xs[i + 1]) === "mtable" && name(xs[i + 2]) === "mo") {
      const env = MATRIX[text(x) + text(xs[i + 2])];
      if (env) {
        parts.push(tableBody(xs[i + 1], env));
        i += 2;
        continue;
      }
    }
    // A brace on the left of a table with nothing on the right -> cases
    if (name(x) === "mo" && text(x) === "{" && i + 1 < xs.length && name(xs[i + 1]) === "mtable" && i + 2 === xs.length) {
      parts.push(tableBody(xs[i + 1], "cases"));
      i += 1;
      continue;
    }
    // An inner mrow made only of a fenced table should get the same treatment.
    if (name(x) === "mrow") {
      parts.push(rowToLatex(kids(x)));
      continue;
    }
    const isFence = name(x) === "mo" && (attr(x, "fence") === "true" || attr(x, "stretchy") === "true") && text(x) in FENCE && text(x) !== "";
    if (isFence) {
      // Stretchy fences become \left / \right when they open and close within this row.
      const t = text(x);
      const opener = "([{⟨⌊⌈".includes(t) || (t === "|" && !parts.some((p) => p.startsWith("\\left|")));
      fences.add(parts.length);
      parts.push((opener ? "\\left" : "\\right") + (FENCE[t] ?? t));
      continue;
    }
    parts.push(mathmlNodeToLatex(x));
  }
  // Balance \left/\right pairs: drop the sizing if they do not pair up.
  const L = parts.filter((p, i) => fences.has(i) && p.startsWith("\\left")).length;
  const R = parts.filter((p, i) => fences.has(i) && p.startsWith("\\right")).length;
  const fixed = L === R ? parts : parts.map((p, i) => (fences.has(i) ? p.replace(/^\\(left|right)/, "") : p));
  return join(fixed).replace(/\\left\(([^()\\]*)\\right\)/g, "($1)").replace(/\\left\[([^[\]\\]*)\\right\]/g, "[$1]");
}

export function mathmlToLatex(doc: { documentElement: MNode | null } | MNode): string {
  const root = "documentElement" in doc ? doc.documentElement : doc;
  if (!root) return "";
  return mathmlNodeToLatex(root).replace(/[ \t]+/g, " ").trim();
}

/** Indent MathML/XML: one element per line, leaf elements with their text kept on one line. */
export function prettyXml(xml: string, indent = "  "): string {
  const toks = xml.replace(/>\s+</g, "><").match(/<[^>]+>|[^<]+/g) ?? [];
  let depth = 0;
  const out: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (tk.startsWith("</")) {
      depth = Math.max(0, depth - 1);
      out.push(indent.repeat(depth) + tk);
    } else if (tk.startsWith("<") && !tk.endsWith("/>") && !tk.startsWith("<?") && !tk.startsWith("<!")) {
      // <mi>x</mi> stays on one line.
      if (toks[i + 1] && !toks[i + 1].startsWith("<") && toks[i + 2]?.startsWith("</")) {
        out.push(indent.repeat(depth) + tk + toks[i + 1] + toks[i + 2]);
        i += 2;
      } else {
        out.push(indent.repeat(depth) + tk);
        depth++;
      }
    } else out.push(indent.repeat(depth) + tk.trim());
  }
  return out.filter((l) => l.trim()).join("\n");
}

/** Find every <math> element in pasted MathML or HTML (browser only: uses DOMParser). */
export function parseMathml(src: string): MNode[] {
  const s = src.trim();
  if (!s) return [];
  const P = new DOMParser();
  const xml = P.parseFromString(/^<\?xml|^<math/.test(s) && (s.match(/<math\b/g) ?? []).length === 1 ? s : `<root xmlns:m="http://www.w3.org/1998/Math/MathML">${s.replace(/<\?xml[^>]*>/, "")}</root>`, "application/xml");
  let maths: Element[] = [];
  if (!xml.getElementsByTagName("parsererror").length) {
    maths = Array.from(xml.getElementsByTagNameNS("*", "math"));
    if (!maths.length && xml.documentElement.localName === "math") maths = [xml.documentElement];
  }
  if (!maths.length) {
    // Not well-formed XML (HTML entities, unclosed tags): let the HTML parser have a go.
    const html = P.parseFromString(s, "text/html");
    maths = Array.from(html.getElementsByTagName("math"));
  }
  if (!maths.length) throw new Error("no-math");
  return maths as unknown as MNode[];
}
