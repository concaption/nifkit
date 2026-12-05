// ULID (https://github.com/ulid/spec): 48-bit millisecond timestamp + 80 bits of randomness,
// 26 characters of Crockford Base32. Sorts lexicographically by time.

export const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const MAX_TIME = 2 ** 48 - 1;

/** Encode a 128-bit ULID value (as 16 bytes) to its 26-character string. */
export function bytesToUlid(b: Uint8Array) {
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  let s = "";
  for (let i = 0; i < 26; i++) {
    s = ALPHABET[Number(n & 31n)] + s;
    n >>= 5n;
  }
  return s;
}

export type Decoded = { bytes: Uint8Array; time: number; random: Uint8Array; canonical: string };

/** Decode a ULID. Accepts lower case and the Crockford aliases I/L -> 1 and O -> 0. Returns an error key on failure. */
export function decodeUlid(input: string): Decoded | { error: "length" | "char" | "overflow" } {
  const s = input.trim().toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0");
  if (s.length !== 26) return { error: "length" };
  let n = 0n;
  for (const ch of s) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) return { error: "char" };
    n = (n << 5n) | BigInt(v);
  }
  if (n >> 128n) return { error: "overflow" };
  const bytes = new Uint8Array(16);
  for (let i = 15; i >= 0; i--) {
    bytes[i] = Number(n & 255n);
    n >>= 8n;
  }
  let time = 0;
  for (let i = 0; i < 6; i++) time = time * 256 + bytes[i];
  return { bytes, time, random: bytes.slice(6), canonical: s };
}

function timeBytes(ms: number) {
  const b = new Uint8Array(6);
  let t = ms;
  for (let i = 5; i >= 0; i--) {
    b[i] = t % 256;
    t = Math.floor(t / 256);
  }
  return b;
}

/**
 * Generate `count` ULIDs at `ms`. Monotonic mode follows the spec: within the same millisecond the random part of
 * the previous ULID is incremented by one, so the list stays strictly sorted.
 */
export function generate(count: number, ms: number, monotonic: boolean, step = 0): string[] {
  const out: string[] = [];
  let last: Uint8Array | null = null;
  let lastMs = -1;
  for (let i = 0; i < count; i++) {
    const t = Math.min(MAX_TIME, ms + i * step);
    let rand: Uint8Array;
    if (monotonic && last && t === lastMs) {
      rand = last.slice();
      let j = 9;
      while (j >= 0 && rand[j] === 255) rand[j--] = 0;
      if (j < 0) throw new Error("overflow");
      rand[j]++;
    } else rand = crypto.getRandomValues(new Uint8Array(10));
    last = rand;
    lastMs = t;
    const b = new Uint8Array(16);
    b.set(timeBytes(t));
    b.set(rand, 6);
    out.push(bytesToUlid(b));
  }
  return out;
}

export const toUuid = (b: Uint8Array) => {
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export function fromUuid(s: string): Uint8Array | null {
  const h = s.trim().replace(/^urn:uuid:/i, "").replace(/[{}-]/g, "");
  if (!/^[0-9a-f]{32}$/i.test(h)) return null;
  return Uint8Array.from({ length: 16 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
}
