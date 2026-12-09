// "Paste or drop anything" on the home page: work out what the input is, list the tools that can
// take it, and carry it to the tool page the user picks. Nothing leaves the browser: the input waits
// in memory (client-side navigation keeps it) and the tool page fills its own file or text input.
import MAP from "./handoff-map.json";
import { toolBySlug } from "./tools";

type Entry = { accept?: string; multi?: boolean; text?: boolean };
const IN = MAP as Record<string, Entry>;

/** Same matching rules as the browser's file picker `accept` attribute. */
export function accepts(accept: string | undefined, file: { name: string; type: string }) {
  if (accept === undefined) return false;
  if (accept === "") return true;
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return accept.split(",").some((raw) => {
    const a = raw.trim().toLowerCase();
    if (!a) return false;
    if (a.startsWith(".")) return name.endsWith(a);
    if (a.endsWith("/*")) return type.startsWith(a.slice(0, -1));
    return type === a;
  });
}

const EXT_FAMILY: Record<string, string> = Object.fromEntries([
  ...[".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".bmp", ".svg", ".heic", ".heif", ".tif", ".tiff", ".ico"].map((e) => [e, "image"]),
  ...[".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".ogv", ".3gp", ".ts", ".mts", ".flv", ".wmv"].map((e) => [e, "video"]),
  ...[".mp3", ".wav", ".m4a", ".aac", ".ogg", ".oga", ".opus", ".flac", ".weba", ".aif", ".aiff", ".caf", ".amr", ".wma"].map((e) => [e, "audio"]),
  [".pdf", "application/pdf"],
]);

/** Tools that take every one of these files, the ones made for this type first, "any file" tools last. */
export function toolsForFiles(files: { name: string; type: string }[]) {
  const specific: string[] = [];
  const generic: string[] = [];
  for (const [slug, e] of Object.entries(IN)) {
    if (e.accept === undefined || !toolBySlug(slug)) continue;
    if (!files.every((f) => accepts(e.accept, f))) continue;
    (e.accept === "" ? generic : specific).push(slug);
  }
  // Several files: tools that take several at once come first (merge, batch convert).
  // One file: tools that need two or more (merge, join, compare) go last.
  const needsMany = (s: string) => /(^|-)(merge|join|combine|compare|diff|joiner|collage|grid)(-|$)/.test(s);
  // Tools made for this kind of file come before tools that also take it (PDF Studio takes images too).
  const family = (t: string) => (t.startsWith(".") ? EXT_FAMILY[t] ?? t : t.split("/")[0] === "application" || t.split("/")[0] === "text" ? t : t.split("/")[0]);
  const fams = new Set(files.map((f) => family(f.type || `.${f.name.split(".").pop()}`)));
  const focus = (slug: string) => {
    const types = IN[slug].accept!.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
    return types.filter((t) => fams.has(family(t)) || files.some((f) => accepts(t, f))).length / types.length >= 0.75 ? 1 : 0;
  };
  const HOME: Record<string, string> = { image: "image", video: "media", audio: "media", "application/pdf": "pdf" };
  const home = (slug: string) => Number([...fams].some((f) => HOME[f] && toolBySlug(slug)?.category === HOME[f]));
  const score = (slug: string) => focus(slug) * 4 + home(slug) + (files.length > 1 ? Number(!!IN[slug].multi) * 2 : Number(!needsMany(slug)) * 2);
  specific.sort((a, b) => score(b) - score(a));
  return { specific, generic };
}

// ---- pasted text ----------------------------------------------------------------------------------------
export type TextKind =
  | "url" | "json" | "csv" | "jwt" | "html" | "markdown" | "xml" | "yaml" | "sql" | "css" | "curl" | "color"
  | "timestamp" | "cron" | "ip" | "base64" | "number" | "code" | "text"
  // Extra hints inside plain text (never the label).
  | "emails" | "links" | "lines";

const TOOLS_FOR: Record<TextKind, string[]> = {
  url: ["qr-code-generator", "url-parser", "link-preview-checker", "url-cleaner", "utm-cleaner", "url-encoder", "url-decoder", "github-url-parser"],
  json: ["json-formatter", "json-viewer", "json-validator", "json-to-csv", "json-to-typescript", "json-minifier", "json-studio", "json-schema", "json-path", "json-to-sql", "json-sort-keys", "json-flatten", "json-escape", "code-to-image"],
  csv: ["csv-to-json", "csv-studio", "csv-analyzer", "csv-chart", "csv-cleaner", "csv-formatter", "csv-to-sql", "csv-validator", "csv-duplicates", "csv-sort-filter", "csv-to-tsv", "tsv-to-csv", "markdown-table-generator"],
  jwt: ["jwt-inspect", "jwt-decoder"],
  html: ["html-formatter", "html-to-markdown", "strip-html-tags", "html-minifier", "html-to-pdf", "html-playground", "html-decode", "html-entities", "code-to-image"],
  markdown: ["markdown-preview", "markdown-to-html", "markdown-to-pdf", "markdown-editor", "markdown-toc", "markdown-formatter", "markdown-link-extractor", "word-counter"],
  xml: ["xml-formatter", "xml-validator", "code-to-image"],
  yaml: ["yaml-formatter", "yaml-to-json", "code-to-image"],
  sql: ["sql-formatter", "sql-minifier", "code-to-image"],
  css: ["css-formatter", "css-minifier", "css-playground", "code-to-image"],
  curl: ["curl-converter", "http-client"],
  color: ["color-converter", "contrast-checker", "palette-generator", "color-blindness-simulator"],
  timestamp: ["timestamp-converter", "unix-timestamp", "iso-8601-formatter", "relative-time"],
  cron: ["cron-helper"],
  ip: ["ip-converter", "cidr-splitter", "ip-range-to-cidr"],
  base64: ["base64-decode", "base64"],
  number: ["number-to-words", "amount-in-words", "roman-numerals", "number-base-converter", "unit-converter"],
  code: ["code-to-image", "javascript-playground", "code-diff-image", "secret-scrubber", "word-counter"],
  emails: ["extract-emails"],
  links: ["extract-urls"],
  lines: ["remove-duplicate-lines", "sort-lines"],
  text: ["word-counter", "case-converter", "text-cleaner", "find-replace", "text-diff", "qr-code-generator", "character-counter", "reading-time", "encrypt-text", "text-to-pdf", "fancy-text-generator", "slug-generator", "text-redactor", "morse-code", "hash-generator"],
};

/** What the pasted text most likely is. The first kind decides the label; tools of all kinds are listed. */
export function detectText(raw: string): TextKind[] {
  const s = raw.trim();
  const kinds: TextKind[] = [];
  const oneLine = !s.includes("\n");
  if (oneLine && /^https?:\/\/[^\s]+$/i.test(s)) kinds.push("url");
  if (oneLine && /^eyJ[\w-]*\.eyJ[\w-]*\.[\w-]*$/.test(s)) kinds.push("jwt");
  if (/^curl\s/i.test(s)) kinds.push("curl");
  if (/^[[{]/.test(s)) {
    try {
      JSON.parse(s);
      kinds.push("json");
    } catch {}
  }
  if (oneLine && /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|(rgb|hsl|oklch|lab)a?\([^)]*\))$/i.test(s)) kinds.push("color");
  if (oneLine && (/^\d{10}(\d{3})?$/.test(s) || /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/.test(s))) kinds.push("timestamp");
  if (oneLine && /^(@(yearly|monthly|weekly|daily|hourly)|([\d*/,-]+|\?|[A-Z]{3})(\s+([\d*/,-]+|\?|[A-Z]{3}|L|W)){4,5})$/i.test(s)) kinds.push("cron");
  if (oneLine && /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(s)) kinds.push("ip");
  if (/^<\?xml|^<(rss|feed|svg)\b/i.test(s)) kinds.push("xml");
  else if (/^<(!doctype html|html|head|body|div|p|span|a|table|ul|section|h[1-6])\b/i.test(s) || (/<\/[a-z][a-z0-9]*>/i.test(s) && /^</.test(s))) kinds.push("html");
  if (/^\s*(select|insert|update|delete|create|alter|with)\s/i.test(s) && /\b(from|into|table|set|values|as)\b/i.test(s)) kinds.push("sql");
  if (!kinds.includes("json") && /^[^{}\n]*\{[^}]*:[^}]*;?[^}]*\}/m.test(s) && /^[.#@a-z*:[][^{]*\{/im.test(s) && !/[=;]\s*function|=>/.test(s)) kinds.push("css");
  const lines = s.split(/\r?\n/).filter(Boolean);
  if (lines.length >= 2) {
    for (const d of [",", "\t", ";"]) {
      const n = lines[0].split(d).length;
      if (n >= 2 && lines.slice(0, 6).every((l) => l.split(d).length === n)) {
        kinds.push("csv");
        break;
      }
    }
  }
  if (lines.length >= 2 && !kinds.includes("json") && /^[\w"'-]+:\s/m.test(s) && lines.filter((l) => /^\s*([\w"'-]+:|- )/.test(l)).length >= lines.length * 0.6) kinds.push("yaml");
  if (/^#{1,6}\s|\n#{1,6}\s|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)|^\s*[-*]\s\[[ x]\]|^```/m.test(s)) kinds.push("markdown");
  if (oneLine && s.length >= 16 && s.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s) && !/^\d+$/.test(s)) kinds.push("base64");
  if (oneLine && /^-?\d[\d,]*(\.\d+)?$/.test(s) && !kinds.includes("timestamp")) kinds.push("number");
  if (!kinds.length && /(\bfunction\b|=>|\bconst\b|\blet\b|\bimport\b|\bdef\b|\bclass\b|\breturn\b)[^\n]*[;{:(]/.test(s)) kinds.push("code");
  kinds.push("text");
  if (/[\w.+-]+@[\w-]+\.[\w.-]+/.test(s) && !kinds.includes("url")) kinds.splice(kinds.length - 1, 0, "emails");
  if (!oneLine && /https?:\/\/\S+/.test(s)) kinds.splice(kinds.length - 1, 0, "links");
  if (lines.length >= 3 && !kinds.some((k) => ["json", "csv", "yaml", "html", "xml", "code", "markdown", "sql", "css"].includes(k))) kinds.splice(kinds.length - 1, 0, "lines");
  return kinds;
}

export function toolsForText(kinds: TextKind[]) {
  const out: string[] = [];
  for (const k of kinds) for (const slug of TOOLS_FOR[k]) if (!out.includes(slug) && toolBySlug(slug)) out.push(slug);
  return out;
}

/** A data: URL or SVG markup is really a file: hand it over as one so image tools can take it. */
export function textAsFile(raw: string): File | null {
  const s = raw.trim();
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(s);
  if (m) {
    try {
      const bin = atob(m[2].replace(/\s/g, ""));
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      const ext = (m[1].split("/")[1] || "bin").replace("svg+xml", "svg").replace("jpeg", "jpg");
      return new File([bytes], `pasted.${ext}`, { type: m[1] });
    } catch {
      return null;
    }
  }
  if (/^(<\?xml[^>]*>\s*)?<svg\b[\s\S]*<\/svg>$/i.test(s)) return new File([s], "pasted.svg", { type: "image/svg+xml" });
  return null;
}

// ---- carrying the input to the tool page ------------------------------------------------------------------
type Pending = { slug: string; files?: File[]; text?: string; at: number };
let pending: Pending | null = null;
const TEXT_KEY = "nifkit:handoff";

export function setHandoff(p: Omit<Pending, "at">) {
  pending = { ...p, at: Date.now() };
  // Text also survives a full page load (e.g. if client-side navigation falls back to a reload).
  try {
    if (p.text != null) sessionStorage.setItem(TEXT_KEY, JSON.stringify({ slug: p.slug, text: p.text, at: pending.at }));
    else sessionStorage.removeItem(TEXT_KEY);
  } catch {}
}

/** The input waiting for this tool, taken once. Ignored after two minutes. */
export function takeHandoff(slug: string): Pending | null {
  let p = pending;
  if (!p) {
    try {
      const raw = sessionStorage.getItem(TEXT_KEY);
      if (raw) p = JSON.parse(raw) as Pending;
    } catch {}
  }
  pending = null;
  try {
    sessionStorage.removeItem(TEXT_KEY);
  } catch {}
  if (!p || p.slug !== slug || Date.now() - p.at > 120_000) return null;
  return p;
}

export const toolInput = (slug: string): Entry | undefined => IN[slug];

// ---- input handed over by the Nifkit browser extension ------------------------------------------------------
// The extension opens /<locale>/<slug>/#nk=<token>&nkx=<extension id> and keeps the input (a page address,
// selected text, or the PDF / image the user was looking at) under that one-time token. We ask for it with
// chrome.runtime.sendMessage, which only works because the extension lists nifkit.com in externally_connectable.
// Files come in base64 parts so a large PDF fits the 64 MB message limit. Nothing touches a server.
type ExtReply = { ok: boolean; text?: string; name?: string; type?: string; size?: number; parts?: number; part?: number; data?: string };
type ChromeRuntime = { sendMessage: (id: string, msg: unknown, cb: (r: ExtReply | undefined) => void) => void; lastError?: unknown };

/** Reads and clears #nk=... from the address. */
export function extensionHandoffRequest(): { token: string; ext: string } | null {
  if (typeof location === "undefined" || !location.hash.startsWith("#nk=")) return null;
  const h = new URLSearchParams(location.hash.slice(1));
  const token = h.get("nk") || "";
  const ext = h.get("nkx") || "";
  history.replaceState(history.state, "", location.pathname + location.search);
  return /^[0-9a-f]{32}$/.test(token) && /^[a-p]{32}$/.test(ext) ? { token, ext } : null;
}

export async function takeExtensionHandoff(slug: string, req: { token: string; ext: string }): Promise<Pending | null> {
  const rt = (globalThis as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;
  if (!rt?.sendMessage) return null;
  const ask = (part: number) =>
    new Promise<ExtReply | undefined>((resolve) => {
      try {
        rt.sendMessage(req.ext, { type: "nifkit:take", token: req.token, part }, (r) => {
          void rt.lastError;
          resolve(r);
        });
      } catch {
        resolve(undefined);
      }
    });
  const first = await ask(0);
  if (!first?.ok) return null;
  if (first.text != null) return { slug, text: first.text, at: Date.now() };
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < (first.parts || 1); i++) {
    const r = i === 0 ? first : await ask(i);
    if (!r?.ok || r.data == null) return null;
    const bin = atob(r.data);
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    chunks.push(bytes);
  }
  const file = new File(chunks as BlobPart[], first.name || "file", { type: first.type || "" });
  return { slug, files: [file], at: Date.now() };
}
