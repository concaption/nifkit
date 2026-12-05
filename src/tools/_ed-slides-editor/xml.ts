// A tiny, forgiving XML parser (no DOM needed, so the readers also run in node tests and workers).
// Handles elements, attributes, text, CDATA, comments, processing instructions and the 5 XML entities
// plus numeric character references. Namespace prefixes are kept in `name`; use `ln` for the local name.

/** `kids` includes text nodes (name "#text") in document order; `text` is all direct text concatenated. */
export type XNode = { name: string; attrs: Record<string, string>; kids: XNode[]; text: string };

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeEntities(s: string) {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try {
        return String.fromCodePoint(cp);
      } catch {
        return m;
      }
    }
    return ENT[e] ?? m;
  });
}

export function parseXml(src: string): XNode {
  const root: XNode = { name: "#root", attrs: {}, kids: [], text: "" };
  const stack: XNode[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i) {
      const txt = src.slice(i, lt);
      const top = stack[stack.length - 1];
      const dec = decodeEntities(txt);
      top.text += dec;
      // keep mixed content in order (text nodes as kids), except indentation whitespace
      if (stack.length > 1 && (/\S/.test(dec) || !/\n/.test(dec))) top.kids.push({ name: "#text", attrs: {}, kids: [], text: dec });
    }
    if (src.startsWith("<!--", lt)) {
      const e = src.indexOf("-->", lt + 4);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      const e = src.indexOf("]]>", lt + 9);
      const cd = src.slice(lt + 9, e < 0 ? n : e);
      stack[stack.length - 1].text += cd;
      stack[stack.length - 1].kids.push({ name: "#text", attrs: {}, kids: [], text: cd });
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (src[lt + 1] === "?" || src[lt + 1] === "!") {
      const e = src.indexOf(">", lt);
      i = e < 0 ? n : e + 1;
      continue;
    }
    if (src[lt + 1] === "/") {
      const e = src.indexOf(">", lt);
      const name = src.slice(lt + 2, e).trim();
      // pop to the matching element (tolerate bad nesting)
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k;
          break;
        }
      }
      i = e < 0 ? n : e + 1;
      continue;
    }
    // start tag: find the end, honouring quoted attribute values
    let j = lt + 1;
    let q = "";
    while (j < n) {
      const ch = src[j];
      if (q) {
        if (ch === q) q = "";
      } else if (ch === '"' || ch === "'") q = ch;
      else if (ch === ">") break;
      j++;
    }
    let body = src.slice(lt + 1, j);
    const self = body.endsWith("/");
    if (self) body = body.slice(0, -1);
    const sp = body.search(/[\s]/);
    const name = sp < 0 ? body : body.slice(0, sp);
    const attrs: Record<string, string> = {};
    if (sp >= 0) {
      const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      const rest = body.slice(sp);
      while ((m = re.exec(rest))) attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? "");
    }
    const node: XNode = { name, attrs, kids: [], text: "" };
    stack[stack.length - 1].kids.push(node);
    if (!self) stack.push(node);
    i = j + 1;
  }
  return root;
}

/** Local name without the namespace prefix. */
export const ln = (x: XNode) => {
  const k = x.name.indexOf(":");
  return k < 0 ? x.name : x.name.slice(k + 1);
};

/** First child with this local name. */
export function kid(x: XNode | undefined | null, name: string): XNode | undefined {
  if (!x) return undefined;
  for (const k of x.kids) if (ln(k) === name) return k;
  return undefined;
}

export function kidsOf(x: XNode | undefined | null, name?: string): XNode[] {
  if (!x) return [];
  return name ? x.kids.filter((k) => ln(k) === name) : x.kids;
}

/** Follow a path of local names: path(node, "cSld", "spTree"). */
export function path(x: XNode | undefined | null, ...names: string[]): XNode | undefined {
  let cur: XNode | undefined = x ?? undefined;
  for (const nm of names) {
    cur = kid(cur, nm);
    if (!cur) return undefined;
  }
  return cur;
}

/** First descendant (depth first) with this local name. */
export function find(x: XNode | undefined | null, name: string): XNode | undefined {
  if (!x) return undefined;
  for (const k of x.kids) {
    if (ln(k) === name) return k;
    const f = find(k, name);
    if (f) return f;
  }
  return undefined;
}

export function findAll(x: XNode | undefined | null, name: string, out: XNode[] = []): XNode[] {
  if (!x) return out;
  for (const k of x.kids) {
    if (ln(k) === name) out.push(k);
    findAll(k, name, out);
  }
  return out;
}

/** Attribute by local name (ignores the prefix). */
export function attr(x: XNode | undefined | null, name: string): string | undefined {
  if (!x) return undefined;
  if (name in x.attrs) return x.attrs[name];
  for (const k in x.attrs) {
    const c = k.indexOf(":");
    if (c >= 0 && k.slice(c + 1) === name) return x.attrs[k];
  }
  return undefined;
}

export function num(x: XNode | undefined | null, name: string): number | undefined {
  const v = attr(x, name);
  if (v == null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "apos" } as Record<string, string>)[c]};`);
}
