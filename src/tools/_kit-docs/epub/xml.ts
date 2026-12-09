// A small, forgiving XML/XHTML parser (own code, MIT). EPUB content is XHTML, but real-world books often have
// stray HTML (unclosed <br>, named entities, bad nesting), so this never throws: it recovers like a browser would
// for the common cases. Works the same in the browser and in Node tests (no DOMParser needed).

export type XText = { type: "text"; text: string };
export type XEl = { type: "el"; name: string; attrs: Record<string, string>; children: XNode[] };
export type XNode = XText | XEl;

const VOID = new Set(["br", "hr", "img", "meta", "link", "input", "col", "area", "base", "wbr", "source", "embed", "param", "track"]);
/** Elements a new one of the same kind implicitly closes (HTML-style). */
const AUTO_CLOSE: Record<string, string[]> = { p: ["p"], li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], tr: ["tr"], td: ["td", "th"], th: ["td", "th"], option: ["option"] };

const ENT: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "­", copy: "©", reg: "®", trade: "™",
  mdash: "—", ndash: "–", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", sbquo: "‚",
  bdquo: "„", laquo: "«", raquo: "»", lsaquo: "‹", rsaquo: "›", bull: "•", middot: "·", deg: "°",
  times: "×", divide: "÷", minus: "−", plusmn: "±", frac12: "½", frac14: "¼", frac34: "¾", sect: "§",
  para: "¶", dagger: "†", Dagger: "‡", prime: "′", Prime: "″", euro: "€", pound: "£", yen: "¥",
  cent: "¢", iexcl: "¡", iquest: "¿", ensp: " ", emsp: " ", thinsp: " ", zwnj: "‌", zwj: "‍",
  oelig: "œ", OElig: "Œ", szlig: "ß", aelig: "æ", AElig: "Æ", eth: "ð", thorn: "þ", oslash: "ø",
  Oslash: "Ø", aring: "å", Aring: "Å", ccedil: "ç", Ccedil: "Ç", ntilde: "ñ", Ntilde: "Ñ",
};
const ACC: Record<string, string> = { acute: "\u0301", grave: "\u0300", circ: "\u0302", uml: "\u0308", tilde: "\u0303" };

export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    if (ENT[e] !== undefined) return ENT[e];
    // Accented letters: eacute, Uuml, ...
    const acc = /^([a-zA-Z])(acute|grave|circ|uml|tilde)$/.exec(e);
    if (acc) return (acc[1] + ACC[acc[2]]).normalize("NFC");
    return m;
  });
}

const local = (n: string) => {
  const i = n.indexOf(":");
  return (i >= 0 ? n.slice(i + 1) : n).toLowerCase();
};

/** Parse a document into a root element named "#root". Element and attribute names lose their namespace prefix and are lowercased (xlink:href stays as "xlink:href" too). */
export function parseXml(src: string): XEl {
  const root: XEl = { type: "el", name: "#root", attrs: {}, children: [] };
  const stack: XEl[] = [root];
  const top = () => stack[stack.length - 1];
  const n = src.length;
  let i = 0;
  const text = (s: string) => {
    if (!s) return;
    const kids = top().children;
    const last = kids[kids.length - 1];
    const t = decodeEntities(s);
    if (last?.type === "text") last.text += t;
    else kids.push({ type: "text", text: t });
  };
  while (i < n) {
    const lt = src.indexOf("<", i);
    if (lt < 0) {
      text(src.slice(i));
      break;
    }
    text(src.slice(i, lt));
    if (src.startsWith("<!--", lt)) {
      const e = src.indexOf("-->", lt + 4);
      i = e < 0 ? n : e + 3;
      continue;
    }
    if (src.startsWith("<![CDATA[", lt)) {
      const e = src.indexOf("]]>", lt + 9);
      const body = src.slice(lt + 9, e < 0 ? n : e);
      top().children.push({ type: "text", text: body });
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
      const name = local(src.slice(lt + 2, e < 0 ? n : e).trim());
      i = e < 0 ? n : e + 1;
      // Close up to the matching open element; ignore a stray close tag.
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    if (!/[a-zA-Z_]/.test(src[lt + 1] ?? "")) {
      text("<");
      i = lt + 1;
      continue;
    }
    // Start tag: name, attributes, optional self-close.
    let j = lt + 1;
    while (j < n && !/[\s/>]/.test(src[j])) j++;
    const raw = src.slice(lt + 1, j);
    const name = local(raw);
    const attrs: Record<string, string> = {};
    let selfClose = false;
    while (j < n) {
      while (j < n && /\s/.test(src[j])) j++;
      if (src[j] === ">") {
        j++;
        break;
      }
      if (src[j] === "/") {
        selfClose = true;
        j++;
        continue;
      }
      let k = j;
      while (k < n && !/[\s=/>]/.test(src[k])) k++;
      const an = src.slice(j, k);
      j = k;
      while (j < n && /\s/.test(src[j])) j++;
      let val = "";
      if (src[j] === "=") {
        j++;
        while (j < n && /\s/.test(src[j])) j++;
        const q = src[j];
        if (q === '"' || q === "'") {
          const e = src.indexOf(q, j + 1);
          val = src.slice(j + 1, e < 0 ? n : e);
          j = e < 0 ? n : e + 1;
        } else {
          let e = j;
          while (e < n && !/[\s>]/.test(src[e])) e++;
          val = src.slice(j, e);
          j = e;
        }
      }
      if (an) {
        const lower = an.toLowerCase();
        const v = decodeEntities(val);
        attrs[lower] = v;
        const l = local(an);
        if (l !== lower && attrs[l] === undefined) attrs[l] = v;
      }
    }
    i = j;
    const closes = AUTO_CLOSE[name];
    if (closes) {
      for (let k = stack.length - 1; k > 0; k--) {
        const nm = stack[k].name;
        if (closes.includes(nm)) {
          stack.length = k;
          break;
        }
        if (nm === "ul" || nm === "ol" || nm === "table" || nm === "div" || nm === "body" || nm === "dl" || nm === "section") break;
      }
    }
    const el: XEl = { type: "el", name, attrs, children: [] };
    top().children.push(el);
    if (selfClose || VOID.has(name)) continue;
    if (name === "script" || name === "style") {
      // Raw text content up to the close tag.
      const re = new RegExp(`</(?:[a-z0-9]+:)?${name}\\s*>`, "i");
      const m = re.exec(src.slice(i));
      const end = m ? i + m.index : n;
      el.children.push({ type: "text", text: src.slice(i, end) });
      i = m ? end + m[0].length : n;
      continue;
    }
    stack.push(el);
  }
  return root;
}

export function* walk(n: XNode): Generator<XEl> {
  if (n.type !== "el") return;
  yield n;
  for (const c of n.children) yield* walk(c);
}
export const find = (n: XEl, name: string): XEl | undefined => {
  for (const e of walk(n)) if (e.name === name) return e;
  return undefined;
};
export const findAll = (n: XEl, name: string): XEl[] => [...walk(n)].filter((e) => e.name === name);
export const kids = (n: XEl, name?: string): XEl[] => n.children.filter((c): c is XEl => c.type === "el" && (!name || c.name === name));
export function textOf(n: XNode): string {
  if (n.type === "text") return n.text;
  return n.children.map(textOf).join("");
}
