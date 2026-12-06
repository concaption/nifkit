// Package search across npm, PyPI and crates.io. Pure helpers (unit-checked in node) plus the fetchers.

export type Registry = "npm" | "pypi" | "crates";

export type Hit = { name: string; version?: string; desc?: string; downloads?: number; downloadsLabel?: "week" | "month" | "recent" };

export type Detail = {
  registry: Registry;
  name: string;
  version: string;
  desc: string;
  license: string;
  published?: string;
  deprecated?: string;
  downloads?: number;
  downloadsLabel?: "week" | "month" | "recent";
  totalDownloads?: number;
  deps?: number;
  requires?: string;
  links: { label: string; url: string }[];
  versions: { v: string; date?: string; yanked?: boolean; pre?: boolean }[];
  tags: Record<string, string>;
};

/** PEP 503 normalised project name. */
export const normPypi = (s: string) => s.trim().toLowerCase().replace(/[-_.]+/g, "-");

export function isValidName(r: Registry, s: string): boolean {
  const x = s.trim();
  if (!x || x.length > 214) return false;
  if (r === "npm") return /^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i.test(x);
  if (r === "pypi") return /^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$/.test(x);
  return /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(x);
}

export const MANAGERS: Record<Registry, string[]> = { npm: ["npm", "pnpm", "yarn", "bun", "deno"], pypi: ["pip", "uv", "poetry", "pipx"], crates: ["cargo", "toml"] };

export function installCmd(r: Registry, mgr: string, name: string, version?: string, dev = false): string {
  if (r === "npm") {
    const spec = version ? `${name}@${version}` : name;
    if (mgr === "pnpm") return `pnpm add ${dev ? "-D " : ""}${spec}`;
    if (mgr === "yarn") return `yarn add ${dev ? "-D " : ""}${spec}`;
    if (mgr === "bun") return `bun add ${dev ? "-d " : ""}${spec}`;
    if (mgr === "deno") return `deno add ${dev ? "--dev " : ""}npm:${spec}`;
    return `npm install ${dev ? "-D " : ""}${spec}`;
  }
  if (r === "pypi") {
    const spec = version ? `${name}==${version}` : name;
    if (mgr === "uv") return `uv add ${dev ? "--dev " : ""}${spec}`;
    if (mgr === "poetry") return `poetry add ${dev ? "--group dev " : ""}${spec}`;
    if (mgr === "pipx") return `pipx install ${spec}`;
    return `pip install ${spec}`;
  }
  if (mgr === "toml") return `${name} = "${version ?? "*"}"`;
  return `cargo add ${dev ? "--dev " : ""}${version ? `${name}@${version}` : name}`;
}

/** Daily download points -> weekly sums, oldest first (last partial week dropped). */
export function weekly(days: { day: string; downloads: number }[]): number[] {
  const out: number[] = [];
  for (let i = days.length % 7; i + 7 <= days.length; i += 7) out.push(days.slice(i, i + 7).reduce((a, d) => a + d.downloads, 0));
  return out;
}

export function compact(n: number | undefined): string {
  if (n == null || !Number.isFinite(n)) return "-";
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: n < 1e4 ? 0 : 1 }).format(n);
}

export function bytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

const isPre = (v: string) => /[a-z]/i.test(v.replace(/^v/, "").split("+")[0]);

/** Rank a top-list (PyPI) by the query: exact, prefix, contains; then by downloads (list order). */
export function filterTop(list: { project: string; download_count: number }[], q: string, limit = 20): Hit[] {
  const n = normPypi(q);
  if (!n) return [];
  const scored: [number, number, Hit][] = [];
  list.forEach((p, i) => {
    const name = normPypi(p.project);
    const s = name === n ? 3 : name.startsWith(n) ? 2 : name.includes(n) ? 1 : 0;
    if (s) scored.push([s, i, { name: p.project, downloads: p.download_count, downloadsLabel: "month" }]);
  });
  scored.sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  return scored.slice(0, limit).map((x) => x[2]);
}

export function licenseOfPypi(info: { license?: string | null; license_expression?: string | null; classifiers?: string[] }): string {
  if (info.license_expression) return info.license_expression;
  const cls = (info.classifiers ?? []).filter((c) => c.startsWith("License :: ")).map((c) => c.split(" :: ").pop()!);
  if (cls.length) return cls.join(", ");
  const l = (info.license ?? "").trim();
  return l && l.length < 60 && !l.includes("\n") ? l : l ? "See project" : "";
}

/** Repository URL from npm's `repository` field ("git+https://...", "github:user/repo", object). */
export function repoUrl(repo: unknown): string | undefined {
  const raw = typeof repo === "string" ? repo : repo && typeof repo === "object" && "url" in repo ? String((repo as { url: unknown }).url) : "";
  if (!raw) return undefined;
  const gh = raw.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/);
  if (gh) return `https://github.com/${gh[1]}`;
  const u = raw.replace(/^git\+/, "").replace(/^git:\/\//, "https://").replace(/^ssh:\/\/git@/, "https://").replace(/^git@([^:]+):/, "https://$1/").replace(/\.git$/, "");
  return /^https?:\/\//.test(u) ? u : undefined;
}

// ---------- fetchers ----------

export class HttpError extends Error {
  constructor(public status: number) {
    super(`HTTP ${status}`);
  }
}
async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!r.ok) throw new HttpError(r.status);
  return r.json() as Promise<T>;
}
const npmPath = (name: string) => (name.startsWith("@") ? `@${encodeURIComponent(name.slice(1))}` : encodeURIComponent(name));

type NpmSearch = { objects: { package: { name: string; version: string; description?: string }; downloads?: { weekly?: number } }[] };
type CratesSearch = { crates: { name: string; max_stable_version?: string; newest_version: string; description?: string; recent_downloads?: number }[] };

let topPypi: Promise<{ project: string; download_count: number }[]> | null = null;
export const loadTopPypi = () =>
  (topPypi ??= getJson<{ rows: { project: string; download_count: number }[] }>("https://hugovk.dev/top-pypi-packages/top-pypi-packages.min.json").then(
    (d) => d.rows,
    (e) => {
      topPypi = null;
      throw e;
    },
  ));

export async function searchRegistry(r: Registry, q: string, signal?: AbortSignal): Promise<Hit[]> {
  if (r === "npm") {
    const d = await getJson<NpmSearch>(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(q)}&size=20`, signal);
    return d.objects.map((o) => ({ name: o.package.name, version: o.package.version, desc: o.package.description, downloads: o.downloads?.weekly, downloadsLabel: "week" as const }));
  }
  if (r === "pypi") return filterTop(await loadTopPypi(), q);
  const d = await getJson<CratesSearch>(`https://crates.io/api/v1/crates?q=${encodeURIComponent(q)}&per_page=20`, signal);
  return d.crates.map((c) => ({ name: c.name, version: c.max_stable_version ?? c.newest_version, desc: c.description, downloads: c.recent_downloads, downloadsLabel: "recent" as const }));
}

type NpmLatest = { name: string; version: string; description?: string; license?: string | { type?: string }; deprecated?: string; homepage?: string; repository?: unknown; dependencies?: Record<string, string>; engines?: { node?: string } };
type JsdVersions = { tags: Record<string, string>; versions: { version: string }[] };
type PypiJson = { info: { name: string; version: string; summary?: string; license?: string | null; license_expression?: string | null; classifiers?: string[]; requires_python?: string | null; project_urls?: Record<string, string> | null; home_page?: string | null; yanked?: boolean; yanked_reason?: string | null }; releases: Record<string, { upload_time_iso_8601?: string; yanked?: boolean }[]> };
type CrateJson = { crate: { name: string; max_stable_version?: string; newest_version: string; description?: string; downloads: number; recent_downloads?: number; repository?: string; documentation?: string; homepage?: string }; versions: { num: string; license?: string; created_at: string; yanked: boolean; rust_version?: string | null }[] };

export async function loadDetail(r: Registry, name: string, signal?: AbortSignal): Promise<Detail> {
  if (r === "npm") {
    const [m, vers, dl] = await Promise.all([
      getJson<NpmLatest>(`https://registry.npmjs.org/${npmPath(name)}/latest`, signal),
      getJson<JsdVersions>(`https://data.jsdelivr.com/v1/packages/npm/${name}`, signal).catch(() => null),
      getJson<{ downloads: number }>(`https://api.npmjs.org/downloads/point/last-week/${name}`, signal).catch(() => null),
    ]);
    const lic = typeof m.license === "string" ? m.license : (m.license?.type ?? "");
    const repo = repoUrl(m.repository);
    const links = [{ label: "npm", url: `https://www.npmjs.com/package/${name}` }];
    if (m.homepage) links.push({ label: "homepage", url: m.homepage });
    if (repo) links.push({ label: "repository", url: repo });
    return {
      registry: r,
      name: m.name,
      version: m.version,
      desc: m.description ?? "",
      license: lic,
      deprecated: m.deprecated,
      downloads: dl?.downloads,
      downloadsLabel: "week",
      deps: Object.keys(m.dependencies ?? {}).length,
      requires: m.engines?.node ? `node ${m.engines.node}` : undefined,
      links,
      versions: (vers?.versions ?? []).map((v) => ({ v: v.version, pre: isPre(v.version) })),
      tags: vers?.tags ?? { latest: m.version },
    };
  }
  if (r === "pypi") {
    const d = await getJson<PypiJson>(`https://pypi.org/pypi/${encodeURIComponent(normPypi(name))}/json`, signal);
    const i = d.info;
    const versions = Object.entries(d.releases)
      .map(([v, files]) => ({ v, date: files[0]?.upload_time_iso_8601, yanked: files.length > 0 && files.every((f) => f.yanked), pre: isPre(v) }))
      .filter((x) => x.date)
      .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
    const links = [{ label: "PyPI", url: `https://pypi.org/project/${i.name}/` }];
    for (const [k, u] of Object.entries(i.project_urls ?? {}).slice(0, 4)) links.push({ label: k, url: u });
    if (!i.project_urls && i.home_page) links.push({ label: "homepage", url: i.home_page });
    let downloads: number | undefined;
    try {
      const top = await loadTopPypi();
      downloads = top.find((p) => normPypi(p.project) === normPypi(i.name))?.download_count;
    } catch {}
    return {
      registry: r,
      name: i.name,
      version: i.version,
      desc: i.summary ?? "",
      license: licenseOfPypi(i),
      published: versions.find((v) => v.v === i.version)?.date,
      deprecated: i.yanked ? (i.yanked_reason ?? "yanked") : undefined,
      downloads,
      downloadsLabel: "month",
      requires: i.requires_python ? `Python ${i.requires_python}` : undefined,
      links,
      versions,
      tags: { latest: i.version },
    };
  }
  const d = await getJson<CrateJson>(`https://crates.io/api/v1/crates/${encodeURIComponent(name)}`, signal);
  const c = d.crate;
  const latest = c.max_stable_version ?? c.newest_version;
  const lv = d.versions.find((v) => v.num === latest) ?? d.versions[0];
  const links = [{ label: "crates.io", url: `https://crates.io/crates/${c.name}` }, { label: "docs.rs", url: c.documentation ?? `https://docs.rs/${c.name}` }];
  if (c.repository) links.push({ label: "repository", url: c.repository });
  if (c.homepage) links.push({ label: "homepage", url: c.homepage });
  return {
    registry: r,
    name: c.name,
    version: latest,
    desc: c.description ?? "",
    license: lv?.license ?? "",
    published: lv?.created_at,
    downloads: c.recent_downloads,
    downloadsLabel: "recent",
    totalDownloads: c.downloads,
    requires: lv?.rust_version ? `Rust ${lv.rust_version}` : undefined,
    links,
    versions: d.versions.map((v) => ({ v: v.num, date: v.created_at, yanked: v.yanked, pre: isPre(v.num) })),
    tags: { latest },
  };
}

export async function npmTrend(name: string, signal?: AbortSignal): Promise<number[]> {
  const d = await getJson<{ downloads: { day: string; downloads: number }[] }>(`https://api.npmjs.org/downloads/range/last-year/${name}`, signal);
  return weekly(d.downloads ?? []);
}

export type Size = { size: number; gzip: number; deps: number; treeShakeable: boolean };
export async function bundleSize(name: string, version: string, signal?: AbortSignal): Promise<Size> {
  const d = await getJson<{ size: number; gzip: number; dependencyCount: number; hasJSModule?: unknown; isModuleType?: boolean }>(`https://bundlephobia.com/api/size?package=${encodeURIComponent(`${name}@${version}`)}`, signal);
  return { size: d.size, gzip: d.gzip, deps: d.dependencyCount, treeShakeable: !!d.hasJSModule || !!d.isModuleType };
}

/** npm publish date of one version (small request: the version manifest has no date, so use the search API date for latest only). */
export async function npmLatestDate(name: string, signal?: AbortSignal): Promise<string | undefined> {
  const d = await getJson<{ objects: { package: { name: string; date?: string } }[] }>(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(name)}&size=5`, signal);
  return d.objects.find((o) => o.package.name === name)?.package.date;
}
