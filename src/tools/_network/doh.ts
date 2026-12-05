// DNS-over-HTTPS (JSON API) from the browser. Cloudflare first, Google as fallback. Only the name the user
// typed and the record type are sent, only when the user presses the button.

export const TYPES: Record<string, number> = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, SRV: 33, NAPTR: 35, DS: 43, DNSKEY: 48, HTTPS: 65, SVCB: 64, CAA: 257, TLSA: 52 };
const BY_NUM = Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [v, k]));
export const typeName = (n: number) => BY_NUM[n] ?? `TYPE${n}`;

export const RCODES: Record<number, string> = { 0: "NOERROR", 1: "FORMERR", 2: "SERVFAIL", 3: "NXDOMAIN", 4: "NOTIMP", 5: "REFUSED" };

export type Answer = { name: string; type: number; TTL: number; data: string };
export type DohResult = { status: number; answers: Answer[]; authority: Answer[]; ad: boolean; provider: "Cloudflare" | "Google"; ms: number };

export const PROVIDERS = {
  Cloudflare: "https://cloudflare-dns.com/dns-query",
  Google: "https://dns.google/resolve",
};

/** Clean what the user typed into a bare domain name ("https://www.x.com/path" -> "www.x.com"). */
export function cleanDomain(s: string) {
  let d = s.trim();
  if (/^[a-z]+:\/\//i.test(d)) {
    try {
      d = new URL(d).hostname;
    } catch {
      /* keep as is */
    }
  }
  d = d.replace(/^.*@/, "").replace(/[/?#].*$/, "").replace(/\.$/, "").toLowerCase();
  try {
    if (/[^\x00-\x7f]/.test(d)) d = new URL("http://" + d).hostname;
  } catch {
    /* ignore */
  }
  return d;
}

export function validDomain(d: string) {
  return d.length <= 253 && /^(?=.{1,253}$)([a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)*[a-z0-9_](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(d);
}

async function query(url: string, name: string, type: string, signal?: AbortSignal) {
  const u = `${url}?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`;
  const res = await fetch(u, { headers: { accept: "application/dns-json" }, signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { Status: number; AD?: boolean; Answer?: Answer[]; Authority?: Answer[] };
}

export async function resolve(name: string, type: string, opts: { provider?: "auto" | "Cloudflare" | "Google"; signal?: AbortSignal } = {}): Promise<DohResult> {
  const order: ("Cloudflare" | "Google")[] = opts.provider === "Google" ? ["Google"] : opts.provider === "Cloudflare" ? ["Cloudflare"] : ["Cloudflare", "Google"];
  let last: unknown;
  for (const p of order) {
    const t0 = performance.now();
    try {
      const j = await query(PROVIDERS[p], name, type, opts.signal);
      return { status: j.Status, answers: j.Answer ?? [], authority: j.Authority ?? [], ad: !!j.AD, provider: p, ms: Math.round(performance.now() - t0) };
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      last = e;
    }
  }
  throw last instanceof Error ? last : new Error(String(last));
}

/** TXT data comes back quoted and split in 255-byte chunks: "v=spf1 ..." "more" -> v=spf1 ...more */
export function txtValue(data: string) {
  const parts = [...data.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(\d{3})/g, (_, d) => String.fromCharCode(+d)).replace(/\\(.)/g, "$1"));
  return parts.length ? parts.join("") : data;
}

export async function txtRecords(name: string, signal?: AbortSignal) {
  const r = await resolve(name, "TXT", { signal });
  return { ...r, texts: r.answers.filter((a) => a.type === 16).map((a) => txtValue(a.data)) };
}
