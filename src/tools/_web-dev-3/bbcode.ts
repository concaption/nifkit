// BBCode <-> HTML. The BBCode -> HTML direction escapes all text and only emits a fixed
// set of tags, so its output is safe to preview. URLs must be http(s), mailto or relative.

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function safeUrl(u: string): string | null {
  const t = u.trim().replace(/^["']|["']$/g, "");
  if (/^(https?:|mailto:)/i.test(t) || /^(\/|\.\/|#)/.test(t)) return t;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(t)) return "https://" + t;
  return null;
}

const safeColor = (c: string) => (/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\([\d\s.,%]+\))$/i.test(c.trim()) ? c.trim() : null);

type BNode = { tag: string; arg: string | null; kids: (BNode | string)[]; raw: string };

const SIMPLE: Record<string, [string, string]> = {
  b: ["<strong>", "</strong>"],
  i: ["<em>", "</em>"],
  u: ['<span style="text-decoration: underline">', "</span>"],
  s: ["<del>", "</del>"],
  strike: ["<del>", "</del>"],
  sub: ["<sub>", "</sub>"],
  sup: ["<sup>", "</sup>"],
  center: ['<div style="text-align: center">', "</div>"],
  left: ['<div style="text-align: left">', "</div>"],
  right: ['<div style="text-align: right">', "</div>"],
  h1: ["<h1>", "</h1>"],
  h2: ["<h2>", "</h2>"],
  h3: ["<h3>", "</h3>"],
  table: ["<table>", "</table>"],
  tr: ["<tr>", "</tr>"],
  td: ["<td>", "</td>"],
  th: ["<th>", "</th>"],
  hr: ["<hr>", ""],
};
export const KNOWN = new Set([...Object.keys(SIMPLE), "url", "email", "img", "color", "size", "font", "quote", "code", "list", "ul", "ol", "*", "li", "spoiler", "youtube", "noparse"]);

/** Tokenise into a tree. Unknown or unbalanced tags stay as literal text. */
function parse(src: string): (BNode | string)[] {
  const root: BNode = { tag: "", arg: null, kids: [], raw: "" };
  const stack: BNode[] = [root];
  const re = /\[(\/?)([a-z0-9*]+)(?:=("[^"\]]*"|'[^'\]]*'|[^\]]*))?\]/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  const text = (s: string) => s && stack[stack.length - 1].kids.push(s);
  while ((m = re.exec(src))) {
    const [raw, close, name0, arg0] = m;
    const name = name0.toLowerCase();
    const top = stack[stack.length - 1];
    // Inside code/noparse everything is literal until the matching close.
    if ((top.tag === "code" || top.tag === "noparse") && !(close && name === top.tag)) continue;
    text(src.slice(last, m.index));
    last = m.index + raw.length;
    if (!KNOWN.has(name)) {
      text(raw);
      continue;
    }
    if (!close) {
      // [*] closes the previous [*] in the same list.
      if (name === "*" && top.tag === "*") stack.pop();
      const n: BNode = { tag: name, arg: arg0 === undefined ? null : arg0.replace(/^["']|["']$/g, ""), kids: [], raw };
      stack[stack.length - 1].kids.push(n);
      if (name !== "hr") stack.push(n);
      continue;
    }
    const at = stack.map((n) => n.tag).lastIndexOf(name);
    if (at <= 0) {
      text(raw);
      continue;
    }
    stack.length = at; // close it and anything left open inside it
  }
  if ((stack[stack.length - 1].tag === "code" || stack[stack.length - 1].tag === "noparse") && last < src.length) {
    stack[stack.length - 1].kids.push(src.slice(last));
    last = src.length;
  }
  text(src.slice(last));
  return root.kids;
}

const plain = (kids: (BNode | string)[]): string => kids.map((k) => (typeof k === "string" ? k : k.raw + plain(k.kids))).join("");

function render(kids: (BNode | string)[], o: { br: boolean }, issues: string[]): string {
  return kids
    .map((k) => {
      if (typeof k === "string") return o.br ? escHtml(k).replace(/\r?\n/g, "<br>\n") : escHtml(k);
      const inner = () => render(k.kids, o, issues);
      const arg = k.arg ?? "";
      switch (k.tag) {
        case "url":
        case "email": {
          const target = k.tag === "email" ? "mailto:" + (arg || plain(k.kids)).trim() : arg || plain(k.kids);
          const u = safeUrl(target);
          if (!u) {
            issues.push(`Link "${target}" skipped: only http, https, mailto or relative links are allowed.`);
            return inner();
          }
          return `<a href="${escHtml(u)}" rel="nofollow noopener">${inner()}</a>`;
        }
        case "img": {
          const u = safeUrl(plain(k.kids));
          if (!u) {
            issues.push(`Image "${plain(k.kids)}" skipped: not an http(s) URL.`);
            return "";
          }
          const dims = /^(\d+)x(\d+)$/i.exec(arg);
          return `<img src="${escHtml(u)}" alt=""${dims ? ` width="${dims[1]}" height="${dims[2]}"` : ""}>`;
        }
        case "color": {
          const c = safeColor(arg);
          return c ? `<span style="color: ${escHtml(c)}">${inner()}</span>` : inner();
        }
        case "size": {
          const n = parseFloat(arg);
          if (!isFinite(n)) return inner();
          // phpBB uses percent (e.g. 150), older boards use 1-7.
          const css = n <= 7 ? ["", "x-small", "small", "medium", "large", "x-large", "xx-large", "xxx-large"][Math.max(1, Math.round(n))] : `${Math.min(n, 400)}%`;
          return `<span style="font-size: ${css}">${inner()}</span>`;
        }
        case "font":
          return /^[\w\s,'-]+$/.test(arg) ? `<span style="font-family: ${escHtml(arg)}">${inner()}</span>` : inner();
        case "quote":
          return `<blockquote>${arg ? `<cite>${escHtml(arg)} wrote:</cite>\n` : ""}${inner()}</blockquote>`;
        case "code":
          return `<pre><code>${escHtml(plain(k.kids))}</code></pre>`;
        case "noparse":
          return escHtml(plain(k.kids));
        case "spoiler":
          return `<details><summary>${escHtml(arg || "Spoiler")}</summary>${inner()}</details>`;
        case "youtube": {
          const id = /(?:v=|youtu\.be\/|embed\/)?([\w-]{11})/.exec(plain(k.kids).trim())?.[1];
          return id ? `<a href="https://www.youtube.com/watch?v=${id}" rel="nofollow noopener">https://www.youtube.com/watch?v=${id}</a>` : inner();
        }
        case "list":
        case "ul":
        case "ol": {
          const ordered = k.tag === "ol" || (k.tag === "list" && !!arg);
          const type = k.tag === "list" && arg && /^[1aAiI]$/.test(arg) ? ` type="${arg}"` : "";
          const items = k.kids
            .filter((x) => typeof x !== "string" || x.trim())
            .map((x) => (typeof x === "string" ? `<li>${render([x.trim()], o, issues)}</li>` : x.tag === "*" || x.tag === "li" ? `<li>${render(trimKids(x.kids), o, issues)}</li>` : render([x], o, issues)));
          return ordered ? `<ol${type}>\n${items.join("\n")}\n</ol>` : `<ul>\n${items.join("\n")}\n</ul>`;
        }
        case "*":
        case "li":
          return `<li>${render(trimKids(k.kids), o, issues)}</li>`;
        default: {
          const [a, b] = SIMPLE[k.tag];
          return a + inner() + b;
        }
      }
    })
    .join("");
}

function trimKids(kids: (BNode | string)[]): (BNode | string)[] {
  const out = [...kids];
  if (typeof out[0] === "string") out[0] = out[0].replace(/^\s+/, "");
  const l = out.length - 1;
  if (typeof out[l] === "string") out[l] = (out[l] as string).replace(/\s+$/, "");
  return out;
}

export function bbcodeToHtml(src: string, br = true): { html: string; issues: string[] } {
  const issues: string[] = [];
  // Unclosed tags that stayed open are still rendered (closing at the end), which is what forums do.
  const html = render(parse(src.replace(/\r\n/g, "\n")), { br }, issues);
  return { html: br ? html.replace(/<br>\n(<\/?(ul|ol|li|blockquote|pre|h[1-3]|div|table|tr|td|th|details|hr)\b)/g, "\n$1") : html, issues };
}

// ---------- HTML -> BBCode (browser only: uses DOMParser) ----------

export function htmlToBbcode(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const walk = (n: Node | ChildNode, inPre = false): string => {
    if (n.nodeType === 3) {
      const t = n.textContent ?? "";
      return inPre ? t : t.replace(/\s+/g, " ");
    }
    if (n.nodeType !== 1) return "";
    const el = n as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const kids = () => Array.from(el.childNodes, (c) => walk(c, inPre || tag === "pre")).join("");
    const style = el.getAttribute("style") ?? "";
    const wrap = (s: string) => {
      let r = s;
      const col = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(style)?.[1];
      if (col) r = `[color=${col.trim()}]${r}[/color]`;
      if (/text-decoration[^;]*underline/i.test(style)) r = `[u]${r}[/u]`;
      if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(style)) r = `[b]${r}[/b]`;
      if (/font-style\s*:\s*italic/i.test(style)) r = `[i]${r}[/i]`;
      const al = /text-align\s*:\s*(center|left|right)/i.exec(style)?.[1]?.toLowerCase();
      if (al) r = `[${al}]${r}[/${al}]`;
      return r;
    };
    switch (tag) {
      case "b":
      case "strong":
        return wrap(`[b]${kids()}[/b]`);
      case "i":
      case "em":
        return wrap(`[i]${kids()}[/i]`);
      case "u":
      case "ins":
        return wrap(`[u]${kids()}[/u]`);
      case "s":
      case "del":
      case "strike":
        return wrap(`[s]${kids()}[/s]`);
      case "sub":
      case "sup":
      case "h1":
      case "h2":
      case "h3":
      case "table":
      case "tr":
      case "td":
      case "th":
        return `[${tag}]${kids()}[/${tag}]` + (["h1", "h2", "h3", "table", "tr"].includes(tag) ? "\n" : "");
      case "a": {
        const href = el.getAttribute("href") ?? "";
        if (href.startsWith("mailto:")) return `[email=${href.slice(7)}]${kids()}[/email]`;
        const t = kids();
        return t.trim() === href ? `[url]${href}[/url]` : `[url=${href}]${t}[/url]`;
      }
      case "img": {
        const w = el.getAttribute("width"), h = el.getAttribute("height");
        return `[img${w && h ? `=${w}x${h}` : ""}]${el.getAttribute("src") ?? ""}[/img]`;
      }
      case "br":
        return "\n";
      case "hr":
        return "[hr]\n";
      case "p":
      case "div":
        return wrap(kids().trim()) + "\n\n";
      case "blockquote": {
        const cite = el.querySelector("cite");
        const who = cite?.textContent?.replace(/\s*wrote:?\s*$/i, "").trim();
        cite?.remove();
        return `[quote${who ? `=${who}` : ""}]${Array.from(el.childNodes, (c) => walk(c)).join("").trim()}[/quote]\n`;
      }
      case "pre":
        return `[code]${el.textContent ?? ""}[/code]\n`;
      case "code":
        return inPre ? kids() : `[code]${kids()}[/code]`;
      case "ul":
        return `[list]\n${Array.from(el.children, (li) => `[*]${Array.from(li.childNodes, (c) => walk(c)).join("").trim()}`).join("\n")}\n[/list]\n`;
      case "ol": {
        const type = el.getAttribute("type");
        return `[list=${type && /^[1aAiI]$/.test(type) ? type : "1"}]\n${Array.from(el.children, (li) => `[*]${Array.from(li.childNodes, (c) => walk(c)).join("").trim()}`).join("\n")}\n[/list]\n`;
      }
      case "details": {
        const sum = el.querySelector("summary");
        const label = sum?.textContent?.trim();
        sum?.remove();
        return `[spoiler${label && label !== "Spoiler" ? `=${label}` : ""}]${kids().trim()}[/spoiler]\n`;
      }
      case "span":
      case "font": {
        let r = kids();
        const size = /font-size\s*:\s*(\d+)%/i.exec(style)?.[1] ?? el.getAttribute("size");
        const face = /font-family\s*:\s*([^;]+)/i.exec(style)?.[1] ?? el.getAttribute("face");
        const col = el.getAttribute("color");
        if (size) r = `[size=${size}]${r}[/size]`;
        if (face) r = `[font=${face.trim().replace(/["']/g, "")}]${r}[/font]`;
        if (col) r = `[color=${col}]${r}[/color]`;
        return wrap(r);
      }
      case "script":
      case "style":
      case "head":
        return "";
      default:
        return wrap(kids());
    }
  };
  return walk(doc.body)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
