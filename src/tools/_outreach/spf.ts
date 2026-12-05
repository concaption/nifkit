// SPF (RFC 7208) parsing and the 10-DNS-lookup limit.
import { txt } from "./doh";

export type SpfTerm = { raw: string; qualifier: "+" | "-" | "~" | "?"; name: string; value: string; kind: "mechanism" | "modifier" | "unknown" };

const MECH = ["all", "include", "a", "mx", "ptr", "ip4", "ip6", "exists"];
/** Mechanisms and modifiers that cost one DNS lookup each (RFC 7208 section 4.6.4). */
export const LOOKUP_TERMS = ["include", "a", "mx", "ptr", "exists", "redirect"];

export function parseSpf(record: string): SpfTerm[] {
  return record
    .trim()
    .split(/\s+/)
    .slice(1)
    .filter(Boolean)
    .map((raw) => {
      const mod = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(raw);
      if (mod) return { raw, qualifier: "+", name: mod[1].toLowerCase(), value: mod[2], kind: "modifier" } as SpfTerm;
      const m = /^([+\-~?]?)([a-z0-9]+)(?:[:/](.*))?$/i.exec(raw);
      const q = (m?.[1] || "+") as SpfTerm["qualifier"];
      const name = (m?.[2] ?? raw).toLowerCase();
      const value = raw.includes(":") ? raw.slice(raw.indexOf(":") + 1) : raw.includes("/") ? raw.slice(raw.indexOf("/")) : "";
      return { raw, qualifier: q, name, value, kind: MECH.includes(name) ? "mechanism" : "unknown" } as SpfTerm;
    });
}

export const isSpf = (s: string) => /^v=spf1(\s|$)/i.test(s.trim());

/** Lookups in one record only (no recursion). */
export function directLookups(terms: SpfTerm[]) {
  return terms.filter((t) => LOOKUP_TERMS.includes(t.name)).length;
}

export type SpfNode = {
  domain: string;
  record: string | null;
  /** Lookups this node's own terms cost. */
  own: number;
  /** Own + every nested include/redirect. */
  total: number;
  children: SpfNode[];
  error?: "none" | "multiple" | "loop" | "depth" | "dns" | "void";
};

export type SpfReport = {
  root: SpfNode;
  lookups: number;
  voidLookups: number;
  records: string[];
  terms: SpfTerm[];
  all: SpfTerm | null;
  problems: string[]; // keys, shown via t
  warnings: string[];
};

/** Fetches the domain's SPF and walks every include/redirect, counting DNS lookups as receivers do. */
export async function evaluateSpf(domain: string, signal?: AbortSignal): Promise<SpfReport> {
  const problems = new Set<string>();
  const warnings = new Set<string>();
  let voidLookups = 0;
  const visiting = new Set<string>();

  async function walk(d: string, depth: number): Promise<SpfNode> {
    const node: SpfNode = { domain: d, record: null, own: 0, total: 0, children: [] };
    if (depth > 10) return { ...node, error: "depth" };
    if (visiting.has(d)) return { ...node, error: "loop" };
    visiting.add(d);
    let found: string[] = [];
    try {
      const r = await txt(d, signal);
      found = r.values.filter(isSpf);
      if (r.status === 3 || (r.status === 0 && !found.length && depth > 0)) voidLookups++;
      if (r.status !== 0 && r.status !== 3) node.error = "dns";
    } catch {
      node.error = "dns";
    }
    if (!found.length) {
      visiting.delete(d);
      return { ...node, error: node.error ?? "none" };
    }
    if (found.length > 1) node.error = "multiple";
    node.record = found[0];
    const terms = parseSpf(found[0]);
    node.own = directLookups(terms);
    node.total = node.own;
    for (const t of terms) {
      if (t.name === "include" || t.name === "redirect") {
        if (!t.value || t.value.includes("%")) continue; // macros cannot be expanded without a connecting IP
        const child = await walk(t.value.toLowerCase(), depth + 1);
        node.children.push(child);
        node.total += child.total;
      }
    }
    visiting.delete(d);
    return node;
  }

  const root = await walk(domain, 0);
  const records: string[] = [];
  try {
    records.push(...(await txt(domain, signal)).values.filter(isSpf));
  } catch {
    /* already reported */
  }
  const terms = root.record ? parseSpf(root.record) : [];
  const all = terms.find((t) => t.name === "all") ?? null;
  const redirect = terms.find((t) => t.name === "redirect");

  if (!root.record) problems.add("spfMissing");
  else {
    if (records.length > 1) problems.add("spfMultiple");
    if (root.total > 10) problems.add("spfTooMany");
    else if (root.total >= 8) warnings.add("spfNearLimit");
    if (voidLookups > 2) problems.add("spfVoid");
    if (!all && !redirect) warnings.add("spfNoAll");
    if (all?.qualifier === "+") problems.add("spfPlusAll");
    if (all?.qualifier === "?") warnings.add("spfNeutral");
    if (terms.some((t) => t.name === "ptr")) warnings.add("spfPtr");
    if (terms.some((t) => t.kind === "unknown")) problems.add("spfUnknown");
    if (root.record.length > 450) warnings.add("spfLong");
    const walkErr = (n: SpfNode): boolean => n.children.some((c) => c.error === "none" || c.error === "loop" || walkErr(c));
    if (walkErr(root)) problems.add("spfBrokenInclude");
    const allIdx = terms.findIndex((t) => t.name === "all");
    if (allIdx >= 0 && allIdx < terms.length - 1 && terms.slice(allIdx + 1).some((t) => t.kind === "mechanism")) warnings.add("spfAfterAll");
  }
  return { root, lookups: root.total, voidLookups, records, terms, all, problems: [...problems], warnings: [...warnings] };
}
