// Byte helpers: secure randomness, encodings, small binary writers.

/** Unbiased random integers in [0, n) from crypto.getRandomValues. */
export function randomInts(count: number, n: number): number[] {
  const out: number[] = [];
  if (n <= 1) return Array(count).fill(0);
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  const buf = new Uint32Array(Math.min(16384, Math.max(16, count * 2)));
  while (out.length < count) {
    crypto.getRandomValues(buf);
    for (const v of buf) {
      if (v < limit) out.push(v % n);
      if (out.length === count) break;
    }
  }
  return out;
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export const toHex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

export function toB64(b: Uint8Array) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

export const toB64Url = (b: Uint8Array) => toB64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export function fromB64(s: string) {
  const x = s.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
  const bin = atob(x + "=".repeat((4 - (x.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function toBase32(b: Uint8Array) {
  let bits = 0;
  let val = 0;
  let out = "";
  for (const x of b) {
    val = (val << 8) | x;
    bits += 8;
    while (bits >= 5) {
      out += B32[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

export function fromBase32(s: string): Uint8Array | null {
  const x = s.toUpperCase().replace(/[\s=-]/g, "");
  if (!x || /[^A-Z2-7]/.test(x)) return null;
  const out: number[] = [];
  let bits = 0;
  let val = 0;
  for (const ch of x) {
    val = (val << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export const utf8 = (s: string) => new TextEncoder().encode(s);

/** Wrap a string at `width` columns. */
export const wrap = (s: string, width = 64) => s.replace(new RegExp(`(.{${width}})`, "g"), "$1\n").replace(/\n$/, "");
