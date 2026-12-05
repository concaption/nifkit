// IPv4 / IPv6 parsing and CIDR math shared by the network tools.
// IPv4 addresses are plain numbers (0 .. 2^32-1); IPv6 addresses are bigints.

export const V4_MAX = 0xffffffff;

export function parseV4(s: string): number | null {
  const m = s.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const o = m.slice(1).map(Number);
  if (o.some((x) => x > 255)) return null;
  return ((o[0] << 24) >>> 0) + (o[1] << 16) + (o[2] << 8) + o[3];
}

export const v4 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
export const maskOf = (p: number) => (p === 0 ? 0 : (V4_MAX << (32 - p)) >>> 0);
export const blockSize = (p: number) => 2 ** (32 - p);

export function prefixOfMask(m: number): number | null {
  const inv = ~m >>> 0;
  if ((inv & (inv + 1)) !== 0) return null; // not contiguous
  return 32 - Math.round(Math.log2(inv + 1));
}

export const bin32 = (n: number) => (n >>> 0).toString(2).padStart(32, "0");
export const binDotted = (n: number) => bin32(n).replace(/(.{8})(?!$)/g, "$1.");
export const hex32 = (n: number) => (n >>> 0).toString(16).padStart(8, "0");

export type Cidr4 = { ip: number; prefix: number };

/** "10.0.0.1/24", "10.0.0.1 255.255.255.0", "10.0.0.1/255.255.255.0" or a bare address (/32). */
export function parseCidr4(s: string, defaultPrefix = 32): Cidr4 | null {
  const m = s.trim().match(/^([\d.]+)(?:\s*[/\s]\s*([\d.]+))?$/);
  if (!m) return null;
  const ip = parseV4(m[1]);
  if (ip === null) return null;
  if (!m[2]) return { ip, prefix: defaultPrefix };
  if (/^\d{1,2}$/.test(m[2])) {
    const p = +m[2];
    return p <= 32 ? { ip, prefix: p } : null;
  }
  const mask = parseV4(m[2]);
  if (mask === null) return null;
  const p = prefixOfMask(mask);
  if (p !== null) return { ip, prefix: p };
  // Wildcard mask (0.0.0.255)?
  const pw = prefixOfMask(~mask >>> 0);
  return pw === null ? null : { ip, prefix: pw };
}

export function network(c: Cidr4) {
  const mask = maskOf(c.prefix);
  const net = (c.ip & mask) >>> 0;
  const bc = (net + blockSize(c.prefix) - 1) >>> 0;
  const total = blockSize(c.prefix);
  // /31 (RFC 3021) and /32 have no network/broadcast reservation.
  const first = c.prefix >= 31 ? net : net + 1;
  const last = c.prefix >= 31 ? bc : bc - 1;
  const usable = c.prefix === 32 ? 1 : c.prefix === 31 ? 2 : total - 2;
  return { mask, wildcard: ~mask >>> 0, net, bc, first, last, total, usable };
}

export function classOf(ip: number) {
  const a = ip >>> 24;
  return a < 128 ? "A" : a < 192 ? "B" : a < 224 ? "C" : a < 240 ? "D" : "E";
}

/** Range kinds (keys into the tool's t strings). */
const V4_KINDS: [string, number, string][] = [
  ["0.0.0.0", 8, "kindThisNetwork"],
  ["10.0.0.0", 8, "kindPrivate"],
  ["100.64.0.0", 10, "kindCgnat"],
  ["127.0.0.0", 8, "kindLoopback"],
  ["169.254.0.0", 16, "kindLinkLocal"],
  ["172.16.0.0", 12, "kindPrivate"],
  ["192.0.0.0", 24, "kindReserved"],
  ["192.0.2.0", 24, "kindDocumentation"],
  ["192.88.99.0", 24, "kindReserved"],
  ["192.168.0.0", 16, "kindPrivate"],
  ["198.18.0.0", 15, "kindBenchmark"],
  ["198.51.100.0", 24, "kindDocumentation"],
  ["203.0.113.0", 24, "kindDocumentation"],
  ["224.0.0.0", 4, "kindMulticast"],
  ["255.255.255.255", 32, "kindBroadcast"],
  ["240.0.0.0", 4, "kindReserved"],
];

export function kindOf4(ip: number): string {
  for (const [n, p, k] of V4_KINDS) if (((ip & maskOf(p)) >>> 0) === parseV4(n)) return k;
  return "kindPublic";
}

/** Smallest list of CIDR blocks exactly covering start..end (inclusive). */
export function rangeToCidrs(start: number, end: number): Cidr4[] {
  const out: Cidr4[] = [];
  let cur = start;
  while (cur <= end) {
    let p = 32;
    while (p > 0) {
      const size = blockSize(p - 1);
      if (cur % size !== 0 || cur + size - 1 > end) break;
      p--;
    }
    out.push({ ip: cur, prefix: p });
    cur += blockSize(p);
  }
  return out;
}

/** Merge overlapping / adjacent blocks into the minimal CIDR list. */
export function mergeCidrs(list: Cidr4[]): Cidr4[] {
  const ranges = list
    .map((c) => {
      const n = network(c);
      return [n.net, n.bc] as [number, number];
    })
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const top = merged[merged.length - 1];
    if (top && r[0] <= top[1] + 1) top[1] = Math.max(top[1], r[1]);
    else merged.push([...r]);
  }
  return merged.flatMap(([a, b]) => rangeToCidrs(a, b));
}

export const cidrStr = (c: Cidr4) => `${v4(c.ip)}/${c.prefix}`;
export const reverse4 = (ip: number) => v4(ip).split(".").reverse().join(".") + ".in-addr.arpa";

/* ---------------- IPv6 ---------------- */

export const V6_BITS = 128n;
export const V6_MAX = (1n << 128n) - 1n;

export function parseV6(input: string): bigint | null {
  let s = input.trim().replace(/^\[|\]$/g, "");
  s = s.replace(/%.*$/, ""); // zone id
  if (!s || /[^0-9a-fA-F:.]/.test(s)) return null;
  // Embedded IPv4 tail
  const v4m = s.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4m) {
    const n = parseV4(v4m[2]);
    if (n === null) return null;
    s = v4m[1] + ((n >>> 16) & 0xffff).toString(16) + ":" + (n & 0xffff).toString(16);
  }
  const dbl = s.split("::");
  if (dbl.length > 2) return null;
  const head = dbl[0] ? dbl[0].split(":") : [];
  const tail = dbl.length === 2 && dbl[1] ? dbl[1].split(":") : [];
  if ([...head, ...tail].some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  let groups: string[];
  if (dbl.length === 2) {
    const fill = 8 - head.length - tail.length;
    if (fill < 1) return null;
    groups = [...head, ...Array(fill).fill("0"), ...tail];
  } else groups = head;
  if (groups.length !== 8) return null;
  return groups.reduce((acc, g) => (acc << 16n) | BigInt(parseInt(g, 16)), 0n);
}

export function groups6(n: bigint): number[] {
  const g: number[] = [];
  for (let i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & 0xffffn));
  return g;
}

export const expand6 = (n: bigint) => groups6(n).map((g) => g.toString(16).padStart(4, "0")).join(":");

/** RFC 5952 canonical form. */
export function compress6(n: bigint, mixedV4 = true): string {
  const g = groups6(n);
  // IPv4-mapped ::ffff:a.b.c.d
  if (mixedV4 && g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return "::ffff:" + v4((g[6] << 16) + g[7]);
  let best = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (g[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen && j - i >= 2) {
      best = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (best < 0) return hex.join(":");
  return hex.slice(0, best).join(":") + "::" + hex.slice(best + bestLen).join(":");
}

export const mask6 = (p: number) => (p === 0 ? 0n : (V6_MAX << BigInt(128 - p)) & V6_MAX);

export const bin128 = (n: bigint) => n.toString(2).padStart(128, "0");

export function reverse6(n: bigint, nibbles = 32) {
  return expand6(n).replace(/:/g, "").slice(0, nibbles).split("").reverse().join(".") + ".ip6.arpa";
}

const V6_KINDS: [string, number, string][] = [
  ["::", 128, "kindUnspecified"],
  ["::1", 128, "kindLoopback"],
  ["::ffff:0:0", 96, "kindMapped"],
  ["64:ff9b::", 96, "kindNat64"],
  ["100::", 64, "kindDiscard"],
  ["2001::", 32, "kindTeredo"],
  ["2001:db8::", 32, "kindDocumentation"],
  ["2002::", 16, "kind6to4"],
  ["fc00::", 7, "kindUla"],
  ["fe80::", 10, "kindLinkLocal"],
  ["ff00::", 8, "kindMulticast"],
  ["2000::", 3, "kindGlobal"],
];

export function kindOf6(n: bigint): string {
  for (const [a, p, k] of V6_KINDS) if ((n & mask6(p)) === parseV6(a)) return k;
  return "kindReserved";
}

/** Format a big count compactly: exact under 1e15, else 2^n plus scientific. */
export function bigCount(bits: number): string {
  const n = 1n << BigInt(bits);
  if (n < 1_000_000_000_000_000n) return n.toLocaleString("en-US");
  return `2^${bits} (${Number(n).toExponential(3)})`;
}
