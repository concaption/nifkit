// DKIM key record parsing (RFC 6376) and public key inspection with WebCrypto.
export type DkimInfo = { tags: [string, string][]; version: string; keyType: string; bits: number | null; revoked: boolean; testing: boolean; strict: boolean; hashes: string; errors: string[]; warnings: string[] };

export function parseTags(rec: string) {
  return rec
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const i = s.indexOf("=");
      return [i < 0 ? s : s.slice(0, i).trim(), i < 0 ? "" : s.slice(i + 1).replace(/\s+/g, "")] as [string, string];
    });
}

function b64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function inspectDkim(rec: string): Promise<DkimInfo> {
  const tags = parseTags(rec);
  const get = (k: string) => tags.find(([t]) => t === k)?.[1];
  const info: DkimInfo = { tags, version: get("v") ?? "", keyType: get("k") ?? "rsa", bits: null, revoked: false, testing: false, strict: false, hashes: get("h") ?? "", errors: [], warnings: [] };
  if (info.version && info.version !== "DKIM1") info.errors.push("version");
  if (tags[0] && tags[0][0] !== "v" && info.version) info.errors.push("versionFirst");
  const flags = (get("t") ?? "").split(":");
  info.testing = flags.includes("y");
  info.strict = flags.includes("s");
  if (info.testing) info.warnings.push("testing");
  const p = get("p");
  if (p === undefined) {
    info.errors.push("noKey");
    return info;
  }
  if (p === "") {
    info.revoked = true;
    return info;
  }
  if (!/^[A-Za-z0-9+/]+=*$/.test(p)) {
    info.errors.push("badBase64");
    return info;
  }
  let bytes: Uint8Array;
  try {
    bytes = b64ToBytes(p);
  } catch {
    info.errors.push("badBase64");
    return info;
  }
  if (info.keyType === "ed25519") {
    info.bits = bytes.length === 32 ? 256 : null;
    if (bytes.length !== 32) info.errors.push("badEd25519");
    return info;
  }
  if (info.keyType !== "rsa") {
    info.errors.push("keyType");
    return info;
  }
  try {
    const key = await crypto.subtle.importKey("spki", bytes as BufferSource, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, true, ["verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", key);
    if (jwk.n) info.bits = bitsFromB64url(jwk.n);
  } catch {
    /* some records hold a bare PKCS#1 key: fall back to reading the DER by hand */
  }
  if (info.bits == null) info.bits = rsaBitsFromDer(bytes);
  if (info.bits == null) info.errors.push("badKey");
  else if (info.bits < 1024) info.errors.push("weak");
  else if (info.bits < 2048) info.warnings.push("short");
  if (info.hashes && info.hashes.split(":").every((h) => h === "sha1")) info.warnings.push("sha1");
  return info;
}

function bitsFromB64url(n: string) {
  const b64 = n.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = b64ToBytes(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  let i = 0;
  while (i < bytes.length && bytes[i] === 0) i++;
  if (i >= bytes.length) return 0;
  return (bytes.length - i - 1) * 8 + (32 - Math.clz32(bytes[i]));
}

/** Minimal DER walk: SEQUENCE { AlgId, BIT STRING { SEQUENCE { INTEGER n, INTEGER e } } } or bare PKCS#1. */
function rsaBitsFromDer(b: Uint8Array): number | null {
  let i = 0;
  const len = () => {
    let l = b[i++];
    if (l & 0x80) {
      const n = l & 0x7f;
      l = 0;
      for (let k = 0; k < n; k++) l = (l << 8) | b[i++];
    }
    return l;
  };
  try {
    if (b[i++] !== 0x30) return null;
    len();
    if (b[i] === 0x30) {
      i++;
      i += len();
      if (b[i++] !== 0x03) return null;
      len();
      i++; // unused bits
      if (b[i++] !== 0x30) return null;
      len();
    }
    if (b[i++] !== 0x02) return null;
    let l = len();
    while (b[i] === 0 && l > 0) {
      i++;
      l--;
    }
    return (l - 1) * 8 + (32 - Math.clz32(b[i]));
  } catch {
    return null;
  }
}

export const COMMON_SELECTORS = ["default", "google", "selector1", "selector2", "k1", "k2", "k3", "s1", "s2", "dkim", "mail", "smtp", "mx", "email", "key1", "key2", "sig1", "fm1", "fm2", "fm3", "protonmail", "protonmail2", "protonmail3", "zoho", "zmail", "mandrill", "mailjet", "everlytickey1", "everlytickey2", "mxvault", "cm", "turbo-smtp", "dkim1", "20230601", "20221208", "20210112", "201608", "hs1", "hs2", "pm", "m1", "sm", "krs", "smtpapi", "mailo", "titan1"];
