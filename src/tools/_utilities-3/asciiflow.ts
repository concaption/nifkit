// Text diagrams: a layered top-down flow chart, a tree from an indented list or paths, and boxes.
import { padTo, strWidth } from "./width";

export type Charset = "ascii" | "unicode";

// ---- Flow ---------------------------------------------------------------------------------

type Node = { id: string; label: string; dummy: boolean; layer: number; order: number; x: number; w: number };

export function parseFlow(text: string): { nodes: string[]; edges: [string, string][] } {
  const nodes: string[] = [];
  const edges: [string, string][] = [];
  const add = (n: string) => {
    if (!nodes.includes(n)) nodes.push(n);
  };
  for (const raw of text.split("\n")) {
    const line = raw.replace(/(^|\s)(#|\/\/).*$/, "").trim();
    if (!line) continue;
    const parts = line
      .split(/\s*(?:-+>|=+>|→)\s*/)
      .map((p) => p.trim())
      .filter(Boolean);
    parts.forEach(add);
    for (let i = 0; i + 1 < parts.length; i++) {
      // "A -> B, C" fans out.
      const froms = parts[i].split(/\s*,\s*/);
      const tos = parts[i + 1].split(/\s*,\s*/);
      for (const f of froms) for (const t of tos) {
        add(f);
        add(t);
        if (!edges.some(([a, b]) => a === f && b === t)) edges.push([f, t]);
      }
    }
  }
  // "A, B" groups only exist to fan out; the single names were added above.
  return { nodes: nodes.filter((n) => !n.includes(",")), edges };
}

const U = 1,
  D = 2,
  L = 4,
  R = 8;
const UNI: Record<number, string> = { [U]: "│", [D]: "│", [U | D]: "│", [L]: "─", [R]: "─", [L | R]: "─", [D | R]: "┌", [D | L]: "┐", [U | R]: "└", [U | L]: "┘", [U | D | R]: "├", [U | D | L]: "┤", [L | R | D]: "┬", [L | R | U]: "┴", [U | D | L | R]: "┼" };

class Grid {
  cells: string[][] = [];
  masks: number[][] = [];
  constructor(public w: number, public h: number) {
    for (let y = 0; y < h; y++) {
      this.cells.push(Array(w).fill(" "));
      this.masks.push(Array(w).fill(0));
    }
  }
  text(x: number, y: number, s: string) {
    let cx = x;
    for (const ch of s) {
      const cw = strWidth(ch);
      if (cw === 0) {
        if (cx > 0) this.cells[y][cx - 1] += ch;
        continue;
      }
      this.cells[y][cx] = ch;
      if (cw === 2) this.cells[y][cx + 1] = "";
      cx += cw;
    }
  }
  link(x: number, y: number, m: number) {
    if (y >= 0 && y < this.h && x >= 0 && x < this.w) this.masks[y][x] |= m;
  }
  vline(x: number, y0: number, y1: number) {
    for (let y = y0; y <= y1; y++) this.link(x, y, (y > y0 ? U : 0) | (y < y1 ? D : 0) | (y0 === y1 ? U | D : 0));
  }
  hline(y: number, x0: number, x1: number) {
    const [a, b] = x0 < x1 ? [x0, x1] : [x1, x0];
    for (let x = a; x <= b; x++) this.link(x, y, (x > a ? L : 0) | (x < b ? R : 0));
  }
  render(cs: Charset) {
    return this.cells
      .map((row, y) =>
        row
          .map((ch, x) => {
            const m = this.masks[y][x];
            if (!m || ch !== " ") return ch;
            if (cs === "unicode") return UNI[m] ?? "┼";
            const vert = m & (U | D);
            const hor = m & (L | R);
            return vert && hor ? "+" : vert ? "|" : "-";
          })
          .join("")
          .replace(/\s+$/, ""),
      )
      .join("\n")
      .replace(/^\n+|\n+$/g, "");
  }
}

export function renderFlow(text: string, cs: Charset, gap = 3): { text: string; dropped: number } {
  const { nodes: names, edges } = parseFlow(text);
  if (!names.length) return { text: "", dropped: 0 };
  // Break cycles: DFS, dropping back edges.
  const out = new Map<string, string[]>(names.map((n) => [n, []]));
  const state = new Map<string, number>();
  const dag: [string, string][] = [];
  const visit = (n: string) => {
    state.set(n, 1);
    for (const [a, b] of edges)
      if (a === n) {
        if (state.get(b) === 1) continue;
        dag.push([a, b]);
        if (!state.get(b)) visit(b);
      }
    state.set(n, 2);
  };
  const hasIn = new Set(edges.map((e) => e[1]));
  for (const n of names) if (!hasIn.has(n) && !state.get(n)) visit(n);
  for (const n of names) if (!state.get(n)) visit(n);
  for (const [a, b] of dag) out.get(a)!.push(b);
  // Longest-path layering.
  const layer = new Map<string, number>();
  const depth = (n: string, seen = new Set<string>()): number => {
    if (layer.has(n)) return layer.get(n)!;
    seen.add(n);
    const preds = dag.filter((e) => e[1] === n).map((e) => e[0]);
    const v = preds.length ? Math.max(...preds.map((p) => depth(p, seen) + 1)) : 0;
    layer.set(n, v);
    return v;
  };
  names.forEach((n) => depth(n));
  // Build nodes, with dummies for edges spanning several layers.
  const nodes = new Map<string, Node>();
  for (const n of names) nodes.set(n, { id: n, label: n, dummy: false, layer: layer.get(n)!, order: 0, x: 0, w: strWidth(n) + 4 });
  const segs: [string, string][] = [];
  let dn = 0;
  for (const [a, b] of dag) {
    let prev = a;
    for (let l = layer.get(a)! + 1; l < layer.get(b)!; l++) {
      const id = `\u0001${dn++}`;
      nodes.set(id, { id, label: "", dummy: true, layer: l, order: 0, x: 0, w: 1 });
      segs.push([prev, id]);
      prev = id;
    }
    segs.push([prev, b]);
  }
  const maxLayer = Math.max(...[...nodes.values()].map((n) => n.layer));
  const layers: Node[][] = Array.from({ length: maxLayer + 1 }, () => []);
  for (const n of nodes.values()) layers[n.layer].push(n);
  layers.forEach((ls) => ls.forEach((n, i) => (n.order = i)));
  // Barycenter ordering, a few sweeps down and up.
  const parentsOf = (n: Node) => segs.filter((s) => s[1] === n.id).map((s) => nodes.get(s[0])!);
  const childrenOf = (n: Node) => segs.filter((s) => s[0] === n.id).map((s) => nodes.get(s[1])!);
  for (let pass = 0; pass < 4; pass++) {
    const down = pass % 2 === 0;
    const seq = down ? layers.slice(1) : layers.slice(0, -1).reverse();
    for (const ls of seq) {
      const bc = (n: Node) => {
        const nb = down ? parentsOf(n) : childrenOf(n);
        return nb.length ? nb.reduce((s, p) => s + p.order, 0) / nb.length : n.order;
      };
      ls.sort((a, b) => bc(a) - bc(b));
      ls.forEach((n, i) => (n.order = i));
    }
  }
  // X positions: pack each layer, then centre layers on the widest one.
  const widths = layers.map((ls) => ls.reduce((s, n) => s + n.w, 0) + gap * Math.max(0, ls.length - 1));
  const W = Math.max(...widths) + 2;
  layers.forEach((ls, i) => {
    let x = Math.floor((W - widths[i]) / 2);
    for (const n of ls) {
      n.x = x;
      x += n.w + gap;
    }
  });
  const cx = (n: Node) => n.x + Math.floor((n.w - 1) / 2);
  // Rows: each layer is 3 rows high; channels between layers hold one track per fan-out source.
  const tracks = layers.map((ls) => ls.filter((n) => childrenOf(n).some((ch) => cx(ch) !== cx(n))));
  const top: number[] = [];
  let y = 0;
  layers.forEach((_, i) => {
    top.push(y);
    y += 3 + (i < layers.length - 1 ? 2 + tracks[i].length : 0);
  });
  const g = new Grid(W + 2, y);
  const hz = cs === "unicode" ? "─" : "-";
  const vt = cs === "unicode" ? "│" : "|";
  const [tl, tr, bl, br] = cs === "unicode" ? ["┌", "┐", "└", "┘"] : ["+", "+", "+", "+"];
  for (const ls of layers)
    for (const n of ls) {
      const ty = top[n.layer];
      if (n.dummy) {
        g.vline(n.x, ty, ty + 2);
        continue;
      }
      g.text(n.x, ty, tl + hz.repeat(n.w - 2) + tr);
      g.text(n.x, ty + 1, vt + " " + padTo(n.label, n.w - 4) + " " + vt);
      g.text(n.x, ty + 2, bl + hz.repeat(n.w - 2) + br);
    }
  for (let i = 0; i < layers.length - 1; i++) {
    const y0 = top[i] + 3;
    const y1 = top[i + 1] - 1;
    for (const n of layers[i]) {
      const kids = childrenOf(n);
      if (!kids.length) continue;
      const sx = cx(n);
      if (!n.dummy) g.cells[top[i] + 2][sx] = cs === "unicode" ? "┬" : "+";
      const ti = tracks[i].indexOf(n);
      const ty = ti >= 0 ? y0 + 1 + ti : y0;
      g.vline(sx, y0, ty);
      for (const k of kids) {
        const tx = cx(k);
        if (tx !== sx) g.hline(ty, sx, tx);
        g.vline(tx, ty, y1);
        if (!k.dummy) g.cells[y1][tx] = cs === "unicode" ? "▼" : "v";
        else g.vline(tx, y1, y1 + 1);
      }
    }
  }
  return { text: g.render(cs), dropped: edges.length - dag.length };
}

// ---- Tree ---------------------------------------------------------------------------------

type TNode = { label: string; children: TNode[] };

export function parseTree(text: string): TNode[] {
  const lines = text.split("\n").filter((l) => l.trim());
  const roots: TNode[] = [];
  const isPaths = lines.length > 0 && lines.every((l) => !/^\s/.test(l)) && lines.some((l) => l.includes("/"));
  if (isPaths) {
    for (const l of lines) {
      let level = roots;
      for (const part of l.trim().split("/").filter(Boolean)) {
        let n = level.find((x) => x.label === part);
        if (!n) level.push((n = { label: part, children: [] }));
        level = n.children;
      }
      if (l.trim().endsWith("/")) {
        /* folder: already created */
      }
    }
    return roots;
  }
  const stack: { indent: number; node: TNode }[] = [];
  for (const raw of lines) {
    const expanded = raw.replace(/\t/g, "    ");
    const indent = expanded.length - expanded.trimStart().length;
    const label = expanded.trim().replace(/^([-*+]|\d+[.)])\s+/, "").replace(/^[│├└|`]+[─-]*\s*/, "");
    const node = { label, children: [] };
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    if (stack.length) stack[stack.length - 1].node.children.push(node);
    else roots.push(node);
    stack.push({ indent, node });
  }
  return roots;
}

export function renderTree(roots: TNode[], cs: Charset, sortDirsFirst: boolean): string {
  const [mid, last, pipe, blank] = cs === "unicode" ? ["├── ", "└── ", "│   ", "    "] : ["|-- ", "`-- ", "|   ", "    "];
  const lines: string[] = [];
  const order = (ns: TNode[]) => (sortDirsFirst ? [...ns].sort((a, b) => Number(!a.children.length) - Number(!b.children.length) || a.label.localeCompare(b.label)) : ns);
  const walk = (ns: TNode[], prefix: string) => {
    const list = order(ns);
    list.forEach((n, i) => {
      const end = i === list.length - 1;
      lines.push(prefix + (end ? last : mid) + n.label);
      walk(n.children, prefix + (end ? blank : pipe));
    });
  };
  for (const r of order(roots)) {
    lines.push(r.label);
    walk(r.children, "");
  }
  return lines.join("\n");
}

// ---- Box ----------------------------------------------------------------------------------

export type BoxStyle = "single" | "double" | "rounded" | "heavy" | "ascii" | "stars" | "hash";
const BOX: Record<BoxStyle, [string, string, string, string, string, string]> = {
  single: ["┌", "┐", "└", "┘", "─", "│"],
  double: ["╔", "╗", "╚", "╝", "═", "║"],
  rounded: ["╭", "╮", "╰", "╯", "─", "│"],
  heavy: ["┏", "┓", "┗", "┛", "━", "┃"],
  ascii: ["+", "+", "+", "+", "-", "|"],
  stars: ["*", "*", "*", "*", "*", "*"],
  hash: ["#", "#", "#", "#", "#", "#"],
};

export function renderBox(text: string, style: BoxStyle, align: "left" | "center" | "right", padding: number, title: string): string {
  const [tl, tr, bl, br, h, v] = BOX[style];
  const lines = text.replace(/\s+$/, "").split("\n");
  const inner = Math.max(strWidth(title) + 2, ...lines.map(strWidth)) + padding * 2;
  const pad = " ".repeat(padding);
  const topLine = title ? tl + h + " " + title + " " + h.repeat(Math.max(0, inner - strWidth(title) - 3)) + tr : tl + h.repeat(inner) + tr;
  const body = lines.map((l) => v + pad + padTo(l, inner - padding * 2, align) + pad + v);
  const vpad = padding > 1 ? [v + " ".repeat(inner) + v] : [];
  return [topLine, ...vpad, ...body, ...vpad, bl + h.repeat(inner) + br].join("\n");
}
