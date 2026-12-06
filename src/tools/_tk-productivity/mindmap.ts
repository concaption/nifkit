// Mind map model, auto layout (right-hand tree or balanced both sides), outline import/export and SVG export.
import { SWATCHES } from "./Dialog";
import { SVG_FONT, escXml, measure, str, uid, wrap } from "./store";

export type MNode = { id: string; text: string; children: MNode[]; collapsed?: boolean; color?: string };
export type MindMap = { id: string; name: string; root: MNode; layout: "right" | "both" };

export function parseNode(v: unknown, depth = 0): MNode | null {
  if (!v || typeof v !== "object" || depth > 40) return null;
  const o = v as Record<string, unknown>;
  const children = Array.isArray(o.children) ? o.children.map((c) => parseNode(c, depth + 1)).filter((c): c is MNode => !!c).slice(0, 200) : [];
  const color = str(o.color, 20);
  return { id: str(o.id, 40) || uid(), text: str(o.text, 300), children, ...(o.collapsed ? { collapsed: true } : {}), ...(color ? { color } : {}) };
}
export function parseMap(v: unknown): MindMap | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const root = parseNode(o.root);
  if (!root) return null;
  return { id: str(o.id, 40) || uid(), name: str(o.name, 80), root, layout: o.layout === "right" ? "right" : "both" };
}

// ---- tree helpers ----
export function find(root: MNode, id: string, parent: MNode | null = null): { node: MNode; parent: MNode | null; index: number } | null {
  if (root.id === id) return { node: root, parent, index: parent ? parent.children.indexOf(root) : 0 };
  for (const c of root.children) {
    const r = find(c, id, root);
    if (r) return r;
  }
  return null;
}
export function mapNode(root: MNode, id: string, f: (n: MNode) => MNode): MNode {
  if (root.id === id) return f(root);
  let changed = false;
  const children = root.children.map((c) => {
    const n = mapNode(c, id, f);
    if (n !== c) changed = true;
    return n;
  });
  return changed ? { ...root, children } : root;
}
export function removeNode(root: MNode, id: string): MNode {
  if (root.children.some((c) => c.id === id)) return { ...root, children: root.children.filter((c) => c.id !== id) };
  let changed = false;
  const children = root.children.map((c) => {
    const n = removeNode(c, id);
    if (n !== c) changed = true;
    return n;
  });
  return changed ? { ...root, children } : root;
}
export const count = (n: MNode): number => 1 + n.children.reduce((s, c) => s + count(c), 0);

// ---- layout ----
export type Box = { id: string; x: number; y: number; w: number; h: number; lines: string[]; depth: number; side: 1 | -1; color: string; parent: string | null; hidden: number; size: number };
export type Layout = { boxes: Box[]; minX: number; minY: number; maxX: number; maxY: number };

const GAP_X = 44;
const GAP_Y = 12;
const PAD_X = 12;
const PAD_Y = 7;
export const fontSize = (depth: number) => (depth === 0 ? 18 : depth === 1 ? 15 : 13.5);
const lineH = (size: number) => Math.round(size * 1.3);

function measureNode(n: MNode, depth: number) {
  const size = fontSize(depth);
  const maxW = depth === 0 ? 260 : 220;
  const lines = wrap(n.text || " ", maxW - PAD_X * 2, size, 6, depth === 0 ? 700 : depth === 1 ? 600 : 400);
  const textW = Math.max(...lines.map((l) => measure(l, size, depth === 0 ? 700 : depth === 1 ? 600 : 400)));
  return { lines, size, w: Math.max(depth === 0 ? 96 : 48, Math.ceil(textW) + PAD_X * 2), h: lines.length * lineH(size) + PAD_Y * 2 + (depth === 0 ? 8 : 0) };
}

export function layout(map: MindMap): Layout {
  const boxes: Box[] = [];
  const palette = SWATCHES.filter((s) => s.id !== "gray" && s.id !== "yellow");
  type Sized = { n: MNode; m: ReturnType<typeof measureNode>; kids: Sized[]; sub: number; depth: number };
  const size = (n: MNode, depth: number): Sized => {
    const m = measureNode(n, depth);
    const kids = n.collapsed ? [] : n.children.map((c) => size(c, depth + 1));
    const kidsH = kids.reduce((s, k) => s + k.sub, 0) + Math.max(0, kids.length - 1) * GAP_Y;
    return { n, m, kids, sub: Math.max(m.h, kidsH), depth };
  };
  const place = (s: Sized, x: number, cy: number, side: 1 | -1, color: string, parent: string | null) => {
    const bx = side === 1 ? x : x - s.m.w;
    boxes.push({ id: s.n.id, x: bx, y: cy - s.m.h / 2, w: s.m.w, h: s.m.h, lines: s.m.lines, depth: s.depth, side, color, parent, hidden: s.n.collapsed ? count(s.n) - 1 : 0, size: s.m.size });
    const kidsH = s.kids.reduce((a, k) => a + k.sub, 0) + Math.max(0, s.kids.length - 1) * GAP_Y;
    let y = cy - kidsH / 2;
    const nx = side === 1 ? x + s.m.w + GAP_X : x - s.m.w - GAP_X;
    for (const k of s.kids) {
      place(k, nx, y + k.sub / 2, side, k.n.color ? swatchSolid(k.n.color) : color, s.n.id);
      y += k.sub + GAP_Y;
    }
  };
  const root = size(map.root, 0);
  boxes.push({ id: map.root.id, x: -root.m.w / 2, y: -root.m.h / 2, w: root.m.w, h: root.m.h, lines: root.m.lines, depth: 0, side: 1, color: map.root.color ? swatchSolid(map.root.color) : "#111827", parent: null, hidden: map.root.collapsed ? count(map.root) - 1 : 0, size: root.m.size });
  const right: Sized[] = [];
  const left: Sized[] = [];
  if (map.layout === "both") {
    // Balance by subtree height, keeping order: the first half (by height) goes right, the rest left.
    const total = root.kids.reduce((s, k) => s + k.sub, 0);
    let acc = 0;
    for (const k of root.kids) {
      if (acc < total / 2 || !right.length) right.push(k);
      else left.push(k);
      acc += k.sub;
    }
  } else right.push(...root.kids);
  const side = (arr: Sized[], dir: 1 | -1, startIdx: number) => {
    const h = arr.reduce((s, k) => s + k.sub, 0) + Math.max(0, arr.length - 1) * GAP_Y;
    let y = -h / 2;
    arr.forEach((k, i) => {
      const color = k.n.color ? swatchSolid(k.n.color) : palette[(startIdx + i) % palette.length].solid;
      place(k, dir === 1 ? root.m.w / 2 + GAP_X + 12 : -root.m.w / 2 - GAP_X - 12, y + k.sub / 2, dir, color, map.root.id);
      y += k.sub + GAP_Y;
    });
  };
  side(right, 1, 0);
  side(left, -1, right.length);
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.w));
  const maxY = Math.max(...boxes.map((b) => b.y + b.h));
  return { boxes, minX, minY, maxX, maxY };
}

const swatchSolid = (id: string) => SWATCHES.find((s) => s.id === id)?.solid ?? "#6b7280";

/** Edge from a parent box to a child box (smooth S curve). */
export function edgePath(p: Box, c: Box) {
  const side = c.side;
  const x1 = side === 1 ? p.x + p.w : p.x;
  const y1 = p.y + p.h / 2;
  const x2 = side === 1 ? c.x : c.x + c.w;
  const y2 = c.y + c.h / 2;
  const mx = (x1 + x2) / 2;
  return `M${x1.toFixed(1)} ${y1.toFixed(1)} C${mx.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

export function textY(b: Box, i: number) {
  const lh = lineH(b.size);
  const total = b.lines.length * lh;
  return b.y + b.h / 2 - total / 2 + lh * (i + 0.5) + b.size * 0.35;
}

export const weight = (depth: number) => (depth === 0 ? 700 : depth === 1 ? 600 : 400);

/** Standalone SVG of the whole map (for download and PNG). */
export function mapSvg(lay: Layout, pad = 32): { svg: string; w: number; h: number } {
  const w = Math.ceil(lay.maxX - lay.minX + pad * 2);
  const h = Math.ceil(lay.maxY - lay.minY + pad * 2);
  const byId = new Map(lay.boxes.map((b) => [b.id, b]));
  let edges = "";
  let nodes = "";
  for (const b of lay.boxes) {
    const p = b.parent ? byId.get(b.parent) : null;
    if (p) edges += `<path d="${edgePath(p, b)}" fill="none" stroke="${b.color}" stroke-width="${b.depth === 1 ? 2.5 : 1.8}" stroke-linecap="round"/>`;
    const fill = b.depth === 0 ? "#111827" : b.depth === 1 ? b.color : "#ffffff";
    const ink = b.depth <= 1 ? "#ffffff" : "#111827";
    nodes += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${b.depth === 0 ? 14 : 9}" fill="${fill}" stroke="${b.depth >= 2 ? b.color : "none"}" stroke-width="1.5"/>`;
    nodes += b.lines.map((ln, i) => `<text x="${b.x + b.w / 2}" y="${textY(b, i).toFixed(1)}" font-size="${b.size}" font-weight="${weight(b.depth)}" fill="${ink}" text-anchor="middle">${escXml(ln)}</text>`).join("");
    if (b.hidden) nodes += `<circle cx="${b.side === 1 ? b.x + b.w + 9 : b.x - 9}" cy="${b.y + b.h / 2}" r="8" fill="#fff" stroke="${b.color}" stroke-width="1.5"/><text x="${b.side === 1 ? b.x + b.w + 9 : b.x - 9}" y="${b.y + b.h / 2 + 3.5}" font-size="10" font-weight="700" fill="${b.color}" text-anchor="middle">${b.hidden > 99 ? "99" : b.hidden}</text>`;
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${lay.minX - pad} ${lay.minY - pad} ${w} ${h}" font-family='${SVG_FONT}'><rect x="${lay.minX - pad}" y="${lay.minY - pad}" width="${w}" height="${h}" fill="#ffffff"/>${edges}${nodes}</svg>`;
  return { svg, w, h };
}

// ---- outline ----
export function toOutline(root: MNode): string {
  const out = [`# ${root.text}`, ""];
  const walk = (n: MNode, d: number) => {
    for (const c of n.children) {
      out.push(`${"  ".repeat(d)}- ${c.text.replace(/\r?\n/g, " ")}`);
      walk(c, d + 1);
    }
  };
  walk(root, 0);
  return out.join("\n") + "\n";
}

/** Indented text, Markdown bullets or headings to a tree. One top-level item becomes the root; several get a new root. */
export function fromOutline(text: string, rootName: string): MNode | null {
  type Item = { level: number; text: string };
  const items: Item[] = [];
  let headingBase: number | null = null;
  let lastHeading = -1;
  for (const raw of text.replace(/\t/g, "    ").split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const h = raw.match(/^\s*(#{1,6})\s+(.*)$/);
    if (h) {
      const lv = h[1].length;
      if (headingBase === null) headingBase = lv;
      lastHeading = Math.max(0, lv - headingBase);
      items.push({ level: lastHeading, text: h[2].trim() });
      continue;
    }
    const m = raw.match(/^(\s*)(?:[-*+]|\d+[.)])?\s*(?:\[[ xX]\]\s*)?(.*)$/);
    if (!m || !m[2].trim()) continue;
    const indent = m[1].length;
    items.push({ level: (lastHeading >= 0 ? lastHeading + 1 : 0) + Math.floor(indent / 2), text: m[2].trim() });
  }
  if (!items.length) return null;
  // Normalise indentation steps (4-space outlines) by ranking distinct levels.
  const levels = [...new Set(items.map((i) => i.level))].sort((a, b) => a - b);
  const norm = items.map((i) => ({ ...i, level: levels.indexOf(i.level) }));
  const root: MNode = { id: uid(), text: rootName, children: [] };
  const stack: { node: MNode; level: number }[] = [{ node: root, level: -1 }];
  for (const it of norm) {
    const node: MNode = { id: uid(), text: it.text.slice(0, 300), children: [] };
    while (stack.length > 1 && stack[stack.length - 1].level >= it.level) stack.pop();
    stack[stack.length - 1].node.children.push(node);
    stack.push({ node, level: it.level });
  }
  return root.children.length === 1 ? root.children[0] : root;
}

export function sampleMap(s: { name: string; root: string; branches: [string, string[]][] }): MindMap {
  return {
    id: uid(),
    name: s.name,
    layout: "both",
    root: { id: uid(), text: s.root, children: s.branches.map(([b, kids]) => ({ id: uid(), text: b, children: kids.map((k) => ({ id: uid(), text: k, children: [] })) })) },
  };
}
