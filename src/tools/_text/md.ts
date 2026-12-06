// Markdown helpers: rendering (marked, loaded on demand), GitHub-style anchors, code-fence awareness.
import { sanitizeHtml } from "./sanitize";

/** GitHub heading anchor: lowercase, drop punctuation except - and _, spaces to -. */
export function ghSlug(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** Make anchors unique the way GitHub does: foo, foo-1, foo-2. */
export function slugger() {
  const occ = new Map<string, number>();
  return (text: string) => {
    const base = ghSlug(text);
    let s = base;
    while (occ.has(s)) {
      const n = (occ.get(base) ?? 0) + 1;
      occ.set(base, n);
      s = `${base}-${n}`;
    }
    occ.set(s, 0);
    return s;
  };
}

/** Strip inline Markdown to plain text (for heading text, link text). */
export function inlineText(s: string) {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\[[^\]]*\]/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(\*|_)(.+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/<[^>]+>/g, "")
    .trim();
}

/** Calls fn for each line with whether it is inside a fenced code block (``` or ~~~). */
export function eachLine(src: string, fn: (line: string, i: number, inCode: boolean) => void) {
  const lines = src.split(/\r?\n/);
  let fence: string | null = null;
  lines.forEach((line, i) => {
    const m = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fence) {
      fn(line, i, true);
      if (m && m[1][0] === fence[0] && m[1].length >= fence.length && !line.trim().slice(m[1].length).trim()) fence = null;
      return;
    }
    if (m) {
      fence = m[1];
      fn(line, i, true);
      return;
    }
    fn(line, i, false);
  });
}

export type Heading = { level: number; text: string; line: number; slug: string };

export function headings(src: string): Heading[] {
  const out: Heading[] = [];
  const slug = slugger();
  const lines = src.split(/\r?\n/);
  eachLine(src, (line, i, inCode) => {
    if (inCode) return;
    let m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/);
    if (m) {
      const text = inlineText(m[2]);
      if (text) out.push({ level: m[1].length, text, line: i + 1, slug: slug(text) });
      return;
    }
    const next = lines[i + 1];
    if (line.trim() && next !== undefined && /^\s{0,3}(=+|-+)\s*$/.test(next) && !/^\s{0,3}([-*+]\s|\d+[.)]\s|>|#|\|)/.test(line) && (i === 0 || !lines[i - 1].trim())) {
      const text = inlineText(line);
      out.push({ level: next.trim()[0] === "=" ? 1 : 2, text, line: i + 1, slug: slug(text) });
    }
  });
  return out;
}

export type RenderOpts = { gfm?: boolean; breaks?: boolean; sanitize?: boolean; anchors?: boolean; newTab?: boolean };

/** Render Markdown to HTML. Sanitized by default; heading ids added GitHub-style. */
export async function renderMarkdown(src: string, o: RenderOpts = {}): Promise<string> {
  const { marked } = await import("marked");
  let html = marked.parse(src, { gfm: o.gfm ?? true, breaks: o.breaks ?? false, async: false }) as string;
  if (o.sanitize !== false) html = sanitizeHtml(html, { links: o.newTab ? "newTab" : "keep" });
  if (o.anchors !== false) {
    const doc = new DOMParser().parseFromString(`<body>${html}`, "text/html");
    const slug = slugger();
    doc.body.querySelectorAll("h1,h2,h3,h4,h5,h6").forEach((h) => h.setAttribute("id", slug(h.textContent ?? "")));
    html = doc.body.innerHTML;
  }
  return html;
}

/** Wrap a fragment in a minimal standalone HTML document. */
export function htmlDocument(body: string, title: string) {
  const esc = title.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc}</title>
<style>
body{max-width:46rem;margin:2rem auto;padding:0 1rem;font:16px/1.65 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1f2328}
pre{background:#f6f8fa;padding:1rem;border-radius:8px;overflow:auto}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.9em}
:not(pre)>code{background:#f6f8fa;padding:.1em .35em;border-radius:4px}blockquote{margin:0;padding-left:1rem;border-left:4px solid #d0d7de;color:#59636e}
table{border-collapse:collapse}th,td{border:1px solid #d0d7de;padding:.4rem .7rem}img{max-width:100%}hr{border:0;border-top:1px solid #d0d7de}
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

/** Tailwind classes for rendered Markdown, using theme tokens (works in dark mode). */
export const PROSE =
  "min-w-0 break-words text-[15px] leading-7 text-text-primary " +
  "[&>*:first-child]:mt-0 [&_h1]:mb-3 [&_h1]:mt-6 [&_h1]:border-b [&_h1]:border-border [&_h1]:pb-2 [&_h1]:text-3xl [&_h1]:font-semibold [&_h1]:leading-tight " +
  "[&_h2]:mb-3 [&_h2]:mt-6 [&_h2]:border-b [&_h2]:border-border [&_h2]:pb-1.5 [&_h2]:text-2xl [&_h2]:font-semibold [&_h2]:leading-tight " +
  "[&_h3]:mb-2 [&_h3]:mt-5 [&_h3]:text-xl [&_h3]:font-semibold [&_h4]:mb-2 [&_h4]:mt-4 [&_h4]:text-lg [&_h4]:font-semibold [&_h5]:mt-4 [&_h5]:font-semibold [&_h6]:mt-4 [&_h6]:font-semibold [&_h6]:text-text-secondary " +
  "[&_p]:my-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_li]:my-1 [&_li>ul]:my-1 [&_li>ol]:my-1 " +
  "[&_a]:text-brand-primary [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold [&_del]:text-text-tertiary " +
  "[&_blockquote]:my-3 [&_blockquote]:border-s-4 [&_blockquote]:border-border-hover [&_blockquote]:ps-4 [&_blockquote]:text-text-secondary " +
  "[&_code]:rounded-sm [&_code]:bg-surface-section [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.88em] " +
  "[&_pre]:my-3 [&_pre]:overflow-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-border [&_pre]:bg-surface-section [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:leading-5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 " +
  "[&_table]:my-3 [&_table]:block [&_table]:max-w-full [&_table]:overflow-auto [&_table]:border-collapse [&_th]:border [&_th]:border-border [&_th]:bg-surface-section [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-start [&_th]:font-semibold [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-1.5 " +
  "[&_img]:my-2 [&_img]:max-w-full [&_img]:rounded-lg [&_hr]:my-6 [&_hr]:border-border [&_input]:me-1.5 [&_input]:align-middle [&_li:has(>input)]:list-none";
