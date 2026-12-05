// Small Semantic Versioning 2.0.0 + npm range implementation for pack developer-2.

export type SemVer = { major: number; minor: number; patch: number; pre: (string | number)[]; build: string[] };

const NUM = "0|[1-9]\\d*";
const PRE_ID = `(?:${NUM}|\\d*[a-zA-Z-][0-9a-zA-Z-]*)`;
const STRICT = new RegExp(`^(${NUM})\\.(${NUM})\\.(${NUM})(?:-(${PRE_ID}(?:\\.${PRE_ID})*))?(?:\\+([0-9a-zA-Z-]+(?:\\.[0-9a-zA-Z-]+)*))?$`);

export const MAX = Number.MAX_SAFE_INTEGER;

/** Strict parse. With loose, a leading "v" or "=" and spaces are allowed. */
export function parse(input: string, loose = true): SemVer | null {
  let s = input.trim();
  if (loose) s = s.replace(/^[=v\s]+/i, "");
  const m = s.match(STRICT);
  if (!m) return null;
  const n = [m[1], m[2], m[3]].map(Number);
  if (n.some((x) => x > MAX)) return null;
  return {
    major: n[0],
    minor: n[1],
    patch: n[2],
    pre: m[4] ? m[4].split(".").map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [],
    build: m[5] ? m[5].split(".") : [],
  };
}

/** Why a version is not valid, as a key: empty, leadingZero, parts, preRelease, build, chars. */
export function whyInvalid(input: string): string {
  const s = input.trim().replace(/^[=v\s]+/i, "");
  if (!s) return "empty";
  const [core, ...rest] = s.split("+");
  const dash = core.indexOf("-");
  const main = dash < 0 ? core : core.slice(0, dash);
  const parts = main.split(".");
  if (parts.length !== 3 || parts.some((p) => !/^\d+$/.test(p))) return "parts";
  if (parts.some((p) => p.length > 1 && p.startsWith("0"))) return "leadingZero";
  if (dash >= 0) {
    const ids = core.slice(dash + 1).split(".");
    if (ids.some((x) => !x || !/^[0-9A-Za-z-]+$/.test(x))) return "preRelease";
    if (ids.some((x) => /^\d+$/.test(x) && x.length > 1 && x.startsWith("0"))) return "preZero";
  }
  if (rest.length > 1 || (rest.length && rest[0].split(".").some((x) => !x || !/^[0-9A-Za-z-]+$/.test(x)))) return "build";
  return "chars";
}

export function format(v: SemVer, build = false) {
  return `${v.major}.${v.minor}.${v.patch}${v.pre.length ? "-" + v.pre.join(".") : ""}${build && v.build.length ? "+" + v.build.join(".") : ""}`;
}

function cmpId(a: string | number, b: string | number) {
  const an = typeof a === "number";
  const bn = typeof b === "number";
  if (an && bn) return a === b ? 0 : a < b ? -1 : 1;
  if (an) return -1;
  if (bn) return 1;
  return a === b ? 0 : a < b ? -1 : 1;
}

export function comparePre(a: SemVer, b: SemVer) {
  if (a.pre.length && !b.pre.length) return -1;
  if (!a.pre.length && b.pre.length) return 1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    if (a.pre[i] === undefined) return -1;
    if (b.pre[i] === undefined) return 1;
    const c = cmpId(a.pre[i], b.pre[i]);
    if (c) return c;
  }
  return 0;
}

export function compare(a: SemVer, b: SemVer) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch ? Math.sign(a.major - b.major || a.minor - b.minor || a.patch - b.patch) : comparePre(a, b);
}

export function diff(a: SemVer, b: SemVer): string | null {
  if (compare(a, b) === 0) return null;
  const pre = a.pre.length || b.pre.length ? "pre" : "";
  if (a.major !== b.major) return pre + "major";
  if (a.minor !== b.minor) return pre + "minor";
  if (a.patch !== b.patch) return pre + "patch";
  return "prerelease";
}

export type Release = "major" | "minor" | "patch" | "premajor" | "preminor" | "prepatch" | "prerelease";

/** Same rules as npm's semver.inc. */
export function inc(v0: SemVer, rel: Release, preid = ""): SemVer {
  const v: SemVer = { ...v0, pre: [...v0.pre], build: [] };
  const startPre = () => (preid ? [preid, 0] : [0]);
  switch (rel) {
    case "major":
      if (!(v.minor === 0 && v.patch === 0 && v.pre.length)) v.major++;
      v.minor = 0;
      v.patch = 0;
      v.pre = [];
      break;
    case "minor":
      if (!(v.patch === 0 && v.pre.length)) v.minor++;
      v.patch = 0;
      v.pre = [];
      break;
    case "patch":
      if (!v.pre.length) v.patch++;
      v.pre = [];
      break;
    case "premajor":
      v.major++;
      v.minor = 0;
      v.patch = 0;
      v.pre = startPre();
      break;
    case "preminor":
      v.minor++;
      v.patch = 0;
      v.pre = startPre();
      break;
    case "prepatch":
      v.patch++;
      v.pre = startPre();
      break;
    case "prerelease":
      if (!v.pre.length) {
        v.patch++;
        v.pre = startPre();
      } else {
        let i = v.pre.length - 1;
        while (i >= 0 && typeof v.pre[i] !== "number") i--;
        if (i < 0) v.pre.push(0);
        else v.pre[i] = (v.pre[i] as number) + 1;
        if (preid && v.pre[0] !== preid) v.pre = [preid, 0];
      }
      break;
  }
  return v;
}

/** First x.y.z-looking number in a string, missing parts as 0. */
export function coerce(s: string): SemVer | null {
  const m = s.match(/(\d{1,16})(?:\.(\d{1,16}))?(?:\.(\d{1,16}))?/);
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2] ?? 0), patch: Number(m[3] ?? 0), pre: [], build: [] };
}

// ---------- ranges ----------
export type Op = "<" | "<=" | ">" | ">=" | "=";
export type Comparator = { op: Op; v: SemVer } | { op: "*" };
export type Range = Comparator[][];

const isX = (s: string | undefined) => s === undefined || s === "" || /^[xX*]$/.test(s);
const V = (major: number, minor: number, patch: number, pre: (string | number)[] = []): SemVer => ({ major, minor, patch, pre, build: [] });
const ZERO: (string | number)[] = [0];

type Partial = { M?: string; m?: string; p?: string; pre: (string | number)[] };
function partial(s: string): Partial | null {
  const m = s.trim().replace(/^[=v\s]+/i, "").match(/^([0-9]+|[xX*])?(?:\.([0-9]+|[xX*]))?(?:\.([0-9]+|[xX*]))?(?:-?([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!m) return null;
  if (m[4] && (isX(m[1]) || isX(m[2]) || isX(m[3]))) return null;
  return { M: m[1], m: m[2], p: m[3], pre: m[4] ? m[4].split(".").map((x) => (/^\d+$/.test(x) ? Number(x) : x)) : [] };
}

function desugar(token: string): Comparator[] | null {
  const t = token.trim();
  if (t === "" || t === "*" || /^[xX]$/.test(t)) return [{ op: "*" }];
  let m = t.match(/^\^(.*)$/);
  if (m) {
    const p = partial(m[1]);
    if (!p) return null;
    if (isX(p.M)) return [{ op: "*" }];
    const M = +p.M!;
    if (isX(p.m)) return [{ op: ">=", v: V(M, 0, 0) }, { op: "<", v: V(M + 1, 0, 0, ZERO) }];
    const mi = +p.m!;
    if (isX(p.p)) return M === 0 ? [{ op: ">=", v: V(0, mi, 0) }, { op: "<", v: V(0, mi + 1, 0, ZERO) }] : [{ op: ">=", v: V(M, mi, 0) }, { op: "<", v: V(M + 1, 0, 0, ZERO) }];
    const pa = +p.p!;
    const lo = V(M, mi, pa, p.pre);
    if (M !== 0) return [{ op: ">=", v: lo }, { op: "<", v: V(M + 1, 0, 0, ZERO) }];
    if (mi !== 0) return [{ op: ">=", v: lo }, { op: "<", v: V(0, mi + 1, 0, ZERO) }];
    return [{ op: ">=", v: lo }, { op: "<", v: V(0, 0, pa + 1, ZERO) }];
  }
  m = t.match(/^~>?(.*)$/);
  if (m) {
    const p = partial(m[1]);
    if (!p) return null;
    if (isX(p.M)) return [{ op: "*" }];
    const M = +p.M!;
    if (isX(p.m)) return [{ op: ">=", v: V(M, 0, 0) }, { op: "<", v: V(M + 1, 0, 0, ZERO) }];
    const mi = +p.m!;
    return [{ op: ">=", v: V(M, mi, isX(p.p) ? 0 : +p.p!, p.pre) }, { op: "<", v: V(M, mi + 1, 0, ZERO) }];
  }
  m = t.match(/^(<=|>=|<|>|=)?\s*(.*)$/);
  if (!m) return null;
  const op = (m[1] ?? "=") as Op;
  const p = partial(m[2]);
  if (!p) return null;
  if (isX(p.M)) return op === "<" || op === ">" ? [{ op: "<", v: V(0, 0, 0, ZERO) }] : [{ op: "*" }];
  const M = +p.M!;
  const xm = isX(p.m);
  const xp = isX(p.p);
  const mi = xm ? 0 : +p.m!;
  const pa = xp ? 0 : +p.p!;
  if (!xm && !xp) return [{ op, v: V(M, mi, pa, p.pre) }];
  // Partial version.
  const next = xm ? V(M + 1, 0, 0, ZERO) : V(M, mi + 1, 0, ZERO);
  const low = V(M, mi, 0);
  switch (op) {
    case "=":
      return [{ op: ">=", v: low }, { op: "<", v: next }];
    case ">":
      return [{ op: ">=", v: { ...next, pre: [] } }];
    case ">=":
      return [{ op: ">=", v: low }];
    case "<":
      return [{ op: "<", v: { ...low, pre: ZERO } }];
    case "<=":
      return [{ op: "<", v: next }];
  }
  return null;
}

function hyphenBounds(a: string, b: string): Comparator[] | null {
  const lo = partial(a);
  const hi = partial(b);
  if (!lo || !hi) return null;
  const out: Comparator[] = [];
  if (!isX(lo.M)) out.push({ op: ">=", v: V(+lo.M!, isX(lo.m) ? 0 : +lo.m!, isX(lo.p) ? 0 : +lo.p!, lo.pre) });
  if (!isX(hi.M)) {
    if (isX(hi.m)) out.push({ op: "<", v: V(+hi.M! + 1, 0, 0, ZERO) });
    else if (isX(hi.p)) out.push({ op: "<", v: V(+hi.M!, +hi.m! + 1, 0, ZERO) });
    else out.push({ op: "<=", v: V(+hi.M!, +hi.m!, +hi.p!, hi.pre) });
  }
  return out.length ? out : [{ op: "*" }];
}

/** Parse an npm range ("^1.2.0 || >=2.1 <3"). Returns null when invalid. */
export function parseRange(input: string): Range | null {
  const sets = input.split("||").map((s) => s.trim());
  const out: Range = [];
  for (const set of sets) {
    const h = set.match(/^(\S+)\s+-\s+(\S+)$/);
    if (h) {
      const r = hyphenBounds(h[1], h[2]);
      if (!r) return null;
      out.push(r);
      continue;
    }
    const tokens = set.replace(/(<=|>=|<|>|=|\^|~>?)\s+/g, "$1").split(/\s+/).filter(Boolean);
    const comps: Comparator[] = [];
    if (!tokens.length) comps.push({ op: "*" });
    for (const tk of tokens) {
      const d = desugar(tk);
      if (!d) return null;
      comps.push(...d);
    }
    out.push(comps);
  }
  return out;
}

function test(c: Comparator, v: SemVer) {
  if (c.op === "*") return true;
  const r = compare(v, c.v);
  switch (c.op) {
    case "<":
      return r < 0;
    case "<=":
      return r <= 0;
    case ">":
      return r > 0;
    case ">=":
      return r >= 0;
    case "=":
      return r === 0;
  }
}

export function satisfies(v: SemVer, range: Range, includePre = false) {
  return range.some((set) => {
    if (!set.every((c) => test(c, v))) return false;
    if (!v.pre.length || includePre) return true;
    // A pre-release only matches when a comparator in the set has a pre-release on the same x.y.z.
    return set.some((c) => c.op !== "*" && c.v.pre.length && !(c.v.pre.length === 1 && c.v.pre[0] === 0 && c.op === "<") && c.v.major === v.major && c.v.minor === v.minor && c.v.patch === v.patch);
  });
}

export function rangeToString(r: Range) {
  return r.map((set) => set.map((c) => (c.op === "*" ? "*" : `${c.op === "=" ? "" : c.op}${format(c.v)}`)).join(" ")).join(" || ");
}
