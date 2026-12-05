"use client";
// Internet radio through the community Radio Browser directory (api.radio-browser.info, CORS "*", checked
// 2026-12-05). Only the search query (tag + country) is sent; no click counting, no identifying data, no
// station favicons. Playback is a plain <audio> element pointed at the station's own HTTPS stream.

export type Station = { id: string; name: string; url: string; country: string; cc: string; codec: string; bitrate: number; tags: string; homepage: string };
export const TAGS = ["lofi", "ambient", "chillout", "classical", "jazz", "piano", "news"] as const;
export const COUNTRIES = ["US", "GB", "CA", "AU", "DE", "FR", "NL", "ES", "IT", "PT", "BR", "MX", "AR", "PL", "SE", "NO", "DK", "FI", "CH", "AT", "BE", "IE", "JP", "KR", "CN", "TW", "IN", "PK", "BD", "ID", "PH", "TH", "VN", "TR", "SA", "AE", "EG", "MA", "NG", "ZA", "KE", "RU", "UA", "GR", "RO", "CZ", "HU", "IL", "NZ", "SG"];
export const RADIO_KEY = "nifkit:start-radio";
const HOSTS = ["https://all.api.radio-browser.info", "https://de1.api.radio-browser.info"];

export type RadioPrefs = { tag: string; country: string; volume: number; favs: Station[] };
export const DEFAULT_RADIO: RadioPrefs = { tag: "lofi", country: "", volume: 60, favs: [] };

const s = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
export function cleanStation(v: unknown): Station | null {
  const r = v as Record<string, unknown>;
  const url = s(r?.url_resolved, 500) || s(r?.url, 500);
  if (!r || !/^https:\/\//i.test(url)) return null;
  return {
    id: s(r.stationuuid ?? r.id, 60),
    name: s(r.name, 120).trim() || "Radio",
    url,
    country: s(r.country, 60),
    cc: s(r.countrycode ?? r.cc, 2),
    codec: s(r.codec, 12),
    bitrate: Math.max(0, Number(r.bitrate) || 0),
    tags: s(r.tags, 160),
    homepage: /^https:\/\//i.test(s(r.homepage, 300)) ? s(r.homepage, 300) : "",
  };
}
export function cleanRadio(v: unknown): RadioPrefs {
  const r = (v ?? {}) as Partial<RadioPrefs>;
  return {
    tag: typeof r.tag === "string" ? r.tag.slice(0, 30) : DEFAULT_RADIO.tag,
    country: typeof r.country === "string" && /^[A-Z]{0,2}$/.test(r.country) ? r.country : "",
    volume: Number.isFinite(r.volume) ? Math.max(0, Math.min(100, Number(r.volume))) : DEFAULT_RADIO.volume,
    favs: Array.isArray(r.favs) ? (r.favs.map(cleanStation).filter(Boolean) as Station[]).slice(0, 50) : [],
  };
}

/** Search stations by tag and optional country. HTTPS streams only (plain HTTP is blocked on an HTTPS page). */
export async function searchStations(tag: string, country: string, signal?: AbortSignal): Promise<Station[]> {
  const q = new URLSearchParams({ tag, hidebroken: "true", is_https: "true", order: "clickcount", reverse: "true", limit: "60" });
  if (country) q.set("countrycode", country);
  let last: unknown;
  for (const h of HOSTS) {
    try {
      const r = await fetch(`${h}/json/stations/search?${q}`, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok) throw new Error(String(r.status));
      const list = await r.json();
      const seen = new Set<string>();
      return (Array.isArray(list) ? list : [])
        .map(cleanStation)
        .filter((x): x is Station => !!x && !seen.has(x.url) && !!seen.add(x.url))
        .slice(0, 40);
    } catch (e) {
      last = e;
      if (signal?.aborted) break;
    }
  }
  throw last;
}
