// Can I Use: decode the generated data, search it, and summarise support. Pure, unit-checked in node.

export type Agent = { id: string; name: string; type: string; versions: [string, number, number][] };
export type Feature = {
  id: string;
  t: string;
  d: string;
  k: string;
  c: string[];
  sp: string;
  st: string;
  y: number;
  a: number;
  /** Baseline: "h<date>" widely, "l<date>" newly, "n" limited, "" unknown (not in web-features). */
  b: string;
  /** Support runs per agent, in agents order: "flag*count;flag". */
  s: string[];
  n: Record<string, string>;
  nt: string;
  w: string;
};
export type Data = { updated: string; ciuVer: string; wfVer: string; agents: Agent[]; statuses: Record<string, string>; features: Feature[] };

export type Level = "y" | "a" | "n" | "p" | "u";
export type Cell = { v: string; era: number; usage: number; level: Level; prefix: boolean; flag: boolean; notes: string[]; raw: string };

export function expand(runs: string): string[] {
  const out: string[] = [];
  for (const part of runs.split(";")) {
    const m = part.match(/^(.*)\*(\d+)$/);
    if (m) for (let i = 0; i < Number(m[2]); i++) out.push(m[1]);
    else out.push(part);
  }
  return out;
}

export function cell(raw: string, v: string, era: number, usage: number): Cell {
  const parts = raw.split(" ");
  const level = (["y", "a", "n", "p", "u"].includes(parts[0]) ? parts[0] : "u") as Level;
  return { v, era, usage, level, prefix: parts.includes("x"), flag: parts.includes("d"), notes: parts.filter((p) => p.startsWith("#")).map((p) => p.slice(1)), raw };
}

export function cells(f: Feature, agent: Agent, i: number): Cell[] {
  const flags = expand(f.s[i] ?? "");
  return agent.versions.map(([v, u, era], j) => cell(flags[j] ?? "u", v, era, u));
}

export type Verdict = { kind: "full" | "prefix" | "partial" | "flag" | "none" | "unknown"; since?: string; notes: string[] };

/** What the current version does, and since which version support has been unbroken. */
export function verdict(list: Cell[]): Verdict {
  const cur = [...list].reverse().find((c) => c.era <= 0) ?? list[list.length - 1];
  if (!cur) return { kind: "unknown", notes: [] };
  const kind: Verdict["kind"] = cur.level === "y" ? (cur.prefix ? "prefix" : "full") : cur.level === "a" ? "partial" : cur.flag ? "flag" : cur.level === "u" ? "unknown" : "none";
  let since: string | undefined;
  if (kind === "full" || kind === "partial" || kind === "prefix") {
    const past = list.filter((c) => c.era <= 0);
    let k = past.length - 1;
    while (k > 0 && past[k - 1].level === cur.level && past[k - 1].prefix === cur.prefix) k--;
    // One known version (caniuse lists only the current Android browsers): no "since".
    if (past.length > 1) since = past[k].v.split("-")[0];
  }
  return { kind, since, notes: cur.notes };
}

/** A strip of recent versions: last `past` before the current one, the current one, and up to `future` ahead. */
export function strip(list: Cell[], past = 7, future = 3): Cell[] {
  const ci = list.findLastIndex((c) => c.era <= 0);
  if (ci < 0) return list.slice(-past - 1);
  return list.slice(Math.max(0, ci - past), ci + 1 + future);
}

export type Baseline = { kind: "high" | "low" | "limited" | "unknown"; date?: string };
export function baseline(b: string): Baseline {
  if (b.startsWith("h")) return { kind: "high", date: b.slice(1) || undefined };
  if (b.startsWith("l")) return { kind: "low", date: b.slice(1) || undefined };
  if (b === "n") return { kind: "limited" };
  return { kind: "unknown" };
}

export function search(list: Feature[], q: string, cat: string, bl: string, limit = 80): Feature[] {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
  const pool = list.filter((f) => (cat === "all" || f.c.includes(cat) || (cat === "other" && !f.c.length)) && (bl === "all" || baseline(f.b).kind === bl));
  if (!ws.length) return pool.slice(0, limit);
  const out: [Feature, number][] = [];
  for (const f of pool) {
    const t = f.t.toLowerCase().replace(/^[^a-z0-9]+/, "");
    const id = f.id.toLowerCase();
    const k = f.k.toLowerCase();
    const d = f.d.toLowerCase();
    let s = 0;
    let ok = true;
    for (const w of ws) {
      const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(t)) s += 2;
      if (t.startsWith(w) || id === w) s += 10;
      else if (new RegExp(`\\b${esc}`).test(t)) s += 7;
      else if (t.includes(w) || id.includes(w)) s += 5;
      else if (k.includes(w)) s += 3;
      else if (d.includes(w)) s += 1;
      else {
        ok = false;
        break;
      }
    }
    if (ok) out.push([f, s + (f.id.startsWith("wf-") ? 0 : 0.5)]);
  }
  out.sort((a, b) => b[1] - a[1] || a[0].t.length - b[0].t.length);
  return out.slice(0, limit).map(([f]) => f);
}

/** The visitor's browser as a caniuse agent id and version, from the user agent string. */
export function detectAgent(ua: string): { id: string; version: string } | null {
  let m: RegExpMatchArray | null;
  if (/iPhone|iPad|iPod/.test(ua) && (m = ua.match(/OS (\d+)[_.](\d+)/))) return { id: "ios_saf", version: `${m[1]}.${m[2]}` };
  if ((m = ua.match(/SamsungBrowser\/(\d+(?:\.\d+)?)/))) return { id: "samsung", version: m[1] };
  if ((m = ua.match(/Edg\/(\d+)/))) return { id: "edge", version: m[1] };
  if ((m = ua.match(/OPR\/(\d+)/))) return { id: "opera", version: m[1] };
  if ((m = ua.match(/Firefox\/(\d+)/))) return { id: /Android/.test(ua) ? "and_ff" : "firefox", version: m[1] };
  if ((m = ua.match(/Chrome\/(\d+)/))) return { id: /Android/.test(ua) ? "and_chr" : "chrome", version: m[1] };
  if ((m = ua.match(/Version\/(\d+(?:\.\d+)?).*Safari/))) return { id: "safari", version: m[1] };
  if ((m = ua.match(/(?:MSIE |Trident\/.*rv:)(\d+)/))) return { id: "ie", version: m[1] };
  return null;
}

const num = (v: string) => v.split(/[.-]/).map(Number);
function inRange(range: string, v: string): boolean {
  const [a, b = a] = range.split("-");
  const cmp = (x: number[], y: number[]) => {
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  };
  const n = num(v);
  // Match on the parts the range gives ("17" covers 17.2; "15.2" vs "15.2-15.3").
  const trim = (x: number[], len: number) => x.slice(0, Math.max(len, 1));
  return cmp(trim(n, num(a).length), num(a)) >= 0 && cmp(trim(n, num(b).length), num(b)) <= 0;
}
/** The cell for a detected version: the matching range, else the newest version at or below it. */
export function cellFor(list: Cell[], version: string): Cell | null {
  const hit = list.find((c) => inRange(c.v, version));
  if (hit) return hit;
  const past = list.filter((c) => c.era <= 0);
  return past[past.length - 1] ?? null;
}

const VERDICT_TEXT: Record<Verdict["kind"], string> = { full: "yes", prefix: "yes, prefixed", partial: "partial", flag: "behind a flag", none: "no", unknown: "unknown" };

export function summaryMarkdown(f: Feature, agents: Agent[], url: string): string {
  const b = baseline(f.b);
  const bl = b.kind === "high" ? `Widely available (since ${b.date})` : b.kind === "low" ? `Newly available (since ${b.date})` : b.kind === "limited" ? "Limited availability" : "Not tracked";
  const lines = [`**${f.t}**: Baseline ${bl}. Global support ${f.y.toFixed(1)}%${f.a ? ` (+${f.a.toFixed(1)}% partial)` : ""}.`, ""];
  agents.forEach((a, i) => {
    const v = verdict(cells(f, a, i));
    if (v.kind === "unknown") return;
    lines.push(`- ${a.name}: ${VERDICT_TEXT[v.kind]}${v.since ? ` since ${v.since}` : ""}`);
  });
  lines.push("", url);
  return lines.join("\n");
}
