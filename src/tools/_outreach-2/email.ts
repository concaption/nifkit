// Email address checks for the outreach-2 list tools (offline: syntax, typos, role, free, disposable).
import { DOMAIN_TYPOS, FREE_MAIL, ROLE_PREFIXES, TLD_TYPOS } from "./data";

/** Practical syntax check (RFC 5321 lengths, no quoted local parts, a dotted domain with a 2+ letter TLD). */
export function validSyntax(email: string): boolean {
  if (email.length > 254) return false;
  const at = email.lastIndexOf("@");
  if (at < 1 || at !== email.indexOf("@")) return false;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (local.length > 64 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/i.test(local)) return false;
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return false;
  if (domain.length > 253 || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) {
    // Allow internationalised domains in Unicode form.
    if (!/^([\p{L}\p{N}]([\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}]{2,63}$/u.test(domain)) return false;
  }
  return true;
}

/** Strip mailto:, angle brackets, quotes, trailing punctuation; lowercase. */
export function tidy(raw: string): string {
  let s = (raw ?? "").trim();
  const angle = /<([^<>]+@[^<>]+)>/.exec(s);
  if (angle) s = angle[1];
  s = s.replace(/^mailto:/i, "").replace(/^["'(\[]+|["')\].,;:]+$/g, "").replace(/\s+/g, "");
  return s.toLowerCase();
}

/** Fix a known domain typo. Returns the corrected domain or null. */
export function fixDomain(domain: string): string | null {
  if (DOMAIN_TYPOS[domain]) return DOMAIN_TYPOS[domain];
  const m = /^(.*)\.([a-z.]+)$/.exec(domain);
  if (m) {
    const parts = domain.split(".");
    const tld = parts[parts.length - 1];
    if (TLD_TYPOS[tld] && parts.length >= 2) {
      const fixed = [...parts.slice(0, -1), TLD_TYPOS[tld]].join(".");
      return DOMAIN_TYPOS[fixed] ?? fixed;
    }
  }
  if (domain.endsWith(".")) return domain.replace(/\.+$/, "");
  return null;
}

export const isFree = (domain: string) => FREE_MAIL.has(domain);
export const isRole = (local: string) => ROLE_PREFIXES.has(local.split("+")[0].replace(/[._-]?\d+$/, ""));

/** Gmail ignores dots and +tags: john.smith+news@gmail.com == johnsmith@gmail.com. */
export function canonical(email: string): string {
  const at = email.lastIndexOf("@");
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.split("+")[0].replace(/\./g, "");
  else local = local.split("+")[0];
  return `${local}@${domain}`;
}

let disposable: Set<string> | null = null;
export async function loadDisposable(): Promise<Set<string>> {
  if (!disposable) {
    const mod = await import("./disposable");
    disposable = new Set(mod.default.split(" "));
  }
  return disposable;
}

/** Disposable if the domain or any parent domain is listed. */
export function isDisposable(domain: string, set: Set<string>) {
  if (set.has(domain)) return true;
  const parts = domain.split(".");
  for (let i = 1; i < parts.length - 1; i++) if (set.has(parts.slice(i).join("."))) return true;
  return false;
}
