// Domain availability for domain-availability-checker: IANA RDAP bootstrap, direct registry RDAP lookups,
// DNS-over-HTTPS fallback for TLDs without RDAP, input parsing and name suggestions.
// Research: memory/discovery/tool-research/domain-availability-checker.md.

export const BOOTSTRAP = "https://data.iana.org/rdap/dns.json";
export const DOH = "https://cloudflare-dns.com/dns-query";
export const POPULAR_TLDS = ["com", "net", "org", "io", "ai", "co", "dev", "app", "xyz", "me", "tech", "online", "store", "site", "info", "biz"];

export type Bootstrap = Map<string, string>; // tld -> RDAP base URL (with trailing slash)

export function parseBootstrap(j: { services: [string[], string[]][] }): Bootstrap {
  const m: Bootstrap = new Map();
  for (const [tlds, urls] of j.services ?? []) {
    const url = urls.find((u) => u.startsWith("https://")) ?? urls[0];
    if (!url) continue;
    for (const t of tlds) m.set(t.toLowerCase(), url.endsWith("/") ? url : `${url}/`);
  }
  return m;
}

/** ASCII (punycode) form of a host, or null if invalid. */
export function toAscii(host: string): string | null {
  try {
    const h = new URL(`http://${host}`).hostname;
    return h && !h.endsWith(".") ? h : null;
  } catch {
    return null;
  }
}

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;
export const validLabel = (s: string) => LABEL.test(s) && !/^..--/.test(s.replace(/^xn--/, "ab"));

export type Entry = { domain: string; label: string; tld: string };

/**
 * Turn free text into domains. Words with a dot are taken as exact domains (www. and paths dropped);
 * bare words are combined with every selected TLD. Duplicates removed, capped at `max`.
 */
export function entries(text: string, tlds: string[], max = 100): { list: Entry[]; invalid: string[]; capped: boolean } {
  const out: Entry[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  const add = (domain: string) => {
    if (seen.has(domain)) return;
    seen.add(domain);
    const i = domain.indexOf(".");
    out.push({ domain, label: domain.slice(0, i), tld: domain.slice(i + 1) });
  };
  for (const raw of text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean)) {
    let s = raw.toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/^www\./, "").replace(/\.$/, "");
    if (s.includes(".")) {
      const a = toAscii(s);
      if (!a || !a.split(".").every(validLabel) || a.split(".").length < 2) invalid.push(raw);
      else add(a);
    } else {
      s = s.replace(/[^\p{L}\p{N}-]/gu, "");
      const a = toAscii(`${s}.com`)?.replace(/\.com$/, "");
      if (!a || !validLabel(a)) invalid.push(raw);
      else for (const t of tlds) add(`${a}.${t}`);
    }
  }
  return { list: out.slice(0, max), invalid, capped: out.length > max };
}

/** Name ideas around a label: common prefixes and suffixes, hyphen-free and shortened forms. */
export function suggestions(label: string, max = 24): string[] {
  const l = label.replace(/-/g, "");
  const pre = ["get", "try", "use", "my", "the", "go", "join", "hey"];
  const suf = ["app", "hq", "labs", "hub", "ly", "ify", "now", "io", "studio", "co", "online", "team"];
  const out = new Set<string>();
  if (l !== label) out.add(l);
  for (const p of pre) out.add(p + l);
  for (const s of suf) out.add(l + s);
  if (l.length > 6) out.add(l.replace(/[aeiou]/g, "").slice(0, 8));
  return [...out].filter((x) => x !== label && validLabel(x)).slice(0, max);
}

export type State = "available" | "taken" | "nodns" | "hasdns" | "unsupported" | "limited" | "error";
export type Result = { domain: string; state: State; via: "rdap" | "dns" | "none"; registrar?: string; created?: string; expires?: string; status?: string[]; server?: string };

type RdapJson = {
  events?: { eventAction: string; eventDate: string }[];
  status?: string[];
  entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]] }[];
};

/** Look up one domain: RDAP at the registry when the TLD has it, otherwise a DNS NS query. */
export async function check(domain: string, boot: Bootstrap, signal?: AbortSignal): Promise<Result> {
  const tld = domain.slice(domain.lastIndexOf(".") + 1);
  const multi = domain.split(".").length > 2 ? domain.slice(domain.indexOf(".") + 1) : null; // co.uk etc.
  const base = (multi && boot.get(multi)) || boot.get(tld);
  if (base) {
    try {
      const r = await fetch(`${base}domain/${domain}`, { headers: { accept: "application/rdap+json, application/json" }, signal, credentials: "omit", referrerPolicy: "no-referrer" });
      const server = new URL(base).hostname;
      if (r.status === 404) return { domain, state: "available", via: "rdap", server };
      if (r.status === 429) return { domain, state: "limited", via: "rdap", server };
      if (r.ok) {
        const j = (await r.json()) as RdapJson;
        const ev = (a: string) => j.events?.find((e) => e.eventAction === a)?.eventDate;
        const reg = j.entities?.find((e) => e.roles?.includes("registrar"));
        const fn = reg?.vcardArray?.[1]?.find((x) => x[0] === "fn")?.[3];
        return { domain, state: "taken", via: "rdap", server, registrar: typeof fn === "string" ? fn : undefined, created: ev("registration"), expires: ev("expiration"), status: j.status };
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
    }
    // fall through to DNS when the registry fails or blocks the browser
  }
  try {
    const r = await fetch(`${DOH}?name=${encodeURIComponent(domain)}&type=NS`, { headers: { accept: "application/dns-json" }, signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) return { domain, state: base ? "error" : "unsupported", via: "none" };
    const j = (await r.json()) as { Status: number; Answer?: unknown[] };
    if (j.Status === 0 && j.Answer?.length) return { domain, state: base ? "taken" : "hasdns", via: "dns" };
    if (j.Status === 3) return { domain, state: "nodns", via: "dns" };
    return { domain, state: "nodns", via: "dns" };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    return { domain, state: "error", via: "none" };
  }
}
