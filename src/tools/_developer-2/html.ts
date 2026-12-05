// Tolerant HTML tokenizer, formatter and minifier for pack developer-2. No DOM needed.
import { minifyCss } from "./css";

export type Attr = { name: string; value: string | null; quote: string };
export type Tok =
  | { k: "text"; v: string }
  | { k: "comment"; v: string }
  | { k: "doctype"; v: string }
  | { k: "open"; name: string; attrs: Attr[]; self: boolean; raw: string }
  | { k: "close"; name: string }
  | { k: "rawtext"; v: string }; // content of script/style/pre/textarea

export const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW = new Set(["script", "style", "textarea", "pre", "xmp", "plaintext"]);
export const INLINE = new Set(["a", "abbr", "b", "bdi", "bdo", "br", "button", "cite", "code", "data", "dfn", "em", "i", "img", "input", "kbd", "label", "mark", "meter", "output", "progress", "q", "s", "samp", "select", "small", "span", "strong", "sub", "sup", "svg", "time", "u", "var", "wbr", "del", "ins", "slot"]);

function parseAttrs(s: string): Attr[] {
  const out: Attr[] = [];
  const re = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const value = m[2] ?? m[3] ?? m[4] ?? null;
    out.push({ name: m[1], value, quote: m[2] !== undefined ? '"' : m[3] !== undefined ? "'" : "" });
  }
  return out;
}

export function tokenize(html: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const n = html.length;
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt < 0) {
      toks.push({ k: "text", v: html.slice(i) });
      break;
    }
    if (lt > i) toks.push({ k: "text", v: html.slice(i, lt) });
    i = lt;
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      const e = end < 0 ? n : end + 3;
      toks.push({ k: "comment", v: html.slice(i, e) });
      i = e;
      continue;
    }
    if (html.startsWith("<!", i) || html.startsWith("<?", i)) {
      const end = html.indexOf(">", i);
      const e = end < 0 ? n : end + 1;
      toks.push({ k: "doctype", v: html.slice(i, e) });
      i = e;
      continue;
    }
    const close = html.slice(i).match(/^<\/([A-Za-z][\w:-]*)\s*>/);
    if (close) {
      toks.push({ k: "close", name: close[1].toLowerCase() });
      i += close[0].length;
      continue;
    }
    const open = html.slice(i, i + 2).match(/^<[A-Za-z]/);
    if (!open) {
      toks.push({ k: "text", v: "<" });
      i++;
      continue;
    }
    // Find the end of the tag, skipping quoted attribute values.
    let j = i + 1;
    let q = "";
    while (j < n) {
      const ch = html[j];
      if (q) {
        if (ch === q) q = "";
      } else if (ch === '"' || ch === "'") q = ch;
      else if (ch === ">") break;
      j++;
    }
    const raw = html.slice(i, j + 1);
    const m = raw.match(/^<([A-Za-z][\w:.-]*)([\s\S]*?)(\/?)>?$/)!;
    const name = m[1].toLowerCase();
    const self = m[3] === "/";
    toks.push({ k: "open", name, attrs: parseAttrs(m[2]), self, raw });
    i = j + 1;
    if (RAW.has(name) && !self) {
      const endRe = new RegExp(`</${name}\\s*>`, "i");
      const rest = html.slice(i);
      const em = rest.match(endRe);
      const end = em ? i + em.index! : n;
      if (end > i) toks.push({ k: "rawtext", v: html.slice(i, end) });
      i = end;
      if (em) {
        toks.push({ k: "close", name });
        i += em[0].length;
      }
    }
  }
  return toks;
}

function attrString(attrs: Attr[], o?: { unquote?: boolean; collapseBool?: boolean; dropDefaults?: boolean; tag?: string }) {
  const BOOL = new Set(["allowfullscreen", "async", "autofocus", "autoplay", "checked", "controls", "default", "defer", "disabled", "formnovalidate", "hidden", "inert", "ismap", "itemscope", "loop", "multiple", "muted", "nomodule", "novalidate", "open", "playsinline", "readonly", "required", "reversed", "selected"]);
  return attrs
    .filter((a) => {
      if (!o?.dropDefaults) return true;
      const v = (a.value ?? "").toLowerCase();
      if (o.tag === "script" && a.name === "type" && (v === "text/javascript" || v === "application/javascript")) return false;
      if ((o.tag === "style" || o.tag === "link") && a.name === "type" && v === "text/css") return false;
      if (o.tag === "form" && a.name === "method" && v === "get") return false;
      if (o.tag === "input" && a.name === "type" && v === "text") return false;
      return true;
    })
    .map((a) => {
      const name = a.name;
      if (a.value === null) return name;
      if (o?.collapseBool && BOOL.has(name.toLowerCase())) return name;
      let v = a.value;
      if (o?.dropDefaults && name === "class") v = v.trim().replace(/\s+/g, " ");
      if (o?.dropDefaults && name === "style") v = minifyCss(v, { keepImportant: true }).replace(/;$/, "");
      if (o?.unquote && v !== "" && /^[^\s"'=<>`]+$/.test(v)) return `${name}=${v}`;
      const q = a.quote === "'" || (v.includes('"') && !v.includes("'")) ? "'" : '"';
      return `${name}=${q}${q === '"' ? v.replace(/"/g, "&quot;") : v}${q}`;
    })
    .join(" ");
}

// ---------- tree for the formatter ----------
type Node = { type: "el"; name: string; attrs: Attr[]; children: Node[]; self: boolean; closed: boolean } | { type: "text"; v: string } | { type: "comment"; v: string } | { type: "doctype"; v: string } | { type: "raw"; v: string };

const IMPLIED_CLOSE: Record<string, string[]> = {
  li: ["li"],
  p: ["p", "div", "ul", "ol", "table", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article", "header", "footer", "form", "pre", "blockquote", "nav", "aside", "main", "figure"],
  dt: ["dt", "dd"],
  dd: ["dt", "dd"],
  tr: ["tr"],
  td: ["td", "th", "tr"],
  th: ["td", "th", "tr"],
  option: ["option", "optgroup"],
  thead: ["tbody", "tfoot"],
  tbody: ["tbody", "tfoot"],
};

function buildTree(toks: Tok[]): Node[] {
  const root: Node = { type: "el", name: "#root", attrs: [], children: [], self: false, closed: true };
  const stack: Extract<Node, { type: "el" }>[] = [root as Extract<Node, { type: "el" }>];
  const top = () => stack[stack.length - 1];
  for (const tk of toks) {
    if (tk.k === "text") top().children.push({ type: "text", v: tk.v });
    else if (tk.k === "comment") top().children.push({ type: "comment", v: tk.v });
    else if (tk.k === "doctype") top().children.push({ type: "doctype", v: tk.v });
    else if (tk.k === "rawtext") top().children.push({ type: "raw", v: tk.v });
    else if (tk.k === "open") {
      const cur = top();
      if (IMPLIED_CLOSE[cur.name]?.includes(tk.name)) {
        stack.pop();
        cur.closed = false;
      }
      const el: Extract<Node, { type: "el" }> = { type: "el", name: tk.name, attrs: tk.attrs, children: [], self: tk.self || VOID.has(tk.name), closed: true };
      top().children.push(el);
      if (!el.self) stack.push(el);
    } else {
      const idx = stack.map((s) => s.name).lastIndexOf(tk.name);
      if (idx > 0) {
        for (let k = stack.length - 1; k > idx; k--) stack[k].closed = false;
        stack.length = idx;
      }
    }
  }
  return (root as Extract<Node, { type: "el" }>).children;
}

export type FormatOpts = { indent: string; width: number; wrapAttrs: boolean; inlineCompact: boolean };

function openTag(n: Extract<Node, { type: "el" }>) {
  if (!n.attrs.length) return `<${n.name}${n.self && !VOID.has(n.name) ? " /" : ""}>`;
  return `<${n.name} ${attrString(n.attrs)}${n.self && !VOID.has(n.name) ? " /" : ""}>`;
}

/** Inline rendering if the node is all text and inline elements. */
function inline(n: Node): string | null {
  if (n.type === "text") return n.v.replace(/\s+/g, " ");
  if (n.type === "comment") return n.v;
  if (n.type === "doctype" || n.type === "raw") return null;
  if (!INLINE.has(n.name) || n.name === "svg") return null;
  const inner = n.children.map(inline);
  if (inner.some((x) => x === null)) return null;
  return openTag(n) + (n.self ? "" : inner.join("") + `</${n.name}>`);
}

function reindentRaw(v: string, pad: string) {
  const lines = v.replace(/^\s*\n/, "").replace(/\s+$/, "").split("\n");
  const min = Math.min(...lines.filter((l) => l.trim()).map((l) => l.match(/^[ \t]*/)![0].length));
  return lines.map((l) => (l.trim() ? pad + l.slice(Number.isFinite(min) ? min : 0) : "")).join("\n");
}

export function formatHtml(html: string, o: FormatOpts): string {
  const tree = buildTree(tokenize(html));
  const out: string[] = [];
  const walk = (nodes: Node[], depth: number) => {
    const pad = o.indent.repeat(depth);
    // Merge runs of inline content into lines.
    let line = "";
    const flush = () => {
      const s = line.replace(/\s+/g, " ").trim();
      if (s) out.push(pad + s);
      line = "";
    };
    for (const n of nodes) {
      const inl = inline(n);
      if (inl !== null && n.type !== "comment") {
        line += inl;
        continue;
      }
      flush();
      if (n.type === "comment") out.push(pad + n.v.trim());
      else if (n.type === "doctype") out.push(pad + n.v.trim());
      else if (n.type === "raw") out.push(n.v);
      else if (n.type === "el") {
        const one = openTag(n);
        const fixedHead = o.wrapAttrs && pad.length + one.length > o.width && n.attrs.length > 1 ? `${pad}<${n.name}\n${n.attrs.map((a) => pad + o.indent + attrString([a])).join("\n")}\n${pad}${n.self && !VOID.has(n.name) ? "/>" : ">"}` : pad + one;
        if (n.self) {
          out.push(fixedHead);
          continue;
        }
        const close = n.closed ? `</${n.name}>` : "";
        if (n.name === "pre" || n.name === "textarea") {
          const raw = n.children.map((ch) => (ch.type === "raw" || ch.type === "text" ? ch.v : "")).join("");
          out.push(fixedHead + raw + close);
          continue;
        }
        if (n.name === "script" || n.name === "style") {
          const raw = n.children.map((ch) => (ch.type === "raw" ? ch.v : "")).join("");
          if (!raw.trim()) out.push(fixedHead + close);
          else out.push(fixedHead, reindentRaw(raw, pad + o.indent), pad + close);
          continue;
        }
        const inner = n.children.map(inline);
        if (o.inlineCompact && inner.every((x) => x !== null)) {
          const text = inner.join("").replace(/\s+/g, " ").trim();
          if (!text.includes("\n") && (fixedHead + text + close).length <= o.width) {
            out.push(fixedHead + text + close);
            continue;
          }
        }
        out.push(fixedHead);
        walk(n.children, depth + 1);
        if (close) out.push(pad + close);
      }
    }
    flush();
  };
  walk(tree, 0);
  return out.join("\n") + "\n";
}

export type MinifyOpts = { comments: boolean; whitespace: boolean; unquote: boolean; collapseBool: boolean; dropDefaults: boolean; css: boolean; js: boolean };

/** Conservative JS minification: comments and blank lines only, strings, regex and templates respected. */
export function lightJs(src: string) {
  let out = "";
  let i = 0;
  const n = src.length;
  let prevSig = "";
  while (i < n) {
    const ch = src[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < n && src[j] !== ch) j += src[j] === "\\" ? 2 : 1;
      out += src.slice(i, j + 1);
      prevSig = ch;
      i = j + 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "/") {
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const e = src.indexOf("*/", i + 2);
      if (src[i + 2] === "!") out += src.slice(i, e < 0 ? n : e + 2);
      i = e < 0 ? n : e + 2;
      out += " ";
      continue;
    }
    if (ch === "/" && /[(,=:[!&|?{};+\-*%<>~^]|^$/.test(prevSig)) {
      let j = i + 1;
      let cls = false;
      while (j < n && (cls || src[j] !== "/") && src[j] !== "\n") {
        if (src[j] === "\\") j++;
        else if (src[j] === "[") cls = true;
        else if (src[j] === "]") cls = false;
        j++;
      }
      while (j + 1 < n && /[a-z]/i.test(src[j + 1])) j++;
      out += src.slice(i, j + 1);
      prevSig = "x";
      i = j + 1;
      continue;
    }
    out += ch;
    if (!/\s/.test(ch)) prevSig = ch;
    i++;
  }
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
}

export function minifyHtml(html: string, o: MinifyOpts): string {
  const toks = tokenize(html);
  let out = "";
  let preDepth = 0;
  let lastTag = "";
  for (let idx = 0; idx < toks.length; idx++) {
    const tk = toks[idx];
    if (tk.k === "comment") {
      if (!o.comments || /^<!--\[if|^<!--\s*\[endif|^<!--!/.test(tk.v)) out += tk.v;
      continue;
    }
    if (tk.k === "doctype") {
      out += tk.v.replace(/\s+/g, " ");
      continue;
    }
    if (tk.k === "rawtext") {
      if (lastTag === "style" && o.css) out += minifyCss(tk.v, { keepImportant: true });
      else if (lastTag === "script" && o.js) out += lightJs(tk.v);
      else out += tk.v;
      continue;
    }
    if (tk.k === "open") {
      lastTag = tk.name;
      if (tk.name === "pre" || tk.name === "textarea") preDepth++;
      const isJsonScript = tk.name === "script" && tk.attrs.some((a) => a.name === "type" && /json|template|text\/(?!javascript)/i.test(a.value ?? ""));
      if (isJsonScript) lastTag = "script-data";
      const attrs = attrString(tk.attrs, { unquote: o.unquote, collapseBool: o.collapseBool, dropDefaults: o.dropDefaults, tag: tk.name });
      out += `<${tk.name}${attrs ? " " + attrs : ""}${tk.self && !VOID.has(tk.name) ? "/" : ""}>`;
      continue;
    }
    if (tk.k === "close") {
      if (tk.name === "pre" || tk.name === "textarea") preDepth = Math.max(0, preDepth - 1);
      out += `</${tk.name}>`;
      lastTag = "";
      continue;
    }
    // text
    let v = tk.v;
    if (o.whitespace && !preDepth) {
      v = v.replace(/\s+/g, " ");
      const prev = toks[idx - 1];
      const next = toks[idx + 1];
      const blockish = (t?: Tok) => !t || t.k === "doctype" || t.k === "comment" || ((t.k === "open" || t.k === "close") && !INLINE.has(t.name));
      if (blockish(prev)) v = v.replace(/^ /, "");
      if (blockish(next)) v = v.replace(/ $/, "");
    }
    out += v;
  }
  return out.trim();
}
