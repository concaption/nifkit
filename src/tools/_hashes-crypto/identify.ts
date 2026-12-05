// Guess a hash's algorithm from its shape: a known prefix ($2b$, $argon2id$, {SSHA}...), structure, length and
// character set. A plain hex string of a given length can be many algorithms; candidates come in rough order of
// how often they are seen. Modes are hashcat -m numbers; formats are John the Ripper --format names.

export type Candidate = { name: string; hashcat?: number; john?: string; note?: string };
type Rule = { re: RegExp; list: Candidate[] };

const H = (n: number) => new RegExp(`^[0-9a-f]{${n}}$`, "i");

const RULES: Rule[] = [
  { re: /^\$2[abxy]\$\d{2}\$[./A-Za-z0-9]{53}$/, list: [{ name: "bcrypt", hashcat: 3200, john: "bcrypt", note: "kdf" }] },
  { re: /^\$argon2(id|i|d)\$(v=\d+\$)?m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/, list: [{ name: "Argon2", hashcat: 34000, john: "argon2", note: "kdf" }] },
  { re: /^\$apr1\$[^$]{0,8}\$[./A-Za-z0-9]{22}$/, list: [{ name: "Apache APR1-MD5 (htpasswd)", hashcat: 1600, john: "md5crypt" }] },
  { re: /^\$1\$[^$]{0,8}\$[./A-Za-z0-9]{22}$/, list: [{ name: "MD5-crypt (Unix $1$)", hashcat: 500, john: "md5crypt" }] },
  { re: /^\$5\$(rounds=\d+\$)?[^$]{0,16}\$[./A-Za-z0-9]{43}$/, list: [{ name: "SHA-256-crypt (Unix $5$)", hashcat: 7400, john: "sha256crypt" }] },
  { re: /^\$6\$(rounds=\d+\$)?[^$]{0,16}\$[./A-Za-z0-9]{86}$/, list: [{ name: "SHA-512-crypt (Unix $6$)", hashcat: 1800, john: "sha512crypt" }] },
  { re: /^\$y\$[./A-Za-z0-9]+\$[./A-Za-z0-9]*\$[./A-Za-z0-9]{43}$/, list: [{ name: "yescrypt (Unix $y$)", john: "crypt", note: "kdf" }] },
  { re: /^\$7\$[./A-Za-z0-9]{11,}\$[./A-Za-z0-9]{43}$/, list: [{ name: "scrypt (Unix $7$)", john: "crypt", note: "kdf" }] },
  { re: /^SCRYPT:\d+:\d+:\d+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/, list: [{ name: "scrypt", hashcat: 8900, note: "kdf" }] },
  { re: /^\$gy\$/, list: [{ name: "gost-yescrypt", john: "crypt" }] },
  { re: /^\$sha1\$\d+\$[./A-Za-z0-9]+\$[./A-Za-z0-9]{28}$/, list: [{ name: "SHA-1-crypt (NetBSD)", hashcat: 15100, john: "sha1crypt" }] },
  { re: /^_[./0-9A-Za-z]{19}$/, list: [{ name: "BSDi extended DES crypt", hashcat: 12400, john: "bsdicrypt" }] },
  { re: /^\$[PH]\$[./0-9A-Za-z]{31}$/, list: [{ name: "phpass (WordPress, phpBB3, Joomla)", hashcat: 400, john: "phpass" }] },
  { re: /^\$S\$[./0-9A-Za-z]{52}$/, list: [{ name: "Drupal 7", hashcat: 7900, john: "drupal7" }] },
  { re: /^pbkdf2_sha256\$\d+\$[^$]+\$[A-Za-z0-9+/=]{44}$/, list: [{ name: "Django PBKDF2-SHA256", hashcat: 10000, john: "django", note: "kdf" }] },
  { re: /^pbkdf2_sha1\$\d+\$[^$]+\$[A-Za-z0-9+/=]{28}$/, list: [{ name: "Django PBKDF2-SHA1", note: "kdf" }] },
  { re: /^argon2\$argon2(id|i)\$/, list: [{ name: "Django Argon2", note: "kdf" }] },
  { re: /^bcrypt_sha256\$\$2[aby]\$/, list: [{ name: "Django bcrypt-SHA256", note: "kdf" }] },
  { re: /^sha1\$[^$]*\$[0-9a-f]{40}$/, list: [{ name: "Django salted SHA-1", hashcat: 124 }] },
  { re: /^md5\$[^$]*\$[0-9a-f]{32}$/, list: [{ name: "Django salted MD5" }] },
  { re: /^\$pbkdf2(-sha(1|256|512))?\$\d+\$[./A-Za-z0-9]+\$[./A-Za-z0-9]+$/, list: [{ name: "Passlib PBKDF2", hashcat: 20200, note: "kdf" }] },
  { re: /^sha256:\d+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/, list: [{ name: "PBKDF2-HMAC-SHA256 (Python/Grafana style)", hashcat: 10900, note: "kdf" }] },
  { re: /^\$ml\$\d+\$[0-9a-f]{64}\$[0-9a-f]{128,}$/, list: [{ name: "macOS PBKDF2-SHA512", hashcat: 7100, john: "xsha512", note: "kdf" }] },
  { re: /^\$8\$[./A-Za-z0-9]{14}\$[./A-Za-z0-9]{43}$/, list: [{ name: "Cisco type 8 (PBKDF2-SHA256)", hashcat: 9200 }] },
  { re: /^\$9\$[./A-Za-z0-9]{14}\$[./A-Za-z0-9]{43}$/, list: [{ name: "Cisco type 9 (scrypt)", hashcat: 9300 }] },
  { re: /^\{SHA\}[A-Za-z0-9+/]{27}=$/, list: [{ name: "SHA-1, Base64 (htpasswd / LDAP {SHA})", hashcat: 101, john: "nsldap" }] },
  { re: /^\{SSHA\}[A-Za-z0-9+/]{30,}={0,2}$/, list: [{ name: "Salted SHA-1 (LDAP {SSHA})", hashcat: 111, john: "salted-sha1" }] },
  { re: /^\{SSHA256\}[A-Za-z0-9+/]{44,}={0,2}$/, list: [{ name: "Salted SHA-256 (LDAP {SSHA256})", hashcat: 1411 }] },
  { re: /^\{SSHA512\}[A-Za-z0-9+/]{88,}={0,2}$/, list: [{ name: "Salted SHA-512 (LDAP {SSHA512})", hashcat: 1711 }] },
  { re: /^\{MD5\}[A-Za-z0-9+/]{22}==$/, list: [{ name: "MD5, Base64 (LDAP {MD5})" }] },
  { re: /^\{CRYPT\}/i, list: [{ name: "LDAP {CRYPT} wrapper: identify the part after it" }] },
  { re: /^\$krb5tgs\$23\$/, list: [{ name: "Kerberos 5 TGS-REP etype 23 (Kerberoast)", hashcat: 13100, john: "krb5tgs" }] },
  { re: /^\$krb5tgs\$(17|18)\$/, list: [{ name: "Kerberos 5 TGS-REP AES", hashcat: 19700 }] },
  { re: /^\$krb5asrep\$23\$/, list: [{ name: "Kerberos 5 AS-REP etype 23", hashcat: 18200, john: "krb5asrep" }] },
  { re: /^\$NT\$[0-9a-f]{32}$/i, list: [{ name: "NTLM", hashcat: 1000, john: "nt" }] },
  { re: /^[^:]+::[^:]*:[0-9a-f]{16}:[0-9a-f]{32}:[0-9a-f]+$/i, list: [{ name: "NetNTLMv2", hashcat: 5600, john: "netntlmv2" }] },
  { re: /^[^:]+::[^:]*:[0-9a-f]{48}:[0-9a-f]{48}:[0-9a-f]{16}$/i, list: [{ name: "NetNTLMv1", hashcat: 5500, john: "netntlm" }] },
  { re: /^[0-9a-f]{32}:[0-9a-f]{32}$/i, list: [{ name: "LM:NT pair (pwdump)", hashcat: 1000, note: "pair" }] },
  { re: /^\*[0-9A-F]{40}$/i, list: [{ name: "MySQL 4.1+ (double SHA-1)", hashcat: 300, john: "mysql-sha1" }] },
  { re: /^\$mysql\$A\$/, list: [{ name: "MySQL caching_sha2_password", hashcat: 7401 }] },
  { re: /^0x0100[0-9A-F]{48}$/i, list: [{ name: "MSSQL 2005", hashcat: 132, john: "mssql05" }] },
  { re: /^0x0200[0-9A-F]{136}$/i, list: [{ name: "MSSQL 2012+", hashcat: 1731, john: "mssql12" }] },
  { re: /^md5[0-9a-f]{32}$/i, list: [{ name: "PostgreSQL MD5", hashcat: 12, john: "postgres" }] },
  { re: /^SCRAM-SHA-256\$\d+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/, list: [{ name: "PostgreSQL SCRAM-SHA-256", hashcat: 28600 }] },
  { re: /^S:[0-9A-F]{60}$/i, list: [{ name: "Oracle 11g (S:)", hashcat: 112 }] },
  { re: /^\$BLAKE2\$[0-9a-f]{128}$/i, list: [{ name: "BLAKE2b-512", hashcat: 600 }] },
  { re: /^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*$/, list: [{ name: "JSON Web Token (not a hash; HS256 signature crackable)", hashcat: 16500, note: "jwt" }] },
  { re: /^[0-9a-f]{32}:.+$/i, list: [{ name: "md5($pass.$salt)", hashcat: 10 }, { name: "md5($salt.$pass)", hashcat: 20 }, { name: "HMAC-MD5 (key = salt)", hashcat: 50 }] },
  { re: /^[0-9a-f]{40}:.+$/i, list: [{ name: "sha1($pass.$salt)", hashcat: 110 }, { name: "sha1($salt.$pass)", hashcat: 120 }, { name: "HMAC-SHA1 (key = salt)", hashcat: 150 }] },
  { re: /^[0-9a-f]{64}:.+$/i, list: [{ name: "sha256($pass.$salt)", hashcat: 1410 }, { name: "sha256($salt.$pass)", hashcat: 1420 }, { name: "HMAC-SHA256 (key = salt)", hashcat: 1450 }] },
  { re: /^[0-9a-f]{128}:.+$/i, list: [{ name: "sha512($pass.$salt)", hashcat: 1710 }, { name: "sha512($salt.$pass)", hashcat: 1720 }] },
  { re: /^[./0-9A-Za-z]{13}$/, list: [{ name: "DES crypt (Unix traditional)", hashcat: 1500, john: "descrypt" }] },
  // Plain hex by length.
  { re: H(4), list: [{ name: "CRC-16" }, { name: "Fletcher-16" }] },
  { re: H(8), list: [{ name: "CRC-32", hashcat: 11500, john: "crc32" }, { name: "Adler-32" }, { name: "CRC-32C" }, { name: "FNV-1a 32" }, { name: "MurmurHash3 32" }] },
  { re: H(16), list: [{ name: "MySQL 3.2.3 (old PASSWORD())", hashcat: 200, john: "mysql" }, { name: "CRC-64" }, { name: "FNV-1a 64" }, { name: "xxHash64" }, { name: "SipHash-2-4" }, { name: "Half MD5", hashcat: 5100 }] },
  { re: H(32), list: [{ name: "MD5", hashcat: 0, john: "raw-md5" }, { name: "NTLM", hashcat: 1000, john: "nt" }, { name: "MD4", hashcat: 900, john: "raw-md4" }, { name: "LM", hashcat: 3000, john: "lm" }, { name: "md5(md5($pass))", hashcat: 2600 }, { name: "RIPEMD-128" }, { name: "MD2" }, { name: "Tiger-128" }, { name: "HAVAL-128" }, { name: "xxHash128" }] },
  { re: H(40), list: [{ name: "SHA-1", hashcat: 100, john: "raw-sha1" }, { name: "RIPEMD-160", hashcat: 6000, john: "ripemd-160" }, { name: "sha1(sha1($pass))", hashcat: 4500 }, { name: "MySQL 4.1+ without the *", hashcat: 300 }, { name: "Tiger-160" }, { name: "HAVAL-160" }] },
  { re: H(48), list: [{ name: "Tiger-192", john: "tiger" }, { name: "HAVAL-192" }] },
  { re: H(56), list: [{ name: "SHA-224", hashcat: 1300, john: "raw-sha224" }, { name: "SHA3-224", hashcat: 17300 }, { name: "Keccak-224", hashcat: 17700 }, { name: "SHA-512/224" }, { name: "HAVAL-224" }] },
  { re: H(64), list: [{ name: "SHA-256", hashcat: 1400, john: "raw-sha256" }, { name: "SHA3-256", hashcat: 17400, john: "raw-sha3" }, { name: "Keccak-256 (Ethereum)", hashcat: 17800, john: "raw-keccak-256" }, { name: "BLAKE2s-256" }, { name: "BLAKE3" }, { name: "SHA-512/256" }, { name: "RIPEMD-256" }, { name: "GOST R 34.11-94", hashcat: 6900, john: "gost" }, { name: "Streebog-256", hashcat: 11700 }, { name: "HAVAL-256" }, { name: "Snefru-256" }] },
  { re: H(80), list: [{ name: "RIPEMD-320" }] },
  { re: H(96), list: [{ name: "SHA-384", hashcat: 10800, john: "raw-sha384" }, { name: "SHA3-384", hashcat: 17500 }, { name: "Keccak-384", hashcat: 17900 }, { name: "BLAKE2b-384" }] },
  { re: H(128), list: [{ name: "SHA-512", hashcat: 1700, john: "raw-sha512" }, { name: "SHA3-512", hashcat: 17600 }, { name: "Keccak-512", hashcat: 18000 }, { name: "Whirlpool", hashcat: 6100, john: "whirlpool" }, { name: "BLAKE2b-512", hashcat: 600 }, { name: "Streebog-512", hashcat: 11800 }] },
  // Base64 of a raw digest, by decoded size.
  { re: /^[A-Za-z0-9+/]{22}==$/, list: [{ name: "MD5, Base64" }, { name: "NTLM / MD4, Base64" }] },
  { re: /^[A-Za-z0-9+/]{27}=$/, list: [{ name: "SHA-1, Base64" }, { name: "RIPEMD-160, Base64" }] },
  { re: /^[A-Za-z0-9+/]{43}=$/, list: [{ name: "SHA-256, Base64" }, { name: "SHA3-256, Base64" }] },
  { re: /^[A-Za-z0-9+/]{64}$/, list: [{ name: "SHA-384, Base64" }] },
  { re: /^[A-Za-z0-9+/]{86}==$/, list: [{ name: "SHA-512, Base64" }, { name: "SHA3-512, Base64" }] },
];

export type Analysis = { input: string; user?: string; length: number; charset: "hex" | "base64" | "crypt" | "other"; bits?: number; candidates: Candidate[] };

export function analyse(raw: string): Analysis {
  let s = raw.trim();
  let user: string | undefined;
  // "user:hash" lines from /etc/shadow, htpasswd or a dump; keep the hash part when the whole line is unknown.
  const tryList = (x: string) => RULES.find((r) => r.re.test(x))?.list ?? [];
  let candidates = tryList(s);
  if (!candidates.length && s.includes(":")) {
    const parts = s.split(":");
    for (let i = 1; i < parts.length && !candidates.length; i++) {
      const rest = parts.slice(i).join(":");
      const one = parts[i];
      const hit = tryList(one).length ? one : tryList(rest).length ? rest : "";
      if (hit) {
        user = parts.slice(0, i).join(":");
        s = hit;
        candidates = tryList(hit);
      }
    }
  }
  const charset = /^[0-9a-f]+$/i.test(s) ? "hex" : /^[./0-9A-Za-z]+$/.test(s) ? "crypt" : /^[A-Za-z0-9+/]+={0,2}$/.test(s) ? "base64" : "other";
  const bits = charset === "hex" ? s.length * 4 : undefined;
  return { input: s, user, length: s.length, charset, bits, candidates };
}
