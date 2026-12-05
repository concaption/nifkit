// robots.txt parsing and matching per RFC 9309 (as Google implements it): most specific user-agent group,
// longest matching rule wins, Allow wins ties, * and $ wildcards.
import type { Issue } from "./ui";

export type Rule = { allow: boolean; path: string; line: number };
export type Group = { agents: string[]; rules: Rule[]; line: number; crawlDelay?: string };
export type Robots = { groups: Group[]; sitemaps: string[]; issues: Issue[]; host?: string };

const KNOWN = new Set(["user-agent", "allow", "disallow", "sitemap", "crawl-delay", "host", "clean-param", "noindex", "request-rate", "visit-time"]);

export function parseRobots(text: string): Robots {
  const groups: Group[] = [];
  const sitemaps: string[] = [];
  const issues: Issue[] = [];
  let cur: Group | null = null;
  let lastWasAgent = false;
  let host: string | undefined;
  text.split(/\r\n|\r|\n/).forEach((rawLine, idx) => {
    const line = idx + 1;
    const noComment = rawLine.replace(/#.*$/, "").trim();
    if (!noComment) return;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(noComment);
    if (!m) {
      issues.push({ severity: "error", code: "r_syntax", line, col: 1 });
      return;
    }
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (!KNOWN.has(key)) {
      const fix = key === "useragent" || key === "user_agent" ? "User-agent" : key === "dissallow" || key === "disalow" ? "Disallow" : key === "site-map" ? "Sitemap" : "";
      issues.push({ severity: "warning", code: fix ? "r_typo" : "r_unknown", vars: { k: m[1], fix }, line, col: 1 });
      return;
    }
    if (key === "user-agent") {
      if (!value) issues.push({ severity: "error", code: "r_emptyAgent", line, col: 1 });
      if (!lastWasAgent || !cur) {
        cur = { agents: [], rules: [], line };
        groups.push(cur);
      }
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
      return;
    }
    lastWasAgent = false;
    if (key === "sitemap") {
      if (!/^https?:\/\//i.test(value)) issues.push({ severity: "warning", code: "r_sitemapAbs", line, col: 1 });
      sitemaps.push(value);
      return;
    }
    if (key === "host") {
      host = value;
      issues.push({ severity: "info", code: "r_hostDirective", line, col: 1 });
      return;
    }
    if (!cur) {
      issues.push({ severity: "error", code: "r_noAgent", vars: { k: m[1] }, line, col: 1 });
      return;
    }
    if (key === "allow" || key === "disallow") {
      if (value && !value.startsWith("/") && !value.startsWith("*")) issues.push({ severity: "warning", code: "r_noSlash", vars: { v: value }, line, col: 1 });
      if (key === "disallow" && !value) return; // "Disallow:" allows everything
      if (key === "allow" && !value) return;
      cur.rules.push({ allow: key === "allow", path: value, line });
      return;
    }
    if (key === "crawl-delay") {
      cur.crawlDelay = value;
      issues.push({ severity: "info", code: "r_crawlDelay", line, col: 1 });
      return;
    }
    if (key === "noindex") issues.push({ severity: "warning", code: "r_noindex", line, col: 1 });
  });
  if (!groups.length) issues.push({ severity: "warning", code: "r_noGroups" });
  return { groups, sitemaps, issues, host };
}

function patternToRegex(p: string) {
  const anchored = p.endsWith("$");
  const body = (anchored ? p.slice(0, -1) : p)
    .split("*")
    .map((s) => normalizePath(s).replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp("^" + body + (anchored ? "$" : ""));
}

/** Percent-encode characters that should be encoded, decode unreserved ones, so equal paths compare equal. */
function normalizePath(p: string) {
  return p
    .replace(/%([0-9a-fA-F]{2})/g, (m, h) => {
      const ch = String.fromCharCode(parseInt(h, 16));
      return /[A-Za-z0-9\-._~]/.test(ch) ? ch : "%" + h.toUpperCase();
    })
    .replace(/[^\x21-\x7e]/g, (ch) => encodeURIComponent(ch));
}

export function pickGroup(r: Robots, ua: string): { group: Group | null; name: string } {
  const u = ua.toLowerCase().trim();
  // Product token from a full UA string ("... Googlebot/2.1 ...") or the bare token.
  let best: { g: Group; name: string } | null = null;
  for (const g of r.groups) {
    for (const a of g.agents) {
      if (a === "*") continue;
      const tokenMatch = u === a || new RegExp(`(^|[^a-z0-9-])${a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9-]|$)`).test(u);
      if (tokenMatch && (!best || a.length > best.name.length)) best = { g, name: a };
    }
  }
  if (best) {
    // Merge all groups naming the same agent.
    const merged: Group = { agents: [best.name], rules: r.groups.filter((g) => g.agents.includes(best!.name)).flatMap((g) => g.rules), line: best.g.line, crawlDelay: best.g.crawlDelay };
    return { group: merged, name: best.name };
  }
  const stars = r.groups.filter((g) => g.agents.includes("*"));
  if (!stars.length) return { group: null, name: "" };
  return { group: { agents: ["*"], rules: stars.flatMap((g) => g.rules), line: stars[0].line, crawlDelay: stars[0].crawlDelay }, name: "*" };
}

export function testPath(group: Group | null, path: string): { allowed: boolean; rule: Rule | null } {
  if (!group) return { allowed: true, rule: null };
  const p = normalizePath(path || "/");
  if (p === "/robots.txt") return { allowed: true, rule: null };
  let best: Rule | null = null;
  for (const rule of group.rules) {
    if (!patternToRegex(rule.path).test(p)) continue;
    const len = rule.path.length;
    if (!best || len > best.path.length || (len === best.path.length && rule.allow && !best.allow)) best = rule;
  }
  return { allowed: best ? best.allow : true, rule: best };
}

export function pathOf(input: string) {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return u.pathname + u.search;
    } catch {
      return s;
    }
  }
  return s.startsWith("/") ? s : "/" + s;
}
