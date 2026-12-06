// Link shortening on the user's own Bitly token (API v4). Requests go through vaultFetch (bearer token, only to
// api-ssl.bitly.com). Dub was evaluated and skipped: its API sends no CORS headers, so browsers cannot call it.
// Node-tested with mocked fetch (t/shorten.test.mjs).
import { vaultFetch } from "@/lib/key-vault";
import { LlmError } from "./llm";
import { httpError, netError } from "./http";

const API = "https://api-ssl.bitly.com/v4";
export type Bitlink = { link: string; id: string; longUrl: string; title?: string; created?: string; clicks?: number };

/** Normalise one pasted line to an http(s) URL, or null. Adds https:// when the scheme is missing. */
export function normaliseUrl(line: string): string | null {
  let s = line.trim().replace(/^<|>$/g, "");
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") && u.hostname !== "localhost") return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Unique valid URLs from a pasted block (one per line, or separated by spaces/commas), with the invalid lines. */
export function parseUrls(text: string): { urls: string[]; bad: string[] } {
  const urls: string[] = [];
  const bad: string[] = [];
  for (const tok of text.split(/[\s,]+/)) {
    if (!tok.trim()) continue;
    const u = normaliseUrl(tok);
    if (!u) bad.push(tok);
    else if (!urls.includes(u)) urls.push(u);
  }
  return { urls, bad };
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  try {
    const res = await vaultFetch("bitly", API + path, { ...init, headers: { "content-type": "application/json", ...(init.headers as Record<string, string>) } });
    if (!res.ok) {
      const e = await httpError(res);
      // Bitly answers 429 MONTHLY_ENCODE_LIMIT_REACHED on the free plan's monthly cap, 403 FORBIDDEN for paid-only features.
      if (/LIMIT/i.test(e.message)) throw new LlmError("quota", e.message, e.status);
      if (res.status === 403 && /FORBIDDEN|UPGRADE/i.test(e.message)) throw new LlmError("other", e.message, e.status);
      throw e;
    }
    return (await res.json()) as T;
  } catch (e) {
    throw netError(e);
  }
}

type BL = { link: string; id: string; long_url: string; title?: string | null; created_at?: string };
const map = (b: BL): Bitlink => ({ link: b.link, id: b.id, longUrl: b.long_url, title: b.title ?? undefined, created: b.created_at });

/** Shorten one URL. `domain` defaults to bit.ly; `title` is stored on the link (visible in Bitly). */
export async function shorten(longUrl: string, opts: { domain?: string; title?: string; groupGuid?: string; signal?: AbortSignal } = {}): Promise<Bitlink> {
  const body: Record<string, unknown> = { long_url: longUrl, domain: opts.domain?.trim() || "bit.ly" };
  if (opts.groupGuid) body.group_guid = opts.groupGuid;
  if (opts.title?.trim()) body.title = opts.title.trim().slice(0, 200);
  return map(await api<BL>("/bitlinks", { method: "POST", body: JSON.stringify(body), signal: opts.signal }));
}

/** Set a custom back-half (bit.ly/your-word). Paid Bitly plans only; free plans get a clear error. */
export async function customBackHalf(bitlinkId: string, keyword: string, domain = "bit.ly"): Promise<string> {
  const kw = keyword.trim().replace(/^\/+/, "");
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(kw)) throw new LlmError("other", "invalid back-half");
  const r = await api<{ custom_bitlink: string }>("/custom_bitlinks", { method: "POST", body: JSON.stringify({ custom_bitlink: `${domain}/${kw}`, bitlink_id: bitlinkId }) });
  return "https://" + r.custom_bitlink;
}

/** The token owner's default group and name, used for history. */
export async function whoami(signal?: AbortSignal): Promise<{ name: string; group: string }> {
  const u = await api<{ name?: string; login?: string; default_group_guid: string }>("/user", { signal });
  return { name: u.name || u.login || "", group: u.default_group_guid };
}

/** Most recent links in the group (history lives in the user's Bitly account, not here). */
export async function recentLinks(group: string, size = 25, signal?: AbortSignal): Promise<Bitlink[]> {
  const r = await api<{ links?: BL[] }>(`/groups/${encodeURIComponent(group)}/bitlinks?size=${Math.max(1, Math.min(100, size))}`, { signal });
  return (r.links ?? []).map(map);
}

/** Total clicks for a link over its lifetime, or null when the plan does not allow it. */
export async function clicks(bitlinkId: string, signal?: AbortSignal): Promise<number | null> {
  try {
    const r = await api<{ total_clicks?: number }>(`/bitlinks/${bitlinkId.split("/").map(encodeURIComponent).join("/")}/clicks/summary?unit=day&units=-1`, { signal });
    return typeof r.total_clicks === "number" ? r.total_clicks : null;
  } catch (e) {
    if (e instanceof LlmError && (e.kind === "badKey" || e.kind === "other" || e.kind === "quota")) return null;
    throw e;
  }
}

/** CSV of results (long URL, short URL, title). */
export function toCsv(rows: { longUrl: string; link?: string; error?: string; title?: string }[]): string {
  const q = (s = "") => (/[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${(/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""')}"` : s);
  return ["long_url,short_url,title,error", ...rows.map((r) => [r.longUrl, r.link, r.title, r.error].map(q).join(","))].join("\n") + "\n";
}
