// CSS helpers: selector specificity (Selectors Level 4 rules) and z-index extraction.

export type Spec = [number, number, number];
export type SpecPart = { text: string; kind: "id" | "class" | "attr" | "pseudo-class" | "type" | "pseudo-element" | "none"; add: Spec; note?: string };

export const cmpSpec = (a: Spec, b: Spec) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const addSpec = (a: Spec, b: Spec): Spec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const maxSpec = (list: Spec[]): Spec => list.reduce((m, s) => (cmpSpec(s, m) > 0 ? s : m), [0, 0, 0] as Spec);

/** Split on a separator character at depth 0 (outside (), [] and quotes). */
export function splitTop(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, q = "", cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === "\\") (cur += ch + (s[i + 1] ?? "")), i++;
      else {
        if (ch === q) q = "";
        cur += ch;
      }
      continue;
    }
    if (ch === "\\") {
      cur += ch + (s[i + 1] ?? "");
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (ch === sep && depth === 0) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

// Legacy pseudo-elements written with one colon.
const LEGACY_PE = new Set(["before", "after", "first-line", "first-letter"]);
// Pseudo-elements that take a selector argument and add its specificity.
const PE_WITH_ARG = new Set(["slotted", "part"]);

/** Specificity of one complex selector, with a per-token breakdown. Throws on clear syntax errors. */
export function specificity(sel: string): { spec: Spec; parts: SpecPart[] } {
  const parts: SpecPart[] = [];
  let spec: Spec = [0, 0, 0];
  const s = sel.trim();
  if (!s) throw new Error("Empty selector");
  let i = 0;
  const ident = () => {
    const m = /^(?:\\.|[\w\u00A0-\uFFFF-])+/.exec(s.slice(i));
    if (!m) throw new Error(`Unexpected "${s[i]}" at position ${i + 1}`);
    i += m[0].length;
    return m[0];
  };
  const parenArg = () => {
    // s[i] === "("
    let depth = 0, j = i, q = "";
    for (; j < s.length; j++) {
      const ch = s[j];
      if (q) {
        if (ch === "\\") j++;
        else if (ch === q) q = "";
        continue;
      }
      if (ch === '"' || ch === "'") q = ch;
      else if (ch === "(") depth++;
      else if (ch === ")" && --depth === 0) break;
    }
    if (j >= s.length) throw new Error("Missing closing parenthesis");
    const arg = s.slice(i + 1, j);
    i = j + 1;
    return arg;
  };
  const push = (text: string, kind: SpecPart["kind"], add: Spec, note?: string) => {
    parts.push({ text, kind, add, note });
    spec = addSpec(spec, add);
  };
  while (i < s.length) {
    const ch = s[i];
    const start = i;
    if (/\s|>|\+|~/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "|" && s[i + 1] === "|") {
      i += 2;
      continue;
    }
    if (ch === "*") {
      i++;
      if (s[i] === "|") i++;
      push("*", "none", [0, 0, 0], "universal");
      continue;
    }
    if (ch === "&") {
      i++;
      push("&", "none", [0, 0, 0], "nesting");
      continue;
    }
    if (ch === "#") {
      i++;
      ident();
      push(s.slice(start, i), "id", [1, 0, 0]);
      continue;
    }
    if (ch === ".") {
      i++;
      ident();
      push(s.slice(start, i), "class", [0, 1, 0]);
      continue;
    }
    if (ch === "[") {
      let j = i + 1, q = "";
      for (; j < s.length; j++) {
        const c2 = s[j];
        if (c2 === "\\") j++;
        else if (q) q = c2 === q ? "" : q;
        else if (c2 === '"' || c2 === "'") q = c2;
        else if (c2 === "]") break;
      }
      if (j >= s.length) throw new Error("Missing ]");
      i = j + 1;
      push(s.slice(start, i), "attr", [0, 1, 0]);
      continue;
    }
    if (ch === ":") {
      const isPE = s[i + 1] === ":";
      i += isPE ? 2 : 1;
      const name = ident().toLowerCase();
      let arg: string | null = null;
      if (s[i] === "(") arg = parenArg();
      const text = s.slice(start, i);
      if (isPE || LEGACY_PE.has(name)) {
        let add: Spec = [0, 0, 1];
        if (arg !== null && PE_WITH_ARG.has(name) && name === "slotted") add = addSpec(add, maxSpec(splitTop(arg, ",").map((a) => specificity(a).spec)));
        push(text, "pseudo-element", add);
        continue;
      }
      if (name === "where") {
        push(text, "pseudo-class", [0, 0, 0], ":where() always adds 0");
        continue;
      }
      if (name === "is" || name === "not" || name === "has" || name === "matches" || name === "-webkit-any" || name === "-moz-any") {
        const best = maxSpec(splitTop(arg ?? "", ",").filter((a) => a.trim()).map((a) => specificity(a.replace(/^\s*[>+~]/, "")).spec));
        push(text, "pseudo-class", best, `:${name}() adds its most specific argument`);
        continue;
      }
      if ((name === "nth-child" || name === "nth-last-child") && arg && /\bof\b/i.test(arg)) {
        const sub = arg.split(/\bof\b/i).slice(1).join("of");
        const best = maxSpec(splitTop(sub, ",").map((a) => specificity(a).spec));
        push(text, "pseudo-class", addSpec([0, 1, 0], best), `:${name}(An+B of S) adds 1 class plus its most specific S`);
        continue;
      }
      if (name === "host" || name === "host-context") {
        const best = arg ? maxSpec(splitTop(arg, ",").map((a) => specificity(a).spec)) : ([0, 0, 0] as Spec);
        push(text, "pseudo-class", addSpec([0, 1, 0], best));
        continue;
      }
      push(text, "pseudo-class", [0, 1, 0]);
      continue;
    }
    if (/[\w\u00A0-\uFFFF\\-]/.test(ch)) {
      ident();
      if (s[i] === "|" && s[i + 1] !== "=") {
        i++;
        if (s[i] === "*") {
          i++;
          push(s.slice(start, i), "none", [0, 0, 0], "universal");
          continue;
        }
        ident();
      }
      push(s.slice(start, i), "type", [0, 0, 1]);
      continue;
    }
    throw new Error(`Unexpected "${ch}" at position ${i + 1}`);
  }
  return { spec, parts };
}

/** All selectors in a selector list (comma separated, one per line also allowed). */
export function selectorsIn(text: string): string[] {
  return text
    .split(/\n/)
    .flatMap((line) => {
      // Accept full rules too: take the part before "{".
      const l = line.replace(/\/\*.*?\*\//g, "").split("{")[0];
      return splitTop(l, ",");
    })
    .map((x) => x.trim())
    .filter(Boolean);
}

// ---------- z-index ----------

export type ZEntry = {
  selector: string;
  value: string;
  n: number | null; // null for auto / var() / keywords
  line: number;
  positioned: "yes" | "static" | "unknown";
  flags: string[]; // keys: magic, huge, negative, noPosition, staticPosition, notInteger, important, variable, duplicate
  context: string; // enclosing @media etc.
};

/** Strip comments but keep line numbers. */
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));

/** Extract every z-index declaration with its selector, line and warnings. */
export function zIndexes(css: string): ZEntry[] {
  const src = stripComments(css);
  const out: ZEntry[] = [];
  // Walk blocks with a stack of preludes.
  const stack: { prelude: string; body: string; line: number }[] = [];
  let buf = "";
  let line = 1;
  let bufLine = 1;
  const handleDecls = (prelude: string, body: string, startLine: number, ctx: string) => {
    const decls = splitTop(body, ";");
    let off = startLine;
    const map = new Map<string, string>();
    const zs: { value: string; line: number; important: boolean }[] = [];
    for (const d of decls) {
      const lead = /^\s*/.exec(d)![0];
      const lineHere = off + (lead.match(/\n/g)?.length ?? 0);
      off += d.match(/\n/g)?.length ?? 0;
      const m = /^\s*([-\w]+)\s*:\s*([\s\S]*?)\s*$/.exec(d);
      if (!m) continue;
      const prop = m[1].toLowerCase();
      let value = m[2];
      const important = /!\s*important$/i.test(value);
      value = value.replace(/!\s*important$/i, "").trim();
      map.set(prop, value);
      if (prop === "z-index") zs.push({ value, line: lineHere, important });
    }
    const pos = (map.get("position") ?? "").toLowerCase();
    for (const z of zs) {
      const num = /^[-+]?\d+$/.test(z.value) ? parseInt(z.value, 10) : null;
      const flags: string[] = [];
      if (/var\(|calc\(/i.test(z.value)) flags.push("variable");
      else if (num === null && z.value.toLowerCase() !== "auto" && !/^(inherit|initial|unset|revert|revert-layer)$/i.test(z.value)) flags.push("notInteger");
      if (num !== null) {
        if (Math.abs(num) >= 10000) flags.push("huge");
        else if (num >= 100 && !(num % 1000 === 0 || num % 100 === 0 || num % 10 === 0)) flags.push("magic");
        if (/^9{3,}$/.test(String(num)) && !flags.includes("huge") && !flags.includes("magic")) flags.push("magic");
        if (num < 0) flags.push("negative");
      }
      if (z.important) flags.push("important");
      const positioned = pos ? (pos === "static" ? "static" : "yes") : "unknown";
      if (positioned === "static") flags.push("staticPosition");
      else if (positioned === "unknown") flags.push("noPosition");
      out.push({ selector: prelude.trim().replace(/\s+/g, " "), value: z.value, n: num, line: z.line, positioned, flags, context: ctx });
    }
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "{") {
      stack.push({ prelude: buf, body: "", line: bufLine });
      buf = "";
      bufLine = line;
    } else if (ch === "}") {
      const top = stack.pop();
      if (top) {
        const ctx = stack.map((x) => x.prelude.trim().replace(/\s+/g, " ")).filter((p) => p.startsWith("@")).join(" ");
        if (!top.prelude.trim().startsWith("@")) handleDecls(top.prelude.replace(/^[\s\S]*;/, ""), buf.replace(/[\s\S]*\}/, ""), bufLine, ctx);
      }
      buf = "";
      bufLine = line;
    } else {
      buf += ch;
    }
    if (ch === "\n") line++;
  }
  // Inline style="..." or bare declarations (no braces): treat as one rule.
  if (!out.length && /z-index\s*:/i.test(src) && !/[{}]/.test(src)) handleDecls("(declarations)", src, 1, "");
  // Duplicate values across different selectors.
  const byVal = new Map<string, number>();
  out.forEach((e) => byVal.set(e.value, (byVal.get(e.value) ?? 0) + 1));
  out.forEach((e) => e.n !== null && e.n !== 0 && (byVal.get(e.value) ?? 0) > 1 && e.flags.push("duplicate"));
  return out;
}
