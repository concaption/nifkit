// Reading .docx with mammoth (loaded on demand) plus small HTML helpers for the docs pack.

export type ImageMode = "embed" | "alt" | "drop";

export type DocxHtml = { html: string; warnings: string[]; images: number };

export async function docxToHtml(buf: ArrayBuffer, images: ImageMode, extraStyleMap = ""): Promise<DocxHtml> {
  const mammoth = await import("mammoth");
  let count = 0;
  const convertImage = mammoth.images.imgElement(async (img) => {
    count++;
    if (images !== "embed") return { src: "" };
    return { src: `data:${img.contentType};base64,${await img.read("base64")}` };
  });
  const styleMap = ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => h2.subtitle:fresh", "u => u", "strike => s", ...extraStyleMap.split("\n").map((s) => s.trim()).filter(Boolean)];
  const res = await mammoth.convertToHtml({ arrayBuffer: buf }, { styleMap, convertImage });
  let html = res.value;
  if (images === "drop") html = html.replace(/<img\b[^>]*>/g, "");
  else if (images === "alt") html = html.replace(/<img\b([^>]*)>/g, (_, a: string) => {
    const alt = /alt="([^"]*)"/.exec(a)?.[1];
    return alt ? `<span class="image-alt">[${alt}]</span>` : "";
  });
  const warnings = [...new Set(res.messages.filter((m) => m.type === "warning").map((m) => m.message))];
  return { html, warnings, images: count };
}

export async function docxToRawText(buf: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  return (await mammoth.extractRawText({ arrayBuffer: buf })).value;
}

const CONTAINER = new Set(["ul", "ol", "table", "thead", "tbody", "tfoot", "tr", "blockquote", "div", "section"]);
const LEAF = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "td", "th", "pre", "caption"]);

/** Put block elements on their own lines with two-space indentation. Inline content is left as is. */
export function prettyHtml(html: string): string {
  const parts = html.split(/(<\/?[a-zA-Z][^>]*>)/).filter((s) => s !== "");
  let depth = 0;
  let out = "";
  let line = "";
  let lineDepth = 0;
  const emit = (s: string, d: number) => (out += "  ".repeat(Math.max(0, d)) + s + "\n");
  const flush = () => {
    if (line.trim()) emit(line.trim(), lineDepth);
    line = "";
  };
  const add = (s: string) => {
    if (!line) lineDepth = depth;
    line += s;
  };
  for (const p of parts) {
    const m = /^<(\/)?([a-zA-Z0-9]+)/.exec(p);
    const tag = m?.[2].toLowerCase() ?? "";
    const closing = !!m?.[1];
    if (CONTAINER.has(tag)) {
      flush();
      if (closing) emit(p, --depth);
      else emit(p, depth++);
    } else if (LEAF.has(tag)) {
      if (closing) {
        depth--;
        if (line) line += p;
        else {
          lineDepth = depth;
          line = p;
        }
        flush();
      } else {
        flush();
        add(p);
        depth++;
      }
    } else if (tag === "hr") {
      flush();
      emit(p, depth);
    } else add(p);
  }
  flush();
  return out.trim() + "\n";
}

export function htmlDocument(body: string, title: string) {
  const esc = title.replace(/[<&>]/g, (ch) => ({ "<": "&lt;", "&": "&amp;", ">": "&gt;" })[ch]!);
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc}</title>
<style>
body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; max-width: 46rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.6; color: #222; }
table { border-collapse: collapse; } td, th { border: 1px solid #ccc; padding: .3rem .6rem; vertical-align: top; }
img { max-width: 100%; height: auto; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}
