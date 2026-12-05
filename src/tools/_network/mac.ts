// MAC address helpers: parse, format, flag bits, EUI-64.
import { fmt6 } from "./ip";
export type Sep = "colon" | "hyphen" | "dot" | "none";

export function parseMacBytes(s: string, max = 6): number[] | null {
  const h = s.trim().replace(/[\s:.\-]/g, "");
  if (h.length % 2 || h.length > max * 2 || /[^0-9a-f]/i.test(h)) return null;
  return (h.match(/../g) ?? []).map((b) => parseInt(b, 16));
}

export function formatMac(b: number[], sep: Sep, upper: boolean) {
  let hex = b.map((x) => x.toString(16).padStart(2, "0"));
  if (upper) hex = hex.map((x) => x.toUpperCase());
  if (sep === "colon") return hex.join(":");
  if (sep === "hyphen") return hex.join("-");
  if (sep === "none") return hex.join("");
  const j = hex.join("");
  return j.match(/.{1,4}/g)!.join(".");
}

export const isMulticast = (b: number[]) => (b[0] & 1) === 1;
export const isLocal = (b: number[]) => (b[0] & 2) === 2;

/** Modified EUI-64 interface ID and fe80:: link-local address (RFC 4291). */
export function eui64(b: number[]) {
  const e = [b[0] ^ 2, b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]];
  const iid = e.reduce((n, x) => (n << 8n) | BigInt(x), 0n);
  const groups = [0, 2, 4, 6].map((i) => ((e[i] << 8) | e[i + 1]).toString(16));
  return { iid: groups.join(":"), linkLocal: fmt6((0xfe80n << 112n) | iid) };
}

export function randomMacs(count: number, opts: { prefix: number[]; multicast: boolean; local: boolean; unique: boolean }) {
  const out: number[][] = [];
  const seen = new Set<string>();
  const free = 6 - opts.prefix.length;
  const space = free >= 4 ? Infinity : 2 ** (8 * free) / (opts.prefix.length ? 1 : 4);
  const limit = Math.min(count, opts.unique ? space : count);
  let guard = 0;
  while (out.length < limit && guard++ < limit * 20 + 100) {
    const r = crypto.getRandomValues(new Uint8Array(6));
    const b = Array.from(r);
    opts.prefix.forEach((v, i) => (b[i] = v));
    if (!opts.prefix.length) b[0] = (b[0] & 0xfc) | (opts.multicast ? 1 : 0) | (opts.local ? 2 : 0);
    const k = b.join(",");
    if (opts.unique && seen.has(k)) continue;
    seen.add(k);
    out.push(b);
  }
  return out;
}
