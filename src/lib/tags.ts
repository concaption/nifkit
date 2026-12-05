// Tags: cross-category labels (file formats and actions) derived from each tool's slug, so every tool,
// including future ones, is tagged without a hand-kept list. Names live in src/messages/<locale>.json "tags".
import type { Messages } from "./messages";
import { TOOLS, type Category } from "./tools";
import { ATTR_TAGS, attrTagsOf, isAttrTag } from "./tool-meta";

/** Tag id -> slug words that earn it. Order = display order on a tool (formats first, then actions). */
const RULES: [string, string[], Category[]?][] = [
  // Formats
  ["pdf", ["pdf"]],
  ["image", ["image", "images", "photo", "photos", "picture", "screenshot", "png", "jpg", "jpeg", "webp", "gif", "svg", "heic", "bmp", "ico", "favicon", "avif", "tiff"]],
  ["jpg", ["jpg", "jpeg"]],
  ["png", ["png"]],
  ["webp", ["webp"]],
  ["svg", ["svg"]],
  ["gif", ["gif"]],
  ["json", ["json"]],
  ["csv", ["csv"]],
  ["excel", ["excel", "xlsx", "xls", "spreadsheet"]],
  ["xml", ["xml"]],
  ["yaml", ["yaml", "yml"]],
  ["html", ["html"]],
  ["css", ["css"]],
  ["javascript", ["js", "javascript", "typescript", "ts"]],
  ["sql", ["sql"]],
  ["markdown", ["markdown", "md"]],
  ["audio", ["audio", "mp3", "wav", "sound", "voice", "music"]],
  ["video", ["video", "mp4", "webm"]],
  ["zip", ["zip"]],
  ["base64", ["base64"]],
  ["url", ["url", "link", "links", "utm", "slug"]],
  ["qr", ["qr"]],
  ["barcode", ["barcode", "ean", "upc"]],
  ["regex", ["regex"]],
  ["color", ["color", "colors", "colour", "palette", "gradient", "hex", "rgb", "hsl"]],
  ["font", ["font", "fonts", "typography"]],
  // Actions
  ["convert", ["to", "converter", "convert"]],
  ["merge", ["merge", "combine", "join", "joiner", "concat", "stitch", "interleave"]],
  ["split", ["split", "splitter"]],
  ["compress", ["compress", "compressor", "optimizer", "optimize", "shrink"]],
  ["resize", ["resize", "resizer", "scale"]],
  ["crop", ["crop", "trim", "trimmer"]],
  ["rotate", ["rotate", "flip"]],
  ["edit", ["editor", "edit", "studio"]],
  ["generate", ["generator", "maker", "builder", "creator"]],
  ["calculate", ["calculator", "calc"]],
  ["format", ["formatter", "beautifier", "prettify", "beautify"]],
  ["minify", ["minifier", "minify"]],
  ["validate", ["validator", "checker", "linter", "tester", "test"]],
  ["extract", ["extract", "extractor"]],
  ["remove", ["remove", "remover", "cleaner", "delete", "strip", "eraser"]],
  ["encode", ["encode", "encoder", "decode", "decoder", "escape", "unescape"]],
  ["compare", ["diff", "compare", "comparison"]],
  ["count", ["counter", "count"]],
  ["random", ["random", "shuffle", "picker", "dice", "coin", "lottery"]],
  ["view", ["viewer", "inspector", "preview", "reader", "analyzer", "visualizer", "lookup", "detector", "finder", "reference"]],
  ["batch", ["batch", "bulk"]],
  ["record", ["recorder", "record"]],
  // Topics
  ["effects", ["filter", "effect", "grain", "sepia", "vignette", "hue", "gamma", "blur", "sharpen", "noise", "grayscale", "invert", "pixelate", "tint", "duotone", "glitch", "posterize", "edge", "halftone", "emboss"], ["image", "design", "media"]],
  ["mockup", ["mockup", "frame", "window"]],
  ["case", ["case", "lowercase", "uppercase"]],
  ["fancy-text", ["upside", "strikethrough", "small", "bubble", "fancy", "bold", "italic", "cursive", "zalgo", "mirror", "wide", "vaporwave"]],
  ["lines", ["lines", "line", "sort", "whitespace", "duplicate", "replace"]],
  ["web", ["http", "browser", "user", "mime", "query", "headers", "seo", "meta", "robots", "sitemap", "htaccess", "dns", "ip", "cookie", "cors"]],
  ["git", ["git", "commit", "semver"]],
  ["documents", ["invoice", "receipt", "order", "note", "slip", "report", "quotation", "quote", "letter", "certificate", "resume", "contract", "estimate"]],
  ["password", ["password", "passphrase", "pin", "totp", "2fa"]],
  ["security", ["encrypt", "decrypt", "hash", "jwt", "hmac", "md5", "sha", "bcrypt", "unlock", "protect", "redact"]],
  ["time", ["time", "timer", "date", "clock", "stopwatch", "countdown", "timestamp", "timezone", "age", "calendar", "cron", "days", "week", "duration"]],
  ["money", ["loan", "mortgage", "interest", "tax", "vat", "profit", "margin", "invoice", "salary", "currency", "discount", "tip", "price", "budget", "roi", "bill", "payroll", "savings", "amount", "expense", "compound", "investment", "retirement", "inflation"]],
  ["health", ["bmi", "calorie", "calories", "bmr", "pregnancy", "ovulation", "water", "sleep", "heart", "pace", "body"]],
  ["math", ["math", "percentage", "fraction", "equation", "prime", "factorial", "matrix", "scientific", "average", "statistics", "gcd", "lcm", "roman", "binary", "number", "numbers", "quadratic", "deviation", "ratio", "golden", "unit", "units"]],
  ["social", ["instagram", "youtube", "linkedin", "twitter", "x", "tiktok", "facebook", "pinterest", "social", "hashtag", "post", "thread", "reddit", "whatsapp"]],
];

/** Tag ids that need at least this many tools to exist (avoids one-tool tag pages). */
const MIN_TOOLS = 3;
const MAX_PER_TOOL = 5;

const raw = new Map<string, string[]>();
const attrs = new Map<string, string[]>();
for (const t of TOOLS) {
  const words = new Set(t.slug.split("-"));
  raw.set(t.slug, RULES.filter(([, ws, only]) => (!only || only.includes(t.category)) && ws.some((w) => words.has(w))).map(([id]) => id));
  attrs.set(t.slug, attrTagsOf(t.slug));
}
const count = new Map<string, number>();
for (const ids of [...raw.values(), ...attrs.values()]) for (const id of ids) count.set(id, (count.get(id) ?? 0) + 1);

/** Every tag with enough tools, in display order. */
// Attribute tags (free/paid, local/cloud) exist as soon as one tool has them.
export const TAGS: string[] = [...ATTR_TAGS.filter((id) => count.has(id)), ...RULES.map(([id]) => id).filter((id) => (count.get(id) ?? 0) >= MIN_TOOLS)];
const LIVE = new Set(TAGS);

const BY_TOOL = new Map<string, string[]>();
for (const [slug, ids] of raw) BY_TOOL.set(slug, ids.filter((id) => LIVE.has(id)).slice(0, MAX_PER_TOOL));

/** Topic tags (formats, actions, topics). */
export const tagsOf = (slug: string) => BY_TOOL.get(slug) ?? [];
/** Attribute tags (pricing, runtime) followed by topic tags. */
export const allTagsOf = (slug: string) => [...(attrs.get(slug) ?? []), ...tagsOf(slug)];
export const toolsTagged = (tag: string) => TOOLS.filter((t) => allTagsOf(t.slug).includes(tag));
export const tagCount = (tag: string) => (LIVE.has(tag) ? count.get(tag)! : 0);
/** Most-used tags first, for "popular tags" rows. */
export const POPULAR_TAGS = TAGS.filter((t) => !isAttrTag(t)).sort((a, b) => tagCount(b) - tagCount(a));

/** Localised tag name. */
export const tagName = (m: Pick<Messages, "tags">, id: string) => (m.tags as Record<string, string>)[id] ?? id;
