// Read bundler stats into a flat list of { path, size, chunk } modules.
// Supports webpack stats.json (any version, incl. multi-compiler children and concatenated modules),
// esbuild metafile.json and rollup-plugin-visualizer raw data (template "raw-data", used by Vite too).

export type Mod = { path: string; size: number; chunk: string; gzip?: number };
export type Parsed = { format: string; modules: Mod[]; assets: { name: string; size: number }[] };

type Any = Record<string, unknown>;
const arr = (v: unknown): Any[] => (Array.isArray(v) ? (v as Any[]) : []);

export function cleanPath(p: string) {
  let s = p.replace(/^.*!/, "").replace(/\?.*$/, "").replace(/^\0/, "").replace(/^webpack:\/\/\/?/, "");
  s = s.replace(/ \+ \d+ modules?$/, "").replace(/^\(webpack\)\//, "webpack/").replace(/^\.\//, "").replace(/\\/g, "/");
  // Absolute paths: keep from node_modules or from the last "src/".
  const nm = s.lastIndexOf("node_modules/");
  if (nm > 0 && s.startsWith("/")) s = s.slice(nm);
  return s;
}

/** Package a module belongs to ("react", "@scope/pkg", or "(your code)"). */
export function packageOf(path: string, own: string) {
  const i = path.lastIndexOf("node_modules/");
  if (i < 0) return own;
  const rest = path.slice(i + 13).split("/");
  return rest[0].startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0];
}

function webpack(j: Any): Parsed | null {
  const roots = [j, ...arr(j.children)];
  const mods: Mod[] = [];
  const assets: Parsed["assets"] = [];
  let found = false;
  for (const r of roots) {
    const chunkNames = new Map<unknown, string>();
    for (const ch of arr(r.chunks)) {
      const names = ch.names as string[] | undefined;
      const files = ch.files as string[] | undefined;
      chunkNames.set(ch.id, names?.[0] ?? files?.[0] ?? String(ch.id));
    }
    for (const a of arr(r.assets)) if (typeof a.name === "string" && typeof a.size === "number") assets.push({ name: a.name, size: a.size });
    let list = arr(r.modules);
    if (!list.length) list = arr(r.chunks).flatMap((ch) => arr(ch.modules).map((m) => ({ ...m, chunks: [ch.id] })));
    for (const m of list) {
      found = true;
      const chunk = chunkNames.get(arr(m.chunks)[0] as unknown) ?? (arr(m.chunks).length ? String(arr(m.chunks)[0]) : "");
      const inner = arr(m.modules);
      if (inner.length) for (const im of inner) mods.push({ path: cleanPath(String(im.name ?? im.identifier ?? "?")), size: Number(im.size) || 0, chunk });
      else if (!/^(webpack\/runtime|\(webpack\)\/runtime)/.test(String(m.name)) || m.size) mods.push({ path: cleanPath(String(m.name ?? m.identifier ?? "?")), size: Number(m.size) || 0, chunk });
    }
  }
  return found ? { format: "webpack", modules: mods, assets } : null;
}

function esbuild(j: Any): Parsed | null {
  const outputs = j.outputs as Record<string, Any> | undefined;
  if (!outputs || !j.inputs) return null;
  const mods: Mod[] = [];
  const assets: Parsed["assets"] = [];
  for (const [out, o] of Object.entries(outputs)) {
    if (out.endsWith(".map")) continue;
    assets.push({ name: out, size: Number(o.bytes) || 0 });
    for (const [p, v] of Object.entries((o.inputs as Record<string, Any>) ?? {})) mods.push({ path: cleanPath(p), size: Number(v.bytesInOutput) || 0, chunk: out });
  }
  return { format: "esbuild", modules: mods, assets };
}

function visualizer(j: Any): Parsed | null {
  const parts = j.nodeParts as Record<string, Any> | undefined;
  const metas = j.nodeMetas as Record<string, Any> | undefined;
  if (!parts || !metas) return null;
  const mods: Mod[] = [];
  const byChunk = new Map<string, number>();
  for (const meta of Object.values(metas)) {
    for (const [bundle, uid] of Object.entries((meta.moduleParts as Record<string, string>) ?? {})) {
      const p = parts[uid];
      if (!p) continue;
      const size = Number(p.renderedLength) || 0;
      mods.push({ path: cleanPath(String(meta.id)), size, chunk: bundle, gzip: Number(p.gzipLength) || undefined });
      byChunk.set(bundle, (byChunk.get(bundle) ?? 0) + size);
    }
  }
  return { format: "rollup-plugin-visualizer", modules: mods, assets: [...byChunk].map(([name, size]) => ({ name, size })) };
}

export function parseStats(text: string): Parsed {
  const j = JSON.parse(text) as Any;
  const r = visualizer(j) ?? esbuild(j) ?? webpack(j);
  if (!r || !r.modules.length) throw new Error("unknown");
  return r;
}

// ---- tree + squarified treemap ----

export type Node = { name: string; path: string; size: number; children: Map<string, Node> };

export function buildTree(mods: Mod[], own: string): Node {
  const root: Node = { name: "/", path: "", size: 0, children: new Map() };
  for (const m of mods) {
    const pkg = packageOf(m.path, own);
    const inPkg = m.path.lastIndexOf("node_modules/") >= 0 ? m.path.slice(m.path.lastIndexOf("node_modules/") + 13 + pkg.length + 1) : m.path;
    const segs = [pkg, ...inPkg.split("/").filter(Boolean)];
    let n = root;
    root.size += m.size;
    let path = "";
    for (const s of segs) {
      path = path ? `${path}/${s}` : s;
      let ch = n.children.get(s);
      if (!ch) n.children.set(s, (ch = { name: s, path, size: 0, children: new Map() }));
      ch.size += m.size;
      n = ch;
    }
  }
  return root;
}

export type Rect = { node: Node; x: number; y: number; w: number; h: number };

/** Squarified treemap (Bruls et al.) in a w x h box. */
export function squarify(nodes: Node[], x: number, y: number, w: number, h: number): Rect[] {
  const items = nodes.filter((n) => n.size > 0).sort((a, b) => b.size - a.size);
  const total = items.reduce((a, n) => a + n.size, 0);
  const out: Rect[] = [];
  if (!total) return out;
  const scale = (w * h) / total;
  let row: Node[] = [];
  let rx = x,
    ry = y,
    rw = w,
    rh = h;
  const worst = (r: Node[], side: number) => {
    const s = r.reduce((a, n) => a + n.size * scale, 0);
    let mx = 0,
      mn = Infinity;
    for (const n of r) (mx = Math.max(mx, n.size * scale)), (mn = Math.min(mn, n.size * scale));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  const layout = (r: Node[]) => {
    const s = r.reduce((a, n) => a + n.size * scale, 0);
    if (rw >= rh) {
      const cw = s / rh;
      let cy = ry;
      for (const n of r) {
        const ch = (n.size * scale) / cw;
        out.push({ node: n, x: rx, y: cy, w: cw, h: ch });
        cy += ch;
      }
      rx += cw;
      rw -= cw;
    } else {
      const ch = s / rw;
      let cx = rx;
      for (const n of r) {
        const cw = (n.size * scale) / ch;
        out.push({ node: n, x: cx, y: ry, w: cw, h: ch });
        cx += cw;
      }
      ry += ch;
      rh -= ch;
    }
  };
  for (const n of items) {
    const side = Math.min(rw, rh);
    if (!row.length || worst([...row, n], side) <= worst(row, side)) row.push(n);
    else {
      layout(row);
      row = [n];
    }
  }
  if (row.length) layout(row);
  return out;
}
