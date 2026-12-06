// Key and hash helpers for the tk-dev-security pack. Randomness from crypto.getRandomValues only.

export const ALPHABETS = {
  base62: "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz",
  hex: "0123456789abcdef",
  base64url: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_",
  alnumLower: "0123456789abcdefghijklmnopqrstuvwxyz",
  base32: "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
} as const;

/** Unique characters of a custom alphabet, in order. */
export const uniqueChars = (s: string) => [...new Set(Array.from(s))].join("");

/**
 * `len` characters drawn uniformly from `alphabet` (up to 256 symbols). Uses rejection sampling: bytes at or above
 * the largest multiple of the alphabet size are thrown away, so no character is more likely than another.
 */
export function randomString(alphabet: string, len: number): string {
  const chars = Array.from(alphabet);
  const n = chars.length;
  if (n < 2 || n > 256) throw new Error("alphabet size");
  const limit = 256 - (256 % n);
  const out: string[] = [];
  // getRandomValues fills at most 65,536 bytes per call.
  const buf = new Uint8Array(Math.min(4096, Math.max(16, Math.ceil(len * 1.5))));
  while (out.length < len) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < len; i++) if (buf[i] < limit) out.push(chars[buf[i] % n]);
  }
  return out.join("");
}

/** Entropy in bits of `len` uniform characters from an alphabet of size n. */
export const entropyBits = (n: number, len: number) => (n > 1 ? len * Math.log2(n) : 0);

let TABLE: Uint32Array | null = null;
/** CRC-32 (IEEE, as zlib) of a UTF-8 string. */
export function crc32(s: string): number {
  if (!TABLE) {
    TABLE = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const b of new TextEncoder().encode(s)) crc = TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Number in base 62, left-padded to `width` with "0" (a 32-bit CRC fits in 6 characters). */
export function toBase62(n: number, width = 6): string {
  const a = ALPHABETS.base62;
  let s = "";
  do {
    s = a[n % 62] + s;
    n = Math.floor(n / 62);
  } while (n > 0);
  return s.padStart(width, "0");
}

/** GitHub-style checksum: CRC-32 of the random part, as 6 base62 characters appended to it. */
export const checksum = (body: string) => toBase62(crc32(body), 6);
/** True when the last 6 characters of `body + sum` are the checksum of the rest. */
export const verifyChecksum = (s: string) => s.length > 6 && checksum(s.slice(0, -6)) === s.slice(-6);

export async function digestHex(algo: "SHA-1" | "SHA-256", s: string): Promise<string> {
  const d = await crypto.subtle.digest(algo, new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Count for `suffix` (upper-case hex, 35 chars) in a Pwned Passwords range response ("SUFFIX:COUNT" lines). Padding rows have count 0. */
export function findInRange(body: string, suffix: string): number {
  const want = suffix.toUpperCase();
  for (const line of body.split(/\r?\n/)) {
    const [h, c] = line.trim().split(":");
    if (h && h.toUpperCase() === want) return parseInt(c, 10) || 0;
  }
  return 0;
}
