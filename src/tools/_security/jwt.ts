// JWT parsing and signature verification with Web Crypto. No network, no libraries.
import { toB64Url } from "./random";

export type Parsed = { header: Record<string, unknown>; payload: Record<string, unknown> | null; payloadText: string; signature: Uint8Array<ArrayBuffer>; signingInput: string; parts: number };

export class JwtError extends Error {}

export function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const clean = s.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  if (!/^[A-Za-z0-9+/]*$/.test(clean)) throw new JwtError("base64");
  const bin = atob(clean.padEnd(clean.length + ((4 - (clean.length % 4)) % 4), "="));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

const utf8 = (u: Uint8Array) => new TextDecoder().decode(u);

export function parseJwt(raw: string): Parsed {
  const token = raw.trim().replace(/^Bearer\s+/i, "").replace(/\s+/g, "");
  const parts = token.split(".");
  if (parts.length === 5) throw new JwtError("jwe");
  if (parts.length !== 3) throw new JwtError("parts");
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(utf8(b64urlBytes(parts[0])));
  } catch {
    throw new JwtError("header");
  }
  if (!header || typeof header !== "object" || Array.isArray(header)) throw new JwtError("header");
  let payloadText: string;
  try {
    payloadText = utf8(b64urlBytes(parts[1]));
  } catch {
    throw new JwtError("payload");
  }
  let payload: Record<string, unknown> | null = null;
  try {
    const p = JSON.parse(payloadText);
    if (p && typeof p === "object" && !Array.isArray(p)) payload = p;
  } catch {
    /* non-JSON payload (allowed by JWS, unusual for JWT) */
  }
  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = b64urlBytes(parts[2]);
  } catch {
    throw new JwtError("signature");
  }
  return { header, payload, payloadText, signature, signingInput: `${parts[0]}.${parts[1]}`, parts: 3 };
}

const HASH: Record<string, string> = { "256": "SHA-256", "384": "SHA-384", "512": "SHA-512" };
const CURVE: Record<string, string> = { ES256: "P-256", ES384: "P-384", ES512: "P-521" };

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const m = pem.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (!m) throw new JwtError("key");
  if (m[1] !== "PUBLIC KEY") throw new JwtError(m[1].includes("CERTIFICATE") ? "cert" : m[1].includes("RSA PUBLIC") ? "pkcs1" : "key");
  return Uint8Array.from(atob(m[2].replace(/\s+/g, "")), (c) => c.charCodeAt(0));
}

/** Verify a JWS signature. `key` is the shared secret (HS*) or a PEM SPKI public key / JWK JSON (RS*, PS*, ES*, EdDSA). */
export async function verifyJwt(p: Parsed, key: string, secretIsBase64 = false): Promise<boolean> {
  const alg = String(p.header.alg ?? "");
  const data = new TextEncoder().encode(p.signingInput);
  if (alg === "none") throw new JwtError("none");
  const bits = alg.slice(2);
  if (alg.startsWith("HS")) {
    const hash = HASH[bits];
    if (!hash) throw new JwtError("alg");
    const raw = secretIsBase64 ? b64urlBytes(key.trim()) : new TextEncoder().encode(key);
    const k = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash }, false, ["verify"]);
    return crypto.subtle.verify("HMAC", k, p.signature, data);
  }
  let algo: RsaHashedImportParams | EcKeyImportParams | { name: string };
  let verifyAlgo: AlgorithmIdentifier | RsaPssParams | EcdsaParams;
  if (alg.startsWith("RS") && HASH[bits]) {
    algo = { name: "RSASSA-PKCS1-v1_5", hash: HASH[bits] };
    verifyAlgo = "RSASSA-PKCS1-v1_5";
  } else if (alg.startsWith("PS") && HASH[bits]) {
    algo = { name: "RSA-PSS", hash: HASH[bits] };
    verifyAlgo = { name: "RSA-PSS", saltLength: +bits / 8 };
  } else if (CURVE[alg]) {
    algo = { name: "ECDSA", namedCurve: CURVE[alg] };
    verifyAlgo = { name: "ECDSA", hash: HASH[bits] };
  } else if (alg === "EdDSA" || alg === "Ed25519") {
    algo = { name: "Ed25519" };
    verifyAlgo = "Ed25519";
  } else throw new JwtError("alg");
  const trimmed = key.trim();
  let k: CryptoKey;
  if (trimmed.startsWith("{")) {
    let jwk: JsonWebKey & { keys?: JsonWebKey[] };
    try {
      jwk = JSON.parse(trimmed);
    } catch {
      throw new JwtError("key");
    }
    // A JWKS: pick the key with the token's kid, else the first one.
    if (Array.isArray(jwk.keys)) jwk = (jwk.keys.find((x) => (x as { kid?: string }).kid === p.header.kid) ?? jwk.keys[0]) as JsonWebKey;
    if (!jwk) throw new JwtError("key");
    const pub: JsonWebKey = { ...jwk };
    delete pub.d;
    delete pub.alg;
    delete pub.key_ops;
    delete pub.use;
    k = await crypto.subtle.importKey("jwk", pub, algo, false, ["verify"]);
  } else {
    k = await crypto.subtle.importKey("spki", pemToDer(trimmed), algo, false, ["verify"]);
  }
  return crypto.subtle.verify(verifyAlgo, k, p.signature, data);
}

/** Seconds -> "2d 3h 4m 5s". */
export function span(sec: number): string {
  let s = Math.abs(Math.round(sec));
  const d = Math.floor(s / 86400);
  s -= d * 86400;
  const h = Math.floor(s / 3600);
  s -= h * 3600;
  const m = Math.floor(s / 60);
  s -= m * 60;
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`, `${s}s`].filter(Boolean).slice(0, 3).join(" ");
}

/** Example HS256 token for the "Try an example" button: issued now, valid for one hour. */
export const SAMPLE_SECRET = "your-256-bit-secret";
export async function sampleJwt(): Promise<string> {
  const enc = (o: unknown) => toB64Url(new TextEncoder().encode(JSON.stringify(o)));
  const now = Math.floor(Date.now() / 1000);
  const head = enc({ alg: "HS256", typ: "JWT" });
  const body = enc({ iss: "https://auth.example.com", sub: "user_8f2a41", aud: "api.example.com", name: "Ada Lovelace", email: "ada@example.com", roles: ["editor"], iat: now, nbf: now, exp: now + 3600, jti: "b7c1e0d2" });
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SAMPLE_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${toB64Url(sig)}`;
}
