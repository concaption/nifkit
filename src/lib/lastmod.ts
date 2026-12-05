// Real last-modified dates for the sitemaps, read from git once per build.
// - A committed file: the date of the last commit that touched it.
// - A file with uncommitted changes or not yet committed: the build time (it really changes in this build).
// - No git (or the file is unknown): no date at all. The sitemap then omits <lastmod> rather than inventing one.
import { execFileSync } from "node:child_process";

const BUILD = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
let cache: { dates: Map<string, string>; dirty: Set<string>; prefix: string } | null = null;

function git(args: string[]) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });
}

function load() {
  if (cache) return cache;
  const dates = new Map<string, string>();
  const dirty = new Set<string>();
  let prefix = "";
  try {
    prefix = git(["rev-parse", "--show-prefix"]).trim();
    // Newest first, so the first date seen for a path is its last commit. Paths are repo-root relative.
    let date = "";
    for (const line of git(["log", "--format=%x00%cI", "--name-only", "--no-renames", "--", "src"]).split("\n")) {
      if (line.startsWith("\0")) date = line.slice(1).trim();
      else if (line && date && !dates.has(line)) dates.set(line, new Date(date).toISOString().replace(/\.\d{3}Z$/, "Z"));
    }
    const status = git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", "src"]).split("\0");
    for (let i = 0; i < status.length; i++) {
      const e = status[i];
      if (!e) continue;
      dirty.add(e.slice(3));
      if (e[0] === "R" || e[0] === "C") i++; // rename/copy: the next field is the old path
    }
  } catch {
    // No git available: every lastmod is omitted.
  }
  cache = { dates, dirty, prefix };
  return cache;
}

/** Last-modified time of one file (path relative to the project root), or undefined when unknown. */
export function fileLastmod(path: string): string | undefined {
  const { dates, dirty, prefix } = load();
  const p = prefix + path;
  if (dirty.has(p)) return BUILD;
  return dates.get(p);
}

/** Newest of several files' dates (ISO strings compare correctly), or undefined when none is known. */
export function newest(...paths: (string | undefined)[]): string | undefined {
  let best: string | undefined;
  for (const d of paths) if (d && (!best || d > best)) best = d;
  return best;
}

/** Last-modified time of a tool's own code: src/tools/<slug>.tsx, or a folder src/tools/<slug>/. */
export function toolLastmod(slug: string): string | undefined {
  const { dates, dirty, prefix } = load();
  const file = `${prefix}src/tools/${slug}.tsx`;
  const dir = `${prefix}src/tools/${slug}/`;
  if (dirty.has(file) || [...dirty].some((p) => p.startsWith(dir))) return BUILD;
  let best = dates.get(file);
  if (!best) for (const [p, d] of dates) if (p.startsWith(dir)) best = newest(best, d);
  return best;
}
