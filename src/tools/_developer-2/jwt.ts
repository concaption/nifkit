// JWT signing with WebCrypto for pack developer-2.

export const ALGS = ["HS256", "HS384", "HS512", "RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512", "EdDSA"] as const;
export type Alg = (typeof ALGS)[number];

export const isHmac = (a: Alg) => a.startsWith("HS");
const bits = (a: Alg) => (a.endsWith("384") ? 384 : a.endsWith("512") ? 512 : 256);
const hash = (a: Alg) => `SHA-${bits(a)}`;
export const curve = (a: Alg) => (a === "ES256" ? "P-256" : a === "ES384" ? "P-384" : "P-521");

export function b64url(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export const b64urlText = (s: string) => b64url(new TextEncoder().encode(s));

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "").padEnd(Math.ceil(s.replace(/\s+/g, "").length / 4) * 4, "="));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

export function fromHex(s: string): Uint8Array<ArrayBuffer> {
  const h = s.replace(/\s+|^0x/gi, "");
  if (!/^([0-9a-f]{2})*$/i.test(h)) throw new Error("hex");
  return new Uint8Array(h.match(/../g)?.map((x) => parseInt(x, 16)) ?? []);
}

function importParams(a: Alg): RsaHashedImportParams | EcKeyImportParams | Algorithm {
  if (a.startsWith("RS")) return { name: "RSASSA-PKCS1-v1_5", hash: hash(a) };
  if (a.startsWith("PS")) return { name: "RSA-PSS", hash: hash(a) };
  if (a.startsWith("ES")) return { name: "ECDSA", namedCurve: curve(a) };
  return { name: "Ed25519" };
}

function signParams(a: Alg): AlgorithmIdentifier | RsaPssParams | EcdsaParams {
  if (a.startsWith("RS")) return { name: "RSASSA-PKCS1-v1_5" };
  if (a.startsWith("PS")) return { name: "RSA-PSS", saltLength: bits(a) / 8 };
  if (a.startsWith("ES")) return { name: "ECDSA", hash: hash(a) };
  return { name: "Ed25519" };
}

// ---- minimal DER helpers to wrap PKCS#1 / SEC1 keys as PKCS#8 ----
function derLen(n: number) {
  if (n < 0x80) return [n];
  const out: number[] = [];
  while (n > 0) {
    out.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | out.length, ...out];
}
const der = (tag: number, body: number[]) => [tag, ...derLen(body.length), ...body];
const OID: Record<string, number[]> = {
  rsa: [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01],
  ec: [0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01],
  "P-256": [0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07],
  "P-384": [0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x22],
  "P-521": [0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x23],
};
function pkcs8(algId: number[], inner: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(der(0x30, [0x02, 0x01, 0x00, ...der(0x30, algId), ...der(0x04, Array.from(inner))]));
}

export type KeyError = "empty" | "format" | "type" | "unsupported";

/** Import a private key from PEM (PKCS#8, PKCS#1 RSA, SEC1 EC) or a JWK. Throws Error(KeyError). */
export async function importPrivate(text: string, a: Alg): Promise<CryptoKey> {
  const s = text.trim();
  if (!s) throw new Error("empty");
  const params = importParams(a);
  try {
    if (s.startsWith("{")) {
      const jwk = JSON.parse(s) as JsonWebKey;
      delete jwk.alg;
      delete jwk.key_ops;
      return await crypto.subtle.importKey("jwk", jwk, params, false, ["sign"]);
    }
    const m = s.match(/-----BEGIN ([A-Z ]+)-----([\s\S]+?)-----END \1-----/);
    if (!m) throw new Error("format");
    const body = fromB64(m[2]);
    let data: Uint8Array<ArrayBuffer>;
    if (m[1] === "PRIVATE KEY") data = body;
    else if (m[1] === "RSA PRIVATE KEY") data = pkcs8([...OID.rsa, 0x05, 0x00], body);
    else if (m[1] === "EC PRIVATE KEY") data = pkcs8([...OID.ec, ...OID[curve(a)]], body);
    else if (m[1].includes("PUBLIC")) throw new Error("type");
    else throw new Error("format");
    return await crypto.subtle.importKey("pkcs8", data, params, false, ["sign"]);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (["empty", "format", "type"].includes(msg)) throw e;
    if (a === "EdDSA" && /Unrecognized|not supported|NotSupported/i.test(String(e))) throw new Error("unsupported");
    throw new Error("format");
  }
}

export async function sign(a: Alg, header: object, payload: string, secret: Uint8Array<ArrayBuffer> | null, privateKey: string) {
  const input = `${b64urlText(JSON.stringify(header))}.${b64urlText(payload)}`;
  const data = new TextEncoder().encode(input);
  let sig: ArrayBuffer;
  if (isHmac(a)) {
    const key = await crypto.subtle.importKey("raw", secret ?? new Uint8Array(0), { name: "HMAC", hash: hash(a) }, false, ["sign"]);
    sig = await crypto.subtle.sign("HMAC", key, data);
  } else {
    const key = await importPrivate(privateKey, a);
    sig = await crypto.subtle.sign(signParams(a), key, data);
  }
  return `${input}.${b64url(new Uint8Array(sig))}`;
}

function pem(label: string, buf: ArrayBuffer) {
  const b = btoa(String.fromCharCode(...new Uint8Array(buf)));
  return `-----BEGIN ${label}-----\n${b.match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----\n`;
}

export async function generatePair(a: Alg, rsaBits: number) {
  let gen: RsaHashedKeyGenParams | EcKeyGenParams | Algorithm;
  if (a.startsWith("RS") || a.startsWith("PS")) gen = { name: a.startsWith("RS") ? "RSASSA-PKCS1-v1_5" : "RSA-PSS", modulusLength: rsaBits, publicExponent: new Uint8Array([1, 0, 1]), hash: hash(a) };
  else if (a.startsWith("ES")) gen = { name: "ECDSA", namedCurve: curve(a) };
  else gen = { name: "Ed25519" };
  const pair = (await crypto.subtle.generateKey(gen, true, ["sign", "verify"])) as CryptoKeyPair;
  const priv = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const pub = await crypto.subtle.exportKey("spki", pair.publicKey);
  const jwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
  delete jwk.key_ops;
  delete jwk.ext;
  return { privatePem: pem("PRIVATE KEY", priv), publicPem: pem("PUBLIC KEY", pub), publicJwk: JSON.stringify({ ...jwk, alg: a, use: "sig" }, null, 2) };
}

export function randomSecret(bytes: number) {
  return b64url(crypto.getRandomValues(new Uint8Array(bytes)));
}
