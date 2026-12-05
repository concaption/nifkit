// JWS (JWT) parsing and signature verification with WebCrypto. Keys: HMAC secret, PEM SPKI,
// PEM RSA PUBLIC KEY, PEM certificate, JWK or a JWKS set (matched by kid).
import { b64ToBytes, concat, int, nul, oid, parse, pemBlocks, seq, bitString } from "./asn1";
import { parseCert } from "./x509";

export type Jwt = { header: Record<string, unknown>; payload: Record<string, unknown> | null; payloadText: string; signature: Uint8Array; signingInput: Uint8Array; parts: string[] };

export function b64urlText(s: string) {
  return new TextDecoder().decode(b64ToBytes(s));
}

export function parseJwt(token: string): Jwt {
  const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
  if (parts.length !== 3) throw new Error(parts.length === 5 ? "JWE" : "PARTS");
  let header: Record<string, unknown>;
  try {
    header = JSON.parse(b64urlText(parts[0]));
  } catch {
    throw new Error("HEADER");
  }
  const payloadText = b64urlText(parts[1]);
  let payload: Record<string, unknown> | null = null;
  try {
    const p = JSON.parse(payloadText);
    payload = p && typeof p === "object" && !Array.isArray(p) ? p : null;
  } catch {
    payload = null;
  }
  return { header, payload, payloadText, signature: b64ToBytes(parts[2]), signingInput: new TextEncoder().encode(`${parts[0]}.${parts[1]}`), parts };
}

type Params = { import: RsaHashedImportParams | EcKeyImportParams | HmacImportParams | Algorithm; verify: AlgorithmIdentifier | RsaPssParams | EcdsaParams; kty: string; crv?: string };
export function algParams(alg: string): Params | null {
  const m = /^(HS|RS|PS|ES)(256|384|512)$/.exec(alg);
  if (m) {
    const hash = `SHA-${m[2]}`;
    if (m[1] === "HS") return { import: { name: "HMAC", hash }, verify: "HMAC", kty: "oct" };
    if (m[1] === "RS") return { import: { name: "RSASSA-PKCS1-v1_5", hash }, verify: "RSASSA-PKCS1-v1_5", kty: "RSA" };
    if (m[1] === "PS") return { import: { name: "RSA-PSS", hash }, verify: { name: "RSA-PSS", saltLength: Number(m[2]) / 8 }, kty: "RSA" };
    const crv = m[2] === "512" ? "P-521" : `P-${m[2]}`;
    return { import: { name: "ECDSA", namedCurve: crv }, verify: { name: "ECDSA", hash }, kty: "EC", crv };
  }
  if (alg === "EdDSA" || alg === "Ed25519") return { import: { name: "Ed25519" }, verify: { name: "Ed25519" }, kty: "OKP", crv: "Ed25519" };
  return null;
}

export type KeyKind = "secret" | "pem" | "cert" | "jwk" | "jwks" | "none";
export function keyKind(text: string): KeyKind {
  const t = text.trim();
  if (!t) return "none";
  if (/-----BEGIN CERTIFICATE-----/.test(t)) return "cert";
  if (/-----BEGIN [A-Z ]*PUBLIC KEY-----/.test(t)) return "pem";
  if (t.startsWith("{")) {
    try {
      const j = JSON.parse(t);
      if (Array.isArray(j.keys)) return "jwks";
      if (j.kty) return "jwk";
    } catch {
      /* secret */
    }
  }
  return "secret";
}

function spkiFromPem(text: string): Uint8Array {
  const blocks = pemBlocks(text);
  const cert = blocks.find((b) => b.label === "CERTIFICATE");
  if (cert) return parseCert(cert.der).key.spki;
  const pk = blocks.find((b) => b.label === "PUBLIC KEY");
  if (pk) return pk.der;
  const rsa = blocks.find((b) => b.label === "RSA PUBLIC KEY");
  if (rsa) return seq(seq(oid("1.2.840.113549.1.1.1"), nul()), bitString(rsa.der));
  if (blocks.some((b) => /PRIVATE/.test(b.label))) throw new Error("PRIVATE");
  throw new Error("KEY");
}

export type VerifyResult = { ok: boolean; usedKid?: string; note?: string };

export async function verifyJws(jwt: Jwt, keyText: string, secretB64: boolean): Promise<VerifyResult> {
  const alg = String(jwt.header.alg ?? "");
  if (alg.toLowerCase() === "none") throw new Error("NONE");
  const p = algParams(alg);
  if (!p) throw new Error("ALG");
  const kind = keyKind(keyText);
  const sig = jwt.signature as BufferSource;
  const data = jwt.signingInput as BufferSource;
  if (p.kty === "oct") {
    if (kind !== "secret" && kind !== "jwk") throw new Error("CONFUSION");
    let raw: Uint8Array;
    if (kind === "jwk") raw = b64ToBytes(String(JSON.parse(keyText).k ?? ""));
    else raw = secretB64 ? b64ToBytes(keyText.trim()) : new TextEncoder().encode(keyText);
    if (!raw.length) throw new Error("EMPTY");
    const k = await crypto.subtle.importKey("raw", raw as BufferSource, p.import, false, ["verify"]);
    return { ok: await crypto.subtle.verify(p.verify, k, sig, data) };
  }
  if (kind === "secret") throw new Error("NEED_PUBLIC");
  if (kind === "jwk" || kind === "jwks") {
    const j = JSON.parse(keyText);
    let list: JsonWebKey[] = kind === "jwks" ? j.keys : [j];
    const kid = jwt.header.kid as string | undefined;
    if (kind === "jwks" && kid) {
      const byKid = list.filter((k) => (k as { kid?: string }).kid === kid);
      if (!byKid.length) throw new Error("NO_KID");
      list = byKid;
    }
    list = list.filter((k) => k.kty === p.kty && (!p.crv || !k.crv || k.crv === p.crv));
    if (!list.length) throw new Error("NO_MATCHING_KEY");
    for (const jwk of list) {
      try {
        const { d: _d, p: _p, q: _q, dp: _dp, dq: _dq, qi: _qi, key_ops: _ko, use: _use, ...pub } = jwk as JsonWebKey & Record<string, unknown>;
        const k = await crypto.subtle.importKey("jwk", { ...pub, ext: true } as JsonWebKey, p.import, false, ["verify"]);
        if (await crypto.subtle.verify(p.verify, k, sig, data)) return { ok: true, usedKid: (jwk as { kid?: string }).kid };
      } catch {
        /* try next */
      }
    }
    return { ok: false };
  }
  const spki = spkiFromPem(keyText);
  const k = await crypto.subtle.importKey("spki", spki as BufferSource, p.import, false, ["verify"]);
  return { ok: await crypto.subtle.verify(p.verify, k, sig, data) };
}

export { concat, int, parse };
