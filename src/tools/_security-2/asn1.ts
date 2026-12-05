// Minimal DER (ASN.1) reader and writer, PEM helpers and OID names. Enough for X.509 certificates,
// PKCS#10 CSRs, SPKI/PKCS#8 keys and PKCS#12. No dependencies.

export type Node = {
  tag: number; // full first identifier byte
  cls: number; // 0 universal, 1 application, 2 context, 3 private
  constructed: boolean;
  num: number; // tag number
  start: number; // offset of identifier byte
  hdr: number; // header length
  len: number; // content length
  bytes: Uint8Array; // the whole buffer
  children?: Node[];
};

export const content = (n: Node) => n.bytes.subarray(n.start + n.hdr, n.start + n.hdr + n.len);
export const whole = (n: Node) => n.bytes.subarray(n.start, n.start + n.hdr + n.len);

export function parse(bytes: Uint8Array, start = 0, depth = 0): Node {
  if (depth > 40) throw new Error("ASN.1 nesting too deep");
  if (start + 2 > bytes.length) throw new Error("Truncated DER data");
  const tag = bytes[start];
  let p = start + 1;
  let num = tag & 0x1f;
  if (num === 0x1f) {
    num = 0;
    let b: number;
    do {
      b = bytes[p++];
      num = num * 128 + (b & 0x7f);
    } while (b & 0x80 && p < bytes.length);
  }
  let len = bytes[p++];
  if (len & 0x80) {
    const nb = len & 0x7f;
    if (nb === 0 || nb > 4) throw new Error("Unsupported DER length");
    len = 0;
    for (let i = 0; i < nb; i++) len = len * 256 + bytes[p++];
  }
  const hdr = p - start;
  if (start + hdr + len > bytes.length) throw new Error("DER length runs past the end of the data");
  const node: Node = { tag, cls: tag >> 6, constructed: !!(tag & 0x20), num, start, hdr, len, bytes };
  if (node.constructed) {
    node.children = [];
    let q = start + hdr;
    const end = q + len;
    while (q < end) {
      const ch = parse(bytes, q, depth + 1);
      node.children.push(ch);
      q = ch.start + ch.hdr + ch.len;
    }
  }
  return node;
}

/** Try to read the content of an OCTET/BIT STRING as nested DER. */
export function tryInner(n: Node): Node | null {
  let c = content(n);
  if (n.num === 3 && n.cls === 0) c = c.subarray(1);
  if (c.length < 2) return null;
  try {
    const inner = parse(c);
    if (inner.hdr + inner.len !== c.length) return null;
    return inner;
  } catch {
    return null;
  }
}

export function readOid(n: Node): string {
  const b = content(n);
  const out: number[] = [];
  let v = 0;
  for (let i = 0; i < b.length; i++) {
    v = v * 128 + (b[i] & 0x7f);
    if (!(b[i] & 0x80)) {
      if (!out.length) {
        const first = v < 80 ? Math.floor(v / 40) : 2;
        out.push(first, v - first * 40);
      } else out.push(v);
      v = 0;
    }
  }
  return out.join(".");
}

export function readInt(n: Node): bigint {
  const b = content(n);
  if (!b.length) return 0n;
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  if (b[0] & 0x80) v -= 1n << BigInt(b.length * 8);
  return v;
}

/** Unsigned big-endian bytes of an INTEGER (leading zero removed). */
export function intBytes(n: Node): Uint8Array {
  const b = content(n);
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++;
  return b.subarray(i);
}

export function readString(n: Node): string {
  const b = content(n);
  if (n.num === 30) {
    let s = "";
    for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode((b[i] << 8) | b[i + 1]);
    return s;
  }
  if (n.num === 28) {
    let s = "";
    for (let i = 0; i + 3 < b.length; i += 4) s += String.fromCodePoint(((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0);
    return s;
  }
  return new TextDecoder().decode(b);
}

export function readTime(n: Node): Date {
  const s = new TextDecoder().decode(content(n));
  const m = n.num === 23 ? /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?Z$/.exec(s) : /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\.\d+)?Z$/.exec(s);
  if (!m) return new Date(NaN);
  let y = Number(m[1]);
  if (n.num === 23) y += y < 50 ? 2000 : 1900;
  return new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)));
}

export function bigintFromBytes(b: Uint8Array): bigint {
  let v = 0n;
  for (const x of b) v = (v << 8n) | BigInt(x);
  return v;
}

export function bytesFromBigint(v: bigint, len?: number): Uint8Array {
  let hex = v.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const out = new Uint8Array(Math.max(len ?? 0, hex.length / 2));
  const off = out.length - hex.length / 2;
  for (let i = 0; i < hex.length / 2; i++) out[off + i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

// ---- encoding ----------------------------------------------------------------------------------------
function lenBytes(n: number): number[] {
  if (n < 128) return [n];
  const out: number[] = [];
  while (n > 0) {
    out.unshift(n & 0xff);
    n = Math.floor(n / 256);
  }
  return [0x80 | out.length, ...out];
}
export function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
export function tlv(tag: number, ...body: Uint8Array[]): Uint8Array {
  const c = concat(...body);
  return concat(new Uint8Array([tag, ...lenBytes(c.length)]), c);
}
export const seq = (...b: Uint8Array[]) => tlv(0x30, ...b);
export const set = (...b: Uint8Array[]) => tlv(0x31, ...b);
export const octets = (b: Uint8Array) => tlv(0x04, b);
export const bitString = (b: Uint8Array) => tlv(0x03, new Uint8Array([0]), b);
export const nul = () => new Uint8Array([0x05, 0x00]);
export const utf8 = (s: string) => tlv(0x0c, new TextEncoder().encode(s));
export const printable = (s: string) => tlv(0x13, new TextEncoder().encode(s));
export const ia5 = (s: string) => tlv(0x16, new TextEncoder().encode(s));
export const bmp = (s: string) => {
  const b = new Uint8Array(s.length * 2 + 2);
  for (let i = 0; i < s.length; i++) {
    b[i * 2] = s.charCodeAt(i) >> 8;
    b[i * 2 + 1] = s.charCodeAt(i) & 0xff;
  }
  return tlv(0x1e, b);
};
export const ctx = (n: number, constructed: boolean, ...b: Uint8Array[]) => tlv(0x80 | (constructed ? 0x20 : 0) | n, ...b);
export function int(v: number | bigint | Uint8Array): Uint8Array {
  let b: Uint8Array;
  if (v instanceof Uint8Array) b = v;
  else b = bytesFromBigint(BigInt(v));
  let i = 0;
  while (i < b.length - 1 && b[i] === 0 && !(b[i + 1] & 0x80)) i++;
  b = b.subarray(i);
  if (b[0] & 0x80) b = concat(new Uint8Array([0]), b);
  return tlv(0x02, b);
}
export function oid(s: string): Uint8Array {
  const p = s.split(".").map(Number);
  const out: number[] = [];
  const push = (v: number) => {
    const tmp = [v & 0x7f];
    v = Math.floor(v / 128);
    while (v > 0) {
      tmp.unshift((v & 0x7f) | 0x80);
      v = Math.floor(v / 128);
    }
    out.push(...tmp);
  };
  push(p[0] * 40 + p[1]);
  for (const v of p.slice(2)) push(v);
  return tlv(0x06, new Uint8Array(out));
}

// ---- PEM / encodings ------------------------------------------------------------------------------------
export function b64ToBytes(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/=_-]/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.replace(/=+$/, "");
  const bin = atob(pad + "===".slice((pad.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function bytesToB64(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
export const bytesToB64url = (b: Uint8Array) => bytesToB64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const hex = (b: Uint8Array, sep = "") => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(sep);
export function hexToBytes(h: string): Uint8Array {
  const c = h.replace(/[^0-9a-f]/gi, "");
  const out = new Uint8Array(c.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(c.slice(i * 2, i * 2 + 2), 16);
  return out;
}
export function toPem(label: string, der: Uint8Array): string {
  const b = bytesToB64(der).replace(/(.{64})/g, "$1\n").replace(/\n$/, "");
  return `-----BEGIN ${label}-----\n${b}\n-----END ${label}-----\n`;
}
export type PemBlock = { label: string; der: Uint8Array };
export function pemBlocks(text: string): PemBlock[] {
  const out: PemBlock[] = [];
  const re = /-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g;
  for (const m of text.matchAll(re)) {
    // Skip RFC 1421 headers (Proc-Type, DEK-Info).
    const body = m[2].replace(/^[A-Za-z-]+:.*$/gm, "");
    out.push({ label: m[1], der: b64ToBytes(body) });
  }
  return out;
}
/** PEM text, bare base64 or hex: returns DER bytes of the first block (optionally with a wanted label). */
export function anyToDer(text: string, labels?: RegExp): Uint8Array {
  const blocks = pemBlocks(text);
  if (blocks.length) {
    const b = labels ? blocks.find((x) => labels.test(x.label)) : blocks[0];
    if (!b) throw new Error("No matching PEM block found");
    return b.der;
  }
  const t = text.trim();
  if (/^[0-9a-f\s:]+$/i.test(t) && t.replace(/[\s:]/g, "").length % 2 === 0) return hexToBytes(t);
  return b64ToBytes(t);
}

export async function digest(alg: "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512", data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest(alg, data as BufferSource));
}

// ---- OIDs ---------------------------------------------------------------------------------------------
export const OID: Record<string, string> = {
  "1.2.840.113549.1.1.1": "RSA",
  "1.2.840.113549.1.1.5": "SHA-1 with RSA",
  "1.2.840.113549.1.1.4": "MD5 with RSA",
  "1.2.840.113549.1.1.2": "MD2 with RSA",
  "1.2.840.113549.1.1.11": "SHA-256 with RSA",
  "1.2.840.113549.1.1.12": "SHA-384 with RSA",
  "1.2.840.113549.1.1.13": "SHA-512 with RSA",
  "1.2.840.113549.1.1.14": "SHA-224 with RSA",
  "1.2.840.113549.1.1.10": "RSA-PSS",
  "1.2.840.113549.1.1.7": "RSA-OAEP",
  "1.2.840.10045.2.1": "EC",
  "1.2.840.10045.4.1": "ECDSA with SHA-1",
  "1.2.840.10045.4.3.2": "ECDSA with SHA-256",
  "1.2.840.10045.4.3.3": "ECDSA with SHA-384",
  "1.2.840.10045.4.3.4": "ECDSA with SHA-512",
  "1.2.840.10040.4.1": "DSA",
  "1.2.840.10040.4.3": "DSA with SHA-1",
  "2.16.840.1.101.3.4.3.2": "DSA with SHA-256",
  "1.2.840.10046.2.1": "Diffie-Hellman",
  "1.3.101.110": "X25519",
  "1.3.101.111": "X448",
  "1.3.101.112": "Ed25519",
  "1.3.101.113": "Ed448",
  "2.16.840.1.101.3.4.3.17": "ML-DSA-44",
  "2.16.840.1.101.3.4.3.18": "ML-DSA-65",
  "2.16.840.1.101.3.4.3.19": "ML-DSA-87",
  "2.16.840.1.101.3.4.4.1": "ML-KEM-512",
  "2.16.840.1.101.3.4.4.2": "ML-KEM-768",
  "2.16.840.1.101.3.4.4.3": "ML-KEM-1024",
  "1.2.840.10045.3.1.7": "P-256",
  "1.3.132.0.34": "P-384",
  "1.3.132.0.35": "P-521",
  "1.3.132.0.10": "secp256k1",
  "1.2.840.10045.3.1.1": "P-192",
  "1.3.132.0.33": "P-224",
  "1.3.36.3.3.2.8.1.1.7": "brainpoolP256r1",
  "1.3.36.3.3.2.8.1.1.11": "brainpoolP384r1",
  "1.3.36.3.3.2.8.1.1.13": "brainpoolP512r1",
  "2.16.840.1.101.3.4.2.1": "SHA-256",
  "2.16.840.1.101.3.4.2.2": "SHA-384",
  "2.16.840.1.101.3.4.2.3": "SHA-512",
  "1.3.14.3.2.26": "SHA-1",
  "1.2.840.113549.2.5": "MD5",
  // name attributes
  "2.5.4.3": "CN",
  "2.5.4.4": "SN",
  "2.5.4.5": "serialNumber",
  "2.5.4.6": "C",
  "2.5.4.7": "L",
  "2.5.4.8": "ST",
  "2.5.4.9": "street",
  "2.5.4.10": "O",
  "2.5.4.11": "OU",
  "2.5.4.12": "title",
  "2.5.4.15": "businessCategory",
  "2.5.4.17": "postalCode",
  "2.5.4.42": "GN",
  "2.5.4.97": "organizationIdentifier",
  "1.2.840.113549.1.9.1": "emailAddress",
  "0.9.2342.19200300.100.1.25": "DC",
  "0.9.2342.19200300.100.1.1": "UID",
  "1.3.6.1.4.1.311.60.2.1.3": "jurisdictionC",
  "1.3.6.1.4.1.311.60.2.1.2": "jurisdictionST",
  // extensions
  "2.5.29.14": "Subject Key Identifier",
  "2.5.29.15": "Key Usage",
  "2.5.29.17": "Subject Alternative Name",
  "2.5.29.18": "Issuer Alternative Name",
  "2.5.29.19": "Basic Constraints",
  "2.5.29.30": "Name Constraints",
  "2.5.29.31": "CRL Distribution Points",
  "2.5.29.32": "Certificate Policies",
  "2.5.29.35": "Authority Key Identifier",
  "2.5.29.37": "Extended Key Usage",
  "2.5.29.36": "Policy Constraints",
  "2.5.29.54": "Inhibit Any Policy",
  "1.3.6.1.5.5.7.1.1": "Authority Information Access",
  "1.3.6.1.5.5.7.1.24": "TLS Feature (OCSP Must-Staple)",
  "1.3.6.1.4.1.11129.2.4.2": "Signed Certificate Timestamps",
  "1.3.6.1.4.1.11129.2.4.3": "CT Precertificate Poison",
  "1.3.6.1.5.5.7.48.1": "OCSP",
  "1.3.6.1.5.5.7.48.2": "CA Issuers",
  // EKU
  "1.3.6.1.5.5.7.3.1": "TLS Web Server Authentication",
  "1.3.6.1.5.5.7.3.2": "TLS Web Client Authentication",
  "1.3.6.1.5.5.7.3.3": "Code Signing",
  "1.3.6.1.5.5.7.3.4": "Email Protection",
  "1.3.6.1.5.5.7.3.8": "Time Stamping",
  "1.3.6.1.5.5.7.3.9": "OCSP Signing",
  "2.5.29.37.0": "Any Extended Key Usage",
  "1.3.6.1.4.1.311.10.3.3": "Microsoft Server Gated Crypto",
  "2.16.840.1.113730.4.1": "Netscape Server Gated Crypto",
  // policies
  "2.23.140.1.2.1": "Domain Validated (CA/B)",
  "2.23.140.1.2.2": "Organization Validated (CA/B)",
  "2.23.140.1.2.3": "Individual Validated (CA/B)",
  "2.23.140.1.1": "Extended Validation (CA/B)",
  "2.5.29.32.0": "Any Policy",
  "1.3.6.1.5.5.7.2.1": "CPS",
  "1.3.6.1.5.5.7.2.2": "User Notice",
  // CSR attributes
  "1.2.840.113549.1.9.14": "Extension Request",
  "1.2.840.113549.1.9.7": "Challenge Password",
  "1.2.840.113549.1.9.2": "Unstructured Name",
  // PKCS
  "1.2.840.113549.1.7.1": "data",
  "1.2.840.113549.1.7.6": "encryptedData",
  "1.2.840.113549.1.12.10.1.2": "pkcs8ShroudedKeyBag",
  "1.2.840.113549.1.12.10.1.3": "certBag",
  "1.2.840.113549.1.9.22.1": "x509Certificate",
  "1.2.840.113549.1.5.13": "PBES2",
  "1.2.840.113549.1.5.12": "PBKDF2",
  "2.16.840.1.101.3.4.1.42": "AES-256-CBC",
  "1.2.840.113549.2.9": "HMAC-SHA256",
};

export const oidName = (o: string) => OID[o] ?? o;
