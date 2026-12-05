// Secret detection for the Secret Scrubber tool. Pure functions, no network.

export type Group = "keys" | "jwt" | "pem" | "passwords" | "emails" | "ips" | "entropy";
export type Rule = { id: string; group: Group; re: RegExp; part?: number };
export type Hit = { start: number; end: number; rule: string; group: Group };

// Order matters: earlier rules win when matches overlap.
export const RULES: Rule[] = [
  { id: "pem", group: "pem", re: /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----/g },
  { id: "anthropic", group: "keys", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { id: "openai", group: "keys", re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g },
  { id: "aws-key", group: "keys", re: /\b(?:AKIA|ASIA|ABIA|ACCA)[0-9A-Z]{16}\b/g },
  { id: "aws-secret", group: "keys", re: /(aws_?secret_?(?:access_?)?key["']?\s*[:=]\s*["']?)([A-Za-z0-9/+=]{40})/gi, part: 2 },
  { id: "github", group: "keys", re: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/g },
  { id: "stripe", group: "keys", re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}|\bwhsec_[A-Za-z0-9]{20,}/g },
  { id: "slack", group: "keys", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}|https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g },
  { id: "google", group: "keys", re: /\bAIza[0-9A-Za-z_-]{35}\b|\bGOCSPX-[A-Za-z0-9_-]{20,}|\bya29\.[A-Za-z0-9_-]{20,}/g },
  { id: "npm", group: "keys", re: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { id: "sendgrid", group: "keys", re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g },
  { id: "jwt", group: "jwt", re: /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{8,}/g },
  { id: "url-password", group: "passwords", re: /([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)([^\s@/]+)(?=@)/gi, part: 2 },
  { id: "bearer", group: "passwords", re: /(\b(?:Bearer|Basic|Token)\s+)([A-Za-z0-9._~+/-]{12,}=*)/g, part: 2 },
  {
    id: "assignment",
    group: "passwords",
    re: /((?:password|passwd|pwd|pass|secret|token|api[_-]?key|apikey|access[_-]?key|client[_-]?secret|private[_-]?key|auth[_-]?token)["']?\s*[:=]\s*["']?)([^\s"',;]{4,})/gi,
    part: 2,
  },
  { id: "email", group: "emails", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { id: "ipv4", group: "ips", re: /\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}\b/g },
  { id: "ipv6", group: "ips", re: /\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b|\b(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}:?){1,6}[0-9a-f]{1,4}\b/gi },
];

function entropy(s: string) {
  const f = new Map<string, number>();
  for (const ch of s) f.set(ch, (f.get(ch) ?? 0) + 1);
  let e = 0;
  for (const n of f.values()) e -= (n / s.length) * Math.log2(n / s.length);
  return e;
}

export function scan(text: string, groups: Set<Group>): Hit[] {
  const hits: Hit[] = [];
  const taken = (a: number, b: number) => hits.some((h) => a < h.end && b > h.start);
  for (const r of RULES) {
    if (!groups.has(r.group)) continue;
    r.re.lastIndex = 0;
    for (const m of text.matchAll(r.re)) {
      let start = m.index ?? 0;
      let value = m[0];
      if (r.part) {
        start += m[0].indexOf(m[r.part], (m[1] ?? "").length);
        value = m[r.part];
      }
      // Skip obvious placeholders in assignments: "password: ****", "${TOKEN}", "<your-key>".
      if (r.id === "assignment" && /^(\*+|x+|\$\{?\w+\}?|<[^>]*>|true|false|null|none|required|optional|string)$/i.test(value)) continue;
      const end = start + value.length;
      if (!taken(start, end)) hits.push({ start, end, rule: r.id, group: r.group });
    }
  }
  if (groups.has("entropy")) {
    for (const m of text.matchAll(/[A-Za-z0-9+/_=-]{24,}/g)) {
      const s = m[0];
      const start = m.index ?? 0;
      if (taken(start, start + s.length)) continue;
      if (!/[a-z]/.test(s) || !/[A-Z]/.test(s) || !/\d/.test(s)) continue;
      if (/^[a-f0-9]+$/i.test(s) && s.length <= 40) continue; // likely a git hash
      if (entropy(s) >= 4.2) hits.push({ start, end: start + s.length, rule: "entropy", group: "entropy" });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}

export type Style = "label" | "mask" | "partial";

export function replacement(value: string, rule: string, style: Style) {
  if (style === "mask") return "*".repeat(Math.min(Math.max(value.length, 8), 24));
  if (style === "partial") return value.length > 12 ? value.slice(0, 4) + "*".repeat(8) : "*".repeat(8);
  return `[REDACTED:${rule}]`;
}

export function redact(text: string, hits: Hit[], style: Style) {
  let out = "";
  let at = 0;
  for (const h of hits) {
    out += text.slice(at, h.start);
    out += h.rule === "pem" && style === "label" ? "[REDACTED:private-key]" : replacement(text.slice(h.start, h.end), h.rule, style);
    at = h.end;
  }
  return out + text.slice(at);
}

/** Example input with fake secrets, assembled at run time so the source never contains key-shaped strings. */
export function sample() {
  const pat = "aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9fG2hJ4kL6mN8pQ0rS";
  const fake = (prefix: string, n: number) => prefix + pat.slice(0, n);
  const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiIxMjM0NSIsIm5hbWUiOiJKYW5lIn0", fake("", 43)].join(".");
  return `2026-12-04T09:14:02Z INFO  boot: connecting to postgres://app_user:${fake("Pw", 12)}@10.0.4.17:5432/orders
2026-12-04T09:14:03Z DEBUG config loaded: STRIPE_KEY=${fake("sk_" + "live_", 24)}
2026-12-04T09:14:03Z DEBUG config loaded: OPENAI_API_KEY=${fake("sk-" + "proj-", 40)}
2026-12-04T09:14:04Z WARN  github: request failed for token ${fake("gh" + "p_", 36)}
2026-12-04T09:14:05Z INFO  aws: using key ${"AKIA" + "EXAMPLE0" + "QWERTY12"}
2026-12-04T09:14:06Z ERROR http: 401 for jane.doe@example.com from 203.0.113.42
  Authorization: Bearer ${jwt}
2026-12-04T09:14:07Z INFO  slack: posting to ${"https://hooks.slack.com/" + "services/T000/B000/" + pat.slice(0, 24)}
password = "${fake("hunter", 8)}"
`;
}
