// Favicon grabber helpers (Raycast round). icon.horse is the only free favicon service with CORS on both the
// lookup API and the image files (checked 2026-12-06), so the tool can preview, download and zip icons.
// Research: memory/discovery/tool-research/favicon-grabber.md.

export const HORSE = "https://icon.horse";
export const SIZES = [16, 32, 48, 64, 128, 256] as const;
export type Size = (typeof SIZES)[number];
export const FORMATS = ["png", "webp", "ico", "svg"] as const;
export type Format = (typeof FORMATS)[number];
/** The lookup API answers at most ten queries per call (eleven fails with an error body). */
export const BATCH = 10;

/** Turn a pasted URL, email or bare domain into a lowercase ASCII hostname, or a brand name, or null. */
export function target(input: string): { kind: "domain" | "name"; q: string } | null {
  let s = input.trim();
  if (!s) return null;
  if (s.includes("@") && !s.includes("/")) s = s.slice(s.lastIndexOf("@") + 1);
  if (!/[./:]/.test(s)) {
    const name = s.toLowerCase().replace(/\s+/g, "-");
    if (name === "localhost") return null;
    return /^[\p{L}\p{N}][\p{L}\p{N}-]{0,62}$/u.test(name) ? { kind: "name", q: name } : null;
  }
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.replace(/\.$/, "").toLowerCase();
    if (!host.includes(".") || !/^[a-z0-9.-]+$/.test(host) || host.split(".").some((l) => !l || l.length > 63 || l.startsWith("-") || l.endsWith("-"))) return null;
    if (/^\d+(\.\d+){3}$/.test(host)) return null;
    return { kind: "domain", q: host };
  } catch {
    return null;
  }
}

export type IconOpts = { size: Size; format: Format; trim?: boolean; pad?: number; bg?: string | null };

/** Image URL. `fallback=404` makes a miss fail loudly instead of returning a lettered placeholder. */
export function iconUrl(t: { kind: "domain" | "name"; q: string }, o: IconOpts, strict = true) {
  const base = `${HORSE}/${t.kind === "name" ? "name" : "icon"}/${encodeURIComponent(t.q)}`;
  const path = o.format === "svg" ? `${base}/svg` : o.format === "ico" ? `${base}/ico` : `${base}/${o.size}${o.format === "webp" ? "/webp" : ""}`;
  const p = new URLSearchParams();
  if (o.format !== "svg" && o.format !== "ico") {
    if (o.trim) p.set("trim", "1");
    if (o.pad) p.set("pad", String(Math.max(0, Math.min(64, Math.round(o.pad)))));
    if (o.bg) p.set("bg", o.bg.replace(/^#/, "").toLowerCase());
  }
  if (strict) p.set("fallback", "404");
  const qs = p.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Public page for one site on icon.horse. */
export const pageUrl = (t: { kind: "domain" | "name"; q: string }) => `${HORSE}/${t.kind === "name" ? "name" : "site"}/${encodeURIComponent(t.q)}`;

export const apiUrl = (qs: string[]) => `${HORSE}/api/icons?${qs.map((q) => `q=${encodeURIComponent(q)}`).join("&")}`;

export type Hit = {
  query: string;
  kind: "domain" | "name";
  found: boolean;
  fallback: boolean;
  confidence: number;
  name: string | null;
  hostname: string | null;
  via: string | null;
  source: { url: string; format: string; size: string } | null;
};

/** Normalise one API result; tolerant of missing fields so a schema change degrades rather than throws. */
export function parseHit(r: Partial<Hit> & { query?: string }): Hit {
  return {
    query: String(r.query ?? ""),
    kind: r.kind === "name" ? "name" : "domain",
    found: !!r.found && !r.fallback,
    fallback: !!r.fallback,
    confidence: typeof r.confidence === "number" ? Math.max(0, Math.min(1, r.confidence)) : 0,
    name: r.name ?? null,
    hostname: r.hostname ?? null,
    via: r.via ?? null,
    source: r.source && typeof r.source.url === "string" ? { url: r.source.url, format: String(r.source.format ?? ""), size: String(r.source.size ?? "") } : null,
  };
}

export const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export const mimeOf = (f: Format) => (f === "svg" ? "image/svg+xml" : f === "ico" ? "image/x-icon" : f === "webp" ? "image/webp" : "image/png");

/** File name for a downloaded icon, e.g. github.com-64.png or github.com.svg. */
export const fileName = (q: string, o: IconOpts) => `${q.replace(/[^a-z0-9.-]+/gi, "-")}${o.format === "svg" || o.format === "ico" ? "" : `-${o.size}`}.${o.format}`;

/** HTML snippet that references the downloaded file. */
export const linkTag = (file: string, o: IconOpts) =>
  o.format === "svg" ? `<link rel="icon" href="/${file}" type="image/svg+xml">` : o.format === "ico" ? `<link rel="icon" href="/${file}" sizes="any">` : `<link rel="icon" href="/${file}" type="${mimeOf(o.format)}" sizes="${o.size}x${o.size}">`;

export const blobToDataUri = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
