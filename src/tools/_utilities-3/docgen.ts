// Doc comment generator: finds functions, methods and classes in JavaScript, TypeScript or Python
// source and writes JSDoc / TSDoc comments or Python docstrings for them.

export type Lang = "js" | "ts" | "py";
export type JsStyle = "jsdoc" | "tsdoc";
export type PyStyle = "google" | "numpy" | "sphinx";

export interface Param {
  name: string;
  type: string;
  optional: boolean;
  def: string | null;
  rest: boolean;
  props: Param[];
}

export interface Fn {
  kind: "function" | "method" | "class" | "constructor";
  name: string;
  params: Param[];
  returns: string;
  async: boolean;
  generator: boolean;
  generics: string[];
  throws: string[];
  hasReturn: boolean;
  /** Index in the source where the comment is inserted, and the indent to use. */
  at: number;
  indent: string;
  documented: boolean;
  line: number;
  extendsName?: string;
}

/* ---------------- shared helpers ---------------- */

/** Replace strings and comments with spaces (same length) so scanning ignores them. */
function mask(src: string, lang: Lang): string {
  const out = src.split("");
  let i = 0;
  const blank = (a: number, b: number) => {
    for (let k = a; k < b; k++) if (out[k] !== "\n") out[k] = " ";
  };
  while (i < src.length) {
    const ch = src[i];
    const two = src.slice(i, i + 2);
    if (lang !== "py" && two === "//") {
      const e = src.indexOf("\n", i);
      const end = e < 0 ? src.length : e;
      blank(i, end);
      i = end;
    } else if (lang !== "py" && two === "/*") {
      const e = src.indexOf("*/", i + 2);
      const end = e < 0 ? src.length : e + 2;
      blank(i, end);
      i = end;
    } else if (lang === "py" && ch === "#") {
      const e = src.indexOf("\n", i);
      const end = e < 0 ? src.length : e;
      blank(i, end);
      i = end;
    } else if (lang === "py" && (src.startsWith('"""', i) || src.startsWith("'''", i))) {
      const q = src.slice(i, i + 3);
      const e = src.indexOf(q, i + 3);
      const end = e < 0 ? src.length : e + 3;
      // Keep the quotes so docstring detection still sees a string.
      blank(i + 3, end - 3);
      i = end;
    } else if (ch === '"' || ch === "'" || (ch === "`" && lang !== "py")) {
      let k = i + 1;
      while (k < src.length && src[k] !== ch) {
        if (src[k] === "\\") k++;
        else if (src[k] === "\n" && ch !== "`") break;
        k++;
      }
      blank(i + 1, k);
      i = k + 1;
    } else i++;
  }
  return out.join("");
}

const OPEN: Record<string, string> = { "(": ")", "[": "]", "{": "}", "<": ">" };

/** Index of the bracket that closes the one at `start`. Angle brackets are only tracked when asked. */
function matchClose(s: string, start: number, angles = false): number {
  const stack: string[] = [];
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (ch === "=" && s[i + 1] === ">") {
      i++;
      continue;
    }
    if (OPEN[ch] && (ch !== "<" || angles)) stack.push(OPEN[ch]);
    else if (stack.length && ch === stack[stack.length - 1]) {
      stack.pop();
      if (!stack.length) return i;
    }
  }
  return -1;
}

/** Split on top-level commas. */
function splitTop(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "=" && s[i + 1] === ">") {
      cur += "=>";
      i++;
      continue;
    }
    if ("([{<".includes(ch)) depth++;
    else if (")]}>".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

/** Position of the first top-level occurrence of `ch`. */
function topIndex(s: string, ch: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "=" && s[i + 1] === ">") {
      i++;
      continue;
    }
    if ("([{<".includes(c)) depth++;
    else if (")]}>".includes(c)) depth--;
    else if (depth === 0 && c === ch) {
      if (ch === "=" && (s[i + 1] === "=" || s[i - 1] === "!" || s[i - 1] === "<" || s[i - 1] === ">")) continue;
      return i;
    }
  }
  return -1;
}

function inferType(def: string | null, lang: Lang): string {
  if (def === null) return "";
  const d = def.trim();
  const py = lang === "py";
  if (/^-?\d+$/.test(d)) return py ? "int" : "number";
  if (/^-?\d*\.\d+$/.test(d)) return py ? "float" : "number";
  if (/^["'`]/.test(d) || /^[rfbu]+["']/i.test(d)) return py ? "str" : "string";
  if (/^(true|false)$/.test(d) || /^(True|False)$/.test(d)) return py ? "bool" : "boolean";
  if (/^\[/.test(d)) return py ? "list" : "Array";
  if (/^\{/.test(d)) return py ? "dict" : "Object";
  if (/^\(/.test(d) && py) return "tuple";
  if (/^new\s+(\w+)/.test(d)) return /^new\s+(\w+)/.exec(d)![1];
  if (/^(null|undefined|None)$/.test(d)) return "";
  return "";
}

export function words(name: string): string {
  return name
    .replace(/^[_$#]+|_+$/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((w) => (/^[A-Z0-9]+$/.test(w) && w.length > 1 ? w : w.toLowerCase()))
    .join(" ");
}

const VERBS = new Set(
  "get set fetch load save store read write create make build update delete remove add insert append find search filter sort map reduce merge split join parse format render handle compute calculate calc count check validate verify convert transform send post put emit dispatch subscribe unsubscribe register open close start stop run execute process apply init initialize reset clear clone copy move rename resolve reject wait retry sync refresh toggle show hide enable disable connect disconnect normalize sanitize encode decode encrypt decrypt hash sign compare generate download upload export import extract log print draw scale resize round sum list ensure try use wrap select pick group collect flatten serialize deserialize schedule cancel notify track debounce throttle mount unmount compile test assert match replace trim pad escape unescape".split(" "),
);

/** "getUserById" -> "Gets the user by id." Third-person verbs read naturally in summaries. */
export function summary(fn: Fn): string {
  if (fn.kind === "class") return `${words(fn.name).replace(/^./, (c) => c.toUpperCase())}.`;
  if (fn.kind === "constructor") return "Creates a new instance.";
  const w = words(fn.name).split(" ");
  if (!w[0]) return "Description.";
  const verb = w[0];
  if (!VERBS.has(verb) && !/^(is|has|can|should)$/.test(verb)) return `${w.join(" ").replace(/^./, (c) => c.toUpperCase())}.`;
  const third = /^(is|has|can|should)$/.test(verb)
    ? null
    : /(s|sh|ch|x|z)$/.test(verb)
      ? verb + "es"
      : /[^aeiou]y$/.test(verb)
        ? verb.slice(0, -1) + "ies"
        : verb + "s";
  if (third === null) return `Checks whether ${w.slice(1).join(" ") || "the condition holds"}.`;
  return `${third.replace(/^./, (c) => c.toUpperCase())}${w.length > 1 ? " " + w.slice(1).join(" ") : ""}.`;
}

function paramDesc(p: Param): string {
  const w = words(p.name.replace(/^\.\.\./, ""));
  return p.rest ? `The ${w || "arguments"}.` : `The ${w || "value"}.`;
}

/* ---------------- JavaScript / TypeScript ---------------- */

function parseJsParam(raw: string, lang: Lang, idx: number): Param {
  let s = raw.trim();
  let rest = false;
  if (s.startsWith("...")) {
    rest = true;
    s = s.slice(3).trim();
  }
  s = s.replace(/^(public|private|protected|readonly|override)\s+/g, "").replace(/^(public|private|protected|readonly|override)\s+/g, "");
  let def: string | null = null;
  const eq = topIndex(s, "=");
  if (eq >= 0) {
    def = s.slice(eq + 1).trim();
    s = s.slice(0, eq).trim();
  }
  let type = "";
  const colon = topIndex(s, ":");
  if (colon >= 0) {
    type = s.slice(colon + 1).trim();
    s = s.slice(0, colon).trim();
  }
  let optional = def !== null;
  if (s.endsWith("?")) {
    optional = true;
    s = s.slice(0, -1);
  }
  let props: Param[] = [];
  let name = s;
  if (s.startsWith("{")) {
    name = idx === 0 ? "options" : `options${idx}`;
    props = splitTop(s.slice(1, -1))
      .filter((p) => !p.startsWith("..."))
      .map((p) => {
        const [key, rhs] = (() => {
          const c = topIndex(p, ":");
          return c >= 0 ? [p.slice(0, c).trim(), p.slice(c + 1).trim()] : [p, ""];
        })();
        const e = topIndex(rhs || p, "=");
        const pdef = e >= 0 ? (rhs || p).slice(e + 1).trim() : null;
        const k = (e >= 0 && !rhs ? p.slice(0, e) : key).trim();
        return { name: k, type: inferType(pdef, lang), optional: pdef !== null, def: pdef, rest: false, props: [] };
      });
    if (!type) type = "Object";
    else {
      // Pick property types out of an inline object type.
      const inline = /^\{([\s\S]*)\}$/.exec(type.trim());
      if (inline) {
        for (const member of inline[1].split(/[;,\n]/)) {
          const m = /^\s*(\w+)(\?)?\s*:\s*(.+?)\s*$/.exec(member);
          const p = m && props.find((x) => x.name === m[1]);
          if (p && m) {
            p.type = m[3];
            if (m[2]) p.optional = true;
          }
        }
        type = "Object";
      }
    }
  } else if (s.startsWith("[")) {
    name = idx === 0 ? "tuple" : `tuple${idx}`;
    if (!type) type = "Array";
  }
  if (!type) type = inferType(def, lang);
  if (rest && type.endsWith("[]")) type = type.slice(0, -2);
  else if (rest && /^Array<(.+)>$/.test(type)) type = /^Array<(.+)>$/.exec(type)![1];
  return { name, type, optional, def, rest, props };
}

function scanBody(body: string): { throws: string[]; hasReturn: boolean; yields: boolean } {
  const throws = [...new Set([...body.matchAll(/\bthrow\s+new\s+([A-Z][\w$.]*)/g)].map((m) => m[1]))];
  if (!throws.length && /\bthrow\b/.test(body)) throws.push("Error");
  // Ignore returns inside nested functions roughly by checking for a value after return.
  const hasReturn = /\breturn\s+[^;\s}]/.test(body);
  return { throws, hasReturn, yields: /\byield\b/.test(body) };
}

const NOT_METHODS = new Set(["if", "for", "while", "switch", "catch", "function", "return", "with", "else", "do", "try", "typeof", "new", "await", "super", "import", "require"]);

export function parseJs(src: string, lang: Lang): Fn[] {
  const m = mask(src, lang);
  const fns: Fn[] = [];
  const seen = new Set<number>();
  const lineOf = (i: number) => src.slice(0, i).split("\n").length;
  const lineStart = (i: number) => src.lastIndexOf("\n", i - 1) + 1;
  const documented = (start: number) => /\*\/\s*(@[\w.]+(\([^)]*\))?\s*)*$/.test(src.slice(Math.max(0, start - 400), start));

  // Parse "(...)[: ret] {" or "=>" starting at index of "<" or "(".
  const tail = (i: number) => {
    let generics: string[] = [];
    while (/\s/.test(m[i])) i++;
    if (m[i] === "<") {
      const e = matchClose(m, i, true);
      if (e < 0) return null;
      generics = splitTop(src.slice(i + 1, e)).map((g) => g.split(/\s+extends\s+|\s*=\s*/)[0].trim());
      i = e + 1;
      while (/\s/.test(m[i])) i++;
    }
    if (m[i] !== "(") return null;
    const close = matchClose(m, i);
    if (close < 0) return null;
    const paramsRaw = src.slice(i + 1, close);
    let j = close + 1;
    let ret = "";
    while (/\s/.test(m[j])) j++;
    if (m[j] === ":") {
      j++;
      const start = j;
      let depth = 0;
      for (; j < m.length; j++) {
        const ch = m[j];
        if (ch === "=" && m[j + 1] === ">" && depth === 0) break;
        if (ch === "{" && depth === 0 && src.slice(start, j).trim()) break;
        if (ch === ";" && depth === 0) break;
        if ("([{<".includes(ch)) depth++;
        else if (")]}>".includes(ch)) depth--;
      }
      ret = src.slice(start, j).trim();
    }
    while (/\s/.test(m[j])) j++;
    let body = "";
    let kind: "block" | "arrow" | "none" = "none";
    if (m.startsWith("=>", j)) {
      kind = "arrow";
      j += 2;
      while (/\s/.test(m[j])) j++;
      if (m[j] === "{") {
        const e = matchClose(m, j);
        body = m.slice(j, e < 0 ? m.length : e + 1);
      } else body = "return " + m.slice(j, Math.min(m.length, (m.indexOf("\n", j) + 1 || m.length) + 0));
    } else if (m[j] === "{") {
      kind = "block";
      const e = matchClose(m, j);
      body = m.slice(j, e < 0 ? m.length : e + 1);
    }
    return { generics, paramsRaw, ret, body, kind };
  };

  const add = (start: number, fn: Omit<Fn, "at" | "indent" | "documented" | "line">) => {
    const ls = lineStart(start);
    if (seen.has(ls)) return;
    seen.add(ls);
    fns.push({ ...fn, at: ls, indent: /^[ \t]*/.exec(src.slice(ls))![0], documented: documented(ls), line: lineOf(ls) });
  };
  const build = (t: NonNullable<ReturnType<typeof tail>>, isAsync: boolean, gen: boolean) => {
    const params = splitTop(t.paramsRaw)
      .filter((p) => !/^this\s*:/.test(p))
      .map((p, k) => parseJsParam(p, lang, k));
    const sb = scanBody(t.body);
    return { params, returns: t.ret, async: isAsync, generator: gen || sb.yields, generics: t.generics, throws: sb.throws, hasReturn: sb.hasReturn };
  };

  // Function declarations.
  for (const r of m.matchAll(/^[ \t]*(?:export\s+(?:default\s+)?)?(?:declare\s+)?(async\s+)?function\s*(\*)?\s*([A-Za-z_$][\w$]*)?\s*(?=[<(])/gm)) {
    const t = tail(r.index! + r[0].length);
    if (!t) continue;
    add(r.index!, { kind: "function", name: r[3] ?? "default", ...build(t, !!r[1], !!r[2]) });
  }
  // const name = (...) => / function (...)
  for (const r of m.matchAll(/^[ \t]*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(async\s+)?(?:function\s*(\*)?\s*[\w$]*\s*)?(?=[<(])/gm)) {
    const t = tail(r.index! + r[0].length);
    if (!t || t.kind === "none") continue;
    if (t.kind === "block" && !/function/.test(r[0])) continue;
    add(r.index!, { kind: "function", name: r[1], ...build(t, !!r[2], !!r[3]) });
  }
  // const name = async x => ...
  for (const r of m.matchAll(/^[ \t]*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(async\s+)?([A-Za-z_$][\w$]*)\s*=>/gm)) {
    const bodyStart = r.index! + r[0].length;
    const sb = scanBody(m.slice(bodyStart, bodyStart + 2000));
    add(r.index!, { kind: "function", name: r[1], params: [{ name: r[3], type: "", optional: false, def: null, rest: false, props: [] }], returns: "", async: !!r[2], generator: false, generics: [], throws: sb.throws, hasReturn: true });
  }
  // Classes and their methods.
  for (const r of m.matchAll(/^[ \t]*(?:export\s+(?:default\s+)?)?(?:declare\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)?/gm)) {
    let i = r.index! + r[0].length;
    let generics: string[] = [];
    while (/\s/.test(m[i])) i++;
    if (m[i] === "<") {
      const e = matchClose(m, i, true);
      generics = splitTop(src.slice(i + 1, e)).map((g) => g.split(/\s+extends\s+|\s*=\s*/)[0].trim());
      i = e + 1;
    }
    const open = m.indexOf("{", i);
    if (open < 0) continue;
    const ext = /extends\s+([\w$.]+)/.exec(m.slice(i, open));
    add(r.index!, { kind: "class", name: r[1] ?? "default", params: [], returns: "", async: false, generator: false, generics, throws: [], hasReturn: false, extendsName: ext?.[1] });
    const close = matchClose(m, open);
    const body = m.slice(open + 1, close < 0 ? m.length : close);
    // Only direct members: track depth while scanning lines.
    let depth = 0;
    let pos = open + 1;
    for (const line of body.split("\n")) {
      if (depth === 0) {
        const mm = /^([ \t]*)((?:(?:public|private|protected|static|readonly|abstract|override|async|get|set)\s+)*)(\*\s*)?([A-Za-z_$#][\w$]*)\s*(?=[<(])/.exec(line);
        if (mm && !NOT_METHODS.has(mm[4])) {
          const t = tail(pos + mm[0].length);
          if (t && (t.kind === "block" || (/abstract/.test(mm[2]) && t.kind === "none"))) {
            const isCtor = mm[4] === "constructor";
            add(pos, { kind: isCtor ? "constructor" : "method", name: mm[4], ...build(t, /async/.test(mm[2]), !!mm[3]) });
          }
        }
      }
      for (const ch of line) {
        if (ch === "{") depth++;
        else if (ch === "}") depth--;
      }
      pos += line.length + 1;
    }
  }
  return fns.sort((a, b) => a.at - b.at);
}

export interface JsOpts {
  style: JsStyle;
  lang: Lang;
  example: boolean;
  todo: boolean;
}

function jsType(t: string): string {
  return t.replace(/\s+/g, " ") || "*";
}

export function jsDoc(fn: Fn, o: JsOpts): string {
  const lines: string[] = [summary(fn)];
  const typed = o.style === "jsdoc";
  const tags: string[] = [];
  if (fn.kind === "class") {
    if (fn.extendsName && typed) tags.push(`@extends ${fn.extendsName}`);
    for (const g of fn.generics) tags.push(typed ? `@template ${g}` : `@typeParam ${g} - Description.`);
  } else {
    for (const g of fn.generics) tags.push(typed ? `@template ${g}` : `@typeParam ${g} - Description.`);
    if (fn.async && typed) tags.push("@async");
    if (fn.generator && typed) tags.push("@generator");
    for (const p of fn.params) {
      const nm = p.optional ? (p.def !== null && typed ? `[${p.name}=${p.def.replace(/\s+/g, " ")}]` : typed ? `[${p.name}]` : p.name) : p.name;
      const type = p.rest ? `...${jsType(p.type)}` : jsType(p.type);
      tags.push(typed ? `@param {${type}} ${nm} - ${paramDesc(p)}` : `@param ${p.name} - ${paramDesc(p)}${p.def !== null ? ` Defaults to \`${p.def}\`.` : ""}`);
      for (const sp of p.props) {
        const snm = `${p.name}.${sp.name}`;
        tags.push(typed ? `@param {${jsType(sp.type)}} ${sp.optional ? `[${snm}${sp.def !== null ? "=" + sp.def : ""}]` : snm} - ${paramDesc(sp)}` : `@param ${snm} - ${paramDesc(sp)}`);
      }
    }
    if (fn.kind !== "constructor") {
      let ret = fn.returns;
      if (fn.generator && !ret) ret = "*";
      else if (!ret && fn.async) ret = fn.hasReturn ? "Promise<*>" : "Promise<void>";
      else if (!ret && fn.hasReturn) ret = "*";
      if (ret && !/^(void|never)$/.test(ret) && ret !== "Promise<void>") {
        if (fn.generator) tags.push(typed ? `@yields {${jsType(ret)}} The next value.` : "@returns A generator of values.");
        else tags.push(typed ? `@returns {${jsType(ret)}} ${fn.async ? "A promise that resolves to the result." : "The result."}` : `@returns ${fn.async ? "A promise that resolves to the result." : "The result."}`);
      } else if (ret === "Promise<void>" && typed) tags.push("@returns {Promise<void>}");
    }
    for (const e of fn.throws) tags.push(typed ? `@throws {${e}} When the input is invalid.` : `@throws {@link ${e}} When the input is invalid.`);
  }
  if (o.example && fn.kind !== "class" && fn.kind !== "constructor") {
    const call = `${fn.async && !fn.generator ? "await " : ""}${fn.kind === "method" ? "obj." : ""}${fn.name}(${fn.params.map((p) => (p.rest ? `...${p.name}` : p.name)).join(", ")})`;
    tags.push("@example", ...(typed ? [call] : ["```ts", call, "```"]));
  }
  if (o.todo) tags.push("@todo Fill in the descriptions.");
  const body = tags.length ? [...lines, "", ...tags] : lines;
  return ["/**", ...body.map((l) => (l ? ` * ${l}` : " *")), " */"].join("\n");
}

/* ---------------- Python ---------------- */

function parsePyParam(raw: string): Param | null {
  let s = raw.trim();
  if (s === "/" || s === "*") return null;
  let rest = false;
  let prefix = "";
  if (s.startsWith("**")) {
    rest = true;
    prefix = "**";
    s = s.slice(2);
  } else if (s.startsWith("*")) {
    rest = true;
    prefix = "*";
    s = s.slice(1);
  }
  let def: string | null = null;
  const eq = topIndex(s, "=");
  if (eq >= 0) {
    def = s.slice(eq + 1).trim();
    s = s.slice(0, eq).trim();
  }
  let type = "";
  const colon = topIndex(s, ":");
  if (colon >= 0) {
    type = s.slice(colon + 1).trim();
    s = s.slice(0, colon).trim();
  }
  if (!type) type = inferType(def, "py");
  return { name: prefix + s, type, optional: def !== null, def, rest, props: [] };
}

export function parsePy(src: string): (Fn & { bodyAt: number; bodyIndent: string; firstLine: string })[] {
  const m = mask(src, "py");
  const out: (Fn & { bodyAt: number; bodyIndent: string; firstLine: string })[] = [];
  const lineOf = (i: number) => src.slice(0, i).split("\n").length;
  const classIndents: { indent: number; name: string }[] = [];
  for (const r of m.matchAll(/^([ \t]*)(async\s+def|def|class)\s+([A-Za-z_]\w*)\s*/gm)) {
    const indent = r[1];
    while (classIndents.length && classIndents[classIndents.length - 1].indent >= indent.length) classIndents.pop();
    let i = r.index! + r[0].length;
    let generics: string[] = [];
    if (m[i] === "[") {
      const e = matchClose(m, i);
      generics = splitTop(src.slice(i + 1, e)).map((g) => g.split(":")[0].trim());
      i = e + 1;
    }
    let paramsRaw = "";
    if (m[i] === "(") {
      const e = matchClose(m, i);
      if (e < 0) continue;
      paramsRaw = src.slice(i + 1, e);
      i = e + 1;
    }
    let ret = "";
    const colon = (() => {
      let depth = 0;
      for (let k = i; k < m.length; k++) {
        const ch = m[k];
        if ("([{".includes(ch)) depth++;
        else if (")]}".includes(ch)) depth--;
        else if (ch === ":" && depth === 0) return k;
        else if (ch === "\n" && depth === 0) return -1;
      }
      return -1;
    })();
    if (colon < 0) continue;
    const arrow = /->\s*([\s\S]*)$/.exec(src.slice(i, colon));
    if (arrow) ret = arrow[1].trim();
    // Body: following lines indented deeper than the def.
    const nl = m.indexOf("\n", colon);
    const bodyAt = nl < 0 ? m.length : nl + 1;
    const rest = m.slice(bodyAt);
    const bodyLines: string[] = [];
    let bodyIndent = indent + "    ";
    let firstLine = "";
    for (const line of rest.split("\n")) {
      if (!line.trim()) {
        bodyLines.push(line);
        continue;
      }
      const ind = /^[ \t]*/.exec(line)![0];
      if (ind.length <= indent.length) break;
      if (!firstLine) {
        firstLine = line.trim();
        bodyIndent = ind;
      }
      bodyLines.push(line);
    }
    const body = bodyLines.join("\n");
    const inline = src.slice(colon + 1, nl < 0 ? src.length : nl).trim();
    const kindWord = r[2];
    const isClass = kindWord === "class";
    const inClass = classIndents.length > 0;
    if (isClass) classIndents.push({ indent: indent.length, name: r[3] });
    let params = splitTop(paramsRaw.replace(/\n/g, " "))
      .map(parsePyParam)
      .filter((p): p is Param => !!p);
    const kind: Fn["kind"] = isClass ? "class" : inClass ? (r[3] === "__init__" ? "constructor" : "method") : "function";
    if (!isClass && inClass && params[0] && /^(self|cls)$/.test(params[0].name)) params = params.slice(1);
    const raises = [...new Set([...body.matchAll(/\braise\s+([A-Z]\w*)/g)].map((x) => x[1]))];
    const docAlready = /^[rRuUbB]?("""|'''|"|')/.test(firstLine);
    if (inline) continue; // one-line bodies ("def f(): pass") have no room for a docstring
    out.push({
      kind,
      name: r[3],
      params: isClass ? [] : params,
      returns: ret,
      async: kindWord.startsWith("async"),
      generator: /\byield\b/.test(body),
      generics,
      throws: raises,
      hasReturn: /\breturn\s+\S/.test(body),
      at: r.index!,
      indent,
      documented: docAlready,
      line: lineOf(r.index!),
      bodyAt,
      bodyIndent,
      firstLine,
      extendsName: isClass && paramsRaw.trim() ? paramsRaw.split(",")[0].trim() : undefined,
    });
  }
  return out;
}

export interface PyOpts {
  style: PyStyle;
  example: boolean;
}

export function pyDoc(fn: Fn, o: PyOpts, indent: string): string {
  const L: string[] = [summary(fn), ""];
  const params = fn.params.filter((p) => p.name);
  const ret = fn.returns && fn.returns !== "None" ? fn.returns : fn.hasReturn || fn.generator ? "" : null;
  const call = `${fn.async && !fn.generator ? "await " : ""}${fn.kind === "method" ? "obj." : ""}${fn.name}(${params.filter((p) => !p.optional && !p.rest).map((p) => p.name).join(", ")})`;
  const showExample = o.example && fn.kind !== "class" && fn.kind !== "constructor";
  const retDesc = fn.generator ? "The next value." : "The result.";
  const pdesc = (p: Param) => paramDesc({ ...p, name: p.name.replace(/^\*+/, "") }) + (p.def !== null ? ` Defaults to ${p.def}.` : "");
  if (o.style === "google") {
    if (params.length) {
      L.push("Args:");
      for (const p of params) L.push(`    ${p.name}${p.type ? ` (${p.type}${p.optional ? ", optional" : ""})` : ""}: ${pdesc(p)}`);
      L.push("");
    }
    if (ret !== null && fn.kind !== "constructor" && fn.kind !== "class") {
      L.push(fn.generator ? "Yields:" : "Returns:", `    ${ret ? ret + ": " : ""}${retDesc}`, "");
    }
    if (fn.throws.length) {
      L.push("Raises:");
      for (const e of fn.throws) L.push(`    ${e}: When the input is invalid.`);
      L.push("");
    }
    if (showExample) L.push("Examples:", `    >>> ${call}`, "");
  } else if (o.style === "numpy") {
    const section = (title: string) => L.push(title, "-".repeat(title.length));
    if (params.length) {
      section("Parameters");
      for (const p of params) L.push(`${p.name} : ${p.type || "object"}${p.optional ? ", optional" : ""}`, `    ${pdesc(p)}`);
      L.push("");
    }
    if (ret !== null && fn.kind !== "constructor" && fn.kind !== "class") {
      section(fn.generator ? "Yields" : "Returns");
      L.push(ret || "object", `    ${retDesc}`, "");
    }
    if (fn.throws.length) {
      section("Raises");
      for (const e of fn.throws) L.push(e, "    When the input is invalid.");
      L.push("");
    }
    if (showExample) {
      section("Examples");
      L.push(`>>> ${call}`, "");
    }
  } else {
    for (const p of params) {
      const nm = p.name.replace(/^\*+/, "");
      L.push(`:param ${nm}: ${pdesc(p)}`);
      if (p.type) L.push(`:type ${nm}: ${p.type}${p.optional ? ", optional" : ""}`);
    }
    if (ret !== null && fn.kind !== "constructor" && fn.kind !== "class") {
      L.push(fn.generator ? `:yields: ${retDesc}` : `:return: ${retDesc}`);
      if (ret) L.push(`:rtype: ${ret}`);
    }
    for (const e of fn.throws) L.push(`:raises ${e}: When the input is invalid.`);
    if (L[L.length - 1] !== "") L.push("");
    if (showExample) L.push(".. code-block:: python", "", `    ${call}`, "");
  }
  while (L.length && L[L.length - 1] === "") L.pop();
  const body = L.map((l) => (l ? indent + l : "")).join("\n");
  return L.length === 1 ? `${indent}"""${L[0]}"""` : `${indent}"""${body.slice(indent.length)}\n${indent}"""`;
}

/* ---------------- driver ---------------- */

export interface GenResult {
  output: string;
  comments: string;
  found: number;
  added: number;
  skipped: number;
  items: { name: string; kind: Fn["kind"]; line: number; documented: boolean }[];
}

export function detectLang(src: string): Lang {
  if (/^\s*(async\s+)?def\s+\w+\s*\(|^\s*class\s+\w+(\(.*\))?\s*:\s*$/m.test(src) && !/[{};]\s*$/m.test(src)) return "py";
  if (/:\s*(string|number|boolean|void|any|unknown|never|Promise<|[A-Z]\w*(<.*>)?(\[\])?)\s*[,)=;{]|\binterface\s+\w+|\btype\s+\w+\s*=|<[A-Z]\w*(\s+extends\s+[^>]+)?>\s*\(/.test(src)) return "ts";
  return "js";
}

export function generate(src: string, lang: Lang, js: JsOpts, py: PyOpts, overwrite: boolean): GenResult {
  const items: GenResult["items"] = [];
  const blocks: string[] = [];
  let added = 0;
  let skipped = 0;
  if (lang === "py") {
    const fns = parsePy(src);
    let out = src;
    // Insert from the bottom up so earlier offsets stay valid.
    for (const fn of [...fns].reverse()) {
      items.unshift({ name: fn.name, kind: fn.kind, line: fn.line, documented: fn.documented });
      if (fn.documented && !overwrite) {
        skipped++;
        continue;
      }
      const doc = pyDoc(fn, py, fn.bodyIndent);
      blocks.unshift(`# ${fn.name} (line ${fn.line})\n${doc}`);
      if (fn.documented) {
        // Replace the existing docstring.
        const startIdx = out.indexOf(fn.firstLine.slice(0, 3), fn.bodyAt);
        const q = /("""|''')/.exec(out.slice(startIdx, startIdx + 4))?.[1];
        if (q) {
          const end = out.indexOf(q, startIdx + 3 + (out[startIdx] === q[0] ? 0 : 1));
          const lineBegin = out.lastIndexOf("\n", startIdx) + 1;
          const lineEnd = out.indexOf("\n", end);
          out = out.slice(0, lineBegin) + doc + (lineEnd < 0 ? "" : out.slice(lineEnd));
          added++;
          continue;
        }
        skipped++;
        continue;
      }
      out = out.slice(0, fn.bodyAt) + doc + "\n" + out.slice(fn.bodyAt);
      added++;
    }
    return { output: out, comments: blocks.join("\n\n"), found: fns.length, added, skipped, items };
  }
  const fns = parseJs(src, lang);
  let out = src;
  for (const fn of [...fns].reverse()) {
    items.unshift({ name: fn.name, kind: fn.kind, line: fn.line, documented: fn.documented });
    if (fn.documented && !overwrite) {
      skipped++;
      continue;
    }
    const doc = jsDoc(fn, js)
      .split("\n")
      .map((l) => fn.indent + l)
      .join("\n");
    blocks.unshift(doc.replace(new RegExp("^" + fn.indent, "gm"), ""));
    let at = fn.at;
    if (fn.documented) {
      const before = out.slice(0, at);
      const s = before.lastIndexOf("/**");
      if (s >= 0) {
        const ls = out.lastIndexOf("\n", s - 1) + 1;
        out = out.slice(0, ls) + out.slice(at);
        at = ls;
      }
    }
    out = out.slice(0, at) + doc + "\n" + out.slice(at);
    added++;
  }
  return { output: out, comments: blocks.join("\n\n"), found: fns.length, added, skipped, items };
}
