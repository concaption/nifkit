// AI web search on the user's own Exa key: search with highlights and summaries, cited answers, and "find similar"
// pages. Requests go through vaultFetch (x-api-key, only to api.exa.ai). Exa's error responses carry no CORS header,
// so a bad key reaches the browser as a network error; the tool says so. Node-tested with mocked fetch (t/exa.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

export type ExaType = "auto" | "fast" | "neural" | "keyword";
export const CATEGORIES = ["", "news", "research paper", "company", "github", "pdf", "personal site", "financial report"] as const;
export type Category = (typeof CATEGORIES)[number];
export type SearchOpts = { type?: ExaType; num?: number; category?: Category; include?: string[]; exclude?: string[]; since?: string; until?: string; summary?: boolean; signal?: AbortSignal };
export type Hit = { id: string; url: string; title: string; author?: string; published?: string; favicon?: string; image?: string; highlights: string[]; summary?: string; text?: string };
export type Citation = { url: string; title: string; published?: string; author?: string };
export type Answer = { answer: string; citations: Citation[]; cost?: number };

/** Domain list from free text: "example.com, docs.x.org" -> hostnames only. */
export function domains(s: string): string[] {
  return s
    .split(/[\s,]+/)
    .map((x) => x.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase())
    .filter((x) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(x))
    .slice(0, 20);
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T & { costDollars?: { total?: number } }> {
  try {
    const res = await vaultFetch("exa", `https://api.exa.ai${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    if (!res.ok) throw await httpError(res);
    return (await res.json()) as T & { costDollars?: { total?: number } };
  } catch (e) {
    throw netError(e);
  }
}

type RawHit = { id: string; url: string; title?: string | null; author?: string | null; publishedDate?: string | null; favicon?: string; image?: string; highlights?: string[]; summary?: string; text?: string };
const hit = (r: RawHit): Hit => ({
  id: r.id,
  url: r.url,
  title: (r.title ?? "").trim() || r.url,
  author: r.author || undefined,
  published: r.publishedDate ? r.publishedDate.slice(0, 10) : undefined,
  favicon: r.favicon && /^https:\/\//.test(r.favicon) ? r.favicon : undefined,
  image: r.image && /^https:\/\//.test(r.image) ? r.image : undefined,
  highlights: (r.highlights ?? []).map((h) => h.trim()).filter(Boolean),
  summary: r.summary?.trim() || undefined,
  text: r.text,
});

function common(o: SearchOpts, query?: string): Record<string, unknown> {
  const b: Record<string, unknown> = { numResults: Math.max(1, Math.min(25, o.num ?? 10)) };
  if (o.include?.length) b.includeDomains = o.include;
  if (o.exclude?.length) b.excludeDomains = o.exclude;
  if (o.since) b.startPublishedDate = new Date(o.since + "T00:00:00Z").toISOString();
  if (o.until) b.endPublishedDate = new Date(o.until + "T23:59:59Z").toISOString();
  b.contents = { highlights: { numSentences: 3, highlightsPerUrl: 2 }, ...(o.summary ? { summary: query ? { query } : {} } : {}) };
  return b;
}

export async function search(query: string, o: SearchOpts = {}): Promise<{ hits: Hit[]; cost?: number }> {
  const q = query.trim();
  if (!q) throw new LlmError("other", "empty query");
  const body: Record<string, unknown> = { query: q.slice(0, 2000), type: o.type ?? "auto", ...common(o, q) };
  if (o.category) body.category = o.category;
  const j = await post<{ results?: RawHit[] }>("/search", body, o.signal);
  return { hits: (j.results ?? []).map(hit), cost: j.costDollars?.total };
}

export async function similar(url: string, o: SearchOpts = {}): Promise<{ hits: Hit[]; cost?: number }> {
  const j = await post<{ results?: RawHit[] }>("/findSimilar", { url, excludeSourceDomain: true, ...common(o) }, o.signal);
  return { hits: (j.results ?? []).map(hit), cost: j.costDollars?.total };
}

export async function answer(query: string, signal?: AbortSignal): Promise<Answer> {
  const q = query.trim();
  if (!q) throw new LlmError("other", "empty query");
  const j = await post<{ answer?: string | Record<string, unknown>; citations?: RawHit[] }>("/answer", { query: q.slice(0, 2000), text: false }, signal);
  const a = typeof j.answer === "string" ? j.answer : JSON.stringify(j.answer ?? "", null, 2);
  return { answer: a, citations: (j.citations ?? []).map((c) => ({ url: c.url, title: (c.title ?? "").trim() || c.url, published: c.publishedDate?.slice(0, 10), author: c.author || undefined })), cost: j.costDollars?.total };
}

/** Markdown export of results (title link, date, highlights). */
export function hitsToMarkdown(query: string, hits: Hit[]): string {
  return `# ${query}\n\n` + hits.map((h, i) => `${i + 1}. [${h.title.replace(/[[\]]/g, "")}](${h.url})${h.published ? ` (${h.published})` : ""}\n${h.summary ? `   ${h.summary}\n` : ""}${h.highlights.map((x) => `   > ${x.replace(/\s+/g, " ")}\n`).join("")}`).join("\n");
}

/** Prompt for the AI chat handoff: the question plus sources to ground the answer. */
export function groundedPrompt(query: string, hits: Hit[]): string {
  const src = hits.slice(0, 8).map((h, i) => `[${i + 1}] ${h.title}\n${h.url}${h.published ? ` (${h.published})` : ""}\n${(h.summary || h.highlights.join(" ")).slice(0, 800)}`).join("\n\n");
  return `Answer the question using only these sources. Cite them as [1], [2] and say when they do not cover something.\n\nQuestion: ${query}\n\nSources:\n${src}`;
}
