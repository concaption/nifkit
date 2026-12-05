// Apache .htpasswd password formats (https://httpd.apache.org/docs/2.4/misc/password_encryptions.html):
//   bcrypt  $2y$NN$...   (htpasswd -B)    recommended
//   APR1    $apr1$salt$hash (htpasswd -m) Apache's MD5-crypt variant, the old default
//   SHA1    {SHA}base64(sha1(password)) (htpasswd -s) unsalted, only for migrations
// bcryptjs is loaded on demand; MD5/SHA-1 come from @noble/hashes.
import { md5, sha1 } from "@noble/hashes/legacy.js";

export type Format = "bcrypt" | "apr1" | "sha1";

const ITOA64 = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const te = new TextEncoder();

function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function randomSalt(n = 8) {
  const r = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(r, (x) => ITOA64[x & 63]).join("");
}

/** MD5-crypt (FreeBSD/PHK) with a magic of "$apr1$" (Apache) or "$1$" (glibc). */
export function md5crypt(password: string, salt: string, magic = "$apr1$") {
  const pw = te.encode(password);
  const s = te.encode(salt.split("$")[0].slice(0, 8));
  const saltStr = new TextDecoder().decode(s);
  let fin = md5(concat(pw, s, pw));
  const ctx: Uint8Array[] = [pw, te.encode(magic), s];
  for (let pl = pw.length; pl > 0; pl -= 16) ctx.push(fin.slice(0, Math.min(16, pl)));
  // Quirk of the original C code: for each bit of the length, a NUL byte or the first password byte.
  for (let i = pw.length; i; i >>= 1) ctx.push(new Uint8Array([i & 1 ? 0 : pw[0] ?? 0]));
  fin = md5(concat(...ctx));
  for (let i = 0; i < 1000; i++) {
    const p: Uint8Array[] = [i & 1 ? pw : fin];
    if (i % 3) p.push(s);
    if (i % 7) p.push(pw);
    p.push(i & 1 ? fin : pw);
    fin = md5(concat(...p));
  }
  let out = "";
  const to64 = (v: number, n: number) => {
    for (; n > 0; n--, v >>= 6) out += ITOA64[v & 63];
  };
  to64((fin[0] << 16) | (fin[6] << 8) | fin[12], 4);
  to64((fin[1] << 16) | (fin[7] << 8) | fin[13], 4);
  to64((fin[2] << 16) | (fin[8] << 8) | fin[14], 4);
  to64((fin[3] << 16) | (fin[9] << 8) | fin[15], 4);
  to64((fin[4] << 16) | (fin[10] << 8) | fin[5], 4);
  to64(fin[11], 2);
  return `${magic}${saltStr}$${out}`;
}

export function shaHash(password: string) {
  const d = sha1(te.encode(password));
  return "{SHA}" + btoa(String.fromCharCode(...d));
}

type Bcrypt = typeof import("bcryptjs");
let lib: Promise<Bcrypt> | null = null;
const loadBcrypt = () => (lib ??= import("bcryptjs").then((m) => (m as unknown as { default?: Bcrypt }).default ?? (m as Bcrypt)));

/** bcrypt with Apache's $2y$ prefix (identical algorithm to $2b$). Cost 4-17 (htpasswd's range). */
export async function bcryptHash(password: string, cost: number) {
  const b = await loadBcrypt();
  const h = await b.hash(password, await b.genSalt(cost));
  return h.replace(/^\$2[abxy]\$/, "$2y$");
}

export async function hashPassword(password: string, format: Format, cost = 10, salt?: string) {
  if (format === "bcrypt") return bcryptHash(password, cost);
  if (format === "apr1") return md5crypt(password, salt ?? randomSalt());
  return shaHash(password);
}

export type Detected = "bcrypt" | "apr1" | "md5crypt" | "sha1" | "sha256crypt" | "sha512crypt" | "crypt" | "unknown";

export function detect(hash: string): Detected {
  if (/^\$2[abxy]\$\d\d\$[./A-Za-z0-9]{53}$/.test(hash)) return "bcrypt";
  if (/^\$apr1\$[^$]{0,8}\$[./A-Za-z0-9]{22}$/.test(hash)) return "apr1";
  if (/^\$1\$[^$]{0,8}\$[./A-Za-z0-9]{22}$/.test(hash)) return "md5crypt";
  if (/^\{SHA\}[A-Za-z0-9+/]{27}=$/.test(hash)) return "sha1";
  if (/^\$5\$/.test(hash)) return "sha256crypt";
  if (/^\$6\$/.test(hash)) return "sha512crypt";
  if (/^[./A-Za-z0-9]{13}$/.test(hash)) return "crypt";
  return "unknown";
}

/** true / false, or null when the format cannot be checked in the browser. */
export async function verify(password: string, hash: string): Promise<boolean | null> {
  const kind = detect(hash);
  if (kind === "bcrypt") return (await loadBcrypt()).compare(password, hash.replace(/^\$2y\$/, "$2b$"));
  if (kind === "apr1") return md5crypt(password, hash.split("$")[2], "$apr1$") === hash;
  if (kind === "md5crypt") return md5crypt(password, hash.split("$")[2], "$1$") === hash;
  if (kind === "sha1") return shaHash(password) === hash;
  return null;
}

/** Usernames may not contain a colon; htpasswd also refuses names over 255 bytes. */
export function validUser(u: string) {
  return u.length > 0 && !u.includes(":") && te.encode(u).length <= 255 && !/[\r\n]/.test(u);
}
