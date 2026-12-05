// SPF record parsing (RFC 7208) and recursive DNS lookup counting via DoH.
import { txtRecords } from "./doh";

export type Term = { raw: string; qualifier: "+" | "-" | "~" | "?"; kind: string; value: string; lookups: number; error?: string; child?: SpfNode };
export type SpfNode = { domain: string; record: string | null; terms: Term[]; errors: string[]; lookups: number; voids: number; multiple?: boolean };

const LOOKUP = new Set(["include", "a", "mx", "ptr", "exists", "redirect"]);

export function parseSpf(record: string): { terms: Term[]; errors: string[] } {
  const errors: string[] = [];
  const parts = record.trim().split(/\s+/);
  if (!/^v=spf1$/i.test(parts[0] ?? "")) errors.push("noVersion");
  const terms: Term[] = [];
  let sawAll = false;
  let sawRedirect = false;
  for (const raw of parts.slice(1)) {
    if (!raw) continue;
    const mod = /^(redirect|exp)=(.*)$/i.exec(raw);
    if (mod) {
      const kind = mod[1].toLowerCase();
      if (kind === "redirect") {
        if (sawRedirect) errors.push("dupRedirect");
        sawRedirect = true;
      }
      terms.push({ raw, qualifier: "+", kind, value: mod[2], lookups: kind === "redirect" ? 1 : 0, error: mod[2] ? undefined : "emptyValue" });
      continue;
    }
    const m = /^([+\-~?]?)([a-z0-9]+)(?:[:/](.*))?$/i.exec(raw);
    if (!m) {
      terms.push({ raw, qualifier: "+", kind: "unknown", value: raw, lookups: 0, error: "syntax" });
      continue;
    }
    const qualifier = (m[1] || "+") as Term["qualifier"];
    const kind = m[2].toLowerCase();
    const value = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw.includes("/") ? raw.slice(raw.indexOf("/")) : "";
    const term: Term = { raw, qualifier, kind, value, lookups: LOOKUP.has(kind) ? 1 : 0 };
    if (!["all", "include", "a", "mx", "ptr", "ip4", "ip6", "exists"].includes(kind)) term.error = "unknownMech";
    if (kind === "all") {
      if (value) term.error = "syntax";
      sawAll = true;
    } else if (sawAll) term.error = "afterAll";
    if ((kind === "include" || kind === "exists") && !value) term.error = "needsDomain";
    if (kind === "ip4" && !/^(\d{1,3}\.){3}\d{1,3}(\/(\d|[12]\d|3[0-2]))?$/.test(value)) term.error = "badIp4";
    if (kind === "ip6" && !/^[0-9a-f:.]+(\/(\d|[1-9]\d|1[01]\d|12[0-8]))?$/i.test(value)) term.error = "badIp6";
    terms.push(term);
  }
  if (sawAll && sawRedirect) errors.push("redirectIgnored");
  return { terms, errors };
}

export async function checkSpf(domain: string, depth = 0, seen = new Set<string>()): Promise<SpfNode> {
  const node: SpfNode = { domain, record: null, terms: [], errors: [], lookups: 0, voids: 0 };
  if (seen.has(domain)) {
    node.errors.push("loop");
    return node;
  }
  seen.add(domain);
  const r = await txtRecords(domain);
  const spf = r.texts.filter((x) => /^v=spf1(\s|$)/i.test(x));
  if (r.status === 3 || !r.texts.length) node.voids++;
  if (!spf.length) {
    node.errors.push("noRecord");
    return node;
  }
  if (spf.length > 1) {
    node.errors.push("multiple");
    node.multiple = true;
  }
  node.record = spf[0];
  const p = parseSpf(spf[0]);
  node.terms = p.terms;
  node.errors.push(...p.errors);
  for (const t of node.terms) {
    node.lookups += t.lookups;
    if ((t.kind === "include" || t.kind === "redirect") && t.value && !t.error && depth < 10 && !/%\{/.test(t.value)) {
      t.child = await checkSpf(t.value.toLowerCase(), depth + 1, seen);
      node.lookups += t.child.lookups;
      node.voids += t.child.voids;
    }
  }
  return node;
}
