// Fernet (https://github.com/fernet/spec): AES-128-CBC with PKCS#7 padding, authenticated with HMAC-SHA256.
// Key: 32 bytes, URL-safe Base64. First 16 bytes sign, last 16 bytes encrypt.
// Token: 0x80 | timestamp (8 bytes, big-endian seconds) | IV (16) | ciphertext | HMAC (32), URL-safe Base64.
// Everything runs on Web Crypto.

export type FernetError = "key" | "base64" | "short" | "version" | "hmac" | "expired" | "future" | "decrypt";
export class FernetFail extends Error {
  constructor(public code: FernetError) {
    super(code);
  }
}

const b64url = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_");
};

function unb64url(s: string): Uint8Array {
  const clean = s.trim().replace(/\s/g, "");
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(clean)) throw new FernetFail("base64");
  const std = clean.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
  try {
    const bin = atob(std + "=".repeat((4 - (std.length % 4)) % 4));
    return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
  } catch {
    throw new FernetFail("base64");
  }
}

export function generateKey() {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export function parseKey(key: string) {
  let raw: Uint8Array;
  try {
    raw = unb64url(key);
  } catch {
    throw new FernetFail("key");
  }
  if (raw.length !== 32) throw new FernetFail("key");
  return { sign: raw.slice(0, 16), enc: raw.slice(16) };
}

const hmacKey = (k: Uint8Array, use: KeyUsage) => crypto.subtle.importKey("raw", k as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, [use]);
const aesKey = (k: Uint8Array, use: KeyUsage) => crypto.subtle.importKey("raw", k as BufferSource, { name: "AES-CBC" }, false, [use]);

/** Encrypt bytes. `time` (seconds) and `iv` are only for reproducing test vectors; normally leave them out. */
export async function encrypt(key: string, data: Uint8Array, opts: { time?: number; iv?: Uint8Array } = {}) {
  const k = parseKey(key);
  const iv = opts.iv ?? crypto.getRandomValues(new Uint8Array(16));
  const time = opts.time ?? Math.floor(Date.now() / 1000);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv as BufferSource }, await aesKey(k.enc, "encrypt"), data as BufferSource));
  const body = new Uint8Array(1 + 8 + 16 + ct.length);
  body[0] = 0x80;
  new DataView(body.buffer).setBigUint64(1, BigInt(time));
  body.set(iv, 9);
  body.set(ct, 25);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(k.sign, "sign"), body as BufferSource));
  const token = new Uint8Array(body.length + 32);
  token.set(body);
  token.set(mac, body.length);
  return b64url(token);
}

export type TokenInfo = { version: number; time: number; iv: Uint8Array; ciphertext: Uint8Array; hmac: Uint8Array; body: Uint8Array };

/** Split a token into its fields without checking anything that needs the key. */
export function inspect(token: string): TokenInfo {
  const raw = unb64url(token);
  if (raw.length < 1 + 8 + 16 + 16 + 32 || (raw.length - 57) % 16 !== 0) throw new FernetFail("short");
  const time = Number(new DataView(raw.buffer, raw.byteOffset).getBigUint64(1));
  return { version: raw[0], time, iv: raw.slice(9, 25), ciphertext: raw.slice(25, raw.length - 32), hmac: raw.slice(raw.length - 32), body: raw.slice(0, raw.length - 32) };
}

/**
 * Verify and decrypt. `ttl` (seconds) rejects tokens older than that; tokens more than 60 s in the future are
 * rejected as the reference implementation does. `now` (seconds) is for test vectors.
 */
export async function decrypt(key: string, token: string, opts: { ttl?: number | null; now?: number } = {}) {
  const k = parseKey(key);
  const info = inspect(token);
  if (info.version !== 0x80) throw new FernetFail("version");
  const ok = await crypto.subtle.verify("HMAC", await hmacKey(k.sign, "verify"), info.hmac as BufferSource, info.body as BufferSource);
  if (!ok) throw new FernetFail("hmac");
  const now = opts.now ?? Math.floor(Date.now() / 1000);
  if (opts.ttl != null && info.time + opts.ttl < now) throw new FernetFail("expired");
  if (opts.ttl != null && info.time > now + 60) throw new FernetFail("future");
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-CBC", iv: info.iv as BufferSource }, await aesKey(k.enc, "decrypt"), info.ciphertext as BufferSource);
    return { data: new Uint8Array(pt), info };
  } catch {
    throw new FernetFail("decrypt");
  }
}
