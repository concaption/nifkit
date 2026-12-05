// Every hash algorithm the pack offers, behind one streaming interface. Libraries load on first use:
// @noble/hashes (pure JS, audited) for SHA-2 truncated variants, SHA-3/Keccak and RIPEMD-160;
// hash-wasm (WASM) for Whirlpool and MD4; MD2 and Adler-32 are in ./legacy.
import { Adler32, Md2 } from "./legacy";

export type Hasher = { update(d: Uint8Array): unknown; digest(): Uint8Array };
export type AlgoId =
  | "md2"
  | "md4"
  | "ntlm"
  | "ripemd160"
  | "whirlpool"
  | "adler32"
  | "sha224"
  | "sha512-224"
  | "sha512-256"
  | "sha3-224"
  | "sha3-256"
  | "sha3-384"
  | "sha3-512"
  | "keccak-224"
  | "keccak-256"
  | "keccak-384"
  | "keccak-512";

export type AlgoSpec = { label: string; bits: number; blockLen: number; hmac: boolean };

export const ALGOS: Record<AlgoId, AlgoSpec> = {
  md2: { label: "MD2", bits: 128, blockLen: 16, hmac: true },
  md4: { label: "MD4", bits: 128, blockLen: 64, hmac: true },
  ntlm: { label: "NTLM", bits: 128, blockLen: 64, hmac: false },
  ripemd160: { label: "RIPEMD-160", bits: 160, blockLen: 64, hmac: true },
  whirlpool: { label: "Whirlpool", bits: 512, blockLen: 64, hmac: true },
  adler32: { label: "Adler-32", bits: 32, blockLen: 1, hmac: false },
  sha224: { label: "SHA-224", bits: 224, blockLen: 64, hmac: true },
  "sha512-224": { label: "SHA-512/224", bits: 224, blockLen: 128, hmac: true },
  "sha512-256": { label: "SHA-512/256", bits: 256, blockLen: 128, hmac: true },
  "sha3-224": { label: "SHA3-224", bits: 224, blockLen: 144, hmac: true },
  "sha3-256": { label: "SHA3-256", bits: 256, blockLen: 136, hmac: true },
  "sha3-384": { label: "SHA3-384", bits: 384, blockLen: 104, hmac: true },
  "sha3-512": { label: "SHA3-512", bits: 512, blockLen: 72, hmac: true },
  "keccak-224": { label: "Keccak-224", bits: 224, blockLen: 144, hmac: true },
  "keccak-256": { label: "Keccak-256", bits: 256, blockLen: 136, hmac: true },
  "keccak-384": { label: "Keccak-384", bits: 384, blockLen: 104, hmac: true },
  "keccak-512": { label: "Keccak-512", bits: 512, blockLen: 72, hmac: true },
};

/** A factory that makes a fresh, independent hasher instance. */
export type Factory = () => Promise<Hasher>;

const cache = new Map<AlgoId, Promise<Factory>>();

type Noble = { create(): { update(d: Uint8Array): unknown; digest(): Uint8Array } };
const noble = (h: Noble): Factory => async () => h.create();

type Wasm = { update(d: Uint8Array): unknown; digest(t: "binary"): Uint8Array };
const wasm =
  (make: () => Promise<Wasm>): Factory =>
  async () => {
    // hash-wasm caches the compiled module, so each new instance is cheap.
    const h = await make();
    return { update: (d) => h.update(d), digest: () => h.digest("binary") };
  };

function load(id: AlgoId): Promise<Factory> {
  switch (id) {
    case "md2":
      return Promise.resolve(async () => new Md2());
    case "adler32":
      return Promise.resolve(async () => new Adler32());
    case "md4":
    case "ntlm":
      return import("hash-wasm").then((w) => wasm(w.createMD4));
    case "whirlpool":
      return import("hash-wasm").then((w) => wasm(w.createWhirlpool));
    case "ripemd160":
      return import("@noble/hashes/legacy.js").then((m) => noble(m.ripemd160));
    case "sha224":
      return import("@noble/hashes/sha2.js").then((m) => noble(m.sha224));
    case "sha512-224":
      return import("@noble/hashes/sha2.js").then((m) => noble(m.sha512_224));
    case "sha512-256":
      return import("@noble/hashes/sha2.js").then((m) => noble(m.sha512_256));
    default:
      return import("@noble/hashes/sha3.js").then((m) => {
        const map = { "sha3-224": m.sha3_224, "sha3-256": m.sha3_256, "sha3-384": m.sha3_384, "sha3-512": m.sha3_512, "keccak-224": m.keccak_224, "keccak-256": m.keccak_256, "keccak-384": m.keccak_384, "keccak-512": m.keccak_512 };
        return noble(map[id as keyof typeof map]);
      });
  }
}

export function factory(id: AlgoId): Promise<Factory> {
  let p = cache.get(id);
  if (!p) {
    p = load(id);
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

/** NTLM hashes the password as UTF-16LE, not UTF-8. */
export function utf16le(s: string) {
  const out = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    out[i * 2] = c & 0xff;
    out[i * 2 + 1] = c >>> 8;
  }
  return out;
}

/**
 * Streaming HMAC (RFC 2104) over any hash: H((K ^ opad) || H((K ^ ipad) || m)).
 * Keys longer than the block are hashed first.
 */
export async function hmac(make: Factory, blockLen: number, key: Uint8Array): Promise<Hasher> {
  let k = key;
  if (k.length > blockLen) {
    const h = await make();
    h.update(k);
    k = h.digest();
  }
  const ipad = new Uint8Array(blockLen).fill(0x36);
  const opad = new Uint8Array(blockLen).fill(0x5c);
  for (let i = 0; i < k.length; i++) {
    ipad[i] ^= k[i];
    opad[i] ^= k[i];
  }
  const inner = await make();
  const outer = await make();
  inner.update(ipad);
  outer.update(opad);
  return {
    update: (d: Uint8Array) => inner.update(d),
    digest() {
      outer.update(inner.digest());
      return outer.digest();
    },
  };
}

/** A new hasher for an algorithm, keyed (HMAC) when a key is given and the algorithm supports it. */
export async function create(id: AlgoId, key?: Uint8Array | null): Promise<Hasher> {
  const make = await factory(id);
  return key && ALGOS[id].hmac ? hmac(make, ALGOS[id].blockLen, key) : make();
}

/** One-shot digest. */
export async function digest(id: AlgoId, data: Uint8Array, key?: Uint8Array | null): Promise<Uint8Array> {
  const h = await create(id, key);
  h.update(data);
  return h.digest();
}

export const toHex = (b: Uint8Array, upper = false) => {
  let s = "";
  for (const x of b) s += x.toString(16).padStart(2, "0");
  return upper ? s.toUpperCase() : s;
};

export function fromHex(s: string): Uint8Array | null {
  const h = s.replace(/^0x/i, "").replace(/[\s:,-]/g, "");
  if (h.length % 2 || /[^0-9a-f]/i.test(h)) return null;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function toB64(b: Uint8Array, url = false) {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  const r = btoa(s);
  return url ? r.replace(/\+/g, "-").replace(/\//g, "_") : r;
}

export function fromB64(s: string): Uint8Array | null {
  try {
    const clean = s.replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(clean + "=".repeat((4 - (clean.length % 4)) % 4));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}
