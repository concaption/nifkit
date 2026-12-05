// HTML (as produced by mammoth) -> GitHub-flavoured Markdown, using the browser's DOMParser.

export type MdOptions = { headingStyle: "atx" | "setext"; bullet: "-" | "*" | "+"; emphasis: "*" | "_"; tables: "gfm" | "html" };

const esc = (s: string) => s.replace(/([\\`*_[\]#<>|])/g, "\\$1");

export function htmlToMarkdown(html: string, o: MdOptions): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out = blocks(doc.body, o, 0).replace(/\n{3,}/g, "\n\n").trim();
  return out + "\n";
}

function inline(node: Node, o: MdOptions): string {
  let s = "";
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      s += esc((n.textContent ?? "").replace(/\s+/g, " "));
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = () => inline(el, o);
    const wrap = (m: string) => {
      const t = inner();
      if (!t.trim()) return t;
      // Markers must touch the text: move surrounding spaces outside.
      const lead = t.match(/^\s*/)![0],
        trail = t.match(/\s*$/)![0];
      return `${lead}${m}${t.trim()}${m}${trail}`;
    };
    switch (tag) {
      case "strong":
      case "b":
        s += wrap(o.emphasis.repeat(2));
        break;
      case "em":
      case "i":
        s += wrap(o.emphasis);
        break;
      case "s":
      case "del":
      case "strike":
        s += wrap("~~");
        break;
      case "u":
        s += `<u>${inner()}</u>`;
        break;
      case "sup":
        s += `<sup>${inner()}</sup>`;
        break;
      case "sub":
        s += `<sub>${inner()}</sub>`;
        break;
      case "code":
        s += "`" + (el.textContent ?? "") + "`";
        break;
      case "br":
        s += "  \n";
        break;
      case "a": {
        const href = el.getAttribute("href") ?? "";
        const t = inner();
        if (!href) s += t;
        else if (href.startsWith("#") && !t.trim()) s += "";
        else s += `[${t || href}](${href.replace(/\)/g, "%29").replace(/ /g, "%20")})`;
        break;
      }
      case "img": {
        const src = el.getAttribute("src") ?? "";
        if (src) s += `![${el.getAttribute("alt") ?? ""}](${src})`;
        break;
      }
      default:
        s += inner();
    }
  });
  return s;
}

function blocks(root: Element, o: MdOptions, listDepth: number): string {
  let out = "";
  root.childNodes.forEach((n) => {
    if (n.nodeType === 3) {
      const t = (n.textContent ?? "").trim();
      if (t) out += esc(t) + "\n\n";
      return;
    }
    if (n.nodeType !== 1) return;
    const el = n as HTMLElement;
    const tag = el.tagName.toLowerCase();
    switch (tag) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        const lvl = +tag[1];
        const text = inline(el, o).trim();
        if (!text) break;
        if (o.headingStyle === "setext" && lvl <= 2) out += `${text}\n${(lvl === 1 ? "=" : "-").repeat(Math.max(3, text.length))}\n\n`;
        else out += `${"#".repeat(lvl)} ${text}\n\n`;
        break;
      }
      case "p": {
        const text = inline(el, o).trim();
        if (text) out += text + "\n\n";
        break;
      }
      case "ul":
      case "ol":
        out += list(el, o, listDepth) + (listDepth ? "" : "\n");
        break;
      case "blockquote":
        out += blocks(el, o, listDepth).trim().split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n") + "\n\n";
        break;
      case "pre":
        out += "```\n" + (el.textContent ?? "").replace(/\n$/, "") + "\n```\n\n";
        break;
      case "hr":
        out += "---\n\n";
        break;
      case "table":
        out += (o.tables === "html" ? el.outerHTML : table(el, o)) + "\n\n";
        break;
      default:
        if (hasBlock(el)) out += blocks(el, o, listDepth);
        else {
          const t = inline(el, o).trim();
          if (t) out += t + "\n\n";
        }
    }
  });
  return out;
}

const hasBlock = (el: Element) => Array.from(el.children).some((c) => /^(p|h[1-6]|table|blockquote|pre|ul|ol|div|hr)$/i.test(c.tagName));
const content = (el: Element, o: MdOptions, depth: number) => (hasBlock(el) ? blocks(el, o, depth).trim() : inline(el, o).trim());

function list(el: Element, o: MdOptions, depth: number): string {
  const ordered = el.tagName.toLowerCase() === "ol";
  let i = +(el.getAttribute("start") ?? 1);
  let out = "";
  for (const li of Array.from(el.children)) {
    if (li.tagName.toLowerCase() !== "li") continue;
    const marker = ordered ? `${i++}.` : o.bullet;
    const pad = " ".repeat(marker.length + 1);
    // Text of the item (inline + paragraphs), then nested lists indented under it.
    const clone = li.cloneNode(true) as Element;
    const nested = Array.from(clone.children).filter((c) => /^(ul|ol)$/i.test(c.tagName));
    nested.forEach((c) => c.remove());
    const body = content(clone, o, depth + 1);
    const lines = body.split("\n");
    out += `${marker} ${lines[0]}\n` + lines.slice(1).map((l) => (l ? pad + l : "")).join("\n") + (lines.length > 1 ? "\n" : "");
    for (const c of nested) out += list(c, o, depth + 1).split("\n").map((l) => (l ? pad + l : l)).join("\n");
  }
  return out;
}

function table(el: Element, o: MdOptions): string {
  const rows = Array.from(el.querySelectorAll("tr")).filter((tr) => tr.closest("table") === el);
  if (!rows.length) return "";
  const cells = rows.map((tr) => Array.from(tr.children).map((td) => content(td, o, 1).replace(/\n+/g, "<br>")));
  const width = Math.max(...cells.map((r) => r.length));
  const norm = cells.map((r) => [...r, ...Array(width - r.length).fill("")]);
  const line = (r: string[]) => `| ${r.join(" | ")} |`;
  return [line(norm[0]), line(Array(width).fill("---")), ...norm.slice(1).map(line)].join("\n");
}
