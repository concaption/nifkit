// CSS minifier for pack developer-2. Strings, url() and comments are kept intact.

export type CssOpts = { keepImportant?: boolean; colors?: boolean; zeros?: boolean; dropEmpty?: boolean };

type Piece = { s: string; lit: boolean };

/** Split into literal pieces (strings, url(...), kept comments) and code. Drops normal comments. */
function split(css: string, keepImportant: boolean): Piece[] {
  const out: Piece[] = [];
  let code = "";
  let i = 0;
  const n = css.length;
  const push = (s: string) => {
    if (code) out.push({ s: code, lit: false });
    code = "";
    out.push({ s, lit: true });
  };
  while (i < n) {
    const ch = css[i];
    if (ch === "/" && css[i + 1] === "*") {
      const e = css.indexOf("*/", i + 2);
      const end = e < 0 ? n : e + 2;
      if (keepImportant && css[i + 2] === "!") push(css.slice(i, end));
      else code += " ";
      i = end;
      continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < n && css[j] !== ch && css[j] !== "\n") j += css[j] === "\\" ? 2 : 1;
      push(css.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (/^url\(/i.test(css.slice(i, i + 4)) && !/[\w-]/.test(css[i - 1] ?? "")) {
      let j = i + 4;
      while (j < n && /\s/.test(css[j])) j++;
      if (css[j] !== '"' && css[j] !== "'") {
        const e = css.indexOf(")", j);
        const end = e < 0 ? n : e + 1;
        push("url(" + css.slice(j, end - 1).trim() + ")");
        i = end;
        continue;
      }
    }
    code += ch;
    i++;
  }
  if (code) out.push({ s: code, lit: false });
  return out;
}

const UNITS = "px|em|rem|ex|ch|vw|vh|vmin|vmax|cm|mm|in|pt|pc|q|svh|lvh|dvh|svw|lvw|dvw";

/** Apply fn only to the parts of s that sit outside parentheses (calc() needs its units). */
function outsideParens(s: string, start: number, fn: (x: string) => string) {
  let out = "";
  let seg = "";
  let d = start;
  for (const ch of s) {
    if (ch === "(" ) {
      if (d === 0) {
        out += fn(seg);
        seg = "";
      }
      d++;
      out += ch;
      continue;
    }
    if (ch === ")") {
      d = Math.max(0, d - 1);
      out += ch;
      continue;
    }
    if (d === 0) seg += ch;
    else out += ch;
  }
  return out + fn(seg);
}

function squeeze(code: string, o: CssOpts, parenDepth: { v: number }) {
  const startDepth = parenDepth.v;
  let s = code.replace(/\s+/g, " ");
  // Remove spaces around structural characters. "+" and "-" need care inside calc().
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "(") parenDepth.v++;
    if (ch === ")") parenDepth.v = Math.max(0, parenDepth.v - 1);
    if (ch === " ") {
      const prev = out[out.length - 1] ?? "";
      const next = s[i + 1] ?? "";
      const hard = "{};,>~";
      if (hard.includes(prev) || hard.includes(next) || prev === "" || next === "") continue;
      if (next === ":" || prev === ":") {
        // "a :hover" would change meaning; only drop the space after a colon.
        if (prev === ":") continue;
        // "margin :0" inside a rule: the word before is a property name.
        if (next === ":" && /[{;][-\w]+$/.test(out)) continue;
      }
      if ((prev === "+" || next === "+") && parenDepth.v === 0) continue;
      if (next === ")" || prev === "(") continue;
      if (prev === "!" || next === "!") {
        if (next === "!") continue;
      }
      out += " ";
      continue;
    }
    out += ch;
  }
  s = out.replace(/;+}/g, "}").replace(/;{2,}/g, ";");
  s = s.replace(/!\s*important/gi, "!important");
  if (o.zeros !== false) {
    const unitRe = new RegExp(`(^|[\\s:,])(-?)0+(\\.0+)?(?:${UNITS})(?=[\\s;,}!]|$)`, "gi");
    s = outsideParens(s, startDepth, (x) => x.replace(unitRe, "$1$20"));
    s = s.replace(/(^|[\s:,(])(-?)0+\.(\d)/g, "$1$2.$3");
    s = s.replace(/(^|[\s:,(])(-?)(\d+)\.0+(?=[^\d])/g, "$1$2$3");
    s = s.replace(/(\d?\.\d*?[1-9])0+(?=[^\d]|$)/g, "$1");
    s = s.replace(/(^|[\s:,(])-0(?=[\s;,)}]|$)/g, "$10");
  }
  if (o.colors !== false) {
    s = s.replace(/#([0-9a-fA-F])\1([0-9a-fA-F])\2([0-9a-fA-F])\3(?![0-9a-fA-F])/g, "#$1$2$3");
    s = s.replace(/#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})(?![0-9a-fA-F])/g, (m) => m.toLowerCase());
  }
  return s;
}

export function minifyCss(css: string, o: CssOpts = {}): string {
  const pieces = split(css, o.keepImportant ?? true);
  const depth = { v: 0 };
  let out = "";
  for (const p of pieces) {
    if (p.lit) {
      out += p.s;
      continue;
    }
    const sq = squeeze(p.s, o, depth);
    // Join pieces without leaving or losing a needed space.
    if (out && sq.startsWith(" ") && /[{};,:>~(]$/.test(out)) out += sq.trimStart();
    else out += sq;
  }
  out = out.trim().replace(/;}/g, "}");
  if (o.dropEmpty !== false) {
    let prev = "";
    while (prev !== out) {
      prev = out;
      out = out.replace(/(^|[{}])[^{}@;]+\{\}/g, "$1").replace(/@media[^{}]*\{\}/g, "");
    }
  }
  return out;
}

/** Basic CSS pretty printer, used to show the minified result in a readable form. */
export function beautifyCss(css: string, indent = "  ") {
  const pieces = split(css, true);
  let out = "";
  let depth = 0;
  for (const p of pieces) {
    if (p.lit) {
      out += p.s;
      continue;
    }
    for (const ch of p.s.replace(/\s+/g, " ")) {
      if (ch === "{") {
        depth++;
        out = out.trimEnd() + " {\n" + indent.repeat(depth);
      } else if (ch === "}") {
        depth = Math.max(0, depth - 1);
        out = out.trimEnd() + "\n" + indent.repeat(depth) + "}\n" + indent.repeat(depth);
      } else if (ch === ";") out = out.trimEnd() + ";\n" + indent.repeat(depth);
      else if (ch === " " && /\n\s*$/.test(out)) continue;
      else out += ch;
    }
  }
  return out.replace(/\n\s*\n/g, "\n").trim() + "\n";
}
