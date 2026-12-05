// HTML to Markdown converter walking a sanitized DOM (no dependency).
import { sanitizeHtml } from "./sanitize";

export type H2MOpts = {
  headingStyle: "atx" | "setext";
  bullet: "-" | "*" | "+";
  codeStyle: "fenced" | "indented";
  em: "_" | "*";
  strong: "**" | "__";
  linkStyle: "inline" | "reference";
};

const BLOCK = new Set(["p", "div", "section", "article", "header", "footer", "main", "nav", "aside", "figure", "figcaption", "details", "summary", "center", "dl", "dd", "dt"]);

function escapeText(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/([*_`[\]])/g, "\\$1").replace(/^(\s*)([#>+-])(\s)/gm, "$1\\$2$3").replace(/^(\s*\d+)\.(\s)/gm, "$1\\.$2");
}

export function htmlToMarkdown(html: string, o: H2MOpts): string {
  const clean = sanitizeHtml(html, { keepClasses: true });
  const doc = new DOMParser().parseFromString(`<body>${clean}`, "text/html");
  const refs: string[] = [];
  const refIndex = new Map<string, number>();

  const inline = (node: Node, pre = false): string => {
    let out = "";
    node.childNodes.forEach((n) => {
      out += inlineNode(n, pre);
    });
    return out;
  };

  const linkTarget = (href: string, title?: string | null) => {
    const t = title ? ` "${title.replace(/"/g, '\\"')}"` : "";
    if (o.linkStyle === "inline") return `(${href.replace(/[()\s]/g, (ch) => encodeURIComponent(ch))}${t})`;
    const key = href + t;
    let n = refIndex.get(key);
    if (!n) {
      n = refs.length + 1;
      refIndex.set(key, n);
      refs.push(`[${n}]: ${href}${t}`);
    }
    return `[${n}]`;
  };

  const inlineNode = (n: Node, pre: boolean): string => {
    if (n.nodeType === 3) {
      const v = n.nodeValue ?? "";
      return pre ? v : escapeText(v.replace(/\s+/g, " "));
    }
    if (n.nodeType !== 1) return "";
    const el = n as Element;
    const tag = el.tagName.toLowerCase();
    const inner = () => inline(el, pre);
    const wrap = (m: string) => {
      const s = inner();
      if (!s.trim()) return s;
      const lead = s.match(/^\s*/)![0];
      const trail = s.match(/\s*$/)![0];
      return `${lead}${m}${s.trim()}${m}${trail}`;
    };
    switch (tag) {
      case "br":
        return "  \n";
      case "strong":
      case "b":
        return wrap(o.strong);
      case "em":
      case "i":
      case "cite":
      case "dfn":
        return wrap(o.em);
      case "del":
      case "s":
      case "strike":
        return wrap("~~");
      case "code":
      case "kbd":
      case "samp":
      case "tt": {
        const s = el.textContent ?? "";
        const ticks = (s.match(/`+/g) ?? []).reduce((m, x) => Math.max(m, x.length), 0);
        const f = "`".repeat(ticks + 1);
        return s.includes("`") ? `${f} ${s} ${f}` : `${f}${s}${f}`;
      }
      case "a": {
        const href = el.getAttribute("href");
        const text = inner().trim();
        if (!href) return text;
        if (text === href && /^https?:\/\//.test(href) && o.linkStyle === "inline") return `<${href}>`;
        return `[${text || href}]${linkTarget(href, el.getAttribute("title"))}`;
      }
      case "img": {
        const src = el.getAttribute("src");
        if (!src) return "";
        return `![${(el.getAttribute("alt") ?? "").replace(/[[\]]/g, "")}]${linkTarget(src, el.getAttribute("title"))}`;
      }
      case "input":
        return el.hasAttribute("checked") ? "[x] " : "[ ] ";
      default:
        if (BLOCK.has(tag) || /^h[1-6]$/.test(tag) || ["ul", "ol", "table", "pre", "blockquote", "hr", "li"].includes(tag)) return " " + inner() + " ";
        return inner();
    }
  };

  const block = (node: Node, depth = 0): string[] => {
    const out: string[] = [];
    let buf = "";
    const flush = () => {
      const s = buf.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
      if (s) out.push(s);
      buf = "";
    };
    node.childNodes.forEach((n) => {
      if (n.nodeType !== 1) {
        buf += inlineNode(n, false);
        return;
      }
      const el = n as Element;
      const tag = el.tagName.toLowerCase();
      const h = tag.match(/^h([1-6])$/);
      if (h) {
        flush();
        const text = inline(el).replace(/\s+/g, " ").trim();
        if (!text) return;
        const lvl = +h[1];
        if (o.headingStyle === "setext" && lvl <= 2) out.push(`${text}\n${(lvl === 1 ? "=" : "-").repeat(Math.max(3, text.length))}`);
        else out.push(`${"#".repeat(lvl)} ${text}`);
      } else if (tag === "p") {
        flush();
        const s = inline(el).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
        if (s) out.push(s);
      } else if (tag === "hr") {
        flush();
        out.push("---");
      } else if (tag === "pre") {
        flush();
        const code = el.querySelector("code");
        const text = (code ?? el).textContent?.replace(/\n$/, "") ?? "";
        const lang = (code?.getAttribute("class") ?? "").match(/language-([\w+-]+)/)?.[1] ?? "";
        if (o.codeStyle === "fenced") {
          const longest = (text.match(/`{3,}/g) ?? []).reduce((m, x) => Math.max(m, x.length), 2);
          const f = "`".repeat(longest + 1);
          out.push(`${f}${lang}\n${text}\n${f}`);
        } else out.push(text.split("\n").map((l) => "    " + l).join("\n"));
      } else if (tag === "blockquote") {
        flush();
        const inner = block(el, depth).join("\n\n");
        out.push(inner.split("\n").map((l) => (l ? "> " + l : ">")).join("\n"));
      } else if (tag === "ul" || tag === "ol") {
        flush();
        out.push(list(el, depth));
      } else if (tag === "table") {
        flush();
        out.push(table(el));
      } else if (BLOCK.has(tag)) {
        flush();
        out.push(...block(el, depth));
      } else buf += inlineNode(el, false);
    });
    flush();
    return out;
  };

  const list = (el: Element, depth: number): string => {
    const ordered = el.tagName.toLowerCase() === "ol";
    let n = parseInt(el.getAttribute("start") ?? "1", 10) || 1;
    const items: string[] = [];
    for (const li of [...el.children].filter((x) => x.tagName.toLowerCase() === "li")) {
      const marker = ordered ? `${n++}.` : o.bullet;
      const pad = " ".repeat(marker.length + 1);
      const parts = block(li, depth + 1);
      const body = parts.join(li.querySelector(":scope > p") ? "\n\n" : "\n").split("\n");
      items.push(marker + " " + body[0] + (body.length > 1 ? "\n" + body.slice(1).map((l) => (l ? pad + l : "")).join("\n") : ""));
    }
    const loose = [...el.children].some((li) => li.querySelector(":scope > p"));
    return items.join(loose ? "\n\n" : "\n");
  };

  const table = (el: Element): string => {
    const rows = [...el.querySelectorAll("tr")].filter((r) => r.closest("table") === el);
    if (!rows.length) return "";
    const cells = rows.map((r) => [...r.children].map((cell) => inline(cell).replace(/\s+/g, " ").trim().replace(/\|/g, "\\|")));
    const width = Math.max(...cells.map((r) => r.length));
    const norm = cells.map((r) => [...r, ...Array(width - r.length).fill("")]);
    const head = norm[0];
    const aligns = [...rows[0].children].map((cell) => (cell.getAttribute("align") ?? "").toLowerCase());
    const sep = head.map((_, i) => (aligns[i] === "center" ? ":---:" : aligns[i] === "right" ? "---:" : aligns[i] === "left" ? ":---" : "---"));
    const line = (r: string[]) => `| ${r.join(" | ")} |`;
    return [line(head), line(sep), ...norm.slice(1).map(line)].join("\n");
  };

  let md = block(doc.body).join("\n\n");
  if (refs.length) md += "\n\n" + refs.join("\n");
  return md.replace(/\n{3,}/g, "\n\n").trim() + "\n";
}
