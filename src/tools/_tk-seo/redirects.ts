// Redirect rules from old -> new URL pairs, for Apache, Nginx, Caddy, Vercel, Netlify and Cloudflare Pages.
// A pair whose old path ends in "/*" is a prefix rule; if the new one also ends in "/*", the rest of the path is kept.

export type Status = 301 | 302 | 307 | 308;
export type Rule = { line: number; from: string; query: string; to: string; prefix: boolean; keepRest: boolean };
export type ParseIssue = { line: number; kind: "bad" | "notPath" | "duplicate" | "self" | "chain" | "loop" | "otherHost"; detail: string };
export type Options = { status: Status; keepQuery: boolean; slash: boolean; nocase: boolean; flatten: boolean };

function splitPair(line: string): [string, string] | null {
  const s = line.trim();
  const arrow = s.split(/\s*(?:->|=>|→)\s*/);
  if (arrow.length === 2 && arrow[0] && arrow[1]) return [arrow[0].trim(), arrow[1].trim()];
  const csv = s.match(/^"?([^",\t]+?)"?\s*[,\t;]\s*"?([^",\t]+?)"?(?:\s*[,\t;].*)?$/);
  if (csv) return [csv[1].trim(), csv[2].trim()];
  const ws = s.split(/\s+/);
  if (ws.length >= 2) return [ws[0], ws[1]];
  return null;
}

/** Parse pairs. Old URLs may be full URLs (the host is dropped) or paths. Header rows like "old,new" are skipped. */
export function parseRules(text: string, flatten: boolean): { rules: Rule[]; issues: ParseIssue[]; hosts: string[] } {
  const rules: Rule[] = [];
  const issues: ParseIssue[] = [];
  const hosts = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const s = raw.trim();
    if (!s || s.startsWith("#") || s.startsWith("//")) return;
    const pair = splitPair(s);
    if (!pair) return issues.push({ line, kind: "bad", detail: s });
    let [from, to] = pair;
    if (i === 0 && /^(old|from|source)/i.test(from) && /^(new|to|target|destination)/i.test(to)) return;
    if (/^https?:\/\//i.test(from)) {
      try {
        const u = new URL(from);
        hosts.add(u.host);
        from = u.pathname + u.search;
      } catch {
        return issues.push({ line, kind: "bad", detail: s });
      }
    }
    if (!from.startsWith("/")) return issues.push({ line, kind: "notPath", detail: from });
    let query = "";
    const q = from.indexOf("?");
    if (q >= 0) {
      query = from.slice(q + 1);
      from = from.slice(0, q);
    }
    const prefix = from.endsWith("/*");
    if (prefix) from = from.slice(0, -2) || "/";
    const keepRest = prefix && to.endsWith("/*");
    if (keepRest) to = to.slice(0, -2);
    if (!prefix && from.length > 1 && from.endsWith("/")) from = from.replace(/\/+$/, "");
    rules.push({ line, from, query, to, prefix, keepRest });
  });
  if (hosts.size > 1) issues.push({ line: 0, kind: "otherHost", detail: [...hosts].join(", ") });

  // Duplicates and self-redirects.
  const key = (r: Rule) => `${r.prefix ? "P" : "E"}${r.from.toLowerCase()}?${r.query}`;
  const seen = new Map<string, Rule>();
  const kept: Rule[] = [];
  for (const r of rules) {
    const k = key(r);
    if (seen.has(k)) {
      issues.push({ line: r.line, kind: "duplicate", detail: r.from + (r.query ? "?" + r.query : "") });
      continue;
    }
    const target = pathOf(r.to);
    if (!r.prefix && !r.query && target !== null && norm(target) === norm(r.from)) {
      issues.push({ line: r.line, kind: "self", detail: r.from });
      continue;
    }
    seen.set(k, r);
    kept.push(r);
  }

  // Chains and loops between exact rules (A -> B, B -> C).
  const looped = new Set<Rule>();
  const exact = new Map(kept.filter((r) => !r.prefix && !r.query).map((r) => [norm(r.from), r]));
  for (const r of kept) {
    if (r.prefix || r.query) continue;
    let cur = r.to;
    const path = [r.from];
    let loop = false;
    for (let hop = 0; hop < 20; hop++) {
      const p = pathOf(cur);
      const next = p !== null ? exact.get(norm(p)) : undefined;
      if (!next) break;
      if (path.some((x) => norm(x) === norm(next.from))) {
        loop = true;
        break;
      }
      path.push(next.from);
      cur = next.to;
    }
    if (loop) {
      issues.push({ line: r.line, kind: "loop", detail: [...path, path[0]].join(" > ") });
      looped.add(r);
    }
    else if (path.length > 1) {
      issues.push({ line: r.line, kind: "chain", detail: `${[...path, cur].join(" > ")}` });
      if (flatten) r.to = cur;
    }
  }
  // Loops would send visitors round in circles, so they are left out of the output.
  return { rules: kept.filter((r) => !looped.has(r)), issues, hosts: [...hosts] };
}

const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p).toLowerCase();
/** Path of a target if it points at this site (a path), else null for other hosts. */
function pathOf(to: string): string | null {
  if (to.startsWith("/")) return to.split(/[?#]/)[0];
  return null;
}

const reEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\ ");
const qs = (q: string) => "^" + reEsc(q) + "$";

export function apache(rules: Rule[], o: Options): string {
  const out = ["# Apache (.htaccess or <VirtualHost>), needs mod_rewrite", "RewriteEngine On", ""];
  for (const r of rules) {
    const flags = [`R=${o.status}`, "L", ...(o.nocase ? ["NC"] : []), ...(o.keepQuery || r.query ? [] : ["QSD"])].join(",");
    const path = reEsc(r.from.replace(/^\//, ""));
    if (r.query) out.push(`RewriteCond %{QUERY_STRING} ${qs(r.query)}${o.nocase ? " [NC]" : ""}`);
    // A target ending in "?" drops the matched query string.
    const to = r.query && !o.keepQuery ? r.to + (r.to.includes("?") ? "" : "?") : r.to;
    if (r.prefix) out.push(`RewriteRule ^${path ? path + "(?:/(.*))?" : "(.*)"}$ ${r.keepRest ? `${to.replace(/\/$/, "")}/$1` : to} [${flags}]`);
    else out.push(`RewriteRule ^${path}${o.slash && path ? "/?" : ""}$ ${to} [${flags}]`);
  }
  return out.join("\n");
}

export function nginx(rules: Rule[], o: Options): string {
  const out = ["# Nginx: inside the server { } block"];
  const args = o.keepQuery ? "$is_args$args" : "";
  const byPath = new Map<string, Rule[]>();
  for (const r of rules) {
    if (!r.query) continue;
    byPath.set(r.from, [...(byPath.get(r.from) ?? []), r]);
  }
  const ci = o.nocase ? "~*" : "~";
  for (const r of rules) {
    if (r.query) continue;
    const p = reEsc(r.from).replace(/\\ /g, " ");
    if (r.prefix) {
      const base = r.from === "/" ? "" : p;
      out.push(`location ${ci} "^${base}(?:/(.*))?$" {\n    return ${o.status} ${r.keepRest ? `${r.to.replace(/\/$/, "")}/$1` : r.to}${args};\n}`);
    } else if (o.slash || o.nocase) out.push(`location ${ci} "^${p}${o.slash && r.from !== "/" ? "/?" : ""}$" {\n    return ${o.status} ${r.to}${args};\n}`);
    else out.push(`location = "${r.from}" {\n    return ${o.status} ${r.to}${args};\n}`);
  }
  // Rules that match a query string: $request_uri holds the raw path and query.
  for (const rs of byPath.values())
    for (const r of rs) out.push(`if ($request_uri ${o.nocase ? "~*" : "~"} "^${reEsc(r.from).replace(/\\ /g, "%20")}\\?${reEsc(r.query)}$") {\n    return ${o.status} ${r.to};\n}`);
  return out.join("\n\n");
}

export function caddy(rules: Rule[], o: Options): string {
  const out = ["# Caddy: inside your site block, e.g. example.com { ... }"];
  const q = o.keepQuery ? "{?query}" : "";
  let n = 0;
  for (const r of rules) {
    if (r.query) {
      n++;
      const [k, v = ""] = r.query.split("&")[0].split("=");
      out.push(`@r${n} {\n    path ${r.from}\n    query ${k}=${v}\n}\nredir @r${n} ${r.to} ${o.status}`);
    } else if (r.prefix) {
      n++;
      const base = r.from === "/" ? "" : reEsc(r.from).replace(/\\ /g, " ");
      out.push(`@r${n} path_regexp r${n} ^${base}(?:/(.*))?$\nredir @r${n} ${r.keepRest ? `${r.to.replace(/\/$/, "")}/{re.r${n}.1}` : r.to}${q} ${o.status}`);
    } else {
      out.push(`redir ${r.from} ${r.to}${q} ${o.status}`);
      if (o.slash && r.from !== "/") out.push(`redir ${r.from}/ ${r.to}${q} ${o.status}`);
    }
  }
  return out.join("\n");
}

export function vercel(rules: Rule[], o: Options): string {
  const redirects = rules.map((r) => {
    const query = r.query
      ? r.query.split("&").map((kv) => {
          const [key, value] = kv.split("=");
          return value != null && value !== "" ? { type: "query", key, value } : { type: "query", key };
        })
      : undefined;
    const source = r.prefix ? `${r.from === "/" ? "" : r.from}/:path*` : r.from;
    const destination = r.keepRest ? `${r.to.replace(/\/$/, "")}/:path*` : r.to;
    return { source, ...(query ? { has: query } : {}), destination, statusCode: o.status };
  });
  return JSON.stringify({ redirects }, null, 2);
}

/** Netlify `_redirects`. Cloudflare Pages reads the same file format. */
export function redirectsFile(rules: Rule[], o: Options, host: "netlify" | "cloudflare"): string {
  const out = [host === "netlify" ? "# Netlify: save as _redirects in your publish folder" : "# Cloudflare Pages: save as _redirects in your build output folder"];
  for (const r of rules) {
    const from = r.prefix ? `${r.from === "/" ? "" : r.from}/*` : r.from;
    const to = r.keepRest ? `${r.to.replace(/\/$/, "")}/:splat` : r.to;
    if (r.query) {
      if (host === "cloudflare") {
        out.push(`# Skipped ${r.from}?${r.query}: Cloudflare Pages redirects cannot match a query string`);
        continue;
      }
      const params = r.query.split("&").map((kv) => kv.split("=")[0] + "=:" + kv.split("=")[0].replace(/\W/g, ""));
      out.push(`# Netlify matches the query key, not its value (${r.query})`);
      out.push(`${from}  ${params.join("  ")}  ${to}  ${o.status}`);
      continue;
    }
    out.push(`${from}  ${to}  ${o.status}`);
  }
  return out.join("\n");
}
