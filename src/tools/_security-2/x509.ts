// X.509 certificate, PKCS#10 CSR and SubjectPublicKeyInfo decoding on top of asn1.ts.
import { content, digest, hex, intBytes, oidName, parse, readInt, readOid, readString, readTime, tryInner, whole, type Node, bigintFromBytes } from "./asn1";

export type NameAttr = { type: string; oid: string; value: string };
export type KeyInfo = {
  algorithm: string; // RSA, EC, Ed25519, ...
  oid: string;
  bits: number;
  curve?: string;
  modulus?: bigint;
  exponent?: bigint;
  spki: Uint8Array;
  publicBytes: Uint8Array;
};
export type Ext = { oid: string; name: string; critical: boolean; lines: string[] };
export type Cert = {
  version: number;
  serial: string;
  sigAlg: string;
  issuer: NameAttr[];
  subject: NameAttr[];
  notBefore: Date;
  notAfter: Date;
  key: KeyInfo;
  extensions: Ext[];
  sans: string[];
  isCA: boolean;
  selfIssued: boolean;
  der: Uint8Array;
  tbs: Uint8Array;
  signature: Uint8Array;
};
export type Csr = {
  version: number;
  subject: NameAttr[];
  key: KeyInfo;
  sigAlg: string;
  extensions: Ext[];
  sans: string[];
  attributes: { name: string; value: string }[];
  der: Uint8Array;
  tbs: Uint8Array;
  signature: Uint8Array;
  sigAlgNode: Node;
};

const CURVE_BITS: Record<string, number> = { "P-256": 256, "P-384": 384, "P-521": 521, secp256k1: 256, "P-192": 192, "P-224": 224, brainpoolP256r1: 256, brainpoolP384r1: 384, brainpoolP512r1: 512 };

export function parseName(n: Node): NameAttr[] {
  const out: NameAttr[] = [];
  for (const rdn of n.children ?? [])
    for (const atv of rdn.children ?? []) {
      const [t, v] = atv.children ?? [];
      if (!t || !v) continue;
      const o = readOid(t);
      out.push({ oid: o, type: oidName(o), value: readString(v) });
    }
  return out;
}
export const nameToString = (n: NameAttr[]) => n.map((a) => `${a.type}=${a.value}`).join(", ");
export const nameGet = (n: NameAttr[], type: string) => n.find((a) => a.type === type)?.value;

export function parseSpki(n: Node): KeyInfo {
  const [algSeq, bits] = n.children ?? [];
  const algOid = readOid(algSeq.children![0]);
  const param = algSeq.children![1];
  const pub = content(bits).subarray(1);
  const alg = oidName(algOid);
  const info: KeyInfo = { algorithm: alg, oid: algOid, bits: 0, spki: whole(n), publicBytes: pub };
  if (alg === "RSA" || alg === "RSA-PSS") {
    const k = parse(pub);
    const mod = intBytes(k.children![0]);
    info.modulus = bigintFromBytes(mod);
    info.exponent = readInt(k.children![1]);
    info.bits = info.modulus.toString(2).length;
  } else if (alg === "EC") {
    const curve = param && param.num === 6 ? oidName(readOid(param)) : "explicit";
    info.curve = curve;
    info.bits = CURVE_BITS[curve] ?? ((pub.length - 1) / 2) * 8;
  } else if (alg === "Ed25519" || alg === "X25519") info.bits = 256;
  else if (alg === "Ed448" || alg === "X448") info.bits = 448;
  else if (alg === "DSA") {
    const p = param?.children?.[0];
    info.bits = p ? intBytes(p).length * 8 : 0;
  } else info.bits = pub.length * 8;
  return info;
}

const KU = ["Digital Signature", "Non Repudiation", "Key Encipherment", "Data Encipherment", "Key Agreement", "Certificate Sign", "CRL Sign", "Encipher Only", "Decipher Only"];

function generalName(g: Node): string {
  const c = content(g);
  switch (g.num) {
    case 1:
      return `email:${new TextDecoder().decode(c)}`;
    case 2:
      return `DNS:${new TextDecoder().decode(c)}`;
    case 4:
      return `DirName:${nameToString(parseName(g.children![0]))}`;
    case 6:
      return `URI:${new TextDecoder().decode(c)}`;
    case 7:
      if (c.length === 4) return `IP:${Array.from(c).join(".")}`;
      if (c.length === 16) {
        const parts: string[] = [];
        for (let i = 0; i < 16; i += 2) parts.push(((c[i] << 8) | c[i + 1]).toString(16));
        return `IP:${parts.join(":").replace(/(^|:)0(:0)+(:|$)/, "::")}`;
      }
      return `IP:${hex(c)}`;
    case 8:
      return `RID:${readOid({ ...g, num: 6 })}`;
    case 0:
      return `otherName:${g.children?.[0] ? oidName(readOid(g.children[0])) : ""}`;
    default:
      return `[${g.num}]`;
  }
}

function decodeExt(oid: string, value: Uint8Array): string[] {
  try {
    const v = parse(value);
    switch (oid) {
      case "2.5.29.17":
      case "2.5.29.18":
        return (v.children ?? []).map(generalName);
      case "2.5.29.15": {
        const b = content(v);
        const unused = b[0];
        const bitsArr: string[] = [];
        for (let i = 0; i < (b.length - 1) * 8 - unused; i++) if (b[1 + (i >> 3)] & (0x80 >> (i & 7))) bitsArr.push(KU[i] ?? `bit ${i}`);
        return [bitsArr.join(", ")];
      }
      case "2.5.29.37":
        return (v.children ?? []).map((o) => oidName(readOid(o)));
      case "2.5.29.19": {
        const ch = v.children ?? [];
        const ca = ch[0]?.num === 1 ? content(ch[0])[0] !== 0 : false;
        const pl = ch.find((x) => x.num === 2);
        return [`CA: ${ca ? "TRUE" : "FALSE"}${pl ? `, path length: ${readInt(pl)}` : ""}`];
      }
      case "2.5.29.14":
        return [hex(content(v), ":").toUpperCase()];
      case "2.5.29.35": {
        const id = (v.children ?? []).find((x) => x.num === 0 && x.cls === 2);
        return id ? [`keyid:${hex(content(id), ":").toUpperCase()}`] : ["(issuer and serial)"];
      }
      case "2.5.29.31": {
        const out: string[] = [];
        const walk = (n: Node) => {
          if (n.cls === 2 && n.num === 6 && !n.constructed) out.push(generalName(n));
          n.children?.forEach(walk);
        };
        walk(v);
        return out;
      }
      case "1.3.6.1.5.5.7.1.1":
        return (v.children ?? []).map((ad) => `${oidName(readOid(ad.children![0]))} - ${generalName(ad.children![1])}`);
      case "2.5.29.32":
        return (v.children ?? []).map((p) => {
          const o = readOid(p.children![0]);
          const quals: string[] = [];
          p.children?.[1]?.children?.forEach((q) => {
            const qv = q.children?.[1];
            if (qv && !qv.constructed) quals.push(readString(qv));
          });
          return `${oidName(o)}${oidName(o) !== o ? ` (${o})` : ""}${quals.length ? ` - ${quals.join(", ")}` : ""}`;
        });
      case "1.3.6.1.4.1.11129.2.4.2": {
        const inner = content(v);
        // TLS-encoded list: 2-byte total length, then 2-byte length + SCT each.
        let n = 0;
        let p = 2;
        while (p + 2 <= inner.length) {
          const l = (inner[p] << 8) | inner[p + 1];
          p += 2 + l;
          n++;
        }
        return [`${n} SCT(s)`];
      }
      case "1.3.6.1.5.5.7.1.24":
        return (v.children ?? []).map((x) => (readInt(x) === 5n ? "status_request (OCSP Must-Staple)" : String(readInt(x))));
      default:
        return [hex(value.length > 64 ? value.subarray(0, 64) : value, ":") + (value.length > 64 ? "..." : "")];
    }
  } catch {
    return [hex(value.subarray(0, 64), ":")];
  }
}

function parseExtensions(seqNode: Node): Ext[] {
  return (seqNode.children ?? []).map((e) => {
    const ch = e.children ?? [];
    const o = readOid(ch[0]);
    const critical = ch.length === 3 && ch[1].num === 1 ? content(ch[1])[0] !== 0 : false;
    const val = content(ch[ch.length - 1]);
    return { oid: o, name: oidName(o), critical, lines: decodeExt(o, val) };
  });
}

const sansOf = (exts: Ext[]) => exts.find((e) => e.oid === "2.5.29.17")?.lines ?? [];

export function parseCert(der: Uint8Array): Cert {
  const root = parse(der);
  const [tbs, sigAlg, sig] = root.children ?? [];
  if (!tbs?.children || !sigAlg || !sig) throw new Error("Not an X.509 certificate");
  let i = 0;
  let version = 1;
  if (tbs.children[0].cls === 2 && tbs.children[0].num === 0) {
    version = Number(readInt(tbs.children[0].children![0])) + 1;
    i = 1;
  }
  const serialNode = tbs.children[i];
  const issuer = parseName(tbs.children[i + 2]);
  const validity = tbs.children[i + 3];
  const subject = parseName(tbs.children[i + 4]);
  const key = parseSpki(tbs.children[i + 5]);
  const extWrap = tbs.children.find((x) => x.cls === 2 && x.num === 3);
  const extensions = extWrap ? parseExtensions(extWrap.children![0]) : [];
  const bc = extensions.find((e) => e.oid === "2.5.29.19");
  return {
    version,
    serial: hex(content(serialNode), ":").toUpperCase(),
    sigAlg: oidName(readOid(sigAlg.children![0])),
    issuer,
    subject,
    notBefore: readTime(validity.children![0]),
    notAfter: readTime(validity.children![1]),
    key,
    extensions,
    sans: sansOf(extensions),
    isCA: !!bc?.lines[0]?.includes("TRUE"),
    selfIssued: nameToString(issuer) === nameToString(subject),
    der: whole(root),
    tbs: whole(tbs),
    signature: content(sig).subarray(1),
  };
}

export function parseCsr(der: Uint8Array): Csr {
  const root = parse(der);
  const [info, sigAlg, sig] = root.children ?? [];
  if (!info?.children || info.children.length < 3) throw new Error("Not a PKCS#10 certificate request");
  const version = Number(readInt(info.children[0])) + 1;
  const subject = parseName(info.children[1]);
  const key = parseSpki(info.children[2]);
  const attrs = info.children[3];
  const attributes: { name: string; value: string }[] = [];
  let extensions: Ext[] = [];
  for (const a of attrs?.children ?? []) {
    const o = readOid(a.children![0]);
    const vals = a.children![1];
    if (o === "1.2.840.113549.1.9.14") extensions = parseExtensions(vals.children![0]);
    else attributes.push({ name: oidName(o), value: (vals.children ?? []).map((v) => (v.constructed ? "(structured)" : readString(v))).join(", ") });
  }
  return { version, subject, key, sigAlg: oidName(readOid(sigAlg.children![0])), extensions, sans: sansOf(extensions), attributes, der: whole(root), tbs: whole(info), signature: content(sig).subarray(1), sigAlgNode: sigAlg };
}

export async function fingerprints(der: Uint8Array) {
  const [s1, s256] = await Promise.all([digest("SHA-1", der), digest("SHA-256", der)]);
  return { sha1: hex(s1, ":").toUpperCase(), sha256: hex(s256, ":").toUpperCase() };
}

/** SHA-256 of the SPKI, base64: the HPKP / certificate pinning value. */
export async function spkiPin(spki: Uint8Array) {
  const d = await digest("SHA-256", spki);
  let s = "";
  for (const b of d) s += String.fromCharCode(b);
  return btoa(s);
}

/** Convert DER ECDSA signature (SEQUENCE of r, s) to raw r||s for WebCrypto. */
export function ecdsaDerToRaw(sig: Uint8Array, size: number): Uint8Array {
  const n = parse(sig);
  const out = new Uint8Array(size * 2);
  const r = intBytes(n.children![0]);
  const s = intBytes(n.children![1]);
  out.set(r.subarray(Math.max(0, r.length - size)), size - Math.min(size, r.length));
  out.set(s.subarray(Math.max(0, s.length - size)), size * 2 - Math.min(size, s.length));
  return out;
}

const HASH_OF: Record<string, string> = {
  "SHA-256 with RSA": "SHA-256",
  "SHA-384 with RSA": "SHA-384",
  "SHA-512 with RSA": "SHA-512",
  "SHA-1 with RSA": "SHA-1",
  "ECDSA with SHA-256": "SHA-256",
  "ECDSA with SHA-384": "SHA-384",
  "ECDSA with SHA-512": "SHA-512",
  "ECDSA with SHA-1": "SHA-1",
};

/** Verify a signature (cert or CSR) with a key. Returns null when the algorithm is not supported by WebCrypto. */
export async function verifySig(sigAlg: string, key: KeyInfo, tbs: Uint8Array, sig: Uint8Array): Promise<boolean | null> {
  try {
    if (sigAlg.endsWith("with RSA") && key.algorithm === "RSA") {
      const hash = HASH_OF[sigAlg];
      if (!hash) return null;
      const k = await crypto.subtle.importKey("spki", key.spki as BufferSource, { name: "RSASSA-PKCS1-v1_5", hash }, false, ["verify"]);
      return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", k, sig as BufferSource, tbs as BufferSource);
    }
    if (sigAlg.startsWith("ECDSA") && key.algorithm === "EC" && key.curve && ["P-256", "P-384", "P-521"].includes(key.curve)) {
      const hash = HASH_OF[sigAlg];
      if (!hash) return null;
      const size = Math.ceil(key.bits / 8);
      const k = await crypto.subtle.importKey("spki", key.spki as BufferSource, { name: "ECDSA", namedCurve: key.curve }, false, ["verify"]);
      return await crypto.subtle.verify({ name: "ECDSA", hash }, k, ecdsaDerToRaw(sig, size) as BufferSource, tbs as BufferSource);
    }
    if (sigAlg === "Ed25519" && key.algorithm === "Ed25519") {
      const k = await crypto.subtle.importKey("spki", key.spki as BufferSource, { name: "Ed25519" }, false, ["verify"]);
      return await crypto.subtle.verify({ name: "Ed25519" }, k, sig as BufferSource, tbs as BufferSource);
    }
  } catch {
    return null;
  }
  return null;
}

/** A label for a key: "RSA 2048", "EC P-256", "Ed25519". */
export const keyLabel = (k: KeyInfo) => (k.algorithm === "EC" ? `EC ${k.curve}` : k.algorithm === "RSA" || k.algorithm === "DSA" ? `${k.algorithm} ${k.bits}` : k.algorithm);

export { tryInner };
