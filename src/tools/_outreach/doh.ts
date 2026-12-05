// DNS over HTTPS (JSON API) from the browser, for the outreach pack.
// Primary: Cloudflare (cloudflare-dns.com). Fallback: Google Public DNS (dns.google).
// Only names the user asked about are queried, and only when they press a button.

export const RR = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28 } as const;
export type RRType = keyof typeof RR;

export type DnsAnswer = { name: string; type: number; TTL: number; data: string };
export type DnsResult = {
  /** 0 NOERROR, 2 SERVFAIL, 3 NXDOMAIN, 5 REFUSED */
  status: number;
  answers: DnsAnswer[];
  resolver: "Cloudflare" | "Google";
};

const cache = new Map<string, Promise<DnsResult>>();

async function ask(url: string, resolver: DnsResult["resolver"], signal?: AbortSignal): Promise<DnsResult> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  const onAbort = () => ctl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(url, { headers: { accept: "application/dns-json" }, signal: ctl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = (await res.json()) as { Status: number; Answer?: DnsAnswer[] };
    return { status: j.Status, answers: j.Answer ?? [], resolver };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** One DNS query. Throws only when both resolvers fail to answer at all. */
export function doh(name: string, type: RRType, signal?: AbortSignal): Promise<DnsResult> {
  const n = name.replace(/\.$/, "").toLowerCase();
  const key = `${n}|${type}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const q = encodeURIComponent(n);
  const p = ask(`https://cloudflare-dns.com/dns-query?name=${q}&type=${type}`, "Cloudflare", signal)
    .then((r) => (r.status === 2 ? ask(`https://dns.google/resolve?name=${q}&type=${type}`, "Google", signal).catch(() => r) : r))
    .catch(() => ask(`https://dns.google/resolve?name=${q}&type=${type}`, "Google", signal));
  cache.set(key, p);
  // Do not keep failures or results for long: a re-check after a DNS change should see the new data.
  p.then(
    () => setTimeout(() => cache.delete(key), 30_000),
    () => cache.delete(key),
  );
  return p;
}

/** Joins the character-strings of one TXT answer. Cloudflare quotes them ("a" "b"), Google does not. */
export function txtValue(data: string): string {
  const s = data.trim();
  if (!s.startsWith('"')) return s;
  const parts = [...s.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(\d{3})/g, (_, d) => String.fromCharCode(Number(d))).replace(/\\(.)/g, "$1"));
  return parts.join("");
}

/** TXT strings at a name (only type 16 answers, so a CNAME chain is followed). */
export async function txt(name: string, signal?: AbortSignal): Promise<{ status: number; values: string[]; resolver: string }> {
  const r = await doh(name, "TXT", signal);
  return { status: r.status, values: r.answers.filter((a) => a.type === RR.TXT).map((a) => txtValue(a.data)), resolver: r.resolver };
}

/** Records of one type, data only, trailing dots removed. */
export async function records(name: string, type: RRType, signal?: AbortSignal) {
  const r = await doh(name, type, signal);
  return { status: r.status, values: r.answers.filter((a) => a.type === RR[type]).map((a) => a.data.replace(/\.$/, "")), chain: r.answers, resolver: r.resolver };
}

/** Runs async jobs with a concurrency limit. */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T, i: number) => Promise<R>, onDone?: (n: number) => void): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let done = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
      onDone?.(++done);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** "https://www.Example.com/x" or "me@example.com" -> "example.com". Returns "" when not a hostname. */
export function normalizeDomain(input: string, keepWww = false): string {
  let s = input.trim().toLowerCase();
  if (!s) return "";
  if (s.includes("@")) s = s.slice(s.lastIndexOf("@") + 1);
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  s = s.split(/[/?#\s]/)[0].replace(/:\d+$/, "").replace(/\.$/, "");
  try {
    s = new URL(`http://${s}`).hostname;
  } catch {
    return "";
  }
  if (!keepWww) s = s.replace(/^www\./, "");
  return /^(?=.{1,253}$)([a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/.test(s) ? s : "";
}

export function isIPv4(s: string) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  return !!m && m.slice(1).every((x) => Number(x) <= 255 && String(Number(x)) === x);
}

export function isIPv6(s: string) {
  return s.includes(":") && /^[0-9a-f:.]+$/i.test(s.trim()) && (s.match(/::/g) ?? []).length <= 1;
}

const MULTI = new Set(["co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "com.au", "net.au", "org.au", "co.nz", "co.za", "com.br", "co.in", "com.sg", "co.jp", "com.mx", "com.pk", "com.tr", "com.ar", "co.il", "com.my", "com.ph", "com.hk", "co.kr", "com.cn", "com.tw"]);

/** Approximate organizational domain (no full Public Suffix List; covers common two-level suffixes). */
export function orgDomain(d: string) {
  const parts = d.split(".");
  if (parts.length <= 2) return d;
  const last2 = parts.slice(-2).join(".");
  return MULTI.has(last2) ? parts.slice(-3).join(".") : last2;
}
