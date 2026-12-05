// Minimal CSS reader shared by css-to-tailwind and css-to-js-object: rules, nested at-rules
// (@media, @supports, @container), declarations. Comments and strings are respected. Native CSS nesting
// (.a { &:hover { } }) is read as child rules.

export type CssDecl = { prop: string; value: string };
export type CssNode = { kind: "rule"; selector: string; decls: CssDecl[]; children: CssNode[] } | { kind: "at"; name: string; prelude: string; children: CssNode[]; decls: CssDecl[] };

export function stripCssComments(s: string) {
  return s.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** Parse CSS text. Bare declarations (no selector) come back as one rule with selector "". */
export function parseCss(src: string): CssNode[] {
  const s = stripCssComments(src);
  if (!s.includes("{")) return [{ kind: "rule", selector: "", decls: parseDecls(s), children: [] }];
  return parseBlock(s, 0, s.length).nodes;
}

function parseBlock(s: string, start: number, end: number): { nodes: CssNode[]; decls: CssDecl[] } {
  const nodes: CssNode[] = [];
  const decls: CssDecl[] = [];
  let i = start;
  let buf = "";
  let q = "";
  let paren = 0;
  while (i < end) {
    const ch = s[i];
    if (q) {
      buf += ch;
      if (ch === "\\") buf += s[++i] ?? "";
      else if (ch === q) q = "";
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") q = ch;
    if (ch === "(") paren++;
    if (ch === ")") paren--;
    if (ch === ";" && paren === 0) {
      const d = parseDecl(buf);
      if (d) decls.push(d);
      else if (buf.trim().startsWith("@")) nodes.push({ kind: "at", name: buf.trim().split(/\s/)[0].slice(1), prelude: buf.trim().replace(/^@\S+\s*/, ""), children: [], decls: [] });
      buf = "";
      i++;
      continue;
    }
    if (ch === "{" && paren === 0) {
      const close = matchBrace(s, i);
      const head = buf.trim();
      const inner = parseBlock(s, i + 1, close);
      if (head.startsWith("@")) {
        const name = head.split(/[\s(]/)[0].slice(1);
        nodes.push({ kind: "at", name, prelude: head.slice(name.length + 1).trim(), children: inner.nodes, decls: inner.decls });
      } else nodes.push({ kind: "rule", selector: head, decls: inner.decls, children: inner.nodes });
      buf = "";
      i = close + 1;
      continue;
    }
    if (ch === "}") {
      i++;
      continue;
    }
    buf += ch;
    i++;
  }
  const last = parseDecl(buf);
  if (last) decls.push(last);
  return { nodes, decls };
}

function matchBrace(s: string, open: number) {
  let depth = 0;
  let q = "";
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === "\\") i++;
      else if (ch === q) q = "";
      continue;
    }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return i;
  }
  return s.length;
}

function parseDecl(raw: string): CssDecl | null {
  const t = raw.trim();
  if (!t || t.startsWith("@")) return null;
  const i = t.indexOf(":");
  if (i <= 0) return null;
  const prop = t.slice(0, i).trim();
  if (!/^(--)?[-a-zA-Z_][\w-]*$/.test(prop)) return null;
  return { prop, value: t.slice(i + 1).trim() };
}

export function parseDecls(s: string): CssDecl[] {
  const out: CssDecl[] = [];
  let buf = "";
  let paren = 0;
  let q = "";
  for (const ch of s) {
    if (q) {
      buf += ch;
      if (ch === q) q = "";
      continue;
    }
    if (ch === '"' || ch === "'") q = ch;
    if (ch === "(") paren++;
    if (ch === ")") paren--;
    if ((ch === ";" || ch === "\n") && paren === 0) {
      const d = parseDecl(buf);
      if (d) out.push(d);
      else if (ch === "\n" && buf.trim()) continue; // a value broken across lines
      buf = "";
      continue;
    }
    buf += ch;
  }
  const d = parseDecl(buf);
  if (d) out.push(d);
  return out;
}

/** Split a selector list on top-level commas. */
export function splitSelectors(sel: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of sel) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
