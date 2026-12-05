// Response helpers: what kind of body this is, pretty printers for JSON / XML / HTML, file extensions.

export type Kind = "json" | "xml" | "html" | "text" | "image" | "pdf" | "audio" | "video" | "binary";

export function kindOf(type: string, text: string): Kind {
  const t = type.toLowerCase();
  if (/json/.test(t)) return "json";
  if (/^image\//.test(t)) return "image";
  if (/pdf/.test(t)) return "pdf";
  if (/^audio\//.test(t)) return "audio";
  if (/^video\//.test(t)) return "video";
  if (/html/.test(t)) return "html";
  if (/xml/.test(t)) return "xml";
  if (/^text\/|javascript|ecmascript|csv|yaml|graphql|x-www-form-urlencoded/.test(t)) return "text";
  const s = text.trimStart();
  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(text);
      return "json";
    } catch {}
  }
  if (/^<!doctype html|^<html/i.test(s)) return "html";
  if (/^<\?xml|^<[a-z][\w:-]*[\s>]/i.test(s)) return "xml";
  if (!t || /octet-stream/.test(t)) return looksText(text) ? "text" : "binary";
  return "binary";
}

export const isTextual = (type: string) => !/^(image|audio|video)\/|pdf|octet-stream|zip|protobuf|font\/|woff|wasm/i.test(type) || /svg|xml|json/i.test(type);

function looksText(s: string) {
  if (!s) return true;
  const sample = s.slice(0, 2000);
  let bad = 0;
  for (let i = 0; i < sample.length; i++) {
    const c = sample.charCodeAt(i);
    if (c === 0xfffd || (c < 9 && c !== 0) || c === 0) bad++;
  }
  return bad / sample.length < 0.02;
}

export function prettyJson(text: string): string | null {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return null;
  }
}

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "!doctype"]);

/** Indent markup tag by tag. Text, comments, CDATA and <script>/<style> contents are kept as they are. */
export function prettyMarkup(src: string, html = false): string {
  const tokens = src.match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(script|style|pre|textarea)\b[\s\S]*?<\/\1\s*>|<[^>]+>|[^<]+/gi) ?? [];
  const out: string[] = [];
  let depth = 0;
  const pad = () => "  ".repeat(depth);
  for (const raw of tokens) {
    const tok = raw.trim();
    if (!tok) continue;
    if (/^<\//.test(tok)) {
      depth = Math.max(0, depth - 1);
      // Keep short text nodes on the opening line: <a>text</a>
      const prev = out[out.length - 1];
      const prev2 = out[out.length - 2];
      if (prev !== undefined && prev2 !== undefined && !prev.trimStart().startsWith("<") && prev2.trimStart().startsWith("<") && !prev2.trimStart().startsWith("</") && prev.length < 120) {
        out.pop();
        out[out.length - 1] = prev2 + prev.trim() + tok;
        continue;
      }
      out.push(pad() + tok);
    } else if (/^<(!--|!\[CDATA|\?)/.test(tok) || /^<(script|style|pre|textarea)\b/i.test(tok)) {
      out.push(pad() + tok);
    } else if (tok.startsWith("<")) {
      out.push(pad() + tok);
      const name = tok.match(/^<\s*([!\w:-]+)/)?.[1]?.toLowerCase() ?? "";
      if (!tok.endsWith("/>") && !(html && VOID.has(name)) && !name.startsWith("!")) depth++;
    } else {
      out.push(pad() + tok.replace(/\s+/g, " "));
    }
  }
  return out.join("\n");
}

export function extFor(type: string, kind: Kind) {
  const t = type.toLowerCase().split(";")[0].trim();
  const map: Record<string, string> = {
    "application/json": "json",
    "text/html": "html",
    "application/xml": "xml",
    "text/xml": "xml",
    "text/plain": "txt",
    "text/csv": "csv",
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "image/avif": "avif",
    "application/pdf": "pdf",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/ogg": "ogg",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "application/zip": "zip",
    "application/javascript": "js",
    "text/javascript": "js",
    "text/css": "css",
    "application/yaml": "yaml",
  };
  if (map[t]) return map[t];
  if (kind === "json") return "json";
  if (kind === "xml") return "xml";
  if (kind === "html") return "html";
  if (kind === "text") return "txt";
  const sub = t.split("/")[1];
  return sub && /^[a-z0-9]+$/.test(sub) ? sub : "bin";
}

export function statusTone(s: number): "success" | "info" | "warning" | "error" | "default" {
  if (!s) return "default";
  if (s < 300) return "success";
  if (s < 400) return "info";
  if (s < 500) return "warning";
  return "error";
}
