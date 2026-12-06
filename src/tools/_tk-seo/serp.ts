// Pixel measuring for search result previews. Google sets titles and snippets in Arial, so widths are measured on a
// canvas in Arial. Liberation Sans and Arimo are metric-compatible with Arial, so Linux and ChromeOS measure the same;
// on devices with none of them (some Android phones) the widths are close but not exact.

export const SERP_FONT = "Arial, 'Liberation Sans', Arimo, Helvetica, sans-serif";

/** Limits used for the previews. Google changes them from time to time, so treat them as a guide. */
export const SERP_LIMITS = {
  desktop: { titlePx: 20, titleWidth: 600, titleLines: 1, descPx: 14, descWidth: 920 },
  mobile: { titlePx: 20, titleWidth: 340, titleLines: 2, descPx: 14, descWidth: 680 },
} as const;
export type Device = keyof typeof SERP_LIMITS;

let ctx: CanvasRenderingContext2D | null = null;
function context(): CanvasRenderingContext2D | null {
  if (ctx) return ctx;
  if (typeof document === "undefined") return null;
  ctx = document.createElement("canvas").getContext("2d");
  return ctx;
}

/** Width in CSS pixels of `text` set in Arial at `px` (0 on the server). */
export function textWidth(text: string, px: number, weight = 400): number {
  const c = context();
  if (!c) return 0;
  c.font = `${weight} ${px}px ${SERP_FONT}`;
  return c.measureText(text).width;
}

const ELLIPSIS = " ...";

/** Cut `text` so that it plus " ..." fits in `max` px, at a word boundary when one is near (like Google does). */
export function truncatePx(text: string, px: number, max: number, weight = 400): { text: string; truncated: boolean; width: number } {
  const clean = text.replace(/\s+/g, " ").trim();
  const full = textWidth(clean, px, weight);
  if (full <= max) return { text: clean, truncated: false, width: full };
  const chars = Array.from(clean);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(chars.slice(0, mid).join("").trimEnd() + ELLIPSIS, px, weight) <= max) lo = mid;
    else hi = mid - 1;
  }
  let cut = chars.slice(0, lo).join("");
  const space = cut.lastIndexOf(" ");
  // Back off to the last whole word unless that throws away more than a third of the line.
  if (space > cut.length * 0.66) cut = cut.slice(0, space);
  cut = cut.replace(/[\s,;:|\-]+$/u, "");
  return { text: cut + ELLIPSIS, truncated: true, width: full };
}

/** Lay `text` out in lines of `lineWidth` px (wrapping at spaces), at most `maxLines`, the last one cut with " ...". */
export function wrapPx(text: string, px: number, lineWidth: number, maxLines: number, weight = 400): { lines: string[]; truncated: boolean; width: number } {
  const clean = text.replace(/\s+/g, " ").trim();
  const width = textWidth(clean, px, weight);
  const words = clean ? clean.split(" ") : [];
  const lines: string[] = [];
  let cur = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = cur ? cur + " " + words[i] : words[i];
    if (textWidth(next, px, weight) <= lineWidth || !cur) {
      cur = next;
      continue;
    }
    lines.push(cur);
    cur = words[i];
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines) {
    if (cur) lines.push(cur);
    i = words.length;
  }
  const truncated = i < words.length || lines.some((l) => textWidth(l, px, weight) > lineWidth);
  if (truncated && lines.length) {
    const rest = [lines[lines.length - 1], ...words.slice(i)].join(" ");
    lines[lines.length - 1] = truncatePx(rest, px, lineWidth, weight).text;
  }
  return { lines, truncated, width };
}

/** "https://www.example.com/blog/post" -> ["example.com", "https://www.example.com > blog > post"]. */
export function urlParts(u: string): { host: string; crumbs: string } {
  try {
    const x = new URL(/^[a-z]+:\/\//i.test(u) ? u : `https://${u}`);
    const segs = x.pathname
      .split("/")
      .filter(Boolean)
      .map((s) => {
        try {
          return decodeURIComponent(s);
        } catch {
          return s;
        }
      });
    return { host: x.hostname.replace(/^www\./, ""), crumbs: [x.origin, ...segs].join(" › ") };
  } catch {
    return { host: u || "example.com", crumbs: u };
  }
}

/** Split text into plain and bold parts, bolding whole-word matches of any keyword (case-insensitive). */
export function boldParts(text: string, keywords: string[]): { s: string; b: boolean }[] {
  const kws = keywords.map((k) => k.trim()).filter((k) => k.length > 1);
  if (!kws.length) return [{ s: text, b: false }];
  const esc = kws.sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${esc.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  const out: { s: string; b: boolean }[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) out.push({ s: text.slice(last, m.index), b: false });
    out.push({ s: m[0], b: true });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ s: text.slice(last), b: false });
  return out;
}

/** Read title, description, canonical and site name from a page's HTML. */
export function headFromHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const meta = (sel: string) => doc.querySelector<HTMLMetaElement>(sel)?.getAttribute("content")?.trim() ?? "";
  return {
    title: doc.querySelector("title")?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    description: meta('meta[name="description" i]'),
    url: doc.querySelector('link[rel="canonical" i]')?.getAttribute("href")?.trim() || meta('meta[property="og:url"]'),
    siteName: meta('meta[property="og:site_name"]'),
  };
}
