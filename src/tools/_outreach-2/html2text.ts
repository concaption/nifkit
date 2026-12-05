// HTML email -> plain text with DOMParser (browser only). Keeps links as text, lists as dashes, tables as lines.

export type H2TOpts = { links: "paren" | "angle" | "urlOnly" | "drop"; images: boolean; headings: boolean; wrap: number; stripUtm: boolean; hidden: boolean; bullets: string };

const BLOCK = new Set(["p", "div", "section", "article", "header", "footer", "main", "aside", "nav", "table", "tbody", "thead", "tfoot", "form", "fieldset", "address", "center", "figure", "figcaption", "dl", "dd", "dt"]);

function cleanUrl(href: string, strip: boolean) {
  if (!strip) return href;
  try {
    const u = new URL(href);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|mc_|_hs|hsa_|fbclid|gclid|mkt_tok|vero_|ck_subscriber)/i.test(k)) u.searchParams.delete(k);
    return u.toString().replace(/\?$/, "");
  } catch {
    return href;
  }
}

function hiddenEl(el: Element) {
  const st = (el.getAttribute("style") ?? "").toLowerCase().replace(/\s/g, "");
  return st.includes("display:none") || st.includes("visibility:hidden") || /max-height:0|font-size:0|opacity:0(?![.\d])/.test(st) || el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true";
}

function wrapLine(line: string, width: number) {
  if (!width || line.length <= width) return line;
  const prefix = /^(\s*(?:[-*>]\s+|\d+\.\s+))/.exec(line)?.[1] ?? "";
  const indent = " ".repeat(prefix.length);
  const words = line.slice(prefix.length).split(/\s+/);
  const out: string[] = [];
  let cur = prefix;
  for (const w of words) {
    if (cur.trim() && (cur + w).length > width) {
      out.push(cur.trimEnd());
      cur = indent + w + " ";
    } else cur += w + " ";
  }
  if (cur.trim()) out.push(cur.trimEnd());
  return out.join("\n");
}

export function htmlToText(html: string, o: H2TOpts): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script, style, head, title, meta, link, noscript, template, svg").forEach((n) => n.remove());
  // Outlook conditional comments and other comments vanish with the DOM; nothing to do for them.
  let out = "";
  const push = (s: string) => (out += s);
  const nl = (n = 1) => {
    const m = /\n*$/.exec(out)?.[0].length ?? 0;
    if (out && m < n) out += "\n".repeat(n - m);
  };

  function walk(node: Node, ctx: { pre: boolean; list: { type: "ul" | "ol"; n: number }[]; quote: number }) {
    if (node.nodeType === Node.TEXT_NODE) {
      let s = node.textContent ?? "";
      if (!ctx.pre) s = s.replace(/[ \t\r\n\f]+/g, " ");
      if (/\n$/.test(out) || !out) s = s.replace(/^ /, "");
      push(s);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();
    if (o.hidden && hiddenEl(el)) return;
    const kids = () => el.childNodes.forEach((ch) => walk(ch, ctx));
    switch (tag) {
      case "br":
        push("\n");
        return;
      case "hr":
        nl(2);
        push("---");
        nl(2);
        return;
      case "img": {
        const alt = (el.getAttribute("alt") ?? "").trim();
        if (o.images && alt) push(`[${alt}]`);
        return;
      }
      case "a": {
        const before = out.length;
        kids();
        const text = out.slice(before).trim();
        const href = (el.getAttribute("href") ?? "").trim();
        if (!href || href.startsWith("#") || /^javascript:/i.test(href) || o.links === "drop") return;
        const u = href.startsWith("mailto:") ? href.slice(7).split("?")[0] : cleanUrl(href, o.stripUtm);
        if (text === u || text === href || text.replace(/^https?:\/\//, "").replace(/\/$/, "") === u.replace(/^https?:\/\//, "").replace(/\/$/, "")) return;
        if (o.links === "urlOnly") {
          out = out.slice(0, before) + u;
          return;
        }
        if (!text) push(u);
        else push(o.links === "angle" ? ` <${u}>` : ` (${u})`);
        return;
      }
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        nl(2);
        const before = out.length;
        kids();
        if (o.headings && (tag === "h1" || tag === "h2")) out = out.slice(0, before) + out.slice(before).toUpperCase();
        nl(2);
        return;
      }
      case "ul":
      case "ol":
        nl(1);
        ctx.list.push({ type: tag, n: 0 });
        kids();
        ctx.list.pop();
        nl(ctx.list.length ? 1 : 2);
        return;
      case "li": {
        nl(1);
        const l = ctx.list[ctx.list.length - 1];
        const depth = Math.max(0, ctx.list.length - 1);
        if (l) l.n++;
        push("  ".repeat(depth) + (l?.type === "ol" ? `${l.n}. ` : `${o.bullets} `));
        kids();
        nl(1);
        return;
      }
      case "blockquote": {
        nl(2);
        const before = out.length;
        kids();
        const inner = out.slice(before).trim();
        out = out.slice(0, before) + inner.split("\n").map((x) => `> ${x}`).join("\n");
        nl(2);
        return;
      }
      case "pre":
        nl(2);
        el.childNodes.forEach((ch) => walk(ch, { ...ctx, pre: true }));
        nl(2);
        return;
      case "tr":
        nl(1);
        kids();
        nl(1);
        return;
      case "td":
      case "th": {
        if (!/[\s\n]$/.test(out) && out) push(" ");
        kids();
        if (!/[\s\n]$/.test(out)) push(" ");
        return;
      }
      default:
        if (BLOCK.has(tag) || tag === "p") {
          nl(tag === "p" ? 2 : 1);
          kids();
          nl(tag === "p" ? 2 : 1);
        } else kids();
    }
  }
  walk(doc.body ?? doc.documentElement, { pre: false, list: [], quote: 0 });

  const lines = out
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\u2060\ufeff\u034f\u00ad]/g, "")
    .split("\n")
    .map((l) => l.replace(/[ \t]+$/, ""))
    .map((l) => (/^\s+(?:[-*\u2022]|\d+\.)\s/.test(l) ? l : l.replace(/^[ \t]+/, "")));
  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return o.wrap ? text.split("\n").map((l) => wrapLine(l, o.wrap)).join("\n") : text;
}
