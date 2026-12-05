// Finds sensitive values in log text. Each rule returns spans; overlapping spans are resolved by rule order.
export type RuleId = "jwt" | "bearer" | "secret" | "card" | "email" | "urlcred" | "ipv4" | "ipv6" | "phone" | "uuid" | "mac" | "iban";
export type Span = { start: number; end: number; rule: RuleId; value: string };

function luhn(d: string) {
  let s = 0;
  let alt = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    s += n;
    alt = !alt;
  }
  return s % 10 === 0;
}

function ibanOk(s: string) {
  const x = s.replace(/\s/g, "").toUpperCase();
  const r = x.slice(4) + x.slice(0, 4);
  let mod = 0;
  for (const ch of r) {
    const v = /[A-Z]/.test(ch) ? String(ch.charCodeAt(0) - 55) : ch;
    for (const d of v) mod = (mod * 10 + Number(d)) % 97;
  }
  return mod === 1;
}

// group index to redact (0 = whole match)
const RULES: { id: RuleId; re: RegExp; group?: number; check?: (m: RegExpExecArray) => boolean }[] = [
  { id: "jwt", re: /\beyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g },
  { id: "urlcred", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:@/]+:([^\s@/]+)@/gi, group: 1 },
  { id: "bearer", re: /\b(?:Bearer|Basic|Token)\s+([A-Za-z0-9._~+/=-]{12,})/g, group: 1 },
  {
    id: "secret",
    re: /\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|sk_(?:live|test)_[A-Za-z0-9]{16,}|rk_(?:live|test)_[A-Za-z0-9]{16,}|pk_(?:live|test)_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[A-Za-z0-9_-]{20}|xox[abposr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|ya29\.[0-9A-Za-z_-]{20,}|SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|npm_[A-Za-z0-9]{36}|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)/g,
  },
  { id: "secret", re: /\b(?:password|passwd|pwd|secret|api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key|token)["']?\s*[:=]\s*["']?([^\s"',;&}]{4,})/gi, group: 1 },
  { id: "card", re: /\b(?:\d[ -]?){12,18}\d\b/g, check: (m) => {
      const d = m[0].replace(/\D/g, "");
      return d.length >= 13 && d.length <= 19 && /^(?:4|5[1-5]|2[2-7]|3[47]|6(?:011|5)|3(?:0[0-5]|[68])|35)/.test(d) && luhn(d);
    } },
  { id: "iban", re: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, check: (m) => ibanOk(m[0]) },
  { id: "email", re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { id: "uuid", re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi },
  { id: "mac", re: /\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g },
  { id: "ipv6", re: /(?<![\w:])(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}(?![\w:])|(?<![\w:])(?:[0-9a-fA-F]{1,4}:){1,7}:(?:[0-9a-fA-F]{1,4}(?::[0-9a-fA-F]{1,4}){0,6})?(?![\w:])/g, check: (m) => /[0-9a-f]/i.test(m[0]) && m[0].length > 4 && !/^\d+:\d+:?$/.test(m[0]) },
  { id: "ipv4", re: /\b(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}\b/g },
  { id: "phone", re: /(?<![\w.])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?)?\d{2,4}[\s.-]\d{3,4}[\s.-]?\d{3,4}(?![\w.])|(?<![\w])\+\d{8,15}\b/g, check: (m) => {
      const d = m[0].replace(/\D/g, "");
      return d.length >= 8 && d.length <= 15 && !/^\d{4}-\d{2}-\d{2}/.test(m[0]);
    } },
];

export const RULE_IDS: RuleId[] = ["email", "card", "phone", "ipv4", "ipv6", "jwt", "bearer", "secret", "urlcred", "uuid", "mac", "iban"];

export function findSpans(text: string, enabled: Set<RuleId>): Span[] {
  const all: (Span & { pri: number })[] = [];
  RULES.forEach((r, pri) => {
    if (!enabled.has(r.id)) return;
    const re = r.group ? new RegExp(r.re.source, r.re.flags + "d") : r.re;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (m[0] === "") {
        re.lastIndex++;
        continue;
      }
      if (r.check && !r.check(m)) continue;
      const g = r.group ?? 0;
      const v = m[g];
      if (!v) continue;
      const start = g ? (m as RegExpExecArray & { indices: [number, number][] }).indices[g][0] : m.index;
      all.push({ start, end: start + v.length, rule: r.id, value: v, pri });
    }
  });
  all.sort((a, b) => a.start - b.start || a.pri - b.pri || b.end - a.end);
  const out: Span[] = [];
  let lastEnd = -1;
  for (const s of all) {
    if (s.start < lastEnd) {
      const prev = out[out.length - 1];
      // a higher priority rule that fully covers the earlier one wins
      if (prev && s.pri < RULES.findIndex((r) => r.id === prev.rule) && s.start <= prev.start && s.end >= prev.end) {
        out[out.length - 1] = { start: s.start, end: s.end, rule: s.rule, value: s.value };
        lastEnd = s.end;
      }
      continue;
    }
    out.push({ start: s.start, end: s.end, rule: s.rule, value: s.value });
    lastEnd = s.end;
  }
  return out;
}

export type Style = "label" | "partial" | "pseudonym" | "stars";

export function replacement(s: Span, style: Style, pseudo: Map<string, string>, counters: Map<RuleId, number>): string {
  const label = s.rule.toUpperCase();
  if (style === "label") return `[${label}]`;
  if (style === "stars") return "*".repeat(Math.min(s.value.length, 12));
  if (style === "pseudonym") {
    const k = `${s.rule}|${s.value}`;
    if (!pseudo.has(k)) {
      const n = (counters.get(s.rule) ?? 0) + 1;
      counters.set(s.rule, n);
      pseudo.set(k, `<${s.rule}_${n}>`);
    }
    return pseudo.get(k)!;
  }
  // partial: keep a little context
  const v = s.value;
  if (s.rule === "email") {
    const [u, d] = v.split("@");
    return `${u[0]}***@${d}`;
  }
  if (s.rule === "card") {
    const d = v.replace(/\D/g, "");
    return `****${d.slice(-4)}`;
  }
  if (s.rule === "ipv4") return v.replace(/\.\d+\.\d+$/, ".x.x");
  if (s.rule === "phone") return v.replace(/\d(?=(?:\D*\d){2})/g, "*");
  if (v.length > 10) return `${v.slice(0, 4)}...${v.slice(-2)}`;
  return "*".repeat(v.length);
}

export function redact(text: string, spans: Span[], style: Style): string {
  const pseudo = new Map<string, string>();
  const counters = new Map<RuleId, number>();
  let out = "";
  let last = 0;
  for (const s of spans) {
    out += text.slice(last, s.start) + replacement(s, style, pseudo, counters);
    last = s.end;
  }
  return out + text.slice(last);
}
