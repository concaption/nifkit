// PKCS#12 (.p12 / .pfx) writer: AES-256-CBC + PBKDF2-HMAC-SHA256 for the key and certificates,
// HMAC-SHA256 integrity MAC (the OpenSSL 3 default layout). Also turns PKCS#1 / SEC1 / encrypted
// PKCS#8 private keys into plain PKCS#8.
import { bmp, concat, content, ctx, digest, int, nul, octets, oid, parse, pemBlocks, readInt, readOid, seq, set, b64ToBytes, type Node } from "./asn1";

const ITER = 2048;

function rand(n: number) {
  return crypto.getRandomValues(new Uint8Array(n));
}

async function pbkdf2(pass: Uint8Array, salt: Uint8Array, iter: number, len: number, hash: string) {
  const base = await crypto.subtle.importKey("raw", pass as BufferSource, "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt as BufferSource, iterations: iter, hash }, base, len * 8));
}

async function pbes2Encrypt(password: string, data: Uint8Array) {
  const salt = rand(16);
  const iv = rand(16);
  const keyBytes = await pbkdf2(new TextEncoder().encode(password), salt, ITER, 32, "SHA-256");
  const key = await crypto.subtle.importKey("raw", keyBytes as BufferSource, "AES-CBC", false, ["encrypt"]);
  const enc = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv as BufferSource }, key, data as BufferSource));
  const algId = seq(
    oid("1.2.840.113549.1.5.13"),
    seq(seq(oid("1.2.840.113549.1.5.12"), seq(octets(salt), int(ITER), seq(oid("1.2.840.113549.2.9"), nul()))), seq(oid("2.16.840.1.101.3.4.1.42"), octets(iv))),
  );
  return { algId, enc };
}

/** RFC 7292 appendix B.2 key derivation (SHA-256: u = 32, v = 64). */
async function p12kdf(password: string, salt: Uint8Array, id: number, iter: number, n: number) {
  const u = 32;
  const v = 64;
  const pw = new Uint8Array(password.length * 2 + 2);
  for (let i = 0; i < password.length; i++) {
    pw[i * 2] = password.charCodeAt(i) >> 8;
    pw[i * 2 + 1] = password.charCodeAt(i) & 0xff;
  }
  const D = new Uint8Array(v).fill(id);
  const fill = (src: Uint8Array) => {
    const len = src.length ? v * Math.ceil(src.length / v) : 0;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) out[i] = src[i % src.length];
    return out;
  };
  const I = concat(fill(salt), fill(pw));
  const out = new Uint8Array(n);
  let produced = 0;
  while (produced < n) {
    let A = await digest("SHA-256", concat(D, I));
    for (let r = 1; r < iter; r++) A = await digest("SHA-256", A);
    out.set(A.subarray(0, Math.min(u, n - produced)), produced);
    produced += u;
    if (produced >= n) break;
    const B = new Uint8Array(v);
    for (let i = 0; i < v; i++) B[i] = A[i % u];
    for (let j = 0; j < I.length; j += v) {
      let carry = 1;
      for (let k = v - 1; k >= 0; k--) {
        const s = I[j + k] + B[k] + carry;
        I[j + k] = s & 0xff;
        carry = s >> 8;
      }
    }
  }
  return out;
}

const attr = (o: string, value: Uint8Array) => seq(oid(o), set(value));

export async function buildPfx(opts: { keyPkcs8: Uint8Array; certs: Uint8Array[]; password: string; friendlyName?: string }) {
  const [leaf, ...chain] = opts.certs;
  const localKeyId = await digest("SHA-1", leaf);
  const attrs = (withName: boolean) => set(attr("1.2.840.113549.1.9.21", octets(localKeyId)), ...(withName && opts.friendlyName ? [attr("1.2.840.113549.1.9.20", bmp(opts.friendlyName))] : []));
  const certBag = (der: Uint8Array, isLeaf: boolean) =>
    seq(oid("1.2.840.113549.1.12.10.1.3"), ctx(0, true, seq(oid("1.2.840.113549.1.9.22.1"), ctx(0, true, octets(der)))), ...(isLeaf ? [attrs(true)] : []));
  const certContents = seq(certBag(leaf, true), ...chain.map((c) => certBag(c, false)));
  const ce = await pbes2Encrypt(opts.password, certContents);
  const certInfo = seq(oid("1.2.840.113549.1.7.6"), ctx(0, true, seq(int(0), seq(oid("1.2.840.113549.1.7.1"), ce.algId, ctx(0, false, ce.enc)))));
  const ke = await pbes2Encrypt(opts.password, opts.keyPkcs8);
  const keyBag = seq(oid("1.2.840.113549.1.12.10.1.2"), ctx(0, true, seq(ke.algId, octets(ke.enc))), attrs(true));
  const keyInfo = seq(oid("1.2.840.113549.1.7.1"), ctx(0, true, octets(seq(keyBag))));
  const authSafe = seq(certInfo, keyInfo);
  const macSalt = rand(16);
  const macKey = await p12kdf(opts.password, macSalt, 3, ITER, 32);
  const hk = await crypto.subtle.importKey("raw", macKey as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", hk, authSafe as BufferSource));
  const macData = seq(seq(seq(oid("2.16.840.1.101.3.4.2.1"), nul()), octets(mac)), octets(macSalt), int(ITER));
  return seq(int(3), seq(oid("1.2.840.113549.1.7.1"), ctx(0, true, octets(authSafe))), macData);
}

// ---- private key input ----------------------------------------------------------------------------------
const AES: Record<string, number> = { "2.16.840.1.101.3.4.1.2": 16, "2.16.840.1.101.3.4.1.22": 24, "2.16.840.1.101.3.4.1.42": 32 };
const PRF: Record<string, string> = { "1.2.840.113549.2.7": "SHA-1", "1.2.840.113549.2.9": "SHA-256", "1.2.840.113549.2.10": "SHA-384", "1.2.840.113549.2.11": "SHA-512" };

async function decryptPkcs8(der: Uint8Array, password: string) {
  const root = parse(der);
  const [alg, data] = root.children!;
  if (readOid(alg.children![0]) !== "1.2.840.113549.1.5.13") throw new Error("ENCRYPTED_UNSUPPORTED");
  const [kdf, encScheme] = alg.children![1].children!;
  const kp = kdf.children![1].children!;
  const salt = content(kp[0]);
  const iter = Number(readInt(kp[1]));
  const prfNode = kp.find((x: Node) => x.num === 16);
  const hash = prfNode ? PRF[readOid(prfNode.children![0])] : "SHA-1";
  const encOid = readOid(encScheme.children![0]);
  const len = AES[encOid];
  if (!len || !hash) throw new Error("ENCRYPTED_UNSUPPORTED");
  const iv = content(encScheme.children![1]);
  const keyBytes = await pbkdf2(new TextEncoder().encode(password), salt, iter, len, hash);
  const key = await crypto.subtle.importKey("raw", keyBytes as BufferSource, "AES-CBC", false, ["decrypt"]);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-CBC", iv: iv as BufferSource }, key, content(data) as BufferSource));
  } catch {
    throw new Error("BAD_KEY_PASSWORD");
  }
}

/** Any PEM private key to PKCS#8 DER. Throws Error("NO_KEY" | "ENCRYPTED_UNSUPPORTED" | "BAD_KEY_PASSWORD" | "LEGACY_ENCRYPTED"). */
export async function toPkcs8(text: string, password: string): Promise<Uint8Array> {
  const blocks = pemBlocks(text).filter((b) => /PRIVATE KEY/.test(b.label));
  if (!blocks.length) {
    const t = text.trim();
    if (!t) throw new Error("NO_KEY");
    return b64ToBytes(t);
  }
  const b = blocks[0];
  if (/Proc-Type:\s*4,ENCRYPTED/.test(text)) throw new Error("LEGACY_ENCRYPTED");
  if (b.label === "PRIVATE KEY") return b.der;
  if (b.label === "ENCRYPTED PRIVATE KEY") return decryptPkcs8(b.der, password);
  if (b.label === "RSA PRIVATE KEY") return seq(int(0), seq(oid("1.2.840.113549.1.1.1"), nul()), octets(b.der));
  if (b.label === "EC PRIVATE KEY") {
    const sec1 = parse(b.der);
    const params = sec1.children!.find((x) => x.cls === 2 && x.num === 0);
    if (!params) throw new Error("NO_KEY");
    const curve = readOid(params.children![0]);
    return seq(int(0), seq(oid("1.2.840.10045.2.1"), oid(curve)), octets(b.der));
  }
  throw new Error("NO_KEY");
}

/** Public key parameters of a PKCS#8 key as JWK (for matching with a certificate). */
export async function jwkOfPkcs8(pkcs8: Uint8Array): Promise<JsonWebKey | null> {
  const algOid = readOid(parse(pkcs8).children![1].children![0]);
  const tries: (RsaHashedImportParams | EcKeyImportParams | { name: string })[] =
    algOid === "1.2.840.113549.1.1.1"
      ? [{ name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }]
      : algOid === "1.2.840.10045.2.1"
        ? [{ name: "ECDSA", namedCurve: "P-256" }, { name: "ECDSA", namedCurve: "P-384" }, { name: "ECDSA", namedCurve: "P-521" }]
        : algOid === "1.3.101.112"
          ? [{ name: "Ed25519" }]
          : [];
  for (const a of tries) {
    try {
      const k = await crypto.subtle.importKey("pkcs8", pkcs8 as BufferSource, a, true, ["sign"]);
      return await crypto.subtle.exportKey("jwk", k);
    } catch {
      /* next */
    }
  }
  return null;
}

export async function jwkOfSpki(spki: Uint8Array, algorithm: string, curve?: string): Promise<JsonWebKey | null> {
  try {
    const a = algorithm === "RSA" ? { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } : algorithm === "EC" ? { name: "ECDSA", namedCurve: curve! } : { name: algorithm };
    const k = await crypto.subtle.importKey("spki", spki as BufferSource, a, true, ["verify"]);
    return await crypto.subtle.exportKey("jwk", k);
  } catch {
    return null;
  }
}
