// Small CSS beautifier / minifier (no dependencies). Handles comments, strings, url(),
// nested at-rules (@media, @supports, @layer, @container, native nesting) and !important.

type Tok = { k: "text" | "str" | "comment" | "{" | "}" | ";"; v: string };

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let text = "";
  let paren = 0;
  const flushText = () => {
    if (text) out.push({ k: "text", v: text });
    text = "";
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const j = end < 0 ? src.length : end + 2;
      flushText();
      out.push({ k: "comment", v: src.slice(i, j) });
      i = j - 1;
    } else if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) {
        if (src[j] === "\\") j++;
        if (src[j] === "\n") break;
        j++;
      }
      flushText();
      out.push({ k: "str", v: src.slice(i, j + 1) });
      i = j;
    } else if (/url\($/i.test(text + ch) && !/^\s*["']/.test(src.slice(i + 1))) {
      // unquoted url(...): keep verbatim up to the closing paren
      const end = src.indexOf(")", i + 1);
      const j = end < 0 ? src.length - 1 : end;
      text = text.slice(0, -3);
      flushText();
      out.push({ k: "str", v: "url" + src.slice(i, j + 1) });
      i = j;
    } else if (ch === "(") {
      paren++;
      text += ch;
    } else if (ch === ")") {
      paren = Math.max(0, paren - 1);
      text += ch;
    } else if ((ch === "{" || ch === "}" || ch === ";") && paren === 0) {
      flushText();
      out.push({ k: ch, v: ch });
    } else text += ch;
  }
  flushText();
  return out;
}

/** Split at top-level commas (outside parens/brackets). */
function splitTop(s: string, sep = ","): string[] {
  const parts: string[] = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === sep && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Apply fn only outside parens/brackets. */
function outside(s: string, fn: (x: string) => string) {
  let depth = 0, cur = "", res = "";
  for (const ch of s) {
    if ((ch === "(" || ch === "[") && depth++ === 0) {
      res += fn(cur);
      cur = "";
    }
    if (depth > 0) res += ch;
    else cur += ch;
    if ((ch === ")" || ch === "]") && --depth === 0) {
      /* closed */
    }
  }
  return res + fn(cur);
}

export type FormatOpts = { indent: string; selectorPerLine: boolean; blankLines: boolean; keepComments: boolean };

/** Join tokens into statements; strings are protected with placeholders. */
function statements(src: string, keepComments: boolean) {
  const toks = tokenize(src);
  const strs: string[] = [];
  const items: { k: "stmt" | "open" | "close" | "comment"; v: string; semi?: boolean }[] = [];
  let buf = "";
  const ph = (s: string) => `\u0000${strs.push(s) - 1}\u0000`;
  const take = () => {
    const v = buf.replace(/\s+/g, " ").trim();
    buf = "";
    return v;
  };
  for (const t of toks) {
    if (t.k === "comment") {
      if (!keepComments && !t.v.startsWith("/*!")) continue;
      if (buf.trim()) buf += ph(t.v);
      else items.push({ k: "comment", v: t.v });
    } else if (t.k === "str") buf += ph(t.v);
    else if (t.k === "text") buf += t.v;
    else if (t.k === "{") items.push({ k: "open", v: take() });
    else if (t.k === ";") {
      const v = take();
      if (v) items.push({ k: "stmt", v, semi: true });
    } else {
      const v = take();
      if (v) items.push({ k: "stmt", v });
      items.push({ k: "close", v: "}" });
    }
  }
  const rest = take();
  if (rest) items.push({ k: "stmt", v: rest });
  const restore = (s: string) => s.replace(/\u0000(\d+)\u0000/g, (_, n) => strs[+n]);
  return { items, restore };
}

function decl(s: string, min: boolean) {
  if (s.startsWith("@")) return min ? s : s;
  const i = s.indexOf(":");
  if (i < 0) return s;
  const prop = s.slice(0, i).trim();
  let val = s.slice(i + 1).trim().replace(/\s*!\s*important/i, " !important");
  val = min ? val.replace(/\s*,\s*/g, ",").replace(/ !important/i, "!important") : val.replace(/\s*,\s*/g, ", ");
  return min ? `${prop}:${val}` : `${prop}: ${val}`;
}

function prelude(s: string, min: boolean, perLine: boolean, ind: string) {
  if (s.startsWith("@")) {
    let p = s.replace(/\(\s*([a-z-]+)\s*:\s*/gi, min ? "($1:" : "($1: ").replace(/\s*\)/g, ")");
    if (min) p = p.replace(/\s*,\s*/g, ",");
    return p;
  }
  const sels = splitTop(s).map((x) => outside(x, (o) => (min ? o.replace(/\s*([>+~])\s*/g, "$1") : o.replace(/\s*([>+~])\s*/g, " $1 ").replace(/\s+/g, " "))).trim());
  return min ? sels.join(",") : sels.join(perLine ? `,\n${ind}` : ", ");
}

export function beautifyCss(src: string, o: FormatOpts) {
  const { items, restore } = statements(src, o.keepComments);
  const lines: string[] = [];
  let depth = 0;
  const ind = () => o.indent.repeat(depth);
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    if (it.k === "comment") lines.push(ind() + it.v.trim());
    else if (it.k === "open") {
      if (o.blankLines && lines.length && lines[lines.length - 1].trim() !== "" && !lines[lines.length - 1].endsWith("{")) lines.push("");
      lines.push(`${ind()}${prelude(it.v, false, o.selectorPerLine, ind())} {`);
      depth++;
    } else if (it.k === "close") {
      depth = Math.max(0, depth - 1);
      lines.push(`${ind()}}`);
    } else {
      // A top-level statement such as @import or @charset gets its own line.
      lines.push(`${ind()}${decl(it.v, false)};`);
    }
  }
  return restore(lines.join("\n")).trim() + "\n";
}

export function minifyCss(src: string) {
  const { items, restore } = statements(src, false);
  let out = "";
  for (let n = 0; n < items.length; n++) {
    const it = items[n];
    if (it.k === "comment") out += it.v;
    else if (it.k === "open") out += prelude(it.v, true, false, "") + "{";
    else if (it.k === "close") out = out.replace(/;$/, "") + "}";
    else out += decl(it.v, true) + ";";
  }
  return restore(out.replace(/;$/, ""));
}
