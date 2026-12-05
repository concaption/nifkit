// Pure helpers for DNS email records (no network).

/** "v=DMARC1; p=none; rua=..." -> { v: "DMARC1", p: "none", ... } (tag names lower-cased). */
export function parseTags(record: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of record.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    if (k && !(k in out)) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

/** Splits a TXT value into character-strings of at most `size` bytes (RFC 1035: 255). */
export function splitTxt(value: string, size = 255): string[] {
  const out: string[] = [];
  for (let i = 0; i < value.length; i += size) out.push(value.slice(i, i + size));
  return out.length ? out : [""];
}

/** Zone-file form: "chunk1" "chunk2" (quotes and backslashes escaped). */
export function quotedTxt(value: string, size = 255): string {
  return splitTxt(value, size)
    .map((s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`)
    .join(" ");
}

/** BIND zone line, wrapped in parentheses when there are several strings. */
export function zoneLine(host: string, value: string, ttl = 3600): string {
  const chunks = splitTxt(value);
  const name = host.endsWith(".") ? host : `${host}.`;
  if (chunks.length === 1) return `${name}\t${ttl}\tIN\tTXT\t${quotedTxt(value)}`;
  return `${name}\t${ttl}\tIN\tTXT\t( ${chunks.map((s) => `"${s.replace(/"/g, '\\"')}"`).join("\n\t\t\t\t")} )`;
}

// ---------- minimal DER reader (for key sizes) ----------
type Der = { tag: number; start: number; len: number; end: number };
function readDer(b: Uint8Array, p: number): Der {
  const tag = b[p];
  let len = b[p + 1];
  let start = p + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + b[p + 2 + i];
    start += n;
  }
  return { tag, start, len, end: start + len };
}

function children(b: Uint8Array, d: Der): Der[] {
  const out: Der[] = [];
  let p = d.start;
  while (p < d.end) {
    const c = readDer(b, p);
    out.push(c);
    p = c.end;
  }
  return out;
}

export function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, "");
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

/** RSA modulus size in bits from a DKIM p= value (SPKI or bare PKCS#1). Null when it cannot be read. */
export function rsaBits(p: string): number | null {
  try {
    const b = b64ToBytes(p);
    const top = readDer(b, 0);
    if (top.tag !== 0x30) return null;
    let kids = children(b, top);
    // SPKI: SEQUENCE { SEQUENCE algId, BIT STRING { SEQUENCE { INTEGER n, INTEGER e } } }
    if (kids[0]?.tag === 0x30 && kids[1]?.tag === 0x03) {
      const inner = readDer(b, kids[1].start + 1);
      kids = children(b, inner);
    }
    const n = kids[0];
    if (n?.tag !== 0x02) return null;
    let len = n.len;
    let i = n.start;
    while (len > 0 && b[i] === 0) {
      i++;
      len--;
    }
    return len ? (len - 1) * 8 + (32 - Math.clz32(b[i])) : null;
  } catch {
    return null;
  }
}

/** PKCS#8 "PRIVATE KEY" DER -> PKCS#1 "RSA PRIVATE KEY" DER (the OCTET STRING inside). */
export function pkcs8ToPkcs1(der: Uint8Array): Uint8Array {
  const top = readDer(der, 0);
  const kids = children(der, top);
  const oct = kids.find((k) => k.tag === 0x04);
  if (!oct) throw new Error("Not a PKCS#8 key");
  return der.slice(oct.start, oct.end);
}

/** SPKI DER -> PKCS#1 RSAPublicKey DER (the BIT STRING contents). */
export function spkiToPkcs1(der: Uint8Array): Uint8Array {
  const top = readDer(der, 0);
  const kids = children(der, top);
  const bit = kids.find((k) => k.tag === 0x03);
  if (!bit) throw new Error("Not an SPKI key");
  return der.slice(bit.start + 1, bit.end);
}

export function pem(label: string, der: ArrayBuffer | Uint8Array): string {
  const b64 = bytesToB64(der);
  return `-----BEGIN ${label}-----\n${b64.match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----\n`;
}

// ---------- calendar / csv ----------
const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const icsDate = (d: Date) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
const icsEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

/** Folds a content line at 75 octets (RFC 5545). */
function fold(line: string) {
  const out: string[] = [];
  let s = line;
  while (s.length > 74) {
    out.push(s.slice(0, 74));
    s = " " + s.slice(74);
  }
  out.push(s);
  return out.join("\r\n");
}

/** All-day events -> .ics text. */
export function ics(name: string, events: { date: Date; summary: string; description?: string }[]): string {
  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Outreach tools//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${icsEscape(name)}`];
  events.forEach((e, i) => {
    const next = new Date(e.date);
    next.setDate(next.getDate() + 1);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${icsDate(e.date)}-${i}-${Math.random().toString(36).slice(2, 10)}@nifkit`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(e.date)}`,
      `DTEND;VALUE=DATE:${icsDate(next)}`,
      `SUMMARY:${icsEscape(e.summary)}`,
      ...(e.description ? [`DESCRIPTION:${icsEscape(e.description)}`] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
