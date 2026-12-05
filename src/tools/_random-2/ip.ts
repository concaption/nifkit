// Random IPv4 / IPv6 addresses for test data. Pure functions (BigInt for IPv6); randomness is injected so
// the node checks can use a fixed source. Ranges follow the IANA special-purpose registries (RFC 6890 and updates).

export type Rand = (n: number) => number; // uniform integer in [0, n)
export type Scope = "public" | "private" | "doc" | "any" | "cidr";

/** IPv4 blocks that are not public unicast (special-purpose, private, multicast, reserved). */
export const V4_RESERVED: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];
export const V4_PRIVATE: [string, number][] = [
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
];
export const V4_DOC: [string, number][] = [
  ["192.0.2.0", 24],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
];

export function v4ToInt(s: string): number | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}
export const intToV4 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");

const inV4 = (n: number, [base, bits]: [string, number]) => {
  const b = v4ToInt(base)!;
  const size = 2 ** (32 - bits);
  return n >= b && n < b + size;
};
export const isV4Public = (n: number) => !V4_RESERVED.some((r) => inV4(n, r));

/** Uniform in a list of blocks, weighted by block size. */
function inBlocks4(blocks: [string, number][], rand: Rand) {
  const sizes = blocks.map(([, b]) => 2 ** (32 - b));
  let r = rand(sizes.reduce((a, b) => a + b, 0));
  for (let i = 0; i < blocks.length; i++) {
    if (r < sizes[i]) return v4ToInt(blocks[i][0])! + r;
    r -= sizes[i];
  }
  return v4ToInt(blocks[0][0])!;
}

export type Cidr4 = { base: number; bits: number };
export type Cidr6 = { base: bigint; bits: number };

export function parseCidr4(s: string): Cidr4 | null {
  const [ip, b = "32"] = s.trim().split("/");
  const n = v4ToInt(ip);
  const bits = Number(b);
  if (n === null || !/^\d+$/.test(b) || bits < 0 || bits > 32) return null;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return { base: (n & mask) >>> 0, bits };
}

/** One random IPv4. `skipEnds` avoids the network and broadcast address of a CIDR (when it has more than 2). */
export function randomV4(scope: Scope, rand: Rand, cidr?: Cidr4 | null, skipEnds = true): string {
  if (scope === "private") return intToV4(inBlocks4(V4_PRIVATE, rand));
  if (scope === "doc") return intToV4(inBlocks4(V4_DOC, rand));
  if (scope === "cidr" && cidr) {
    const size = 2 ** (32 - cidr.bits);
    if (skipEnds && size > 2) return intToV4(cidr.base + 1 + rand(size - 2));
    return intToV4(cidr.base + rand(size));
  }
  for (;;) {
    const n = rand(2 ** 32);
    if (scope === "any" || isV4Public(n)) return intToV4(n);
  }
}

/* ---------- IPv6 ---------- */

export function parseV6(s: string): bigint | null {
  let str = s.trim().toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(str)) return null;
  // Trailing dotted IPv4 (::ffff:1.2.3.4).
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(str);
  if (v4) {
    const n = v4ToInt(v4[1]);
    if (n === null) return null;
    str = str.slice(0, -v4[1].length) + (n >>> 16).toString(16) + ":" + (n & 0xffff).toString(16);
  }
  const halves = str.split("::");
  if (halves.length > 2) return null;
  const a = halves[0] ? halves[0].split(":") : [];
  const b = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - a.length - b.length : 0;
  if (fill < 0 || (halves.length === 1 && a.length !== 8)) return null;
  const groups = [...a, ...Array(fill).fill("0"), ...b];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.reduce((acc, g) => (acc << 16n) + BigInt(parseInt(g, 16)), 0n);
}

/** RFC 5952 text: lowercase, no leading zeros, longest run (2+) of zero groups as "::", first run on ties. */
export function formatV6(n: bigint): string {
  const g: number[] = [];
  for (let i = 7; i >= 0; i--) g.push(Number((n >> BigInt(i * 16)) & 0xffffn));
  let best = -1,
    bestLen = 1;
  for (let i = 0; i < 8; ) {
    if (g[i] !== 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen) {
      best = i;
      bestLen = j - i;
    }
    i = j;
  }
  const hex = g.map((x) => x.toString(16));
  if (best < 0) return hex.join(":");
  return hex.slice(0, best).join(":") + "::" + hex.slice(best + bestLen).join(":");
}

/** Full 8 groups of 4 digits. */
export const expandV6 = (n: bigint) => n.toString(16).padStart(32, "0").replace(/(.{4})(?!$)/g, "$1:");

export function parseCidr6(s: string): Cidr6 | null {
  const [ip, b = "128"] = s.trim().split("/");
  const n = parseV6(ip);
  const bits = Number(b);
  if (n === null || !/^\d+$/.test(b) || bits < 0 || bits > 128) return null;
  const host = (1n << BigInt(128 - bits)) - 1n;
  return { base: n & ~host & ((1n << 128n) - 1n), bits };
}

/** Uniform BigInt in [0, 2^bits). */
export function randBits(bits: number, rand: Rand): bigint {
  let out = 0n;
  let left = bits;
  while (left > 0) {
    const take = Math.min(16, left);
    out = (out << BigInt(take)) + BigInt(rand(2 ** take));
    left -= take;
  }
  return out;
}

const DOC6 = parseCidr6("2001:db8::/32")!;
const ULA = parseCidr6("fd00::/8")!;
const GLOBAL = parseCidr6("2000::/3")!;
const IETF = parseCidr6("2001::/23")!;
const SIXTOFOUR = parseCidr6("2002::/16")!;

export const inCidr6 = (n: bigint, c: Cidr6) => n >> BigInt(128 - c.bits) === c.base >> BigInt(128 - c.bits);

function inside6(c: Cidr6, rand: Rand) {
  return c.base + randBits(128 - c.bits, rand);
}

/** One random IPv6. "private" = unique local fd00::/8 (random 40-bit global ID per address). */
export function randomV6(scope: Scope, rand: Rand, cidr?: Cidr6 | null): bigint {
  if (scope === "private") return inside6(ULA, rand);
  if (scope === "doc") return inside6(DOC6, rand);
  if (scope === "cidr" && cidr) return inside6(cidr, rand);
  if (scope === "any") return randBits(128, rand);
  for (;;) {
    const n = inside6(GLOBAL, rand);
    // Skip documentation, the IETF special-purpose block 2001::/23 (Teredo, benchmarking...) and 6to4.
    if (!inCidr6(n, DOC6) && !inCidr6(n, IETF) && !inCidr6(n, SIXTOFOUR)) return n;
  }
}
