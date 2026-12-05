// XML flattening, docker-compose YAML and SVG wave paths. DOM-free so node can test them.

// ---------- XML -> rows ----------
/** Minimal element shape (a DOM Element satisfies it). */
export type XEl = { tagName: string; attributes: ArrayLike<{ name: string; value: string }>; children: ArrayLike<XEl>; textContent: string | null };

const kids = (e: XEl) => Array.from(e.children);
const localName = (e: XEl) => e.tagName;

/** Path of an element from the root, like "catalog/book". */
export function pathOf(chain: XEl[]): string {
  return chain.map(localName).join("/");
}

/** Every element path that repeats under one parent, with its count, most frequent first. */
export function repeatingPaths(root: XEl): { path: string; count: number; depth: number }[] {
  const counts = new Map<string, { count: number; depth: number }>();
  const walk = (e: XEl, chain: XEl[]) => {
    const byName = new Map<string, number>();
    for (const k of kids(e)) byName.set(k.tagName, (byName.get(k.tagName) ?? 0) + 1);
    for (const [name, n] of byName) {
      if (n < 2) continue;
      const p = pathOf([...chain, e]) + "/" + name;
      const cur = counts.get(p);
      counts.set(p, { count: (cur?.count ?? 0) + n, depth: chain.length + 1 });
    }
    for (const k of kids(e)) walk(k, [...chain, e]);
  };
  walk(root, []);
  return [...counts.entries()].map(([path, v]) => ({ path, ...v })).sort((a, b) => b.count - a.count || a.depth - b.depth);
}

/** Elements matching a path from the root. */
export function selectPath(root: XEl, path: string): XEl[] {
  const parts = path.split("/");
  if (parts[0] !== root.tagName) return [];
  let cur: XEl[] = [root];
  for (const p of parts.slice(1)) cur = cur.flatMap((e) => kids(e).filter((k) => k.tagName === p));
  return cur;
}

export type FlatOpts = { attrs: boolean; attrPrefix: string; sep: string; joinRepeats: string };

/** Flatten one record: child elements become columns ("a/b" for nested), attributes "@x". Repeated children join with joinRepeats. */
export function flatten(rec: XEl, o: FlatOpts): Map<string, string> {
  const row = new Map<string, string>();
  const put = (k: string, v: string) => row.set(k, row.has(k) ? row.get(k) + o.joinRepeats + v : v);
  const walk = (e: XEl, prefix: string) => {
    if (o.attrs) for (const a of Array.from(e.attributes)) if (!a.name.startsWith("xmlns")) put(prefix + o.attrPrefix + a.name, a.value);
    const ch = kids(e);
    if (!ch.length) {
      const t = (e.textContent ?? "").trim();
      if (prefix) put(prefix.replace(new RegExp(escRe(o.sep) + "$"), ""), t);
      else if (t) put("#text", t);
      return;
    }
    for (const k of ch) walk(k, prefix + k.tagName + o.sep);
  };
  // The record's own attributes and leaf text.
  walk(rec, "");
  return row;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function rowsToTable(rows: Map<string, string>[]): { head: string[]; body: string[][] } {
  const head: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) for (const k of r.keys()) if (!seen.has(k)) seen.add(k), head.push(k);
  return { head, body: rows.map((r) => head.map((h) => r.get(h) ?? "")) };
}

// ---------- docker compose ----------
export type KV = { k: string; v: string };
export type Service = {
  name: string;
  image: string;
  build: string;
  containerName: string;
  command: string;
  ports: string[];
  env: KV[];
  envFile: string;
  volumes: string[];
  dependsOn: string[];
  restart: string;
  networks: string[];
  healthcheck: string;
};

/** YAML scalar that never changes meaning (quote when needed). */
export function yq(s: string): string {
  if (s === "") return '""';
  if (/^[\w./@:${}-][\w ./@:${}=+,-]*$/.test(s) && !/:\s|\s#|^(true|false|yes|no|on|off|null|~|y|n)$/i.test(s) && !/^[-+]?(\d|\.\d)/.test(s) && !/\s$/.test(s)) return s;
  return JSON.stringify(s);
}

export function composeYaml(services: Service[], o: { version: boolean; name: string }): { yaml: string; issues: string[] } {
  const L: string[] = [];
  const issues: string[] = [];
  if (o.name.trim()) L.push(`name: ${yq(o.name.trim())}`);
  if (o.version) L.push(`version: "3.8"`);
  if (L.length) L.push("");
  L.push("services:");
  const volumes = new Set<string>();
  const networks = new Set<string>();
  const names = new Set<string>();
  for (const s of services) {
    const name = s.name.trim();
    if (!name) {
      issues.push("A service has no name.");
      continue;
    }
    if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(name)) issues.push(`Service "${name}": names may use letters, digits, _ . and - only.`);
    if (names.has(name)) issues.push(`Service "${name}" is defined twice.`);
    names.add(name);
    L.push(`  ${name}:`);
    if (s.image.trim()) L.push(`    image: ${yq(s.image.trim())}`);
    if (s.build.trim()) L.push(`    build: ${yq(s.build.trim())}`);
    if (!s.image.trim() && !s.build.trim()) issues.push(`Service "${name}" needs an image or a build path.`);
    if (s.containerName.trim()) L.push(`    container_name: ${yq(s.containerName.trim())}`);
    if (s.command.trim()) L.push(`    command: ${yq(s.command.trim())}`);
    if (s.restart && s.restart !== "no") L.push(`    restart: ${s.restart}`);
    const ports = s.ports.map((p) => p.trim()).filter(Boolean);
    if (ports.length) {
      L.push("    ports:");
      for (const p of ports) {
        if (!/^(\d{1,3}(\.\d{1,3}){3}:)?(\d+(-\d+)?:)?\d+(-\d+)?(\/(tcp|udp))?$/.test(p)) issues.push(`Service "${name}": port "${p}" should look like 8080:80, 127.0.0.1:5432:5432 or 53:53/udp.`);
        L.push(`      - ${JSON.stringify(p)}`);
      }
    }
    if (s.envFile.trim()) L.push(`    env_file:`, `      - ${yq(s.envFile.trim())}`);
    const env = s.env.filter((e) => e.k.trim());
    if (env.length) {
      L.push("    environment:");
      for (const e of env) L.push(`      ${e.k.trim()}: ${yq(e.v)}`);
    }
    const vols = s.volumes.map((v) => v.trim()).filter(Boolean);
    if (vols.length) {
      L.push("    volumes:");
      for (const v of vols) {
        const src = v.split(":")[0];
        // A source that is not a path is a named volume and must be declared at the top level.
        if (v.includes(":") && !/^[./~$]/.test(src) && !/^[A-Za-z]:\\/.test(v)) volumes.add(src);
        L.push(`      - ${yq(v)}`);
      }
    }
    const deps = s.dependsOn.map((d) => d.trim()).filter(Boolean);
    if (deps.length) {
      L.push("    depends_on:");
      for (const d of deps) L.push(`      - ${yq(d)}`);
    }
    const nets = s.networks.map((d) => d.trim()).filter(Boolean);
    if (nets.length) {
      L.push("    networks:");
      for (const d of nets) networks.add(d), L.push(`      - ${yq(d)}`);
    }
    if (s.healthcheck.trim()) {
      L.push("    healthcheck:", `      test: ${JSON.stringify(["CMD-SHELL", s.healthcheck.trim()])}`, "      interval: 10s", "      timeout: 5s", "      retries: 5");
    }
  }
  for (const s of services) for (const d of s.dependsOn.map((x) => x.trim()).filter(Boolean)) if (!names.has(d)) issues.push(`Service "${s.name}" depends on "${d}", which is not defined.`);
  if (volumes.size) {
    L.push("", "volumes:");
    for (const v of volumes) L.push(`  ${v}:`);
  }
  if (networks.size) {
    L.push("", "networks:");
    for (const n of networks) L.push(`  ${n}:`);
  }
  return { yaml: L.join("\n") + "\n", issues };
}

// ---------- waves ----------
export function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

/**
 * Closed SVG path for one wave layer across width w. `base` is the wave's mean y,
 * `amp` the peak height, `points` the number of crests. Uses Catmull-Rom to cubic Bezier
 * so the curve passes through every random point smoothly.
 */
export function wavePath(o: { w: number; h: number; base: number; amp: number; points: number; seed: number; style: "smooth" | "peaks" | "steps"; bottom: boolean }): string {
  const r = rng(o.seed);
  const n = Math.max(2, Math.round(o.points)) + 1;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) pts.push([(o.w * i) / (n - 1), o.base + (r() * 2 - 1) * o.amp]);
  const f = (v: number) => +v.toFixed(1);
  const edge = o.bottom ? o.h : 0;
  let d = `M0,${edge} L${f(pts[0][0])},${f(pts[0][1])}`;
  if (o.style === "peaks") for (const p of pts.slice(1)) d += ` L${f(p[0])},${f(p[1])}`;
  else if (o.style === "steps") for (let i = 1; i < n; i++) d += ` L${f(pts[i][0])},${f(pts[i - 1][1])} L${f(pts[i][0])},${f(pts[i][1])}`;
  else
    for (let i = 0; i < n - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${f(c1[0])},${f(c1[1])} ${f(c2[0])},${f(c2[1])} ${f(p2[0])},${f(p2[1])}`;
    }
  d += ` L${o.w},${edge} Z`;
  return d;
}
