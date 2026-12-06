// Markdown to plain text from marked's token tree (accurate on nesting, reference links, tables, escapes).
// The caller passes marked's lexer so marked stays a dynamic import. Pure; unit-checked in node.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type MdTextOpts = {
  links: "drop" | "inline" | "footnotes";
  lists: boolean;
  tables: "aligned" | "tabs";
  headings: "plain" | "upper" | "underline";
  code: "keep" | "indent" | "drop";
  images: "alt" | "drop";
};
export const MD_TEXT_DEFAULTS: MdTextOpts = { links: "drop", lists: true, tables: "aligned", headings: "plain", code: "keep", images: "alt" };

type Tok = any;
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", deg: "°", times: "×", euro: "€", pound: "£" };
export function decodeEntities(s: string) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const cp = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}
const width = (s: string) => {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (/\p{M}/u.test(ch) || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f)) continue;
    n += (cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0xffe0 && cp <= 0xffe6) || (cp >= 0x1f300 && cp <= 0x1faff) ? 2 : 1;
  }
  return n;
};

export function markdownToPlain(md: string, lexer: (src: string) => Tok[], o: MdTextOpts = MD_TEXT_DEFAULTS): string {
  // Footnote definitions are not in CommonMark; pull them out first so they become a clean list.
  const notes: [string, string][] = [];
  const src = md.replace(/\r\n?/g, "\n").replace(/^\[\^([^\]]+)\]:[ \t]*(.*(?:\n(?: {2,}|\t).*)*)/gm, (_, id: string, body: string) => {
    notes.push([id, body.replace(/\n\s+/g, " ").trim()]);
    return "";
  });
  const linkList: string[] = [];
  const linkNo = (href: string) => {
    const i = linkList.indexOf(href);
    if (i >= 0) return i + 1;
    linkList.push(href);
    return linkList.length;
  };

  const inline = (toks: Tok[] | undefined): string => {
    if (!toks) return "";
    let s = "";
    for (const t of toks) {
      switch (t.type) {
        case "text":
          s += t.tokens ? inline(t.tokens) : decodeEntities(t.text);
          break;
        case "escape":
          s += t.text;
          break;
        case "strong":
        case "em":
        case "del":
          s += inline(t.tokens);
          break;
        case "codespan":
          s += decodeEntities(t.text);
          break;
        case "br":
          s += "\n";
          break;
        case "link": {
          const label = inline(t.tokens);
          const href: string = t.href ?? "";
          const bare = label === href || label === href.replace(/^mailto:/, "") || /^https?:\/\//.test(label);
          if (o.links === "inline" && href && !bare) s += `${label} (${href})`;
          else if (o.links === "footnotes" && href && !bare) s += `${label} [${linkNo(href)}]`;
          else s += label;
          break;
        }
        case "image":
          if (o.images === "alt") s += decodeEntities(t.text ?? "");
          break;
        case "html":
          s += t.text.replace(/<br\s*\/?>/gi, "\n").replace(/<\/?[a-z][^>]*>|<!--[\s\S]*?-->/gi, "");
          break;
        default:
          s += t.tokens ? inline(t.tokens) : decodeEntities(t.text ?? "");
      }
    }
    return s;
  };
  const withNotes = (s: string) => s.replace(/\[\^([^\]]+)\]/g, (m, id: string) => (notes.some((n) => n[0] === id) ? `[${id}]` : m)).replace(/\^\[([^\]]+)\]/g, " ($1)");

  const block = (toks: Tok[], indent: string): string[] => {
    const out: string[] = [];
    const para = (s: string) => {
      if (out.length && out[out.length - 1] !== "") out.push("");
      for (const l of s.split("\n")) out.push(indent + l);
    };
    for (const t of toks) {
      switch (t.type) {
        case "space":
          break;
        case "heading": {
          let h = withNotes(inline(t.tokens)).trim();
          if (o.headings === "upper") h = h.toUpperCase();
          para(h);
          if (o.headings === "underline") out.push(indent + (t.depth === 1 ? "=" : "-").repeat(Math.max(3, width(h))));
          break;
        }
        case "paragraph":
          para(withNotes(inline(t.tokens)));
          break;
        case "text":
          para(withNotes(t.tokens ? inline(t.tokens) : decodeEntities(t.text)));
          break;
        case "blockquote": {
          const inner = block(t.tokens, "");
          if (out.length && out[out.length - 1] !== "") out.push("");
          for (const l of inner) out.push(indent + l);
          break;
        }
        case "code": {
          if (o.code === "drop") break;
          if (out.length && out[out.length - 1] !== "") out.push("");
          for (const l of String(t.text).split("\n")) out.push(indent + (o.code === "indent" ? "    " : "") + l);
          break;
        }
        case "hr":
          if (out.length && out[out.length - 1] !== "") out.push("");
          break;
        case "list": {
          if (out.length && out[out.length - 1] !== "") out.push("");
          let n = typeof t.start === "number" ? t.start : 1;
          for (const item of t.items) {
            const mark = o.lists ? (t.ordered ? `${n++}. ` : "- ") : "";
            const box = item.task ? (item.checked ? "[x] " : "[ ] ") : "";
            const sub = block(item.tokens.filter((x: Tok) => x.type !== "checkbox"), indent + " ".repeat(o.lists ? mark.length : 2));
            const lines = sub.filter((l) => t.loose || l.trim() !== "");
            if (!lines.length) {
              out.push(indent + mark + box);
              continue;
            }
            const first = lines[0].slice(indent.length + (o.lists ? mark.length : 2));
            out.push(indent + mark + box + first);
            for (const l of lines.slice(1)) out.push(l);
            if (t.loose) out.push("");
          }
          while (out.length && out[out.length - 1] === "") out.pop();
          break;
        }
        case "table": {
          const head: string[] = t.header.map((c: Tok) => withNotes(inline(c.tokens)).replace(/\n/g, " "));
          const rows: string[][] = t.rows.map((r: Tok[]) => r.map((c: Tok) => withNotes(inline(c.tokens)).replace(/\n/g, " ")));
          if (out.length && out[out.length - 1] !== "") out.push("");
          if (o.tables === "tabs") {
            for (const r of [head, ...rows]) out.push(indent + r.join("\t"));
            break;
          }
          const cols = head.length;
          const w = Array.from({ length: cols }, (_, i) => Math.max(width(head[i] ?? ""), ...rows.map((r) => width(r[i] ?? ""))));
          const pad = (s: string, i: number) => {
            const gap = " ".repeat(Math.max(0, w[i] - width(s)));
            return t.align?.[i] === "right" ? gap + s : t.align?.[i] === "center" ? gap.slice(0, gap.length >> 1) + s + gap.slice(gap.length >> 1) : s + gap;
          };
          const line = (r: string[]) => (indent + r.map((c, i) => pad(c ?? "", i)).join("   ")).replace(/\s+$/, "");
          out.push(line(head));
          out.push(indent + w.map((x) => "-".repeat(x)).join("   "));
          for (const r of rows) out.push(line(r));
          break;
        }
        case "html": {
          const s = String(t.text).replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|h[1-6])>/gi, "\n").replace(/<\/?[a-z][^>]*>|<!--[\s\S]*?-->/gi, "").trim();
          if (s) para(decodeEntities(s));
          break;
        }
        case "def":
          break;
        default:
          if (t.tokens) para(inline(t.tokens));
          else if (t.text) para(decodeEntities(t.text));
      }
    }
    return out;
  };

  const lines = block(lexer(src), "");
  let text = lines.join("\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  if (o.links === "footnotes" && linkList.length) text += "\n\n" + linkList.map((h, i) => `[${i + 1}] ${h}`).join("\n");
  if (notes.length) text += "\n\n" + notes.map(([id, body]) => `[${id}] ${inline(lexer(body)[0]?.tokens ?? [{ type: "text", text: body }])}`).join("\n");
  return text;
}
