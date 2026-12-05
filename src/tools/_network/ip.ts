// IPv4/IPv6 parsing, formatting and classification with BigInt. Used by the network and dev-validate packs.

export type Parsed = { v: 4 | 6; n: bigint; zone?: string; embedded4?: boolean };

export function parse4(s: string, strict = true): bigint | null {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    if (strict && p.length > 1 && p[0] === "0") return null;
    const v = Number(p);
    if (v > 255) return null;
    n = (n << 8n) | BigInt(v);
  }
  return n;
}

export function parse6(s: string): { n: bigint; zone?: string; embedded4: boolean } | null {
  let zone: string | undefined;
  const zi = s.indexOf("%");
  if (zi >= 0) {
    zone = s.slice(zi + 1);
    s = s.slice(0, zi);
    if (!zone) return null;
  }
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  let embedded4 = false;
  const lastColon = s.lastIndexOf(":");
  if (lastColon >= 0 && s.slice(lastColon + 1).includes(".")) {
    const v4 = parse4(s.slice(lastColon + 1));
    if (v4 == null) return null;
    s = s.slice(0, lastColon + 1) + Number(v4 >> 16n).toString(16) + ":" + Number(v4 & 0xffffn).toString(16);
    embedded4 = true;
  }
  const dbl = s.split("::");
  if (dbl.length > 2) return null;
  const toGroups = (x: string) => (x === "" ? [] : x.split(":"));
  const head = toGroups(dbl[0]);
  const rest = dbl.length === 2 ? toGroups(dbl[1]) : [];
  if ([...head, ...rest].some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  let groups: number[];
  if (dbl.length === 2) {
    const fill = 8 - head.length - rest.length;
    if (fill < 1) return null;
    groups = [...head.map((g) => parseInt(g, 16)), ...Array(fill).fill(0), ...rest.map((g) => parseInt(g, 16))];
  } else {
    if (head.length !== 8) return null;
    groups = head.map((g) => parseInt(g, 16));
  }
  let n = 0n;
  for (const g of groups) n = (n << 16n) | BigInt(g);
  return { n, zone, embedded4 };
}

export function parseIp(s: string, strict4 = true): Parsed | null {
  s = s.trim();
  if (s.includes(":")) {
    const r = parse6(s);
    return r ? { v: 6, n: r.n, zone: r.zone, embedded4: r.embedded4 } : null;
  }
  const n = parse4(s, strict4);
  return n == null ? null : { v: 4, n };
}

export function fmt4(n: bigint) {
  return [24n, 16n, 8n, 0n].map((s) => String((n >> s) & 255n)).join(".");
}

export function groups6(n: bigint) {
  return Array.from({ length: 8 }, (_, i) => Number((n >> BigInt((7 - i) * 16)) & 0xffffn));
}

/** RFC 5952 compressed form. */
export function fmt6(n: bigint) {
  const g = groups6(n);
  // IPv4-mapped
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return `::ffff:${fmt4(n & 0xffffffffn)}`;
  let best = -1,
    bestLen = 1,
    cur = -1,
    len = 0;
  for (let i = 0; i < 8; i++) {
    if (g[i] === 0) {
      if (cur < 0) cur = i;
      len = i - cur + 1;
      if (len > bestLen) {
        best = cur;
        bestLen = len;
      }
    } else cur = -1;
  }
  const hex = g.map((x) => x.toString(16));
  if (best < 0) return hex.join(":");
  return hex.slice(0, best).join(":") + "::" + hex.slice(best + bestLen).join(":");
}

export function expand6(n: bigint) {
  return groups6(n)
    .map((x) => x.toString(16).padStart(4, "0"))
    .join(":");
}

export const fmtIp = (v: 4 | 6, n: bigint) => (v === 4 ? fmt4(n) : fmt6(n));

const r4 = (cidr: string): [bigint, number] => {
  const [a, p] = cidr.split("/");
  return [parse4(a)!, Number(p)];
};
const r6 = (cidr: string): [bigint, number] => {
  const [a, p] = cidr.split("/");
  return [parse6(a)!.n, Number(p)];
};

// Ordered: first match wins (more specific ranges first).
const RANGES4: [string, string][] = [
  ["0.0.0.0/32", "unspecified"],
  ["255.255.255.255/32", "broadcast"],
  ["0.0.0.0/8", "thisNetwork"],
  ["10.0.0.0/8", "private"],
  ["100.64.0.0/10", "cgnat"],
  ["127.0.0.0/8", "loopback"],
  ["169.254.0.0/16", "linkLocal"],
  ["172.16.0.0/12", "private"],
  ["192.0.0.0/24", "ietf"],
  ["192.0.2.0/24", "documentation"],
  ["192.88.99.0/24", "reserved"],
  ["192.168.0.0/16", "private"],
  ["198.18.0.0/15", "benchmarking"],
  ["198.51.100.0/24", "documentation"],
  ["203.0.113.0/24", "documentation"],
  ["224.0.0.0/4", "multicast"],
  ["240.0.0.0/4", "reserved"],
].map(([c, k]) => [c, k]);
const RANGES6: [string, string][] = [
  ["::/128", "unspecified"],
  ["::1/128", "loopback"],
  ["::ffff:0:0/96", "mapped"],
  ["64:ff9b::/96", "nat64"],
  ["100::/64", "discard"],
  ["2001:db8::/32", "documentation"],
  ["2001::/32", "teredo"],
  ["2001:10::/28", "orchid"],
  ["2001::/23", "ietf"],
  ["2002::/16", "6to4"],
  ["3fff::/20", "documentation"],
  ["fc00::/7", "uniqueLocal"],
  ["fe80::/10", "linkLocal"],
  ["fec0::/10", "siteLocal"],
  ["ff00::/8", "multicast"],
  ["::/96", "compat"],
];

function inRange(n: bigint, base: bigint, prefix: number, bits: number) {
  const shift = BigInt(bits - prefix);
  return n >> shift === base >> shift;
}

export function classify(p: Parsed): string {
  if (p.v === 4) {
    for (const [c, k] of RANGES4) {
      const [b, pre] = r4(c);
      if (inRange(p.n, b, pre, 32)) return k;
    }
    return "public";
  }
  for (const [c, k] of RANGES6) {
    const [b, pre] = r6(c);
    if (inRange(p.n, b, pre, 128)) return k;
  }
  if (p.n >> 125n === 1n) return "public"; // 2000::/3
  return "reserved";
}

export function maskBig(prefix: number, bits: number) {
  const all = (1n << BigInt(bits)) - 1n;
  return prefix === 0 ? 0n : (all << BigInt(bits - prefix)) & all;
}

/** IPv6 reverse-DNS name (ip6.arpa) or IPv4 in-addr.arpa. */
export function reverseName(p: Parsed) {
  if (p.v === 4) return fmt4(p.n).split(".").reverse().join(".") + ".in-addr.arpa";
  return expand6(p.n).replace(/:/g, "").split("").reverse().join(".") + ".ip6.arpa";
}
