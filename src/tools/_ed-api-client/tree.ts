// Pure helpers over the collection tree. Every function returns new arrays and never mutates its input.
import { cloneNode, type Collection, type Folder, type Node, type Request } from "./types";

export type Container = Collection | (Folder & { kind: "folder" });

/** Path of containers from the collection down to (not including) the node, or null when not found. */
export function findPath(col: Collection, id: string): { chain: Container[]; node: Node } | null {
  const walk = (items: Node[], chain: Container[]): { chain: Container[]; node: Node } | null => {
    for (const n of items) {
      if (n.id === id) return { chain, node: n };
      if (n.kind === "folder") {
        const r = walk(n.items, [...chain, n]);
        if (r) return r;
      }
    }
    return null;
  };
  return walk(col.items, [col]);
}

export function findRequest(cols: Collection[], colId: string, id: string): { col: Collection; chain: Container[]; req: Request } | null {
  const col = cols.find((c) => c.id === colId);
  if (!col) return null;
  const p = findPath(col, id);
  if (!p || p.node.kind !== "request") return null;
  return { col, chain: p.chain, req: p.node };
}

/** Map over every node (depth first); return the same object to keep it. */
export function mapItems(items: Node[], fn: (n: Node) => Node | null): Node[] {
  const out: Node[] = [];
  for (const n of items) {
    const m = fn(n);
    if (!m) continue;
    out.push(m.kind === "folder" ? { ...m, items: mapItems(m.items, fn) } : m);
  }
  return out;
}

export function updateNode(col: Collection, id: string, fn: (n: Node) => Node): Collection {
  return { ...col, items: mapItems(col.items, (n) => (n.id === id ? fn(n) : n)) };
}

export function removeNode(col: Collection, id: string): Collection {
  return { ...col, items: mapItems(col.items, (n) => (n.id === id ? null : n)) };
}

/** Insert into a container (collection id or folder id) at an index (end by default). */
export function insertInto(col: Collection, containerId: string, node: Node, index?: number): Collection {
  const put = (items: Node[]) => {
    const a = [...items];
    a.splice(index === undefined ? a.length : Math.max(0, Math.min(index, a.length)), 0, node);
    return a;
  };
  if (containerId === col.id) return { ...col, items: put(col.items) };
  const walk = (items: Node[]): Node[] => items.map((n) => (n.kind !== "folder" ? n : n.id === containerId ? { ...n, open: true, items: put(n.items) } : { ...n, items: walk(n.items) }));
  return { ...col, items: walk(col.items) };
}

/** Parent container id and index of a node. */
export function locate(col: Collection, id: string): { parent: string; index: number } | null {
  const walk = (items: Node[], parent: string): { parent: string; index: number } | null => {
    for (let i = 0; i < items.length; i++) {
      if (items[i].id === id) return { parent, index: i };
      const n = items[i];
      if (n.kind === "folder") {
        const r = walk(n.items, n.id);
        if (r) return r;
      }
    }
    return null;
  };
  return walk(col.items, col.id);
}

export function containsId(n: Node, id: string): boolean {
  if (n.id === id) return true;
  return n.kind === "folder" && n.items.some((c) => containsId(c, id));
}

export function duplicateNode(col: Collection, id: string, suffix: string): Collection {
  const loc = locate(col, id);
  const p = findPath(col, id);
  if (!loc || !p) return col;
  const copy = cloneNode(p.node);
  copy.name = `${p.node.name} ${suffix}`;
  return insertInto(col, loc.parent, copy, loc.index + 1);
}

export function moveBy(col: Collection, id: string, dir: -1 | 1): Collection {
  const loc = locate(col, id);
  const p = findPath(col, id);
  if (!loc || !p) return col;
  return insertInto(removeNode(col, id), loc.parent, p.node, loc.index + dir);
}

export function countRequests(items: Node[]): number {
  return items.reduce((s, n) => s + (n.kind === "request" ? 1 : countRequests(n.items)), 0);
}

/** Flat list of folders (for "save to" pickers). */
export function folderOptions(col: Collection): { id: string; label: string }[] {
  const out = [{ id: col.id, label: col.name }];
  const walk = (items: Node[], prefix: string) => {
    for (const n of items)
      if (n.kind === "folder") {
        out.push({ id: n.id, label: `${prefix}${n.name}` });
        walk(n.items, `${prefix}${n.name} / `);
      }
  };
  walk(col.items, `${col.name} / `);
  return out;
}
