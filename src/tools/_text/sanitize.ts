// Allowlist HTML sanitizer built on DOMParser (browser only). Removes scripts, event handlers,
// styles, iframes, forms and javascript:/data: URLs (except data:image for <img>).

const DROP = new Set(["script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "form", "input", "button", "select", "textarea", "option", "link", "meta", "base", "noscript", "template", "svg", "math", "head", "title", "canvas", "audio", "video", "source", "track", "dialog"]);
const ALLOW = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "cite", "code", "col", "colgroup", "dd", "del", "details", "dfn", "div", "dl", "dt", "em", "figcaption", "figure",
  "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "kbd", "li", "mark", "ol", "p", "pre", "q", "s", "samp", "small", "span", "strike", "strong", "sub", "summary", "sup",
  "table", "tbody", "td", "tfoot", "th", "thead", "tr", "u", "ul", "var", "section", "article", "header", "footer", "main", "nav", "aside", "time", "center", "font", "tt", "big",
]);
const ATTRS: Record<string, string[]> = {
  "*": ["title", "lang", "dir"],
  a: ["href"],
  img: ["src", "alt", "width", "height"],
  ol: ["start", "reversed"],
  td: ["colspan", "rowspan", "align"],
  th: ["colspan", "rowspan", "align", "scope"],
  code: ["class"],
  pre: ["class"],
  li: ["value"],
  time: ["datetime"],
  details: ["open"],
};

function safeUrl(u: string, img: boolean) {
  const v = u.trim().replace(/[\u0000-\u001F\u007F\s]+/g, "");
  if (/^(https?:|mailto:|tel:|#|\/|\.\/|\.\.\/)/i.test(v)) return true;
  if (img && /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(v)) return true;
  return !/^[a-z][a-z0-9+.-]*:/i.test(v); // relative URL without a scheme
}

/** Keep GFM task-list checkboxes: <input type=checkbox disabled [checked]>. */
function keepCheckbox(el: Element) {
  return el.tagName.toLowerCase() === "input" && el.getAttribute("type") === "checkbox";
}

export type SanitizeOpts = { links?: "keep" | "newTab"; keepClasses?: boolean };

export function sanitizeHtml(html: string, opts: SanitizeOpts = {}): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
  const walk = (node: Element) => {
    for (const child of [...node.children]) {
      const tag = child.tagName.toLowerCase();
      if (keepCheckbox(child)) {
        const checked = child.hasAttribute("checked");
        for (const a of [...child.attributes]) child.removeAttribute(a.name);
        child.setAttribute("type", "checkbox");
        child.setAttribute("disabled", "");
        if (checked) child.setAttribute("checked", "");
        continue;
      }
      if (DROP.has(tag)) {
        child.remove();
        continue;
      }
      if (!ALLOW.has(tag)) {
        walk(child);
        child.replaceWith(...child.childNodes);
        continue;
      }
      const allowed = new Set([...ATTRS["*"], ...(ATTRS[tag] ?? [])]);
      for (const a of [...child.attributes]) {
        const n = a.name.toLowerCase();
        if (!allowed.has(n) || (n === "class" && !opts.keepClasses && !/^language-[\w+-]+$/.test(a.value))) child.removeAttribute(a.name);
        else if ((n === "href" || n === "src") && !safeUrl(a.value, tag === "img")) child.removeAttribute(a.name);
      }
      if (tag === "a" && opts.links === "newTab" && child.getAttribute("href") && !child.getAttribute("href")!.startsWith("#")) {
        child.setAttribute("target", "_blank");
        child.setAttribute("rel", "noopener noreferrer nofollow");
      }
      walk(child);
    }
  };
  // drop comments
  const it = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  const comments: Node[] = [];
  while (it.nextNode()) comments.push(it.currentNode);
  comments.forEach((n) => n.parentNode?.removeChild(n));
  walk(doc.body);
  return doc.body.innerHTML;
}
