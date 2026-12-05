// Key pair generation with Web Crypto plus OpenSSH / PEM / PKCS#1 / JWK encoders.

import { concat, fromB64, toB64, utf8, wrap } from "./bytes";
import { md5 } from "./hash";

export type KeyAlg = "ed25519" | "ecdsa-p256" | "ecdsa-p384" | "ecdsa-p521" | "rsa-2048" | "rsa-3072" | "rsa-4096";

export type KeyOut = {
  alg: KeyAlg;
  sshType: string;
  bits: number;
  opensshPublic: string;
  opensshPrivate: string;
  spkiPem: string;
  pkcs8Pem: string;
  pkcs1PrivatePem?: string;
  pkcs1PublicPem?: string;
  jwkPublic: string;
  jwkPrivate: string;
  fingerprintSha256: string;
  fingerprintMd5: string;
};

const CURVES = { "ecdsa-p256": ["P-256", "nistp256", 256], "ecdsa-p384": ["P-384", "nistp384", 384], "ecdsa-p521": ["P-521", "nistp521", 521] } as const;

/* ---- SSH wire format ---- */
const u32 = (n: number) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const sshString = (b: Uint8Array | string) => {
  const x = typeof b === "string" ? utf8(b) : b;
  return concat([u32(x.length), x]);
};
function mpint(b: Uint8Array) {
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++;
  let x = b.subarray(i);
  if (x[0] & 0x80) x = concat([new Uint8Array([0]), x]);
  return sshString(x);
}
const b64u = (s: string) => fromB64(s);

export function pem(label: string, der: Uint8Array) {
  return `-----BEGIN ${label}-----\n${wrap(toB64(der), 64)}\n-----END ${label}-----\n`;
}

/* ---- minimal DER reader (for PKCS#1 extraction) ---- */
function tlv(b: Uint8Array, o: number) {
  const tag = b[o];
  let len = b[o + 1];
  let start = o + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[o + 2 + i];
    start += n;
  }
  return { tag, start, end: start + len };
}

/** PKCS#8 PrivateKeyInfo -> inner RSAPrivateKey (PKCS#1). */
function pkcs8ToPkcs1(der: Uint8Array) {
  const seq = tlv(der, 0);
  const ver = tlv(der, seq.start);
  const alg = tlv(der, ver.end);
  const oct = tlv(der, alg.end);
  return der.slice(oct.start, oct.end);
}

/** SubjectPublicKeyInfo -> inner RSAPublicKey (PKCS#1). */
function spkiToPkcs1(der: Uint8Array) {
  const seq = tlv(der, 0);
  const alg = tlv(der, seq.start);
  const bits = tlv(der, alg.end);
  return der.slice(bits.start + 1, bits.end); // skip "unused bits" byte
}

function checkSupport(alg: KeyAlg): AlgorithmIdentifier | RsaHashedKeyGenParams | EcKeyGenParams {
  if (alg === "ed25519") return { name: "Ed25519" };
  if (alg.startsWith("ecdsa")) return { name: "ECDSA", namedCurve: CURVES[alg as keyof typeof CURVES][0] };
  return { name: "RSASSA-PKCS1-v1_5", modulusLength: +alg.slice(4), publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };
}

export class UnsupportedError extends Error {}

export async function generateKeyPair(alg: KeyAlg, comment = ""): Promise<KeyOut> {
  let pair: CryptoKeyPair;
  try {
    pair = (await crypto.subtle.generateKey(checkSupport(alg), true, ["sign", "verify"])) as CryptoKeyPair;
  } catch (e) {
    if (alg === "ed25519") throw new UnsupportedError("Ed25519");
    throw e;
  }
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", pair.publicKey));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);

  let sshType: string;
  let pubBlob: Uint8Array;
  let privPart: Uint8Array;
  let bits: number;
  const pubJwk: JsonWebKey = { kty: jwk.kty };

  if (alg === "ed25519") {
    sshType = "ssh-ed25519";
    bits = 256;
    const pub = b64u(jwk.x!);
    const seed = b64u(jwk.d!);
    pubBlob = concat([sshString(sshType), sshString(pub)]);
    privPart = concat([sshString(sshType), sshString(pub), sshString(concat([seed, pub]))]);
    Object.assign(pubJwk, { crv: "Ed25519", x: jwk.x });
  } else if (alg.startsWith("ecdsa")) {
    const [, curve, size] = CURVES[alg as keyof typeof CURVES];
    sshType = `ecdsa-sha2-${curve}`;
    bits = size;
    const q = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    pubBlob = concat([sshString(sshType), sshString(curve), sshString(q)]);
    privPart = concat([sshString(sshType), sshString(curve), sshString(q), mpint(b64u(jwk.d!))]);
    Object.assign(pubJwk, { crv: jwk.crv, x: jwk.x, y: jwk.y });
  } else {
    sshType = "ssh-rsa";
    bits = +alg.slice(4);
    const [n, e, d, p, q, qi] = [jwk.n!, jwk.e!, jwk.d!, jwk.p!, jwk.q!, jwk.qi!].map(b64u);
    pubBlob = concat([sshString(sshType), mpint(e), mpint(n)]);
    privPart = concat([sshString(sshType), mpint(n), mpint(e), mpint(d), mpint(qi), mpint(p), mpint(q)]);
    Object.assign(pubJwk, { n: jwk.n, e: jwk.e });
  }

  // openssh-key-v1, unencrypted
  const check = crypto.getRandomValues(new Uint8Array(4));
  let priv = concat([check, check, privPart, sshString(comment)]);
  const padLen = (8 - (priv.length % 8)) % 8;
  priv = concat([priv, Uint8Array.from({ length: padLen }, (_, i) => i + 1)]);
  const file = concat([utf8("openssh-key-v1\0"), sshString("none"), sshString("none"), sshString(""), u32(1), sshString(pubBlob), sshString(priv)]);

  const fp = new Uint8Array(await crypto.subtle.digest("SHA-256", pubBlob as BufferSource));
  const privJwk: JsonWebKey = { ...jwk };
  delete privJwk.key_ops;
  delete privJwk.ext;
  delete privJwk.alg;

  return {
    alg,
    sshType,
    bits,
    opensshPublic: `${sshType} ${toB64(pubBlob)}${comment ? " " + comment : ""}`,
    opensshPrivate: `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrap(toB64(file), 70)}\n-----END OPENSSH PRIVATE KEY-----\n`,
    spkiPem: pem("PUBLIC KEY", spki),
    pkcs8Pem: pem("PRIVATE KEY", pkcs8),
    pkcs1PrivatePem: sshType === "ssh-rsa" ? pem("RSA PRIVATE KEY", pkcs8ToPkcs1(pkcs8)) : undefined,
    pkcs1PublicPem: sshType === "ssh-rsa" ? pem("RSA PUBLIC KEY", spkiToPkcs1(spki)) : undefined,
    jwkPublic: JSON.stringify(pubJwk, null, 2),
    jwkPrivate: JSON.stringify(privJwk, null, 2),
    fingerprintSha256: "SHA256:" + toB64(fp).replace(/=+$/, ""),
    fingerprintMd5: "MD5:" + Array.from(md5(pubBlob), (x) => x.toString(16).padStart(2, "0")).join(":"),
  };
}

/** True when this browser can create Ed25519 keys (Chrome 137+, Firefox 129+, Safari 17+). */
export async function supportsEd25519() {
  try {
    await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"]);
    return true;
  } catch {
    return false;
  }
}
