// Build a PKCS#10 certificate signing request with a key pair made by WebCrypto.
import { bitString, bytesFromBigint, concat, ctx, ia5, int, nul, octets, oid, printable, seq, set, tlv, toPem, utf8, intBytes, parse } from "./asn1";

export type KeyType = "rsa2048" | "rsa3072" | "rsa4096" | "p256" | "p384" | "ed25519";
export type Hash = "SHA-256" | "SHA-384" | "SHA-512";
export type Subject = { CN?: string; O?: string; OU?: string; L?: string; ST?: string; C?: string; emailAddress?: string };

const ATTR: Record<keyof Subject, string> = { C: "2.5.4.6", ST: "2.5.4.8", L: "2.5.4.7", O: "2.5.4.10", OU: "2.5.4.11", CN: "2.5.4.3", emailAddress: "1.2.840.113549.1.9.1" };
const ORDER: (keyof Subject)[] = ["C", "ST", "L", "O", "OU", "CN", "emailAddress"];

export function encodeName(s: Subject): Uint8Array {
  const rdns: Uint8Array[] = [];
  for (const k of ORDER) {
    const v = s[k]?.trim();
    if (!v) continue;
    const val = k === "C" ? printable(v) : k === "emailAddress" ? ia5(v) : utf8(v);
    rdns.push(set(seq(oid(ATTR[k]), val)));
  }
  return seq(...rdns);
}

function ipBytes(s: string): Uint8Array | null {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) {
    const p = s.split(".").map(Number);
    return p.every((x) => x < 256) ? new Uint8Array(p) : null;
  }
  if (s.includes(":") && /^[0-9a-f:]+$/i.test(s)) {
    const [a, b = ""] = s.split("::");
    const head = a ? a.split(":") : [];
    const tail = s.includes("::") ? (b ? b.split(":") : []) : [];
    const groups = s.includes("::") ? [...head, ...Array(8 - head.length - tail.length).fill("0"), ...tail] : head;
    if (groups.length !== 8) return null;
    const out = new Uint8Array(16);
    groups.forEach((g, i) => {
      const v = parseInt(g || "0", 16);
      out[i * 2] = v >> 8;
      out[i * 2 + 1] = v & 0xff;
    });
    return out;
  }
  return null;
}

export function encodeSans(list: string[]): Uint8Array {
  return seq(
    ...list.map((s) => {
      const ip = ipBytes(s);
      if (ip) return tlv(0x87, ip);
      if (s.includes("@")) return tlv(0x81, new TextEncoder().encode(s));
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return tlv(0x86, new TextEncoder().encode(s));
      return tlv(0x82, new TextEncoder().encode(s));
    }),
  );
}

export type Usage = { serverAuth: boolean; clientAuth: boolean };

function extensions(sans: string[], usage: Usage, keyType: KeyType): Uint8Array {
  const exts: Uint8Array[] = [];
  if (sans.length) exts.push(seq(oid("2.5.29.17"), octets(encodeSans(sans))));
  // Key usage: digitalSignature (+ keyEncipherment for RSA).
  const ku = keyType.startsWith("rsa") ? new Uint8Array([0x05, 0xa0]) : new Uint8Array([0x07, 0x80]);
  exts.push(seq(oid("2.5.29.15"), tlv(0x01, new Uint8Array([0xff])), octets(tlv(0x03, ku))));
  const eku: Uint8Array[] = [];
  if (usage.serverAuth) eku.push(oid("1.3.6.1.5.5.7.3.1"));
  if (usage.clientAuth) eku.push(oid("1.3.6.1.5.5.7.3.2"));
  if (eku.length) exts.push(seq(oid("2.5.29.37"), octets(seq(...eku))));
  return seq(...exts);
}

const SIG_OID: Record<string, string> = {
  "rsa:SHA-256": "1.2.840.113549.1.1.11",
  "rsa:SHA-384": "1.2.840.113549.1.1.12",
  "rsa:SHA-512": "1.2.840.113549.1.1.13",
  "ec:SHA-256": "1.2.840.10045.4.3.2",
  "ec:SHA-384": "1.2.840.10045.4.3.3",
  "ec:SHA-512": "1.2.840.10045.4.3.4",
};

export async function generateKey(keyType: KeyType): Promise<CryptoKeyPair> {
  if (keyType.startsWith("rsa"))
    return (await crypto.subtle.generateKey(
      { name: "RSASSA-PKCS1-v1_5", modulusLength: Number(keyType.slice(3)), publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
      true,
      ["sign", "verify"],
    )) as CryptoKeyPair;
  if (keyType === "ed25519") return (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: keyType === "p256" ? "P-256" : "P-384" }, true, ["sign", "verify"])) as CryptoKeyPair;
}

export function rawToDerSig(raw: Uint8Array): Uint8Array {
  const h = raw.length / 2;
  return seq(int(raw.subarray(0, h)), int(raw.subarray(h)));
}

/** Signs with a WebCrypto private key. Returns the AlgorithmIdentifier and the signature bytes. */
export async function signWith(key: CryptoKey, keyType: KeyType, hash: Hash, data: Uint8Array) {
  if (keyType.startsWith("rsa")) {
    // The key was generated with SHA-256; re-import for another hash.
    let k = key;
    if (hash !== "SHA-256") {
      const pk = new Uint8Array(await crypto.subtle.exportKey("pkcs8", key));
      k = await crypto.subtle.importKey("pkcs8", pk as BufferSource, { name: "RSASSA-PKCS1-v1_5", hash }, false, ["sign"]);
    }
    const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, data as BufferSource));
    return { algId: seq(oid(SIG_OID[`rsa:${hash}`]), nul()), sig };
  }
  if (keyType === "ed25519") {
    const sig = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, key, data as BufferSource));
    return { algId: seq(oid("1.3.101.112")), sig };
  }
  const raw = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash }, key, data as BufferSource));
  return { algId: seq(oid(SIG_OID[`ec:${hash}`])), sig: rawToDerSig(raw) };
}

export async function buildCsr(opts: { subject: Subject; sans: string[]; keyType: KeyType; hash: Hash; usage: Usage; keys: CryptoKeyPair }) {
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", opts.keys.publicKey));
  const attrs = ctx(0, true, seq(oid("1.2.840.113549.1.9.14"), set(extensions(opts.sans, opts.usage, opts.keyType))));
  const info = seq(int(0), encodeName(opts.subject), spki, attrs);
  const { algId, sig } = await signWith(opts.keys.privateKey, opts.keyType, opts.hash, info);
  const der = seq(info, algId, bitString(sig));
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", opts.keys.privateKey));
  return { csrPem: toPem("CERTIFICATE REQUEST", der), keyPem: toPem("PRIVATE KEY", pkcs8), der, pkcs8 };
}

export { bytesFromBigint, concat, intBytes, parse };
