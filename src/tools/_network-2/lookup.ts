// Browser-side lookups for the network-2 pack. Every request is made from the visitor's browser, only on a button
// press, with no cookies and no referrer. Services:
//   api.ipify.org / api64.ipify.org   your public IPv4 / IPv6 (they see your IP, as any website does)
//   ipwho.is or ipinfo.io             location and network of an IP address
//   cloudflare-dns.com (dns.google)   DNS over HTTPS: A/AAAA/NS/CNAME/PTR and Team Cymru IP-to-ASN TXT records
import { resolve, txtValue } from "../_network/doh";
import { expand6, fmt4, parseIp, type Parsed } from "../_network/ip";

const opts: RequestInit = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { ...opts, signal });
  if (!res.ok) throw new Error(res.status === 429 ? "rate" : `HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Your public IPv4 and (if your network has it) IPv6 address. */
export async function myIps(signal?: AbortSignal) {
  const get = (u: string) =>
    getJson<{ ip: string }>(u, signal)
      .then((j) => j.ip)
      .catch((e) => {
        if ((e as Error).name === "AbortError") throw e;
        return null;
      });
  const [v4, any] = await Promise.all([get("https://api.ipify.org?format=json"), get("https://api64.ipify.org?format=json")]);
  const v6 = any && any.includes(":") ? any : null;
  return { v4, v6 };
}

export type Geo = {
  ip: string;
  country?: string;
  countryCode?: string;
  region?: string;
  city?: string;
  postal?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
  asn?: number;
  org?: string;
  isp?: string;
  domain?: string;
  hostname?: string;
  source: "ipwho.is" | "ipinfo.io";
};

type IpWho = {
  success: boolean;
  message?: string;
  ip: string;
  country?: string;
  country_code?: string;
  region?: string;
  city?: string;
  postal?: string;
  latitude?: number;
  longitude?: number;
  connection?: { asn?: number; org?: string; isp?: string; domain?: string };
  timezone?: { id?: string };
};
type IpInfo = { ip: string; hostname?: string; city?: string; region?: string; country?: string; loc?: string; org?: string; postal?: string; timezone?: string; bogon?: boolean };

export async function geo(ip: string, provider: "ipwho.is" | "ipinfo.io", signal?: AbortSignal): Promise<Geo> {
  if (provider === "ipwho.is") {
    const j = await getJson<IpWho>(`https://ipwho.is/${encodeURIComponent(ip)}`, signal);
    if (!j.success) throw new Error(j.message || "failed");
    return {
      ip: j.ip,
      country: j.country,
      countryCode: j.country_code,
      region: j.region,
      city: j.city,
      postal: j.postal,
      lat: j.latitude,
      lon: j.longitude,
      timezone: j.timezone?.id,
      asn: j.connection?.asn,
      org: j.connection?.org,
      isp: j.connection?.isp,
      domain: j.connection?.domain,
      source: "ipwho.is",
    };
  }
  const j = await getJson<IpInfo>(`https://ipinfo.io/${encodeURIComponent(ip)}/json`, signal);
  if (j.bogon) throw new Error("bogon");
  const [lat, lon] = (j.loc ?? "").split(",").map(Number);
  const m = /^AS(\d+)\s+(.*)$/.exec(j.org ?? "");
  let country: string | undefined;
  try {
    country = j.country ? new Intl.DisplayNames(["en"], { type: "region" }).of(j.country) : undefined;
  } catch {
    country = j.country;
  }
  return {
    ip: j.ip,
    country,
    countryCode: j.country,
    region: j.region,
    city: j.city,
    postal: j.postal,
    lat: Number.isFinite(lat) ? lat : undefined,
    lon: Number.isFinite(lon) ? lon : undefined,
    timezone: j.timezone,
    asn: m ? Number(m[1]) : undefined,
    org: m ? m[2] : j.org,
    hostname: j.hostname,
    source: "ipinfo.io",
  };
}

/** Reverse DNS (PTR) name of an IP, via DNS over HTTPS. */
export async function ptr(p: Parsed, signal?: AbortSignal) {
  const name = p.v === 4 ? fmt4(p.n).split(".").reverse().join(".") + ".in-addr.arpa" : expand6(p.n).replace(/:/g, "").split("").reverse().join(".") + ".ip6.arpa";
  const r = await resolve(name, "PTR", { signal });
  return r.answers.find((a) => a.type === 12)?.data.replace(/\.$/, "") ?? null;
}

/** TXT lookup that asks Google Public DNS when Cloudflare returns nothing (Cymru answers are sometimes dropped upstream). */
async function txt(name: string, signal?: AbortSignal) {
  const pick = (r: Awaited<ReturnType<typeof resolve>>) => r.answers.filter((a) => a.type === 16).map((a) => txtValue(a.data));
  const first = pick(await resolve(name, "TXT", { signal }));
  if (first.length) return first;
  try {
    return pick(await resolve(name, "TXT", { signal, provider: "Google" }));
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return [];
  }
}

export type AsnInfo = { asns: number[]; prefix: string; cc: string; registry: string; allocated: string; name?: string };

/**
 * IP -> origin ASN and announced prefix from Team Cymru's DNS service (origin.asn.cymru.com / origin6), then the AS
 * name from ASnnn.asn.cymru.com. Both are plain TXT lookups, so they go through DNS over HTTPS.
 */
export async function cymru(p: Parsed, signal?: AbortSignal): Promise<AsnInfo | null> {
  const q = p.v === 4 ? fmt4(p.n).split(".").reverse().join(".") + ".origin.asn.cymru.com" : expand6(p.n).replace(/:/g, "").split("").reverse().join(".") + ".origin6.asn.cymru.com";
  const recs = await txt(q, signal);
  if (!recs.length) return null;
  // Several records can come back (more and less specific prefixes): prefer the longest prefix.
  const rows = recs
    .map((t) => t.split("|").map((x) => x.trim()))
    .filter((f) => f.length >= 5)
    .sort((a, b) => Number(b[1].split("/")[1] ?? 0) - Number(a[1].split("/")[1] ?? 0));
  if (!rows.length) return null;
  const [asField, prefix, cc, registry, allocated] = rows[0];
  const asns = asField
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  const info: AsnInfo = { asns, prefix, cc, registry, allocated };
  if (asns[0]) {
    try {
      const n = await txt(`AS${asns[0]}.asn.cymru.com`, signal);
      if (n[0]) info.name = n[0].split("|")[4]?.trim();
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
    }
  }
  return info;
}

export { parseIp };
