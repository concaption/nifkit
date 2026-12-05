// A JavaScript regular expression parser producing a small AST, shared by regex-explainer and regex-visualizer.
// Covers ES2025 syntax: groups (capturing, named, non-capturing, lookaround, modifiers), quantifiers (greedy/lazy),
// classes (ranges, escapes, negation, \p{...}), backreferences, anchors and escapes.

type Base = { start: number; end: number };
export type ClassItem = ({ t: "char"; value: string } | { t: "range"; from: string; to: string } | { t: "esc"; kind: string; prop?: string } | { t: "nested"; raw: string }) & Base;
export type Node = Base &
  (
    | { t: "alt"; alts: Node[] }
    | { t: "seq"; items: Node[] }
    | { t: "group"; kind: "cap" | "named" | "noncap" | "la" | "nla" | "lb" | "nlb" | "mod"; name?: string; index?: number; mods?: string; body: Node }
    | { t: "quant"; min: number; max: number; lazy: boolean; body: Node }
    | { t: "lit"; text: string }
    | { t: "class"; negate: boolean; items: ClassItem[] }
    | { t: "esc"; kind: string; prop?: string }
    | { t: "dot" }
    | { t: "anchor"; kind: "^" | "$" | "b" | "B" }
    | { t: "backref"; ref: number | string }
    | { t: "empty" }
  );

export class RegexSyntaxError extends Error {
  pos: number;
  constructor(msg: string, pos: number) {
    super(msg);
    this.pos = pos;
  }
}

const CTRL: Record<string, string> = { n: "\n", r: "\r", t: "\t", f: "\f", v: "\v", "0": "\0" };

export function parseRegex(src: string, flags = ""): { ast: Node; groups: number } {
  let i = 0;
  let groups = 0;
  const unicode = flags.includes("u") || flags.includes("v");
  const fail = (m: string, at = i): never => {
    throw new RegexSyntaxError(m, at);
  };

  function escapeChar(): { t: "char"; value: string } | { t: "esc"; kind: string; prop?: string } | { t: "backref"; ref: number | string } | { t: "anchor"; kind: "b" | "B" } {
    // at src[i] === "\\"
    i++;
    const c = src[i++];
    if (c === undefined) fail("Pattern ends with a lone backslash", i - 1);
    if ("dDwWsS".includes(c)) return { t: "esc", kind: c };
    if (c === "b" || c === "B") return { t: "anchor", kind: c };
    if ((c === "p" || c === "P") && unicode) {
      if (src[i] !== "{") fail("\\p needs {Property}");
      const e = src.indexOf("}", i);
      if (e < 0) fail("Unclosed \\p{");
      const prop = src.slice(i + 1, e);
      i = e + 1;
      return { t: "esc", kind: c, prop };
    }
    if (c in CTRL && !(c === "0" && /\d/.test(src[i] ?? ""))) return { t: "char", value: CTRL[c] };
    if (c === "x") {
      const h = src.slice(i, i + 2);
      if (/^[0-9a-f]{2}$/i.test(h)) {
        i += 2;
        return { t: "char", value: String.fromCharCode(parseInt(h, 16)) };
      }
      return { t: "char", value: "x" };
    }
    if (c === "u") {
      if (src[i] === "{" && unicode) {
        const e = src.indexOf("}", i);
        const h = src.slice(i + 1, e);
        if (e < 0 || !/^[0-9a-f]+$/i.test(h)) fail("Bad \\u{...} escape");
        i = e + 1;
        return { t: "char", value: String.fromCodePoint(parseInt(h, 16)) };
      }
      const h = src.slice(i, i + 4);
      if (/^[0-9a-f]{4}$/i.test(h)) {
        i += 4;
        return { t: "char", value: String.fromCharCode(parseInt(h, 16)) };
      }
      return { t: "char", value: "u" };
    }
    if (c === "c" && /[a-z]/i.test(src[i] ?? "")) {
      const l = src[i++];
      return { t: "char", value: String.fromCharCode(l.toUpperCase().charCodeAt(0) % 32) };
    }
    if (c === "k" && src[i] === "<") {
      const e = src.indexOf(">", i);
      if (e < 0) fail("Unclosed \\k<name>");
      const name = src.slice(i + 1, e);
      i = e + 1;
      return { t: "backref", ref: name };
    }
    if (/[1-9]/.test(c)) {
      let n = c;
      while (/\d/.test(src[i] ?? "")) n += src[i++];
      return { t: "backref", ref: Number(n) };
    }
    return { t: "char", value: c };
  }

  function parseClass(): Node {
    const start = i;
    i++; // [
    let negate = false;
    if (src[i] === "^") {
      negate = true;
      i++;
    }
    const items: ClassItem[] = [];
    const atom = (): ClassItem => {
      const s = i;
      if (src[i] === "[" && flags.includes("v")) {
        // nested class in v-mode: keep raw
        let depth = 0;
        do {
          if (src[i] === "\\") i++;
          else if (src[i] === "[") depth++;
          else if (src[i] === "]") depth--;
          i++;
        } while (depth > 0 && i < src.length);
        return { t: "nested", raw: src.slice(s, i), start: s, end: i };
      }
      if (src[i] === "\\") {
        if (src[i + 1] === "b") {
          i += 2;
          return { t: "char", value: "\b", start: s, end: i };
        }
        const e = escapeChar();
        if (e.t === "anchor") return { t: "char", value: e.kind, start: s, end: i };
        if (e.t === "backref") return { t: "char", value: String(e.ref), start: s, end: i };
        return { ...e, start: s, end: i } as ClassItem;
      }
      const ch = String.fromCodePoint(src.codePointAt(i)!);
      i += ch.length;
      return { t: "char", value: ch, start: s, end: i };
    };
    while (i < src.length && src[i] !== "]") {
      const a = atom();
      if (a.t === "char" && src[i] === "-" && src[i + 1] !== "]" && i + 1 < src.length) {
        i++;
        const b = atom();
        if (b.t !== "char") {
          items.push(a, { t: "char", value: "-", start: i - 1, end: i }, b);
          continue;
        }
        if (a.value.codePointAt(0)! > b.value.codePointAt(0)!) fail("Range out of order in character class", a.start);
        items.push({ t: "range", from: a.value, to: b.value, start: a.start, end: b.end });
      } else items.push(a);
    }
    if (src[i] !== "]") fail("Unclosed character class [", start);
    i++;
    return { t: "class", negate, items, start, end: i };
  }

  function parseAtom(): Node | null {
    const s = i;
    const c = src[i];
    if (c === "(") {
      i++;
      let kind: "cap" | "named" | "noncap" | "la" | "nla" | "lb" | "nlb" | "mod" = "cap";
      let name: string | undefined;
      let mods: string | undefined;
      if (src[i] === "?") {
        const two = src.slice(i, i + 3);
        if (src[i + 1] === ":") {
          kind = "noncap";
          i += 2;
        } else if (src[i + 1] === "=") {
          kind = "la";
          i += 2;
        } else if (src[i + 1] === "!") {
          kind = "nla";
          i += 2;
        } else if (two === "?<=") {
          kind = "lb";
          i += 3;
        } else if (two === "?<!") {
          kind = "nlb";
          i += 3;
        } else if (src[i + 1] === "<") {
          const e = src.indexOf(">", i);
          if (e < 0) fail("Unclosed group name");
          name = src.slice(i + 2, e);
          if (!/^[A-Za-z_$][\w$]*$/u.test(name)) fail(`Invalid group name "${name}"`);
          kind = "named";
          i = e + 1;
        } else {
          const m = /^\?([ims]*)(?:-([ims]*))?:/.exec(src.slice(i));
          if (!m) fail("Invalid group syntax after (?");
          kind = "mod";
          mods = (m![1] || "") + (m![2] !== undefined ? "-" + m![2] : "");
          i += m![0].length;
        }
      }
      let index: number | undefined;
      if (kind === "cap" || kind === "named") index = ++groups;
      const body = parseAlt();
      if (src[i] !== ")") fail("Unclosed group (", s);
      i++;
      return { t: "group", kind, name, index, mods, body, start: s, end: i };
    }
    if (c === "[") return parseClass();
    if (c === ".") {
      i++;
      return { t: "dot", start: s, end: i };
    }
    if (c === "^" || c === "$") {
      i++;
      return { t: "anchor", kind: c, start: s, end: i };
    }
    if (c === "\\") {
      const e = escapeChar();
      if (e.t === "char") return { t: "lit", text: e.value, start: s, end: i };
      return { ...e, start: s, end: i } as Node;
    }
    if (c === ")" || c === "|" || c === undefined) return null;
    if ("*+?".includes(c)) fail(`Nothing to repeat before "${c}"`);
    if (c === "{" && /^\{\d+(,\d*)?\}/.test(src.slice(i)) ) fail('Nothing to repeat before "{"');
    if (c === "]" && unicode) fail('Lone "]" (escape it as \\])');
    const ch = String.fromCodePoint(src.codePointAt(i)!);
    i += ch.length;
    return { t: "lit", text: ch, start: s, end: i };
  }

  function parseQuant(atom: Node): Node {
    const s = atom.start;
    let min = -1,
      max = -1;
    const c = src[i];
    if (c === "*") [min, max] = [0, Infinity];
    else if (c === "+") [min, max] = [1, Infinity];
    else if (c === "?") [min, max] = [0, 1];
    else if (c === "{") {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i));
      if (!m) return atom;
      min = Number(m[1]);
      max = m[2] ? (m[3] ? Number(m[3]) : Infinity) : min;
      if (max < min) fail("Numbers out of order in {} quantifier");
      i += m[0].length - 1;
    } else return atom;
    i++;
    if (atom.t === "anchor" && unicode) fail("Nothing to repeat");
    if (atom.t === "group" && (atom.kind === "lb" || atom.kind === "nlb")) fail("A lookbehind cannot be repeated");
    let lazy = false;
    if (src[i] === "?") {
      lazy = true;
      i++;
    }
    const q: Node = { t: "quant", min, max, lazy, body: atom, start: s, end: i };
    if ((src[i] !== undefined && "*+?".includes(src[i])) || (src[i] === "{" && /^\{\d+(,\d*)?\}/.test(src.slice(i)))) fail("Nothing to repeat (two quantifiers in a row)");
    return q;
  }

  function parseSeq(): Node {
    const s = i;
    const items: Node[] = [];
    for (;;) {
      const a = parseAtom();
      if (!a) break;
      const q = parseQuant(a);
      // merge adjacent plain literals
      const last = items[items.length - 1];
      if (q.t === "lit" && last?.t === "lit" && last.end === q.start) {
        items[items.length - 1] = { t: "lit", text: last.text + q.text, start: last.start, end: q.end };
      } else items.push(q);
    }
    if (items.length === 0) return { t: "empty", start: s, end: i };
    if (items.length === 1) return items[0];
    return { t: "seq", items, start: s, end: i };
  }

  function parseAlt(): Node {
    const s = i;
    const alts = [parseSeq()];
    while (src[i] === "|") {
      i++;
      alts.push(parseSeq());
    }
    return alts.length === 1 ? alts[0] : { t: "alt", alts, start: s, end: i };
  }

  const ast = parseAlt();
  if (i < src.length) fail(src[i] === ")" ? 'Unmatched ")"' : `Unexpected "${src[i]}"`);
  // validate with the engine too (catches anything the parser is lenient about)
  try {
    new RegExp(src, flags);
  } catch (e) {
    throw new RegexSyntaxError(e instanceof Error ? e.message : String(e), -1);
  }
  return { ast, groups };
}

/** Accepts "pattern", "/pattern/flags". */
export function splitLiteral(s: string): { src: string; flags: string } | null {
  const m = /^\/([\s\S]*)\/([a-z]*)$/.exec(s.trim());
  return m ? { src: m[1], flags: m[2] } : null;
}

export function showChar(ch: string) {
  const named: Record<string, string> = { "\n": "\\n", "\r": "\\r", "\t": "\\t", "\f": "\\f", "\v": "\\v", "\0": "\\0", " ": "space", "\b": "\\b" };
  if (named[ch]) return named[ch];
  const cp = ch.codePointAt(0)!;
  if (cp < 32 || cp === 127) return `\\x${cp.toString(16).padStart(2, "0")}`;
  return ch;
}
