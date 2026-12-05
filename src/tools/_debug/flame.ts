// Builds a call tree for flame graphs from collapsed stacks, Chrome/V8 .cpuprofile JSON, or `perf script` output.
export type FNode = { name: string; value: number; self: number; children: FNode[]; parent?: FNode; depth: number };

export type Profile = { root: FNode; format: "collapsed" | "cpuprofile" | "perf"; samples: number; unit: "samples" | "ms" };

function child(n: FNode, name: string): FNode {
  let c = n.children.find((x) => x.name === name);
  if (!c) {
    c = { name, value: 0, self: 0, children: [], parent: n, depth: n.depth + 1 };
    n.children.push(c);
  }
  return c;
}

function addStack(root: FNode, frames: string[], v: number) {
  root.value += v;
  let n = root;
  for (const f of frames) {
    n = child(n, f);
    n.value += v;
  }
  n.self += v;
}

function sortTree(n: FNode) {
  n.children.sort((a, b) => a.name.localeCompare(b.name));
  for (const c of n.children) sortTree(c);
}

export function parseCollapsed(text: string): Profile {
  const root: FNode = { name: "all", value: 0, self: 0, children: [], depth: 0 };
  let samples = 0;
  for (const line of text.split(/\r?\n/)) {
    const m = /^(.*\S)\s+(\d+(?:\.\d+)?)\s*$/.exec(line);
    if (!m) continue;
    const v = Number(m[2]);
    addStack(root, m[1].split(";"), v);
    samples += v;
  }
  sortTree(root);
  return { root, format: "collapsed", samples, unit: "samples" };
}

type CpuNode = { id: number; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber?: number }; children?: number[]; hitCount?: number };

export function parseCpuProfile(json: unknown): Profile {
  const p = ((json as { nodes?: unknown }).nodes ? json : (json as Record<string, unknown>).profile ?? json) as { nodes: CpuNode[]; samples?: number[]; timeDeltas?: number[]; startTime?: number; endTime?: number };
  if (!Array.isArray(p.nodes)) throw new Error("NOT_PROFILE");
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  // weight per node: time from timeDeltas if present, else hit counts
  const weight = new Map<number, number>();
  let unit: Profile["unit"] = "samples";
  if (p.samples?.length && p.timeDeltas?.length === p.samples.length) {
    unit = "ms";
    for (let i = 0; i < p.samples.length; i++) {
      const dt = (p.timeDeltas[i + 1] ?? p.timeDeltas[i]) / 1000;
      weight.set(p.samples[i], (weight.get(p.samples[i]) ?? 0) + Math.max(0, dt));
    }
  } else if (p.samples?.length) for (const s of p.samples) weight.set(s, (weight.get(s) ?? 0) + 1);
  else for (const n of p.nodes) if (n.hitCount) weight.set(n.id, n.hitCount);
  const label = (n: CpuNode) => {
    const f = n.callFrame;
    const name = f.functionName || "(anonymous)";
    if (!f.url) return name;
    const file = f.url.split(/[/\\]/).pop()?.split("?")[0];
    return `${name} ${file}:${f.lineNumber + 1}`;
  };
  const root: FNode = { name: "all", value: 0, self: 0, children: [], depth: 0 };
  let total = 0;
  for (const [id, w] of weight) {
    if (!w) continue;
    const frames: string[] = [];
    let cur: number | undefined = id;
    while (cur !== undefined) {
      const n = byId.get(cur)!;
      if (n.callFrame.functionName !== "(root)") frames.push(label(n));
      cur = parent.get(cur);
    }
    frames.reverse();
    addStack(root, frames.length ? frames : ["(root)"], w);
    total += w;
  }
  sortTree(root);
  return { root, format: "cpuprofile", samples: total, unit };
}

/** `perf script` output: blank-line separated samples, a header line then frames leaf first. */
export function parsePerf(text: string): Profile {
  const root: FNode = { name: "all", value: 0, self: 0, children: [], depth: 0 };
  let n = 0;
  for (const block of text.split(/\n\s*\n/)) {
    const lines = block.split("\n").filter((l) => l.trim());
    if (lines.length < 2) continue;
    const comm = /^\s*(\S+)/.exec(lines[0])?.[1] ?? "?";
    const frames = lines
      .slice(1)
      .map((l) => /^\s*[0-9a-f]+\s+(.+?)(?:\s+\((.*)\))?$/.exec(l))
      .filter((m): m is RegExpExecArray => !!m)
      .map((m) => (m[1] === "[unknown]" && m[2] ? `[${m[2].split("/").pop()}]` : m[1].replace(/\+0x[0-9a-f]+$/, "")))
      .reverse();
    if (!frames.length) continue;
    addStack(root, [comm, ...frames], 1);
    n++;
  }
  sortTree(root);
  return { root, format: "perf", samples: n, unit: "samples" };
}

export function parseProfile(text: string): Profile {
  const s = text.trim();
  if (s.startsWith("{") || s.startsWith("[")) {
    const j = JSON.parse(s);
    return parseCpuProfile(Array.isArray(j) ? { nodes: j } : j);
  }
  if (/^\S.*\s\d+\s*$/m.test(s) && s.split("\n").some((l) => l.includes(";"))) return parseCollapsed(s);
  if (/^\s+[0-9a-f]{6,}\s+\S/m.test(s)) return parsePerf(s);
  return parseCollapsed(s);
}

/** Self time per function name across the whole tree. */
export function selfTable(root: FNode) {
  const m = new Map<string, { self: number; total: number }>();
  const walk = (n: FNode, onStack: Set<string>) => {
    if (n.depth > 0) {
      const r = m.get(n.name) ?? { self: 0, total: 0 };
      r.self += n.self;
      if (!onStack.has(n.name)) r.total += n.value; // avoid double counting recursion
      m.set(n.name, r);
    }
    const next = n.depth > 0 ? new Set(onStack).add(n.name) : onStack;
    for (const c of n.children) walk(c, next);
  };
  walk(root, new Set());
  return [...m.entries()].map(([name, v]) => ({ name, ...v }));
}

/** Merged reversed tree (callers of each leaf) for an icicle of hottest functions. */
export function invert(root: FNode): FNode {
  const r: FNode = { name: "all", value: 0, self: 0, children: [], depth: 0 };
  const walk = (n: FNode, path: string[]) => {
    const p = n.depth > 0 ? [...path, n.name] : path;
    if (n.self > 0 && p.length) addStack(r, [...p].reverse(), n.self);
    for (const c of n.children) walk(c, p);
  };
  walk(root, []);
  sortTree(r);
  return r;
}

export function toCollapsed(root: FNode): string {
  const out: string[] = [];
  const walk = (n: FNode, path: string[]) => {
    const p = n.depth > 0 ? [...path, n.name] : path;
    if (n.self > 0 && p.length) out.push(`${p.join(";")} ${Math.round(n.self * 1000) / 1000}`);
    for (const c of n.children) walk(c, p);
  };
  walk(root, []);
  return out.join("\n");
}
