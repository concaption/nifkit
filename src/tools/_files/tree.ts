// Folder tree built from dropped entries, with aggregated sizes and counts.
import type { Entry } from "./entries";

export type TreeNode = { name: string; path: string; dir: boolean; size: number; files: number; mtime: number; children: TreeNode[]; entry?: Entry };

export function buildTree(entries: Entry[], rootName: string): TreeNode {
  const root: TreeNode = { name: rootName, path: "", dir: true, size: 0, files: 0, mtime: 0, children: [] };
  const dirs = new Map<string, TreeNode>([["", root]]);
  const getDir = (path: string): TreeNode => {
    const hit = dirs.get(path);
    if (hit) return hit;
    const i = path.lastIndexOf("/");
    const parent = getDir(i < 0 ? "" : path.slice(0, i));
    const node: TreeNode = { name: path.slice(i + 1), path, dir: true, size: 0, files: 0, mtime: 0, children: [] };
    parent.children.push(node);
    dirs.set(path, node);
    return node;
  };
  for (const e of entries) {
    const i = e.path.lastIndexOf("/");
    const parent = getDir(i < 0 ? "" : e.path.slice(0, i));
    parent.children.push({ name: e.path.slice(i + 1), path: e.path, dir: false, size: e.file.size, files: 1, mtime: e.file.lastModified, children: [], entry: e });
  }
  const sum = (n: TreeNode) => {
    if (!n.dir) return;
    n.size = 0;
    n.files = 0;
    n.mtime = 0;
    for (const k of n.children) {
      sum(k);
      n.size += k.size;
      n.files += k.files;
      n.mtime = Math.max(n.mtime, k.mtime);
    }
    n.children.sort((a, b) => b.size - a.size || a.name.localeCompare(b.name));
  };
  sum(root);
  // A single dropped folder becomes the root itself.
  if (root.children.length === 1 && root.children[0].dir) return root.children[0];
  return root;
}

export function countDirs(n: TreeNode): number {
  return n.children.reduce((a, k) => a + (k.dir ? 1 + countDirs(k) : 0), 0);
}

export function maxDepth(n: TreeNode, d = 0): number {
  return n.children.reduce((a, k) => Math.max(a, k.dir ? maxDepth(k, d + 1) : d + 1), d);
}

/** Text tree like the `tree` command. */
export function treeText(n: TreeNode, opts: { files: boolean; sizes: boolean; depth: number; fmtSize: (b: number) => string }) {
  const lines = [n.name + (opts.sizes ? `  (${opts.fmtSize(n.size)})` : "")];
  const walk = (node: TreeNode, prefix: string, d: number) => {
    if (d >= opts.depth) return;
    const kids = node.children.filter((k) => k.dir || opts.files).sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.dir ? -1 : 1));
    kids.forEach((k, i) => {
      const last = i === kids.length - 1;
      lines.push(prefix + (last ? "└── " : "├── ") + k.name + (k.dir ? "/" : "") + (opts.sizes ? `  (${opts.fmtSize(k.size)})` : ""));
      if (k.dir) walk(k, prefix + (last ? "    " : "│   "), d + 1);
    });
  };
  walk(n, "", 0);
  return lines.join("\n");
}

export type Rect = { node: TreeNode; x: number; y: number; w: number; h: number };

/** Squarified treemap layout in a w x h box. */
export function squarify(nodes: TreeNode[], x: number, y: number, w: number, h: number): Rect[] {
  const items = nodes.filter((n) => n.size > 0);
  const total = items.reduce((a, n) => a + n.size, 0);
  if (!total || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const out: Rect[] = [];
  let rest = items.map((n) => ({ n, a: n.size * scale }));
  let bx = x,
    by = y,
    bw = w,
    bh = h;
  const worst = (row: { a: number }[], side: number) => {
    const s = row.reduce((p, r) => p + r.a, 0);
    let mx = 0,
      mn = Infinity;
    for (const r of row) (mx = Math.max(mx, r.a)), (mn = Math.min(mn, r.a));
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (rest.length) {
    const side = Math.min(bw, bh);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    rest = rest.slice(i);
    const s = row.reduce((p, r) => p + r.a, 0);
    if (bw >= bh) {
      const cw = s / bh;
      let cy = by;
      for (const r of row) {
        const ch = r.a / cw;
        out.push({ node: r.n, x: bx, y: cy, w: cw, h: ch });
        cy += ch;
      }
      bx += cw;
      bw -= cw;
    } else {
      const ch = s / bw;
      let cx = bx;
      for (const r of row) {
        const cw = r.a / ch;
        out.push({ node: r.n, x: cx, y: by, w: cw, h: ch });
        cx += cw;
      }
      by += ch;
      bh -= ch;
    }
  }
  return out;
}
