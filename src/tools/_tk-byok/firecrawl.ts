// Web page to Markdown on the user's own Firecrawl key (v1 API): scrape one page (rendered with JavaScript, main
// content only, markdown + links + metadata) and map a site's URLs. Requests go through vaultFetch (bearer key, only to
// api.firecrawl.dev). Node-tested with mocked fetch (t/firecrawl.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type ScrapeOpts = { mainOnly?: boolean; waitMs?: number; mobile?: boolean; include?: string[]; exclude?: string[]; links?: boolean; html?: boolean; signal?: AbortSignal };
export type Page = { url: string; title: string; description?: string; language?: string; status?: number; markdown: string; html?: string; links: string[] };

/** Normalise a typed address to an https URL (adds the scheme), or null. */
export function toUrl(s: string): string | null {
  let x = s.trim();
  if (!x) return null;
  if (!/^https?:\/\//i.test(x)) x = "https://" + x;
  try {
    const u = new URL(x);
    if (!u.hostname.includes(".") || /^(localhost|127\.|10\.|192\.168\.)/.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Comma/space/newline separated CSS selectors, trimmed and capped. */
export const selectors = (s: string) =>
  s
    .split(/[,\n]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 30);

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  try {
    const res = await vaultFetch("firecrawl", `https://api.firecrawl.dev/v1${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    if (!res.ok) {
      const e = await httpError(res);
      // 402 = out of credits; 408 = page timed out; 403 = site blocked for scraping by Firecrawl.
      if (res.status === 408) throw new LlmError("other", `timeout: ${e.message}`, 408);
      throw e;
    }
    const j = (await res.json()) as T & { success?: boolean; error?: string };
    if (j.success === false) throw new LlmError("other", j.error ?? "failed");
    return j;
  } catch (e) {
    throw netError(e);
  }
}

export async function scrape(url: string, o: ScrapeOpts = {}): Promise<Page> {
  const formats = ["markdown", ...(o.links !== false ? ["links"] : []), ...(o.html ? ["html"] : [])];
  const body: Record<string, unknown> = { url, formats, onlyMainContent: o.mainOnly !== false };
  if (o.waitMs && o.waitMs > 0) body.waitFor = Math.min(30000, Math.round(o.waitMs));
  if (o.mobile) body.mobile = true;
  if (o.include?.length) body.includeTags = o.include;
  if (o.exclude?.length) body.excludeTags = o.exclude;
  const j = await post<{ data?: { markdown?: string; html?: string; links?: string[]; metadata?: { title?: string; description?: string; language?: string; sourceURL?: string; url?: string; statusCode?: number } } }>("/scrape", body, o.signal);
  const d = j.data ?? {};
  const m = d.metadata ?? {};
  return { url: m.sourceURL || m.url || url, title: (m.title ?? "").trim(), description: m.description, language: m.language, status: m.statusCode, markdown: d.markdown ?? "", html: d.html, links: [...new Set(d.links ?? [])] };
}

/** URLs Firecrawl finds on a site (sitemap + links), optionally filtered by a search word. */
export async function mapSite(url: string, opts: { search?: string; limit?: number; subdomains?: boolean; signal?: AbortSignal } = {}): Promise<string[]> {
  const body: Record<string, unknown> = { url, limit: Math.max(1, Math.min(5000, opts.limit ?? 200)), includeSubdomains: !!opts.subdomains };
  if (opts.search?.trim()) body.search = opts.search.trim();
  const j = await post<{ links?: (string | { url: string })[] }>("/map", body, opts.signal);
  return [...new Set((j.links ?? []).map((l) => (typeof l === "string" ? l : l.url)).filter(Boolean))];
}

/** One Markdown file with a front-matter header per page (for "all pages" export). */
export function joinPages(pages: Page[]): string {
  return pages.map((p) => `---\ntitle: ${JSON.stringify(p.title || p.url)}\nurl: ${p.url}\n---\n\n${p.markdown.trim()}\n`).join("\n");
}

/** Markdown with a title line and source link, as a single document. */
export function withHeader(p: Page): string {
  return `# ${p.title || p.url}\n\nSource: <${p.url}>\n\n${p.markdown.trim()}\n`;
}

export const slugOf = (p: Page) => (p.title || new URL(p.url).pathname).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "page";
