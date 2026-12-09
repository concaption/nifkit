// Flowchart model shared by the editor canvas and the exporters: node shapes as SVG paths, floating orthogonal
// edge routing, a layered (Sugiyama-style) auto layout, alignment snapping, Mermaid flowchart import/export and
// a self-contained SVG renderer. Pure functions only, no DOM, so it runs under node tests.
import { esc, textWidth } from "./format";
import { inkOn, mix, type DiagramTheme } from "./theme";

export type Shape = "rect" | "round" | "stadium" | "diamond" | "circle" | "parallelogram" | "cylinder" | "hexagon" | "subroutine";
export const SHAPES: Shape[] = ["rect", "round", "stadium", "diamond", "circle", "parallelogram", "cylinder", "hexagon", "subroutine"];
export type EdgeStyle = "solid" | "dashed" | "thick";
export type Arrow = "end" | "both" | "none";
export type Dir = "TB" | "BT" | "LR" | "RL";

export type FNode = { id: string; shape: Shape; x: number; y: number; w: number; h: number; label: string; color: string };
export type FEdge = { id: string; from: string; to: string; label: string; style: EdgeStyle; arrow: Arrow };
export type FlowDoc = { nodes: FNode[]; edges: FEdge[]; dir: Dir };
export type Rect = { x: number; y: number; w: number; h: number; shape?: Shape };

export const FONT_SIZE = 14;
const LINE = 18;

/* ---------------------------------------------------------------- shapes */

/** SVG path for a shape in a w x h box at the origin. */
export function shapePath(shape: Shape, w: number, h: number): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  switch (shape) {
    case "round": {
      const k = Math.min(12, w / 4, h / 4);
      return `M${k} 0H${r(w - k)}Q${w} 0 ${w} ${k}V${r(h - k)}Q${w} ${h} ${r(w - k)} ${h}H${k}Q0 ${h} 0 ${r(h - k)}V${k}Q0 0 ${k} 0Z`;
    }
    case "stadium": {
      const k = Math.min(h / 2, w / 2);
      return `M${r(k)} 0H${r(w - k)}A${r(k)} ${r(k)} 0 0 1 ${r(w - k)} ${h}H${r(k)}A${r(k)} ${r(k)} 0 0 1 ${r(k)} 0Z`;
    }
    case "diamond":
      return `M${r(w / 2)} 0L${w} ${r(h / 2)}L${r(w / 2)} ${h}L0 ${r(h / 2)}Z`;
    case "circle":
      return `M0 ${r(h / 2)}A${r(w / 2)} ${r(h / 2)} 0 1 1 ${w} ${r(h / 2)}A${r(w / 2)} ${r(h / 2)} 0 1 1 0 ${r(h / 2)}Z`;
    case "parallelogram": {
      const k = Math.min(18, w / 5);
      return `M${r(k)} 0H${w}L${r(w - k)} ${h}H0Z`;
    }
    case "cylinder": {
      const e = Math.min(10, h / 5);
      return `M0 ${e}A${r(w / 2)} ${e} 0 0 1 ${w} ${e}V${r(h - e)}A${r(w / 2)} ${e} 0 0 1 0 ${r(h - e)}ZM0 ${e}A${r(w / 2)} ${e} 0 0 0 ${w} ${e}`;
    }
    case "hexagon": {
      const k = Math.min(18, w / 5);
      return `M${r(k)} 0H${r(w - k)}L${w} ${r(h / 2)}L${r(w - k)} ${h}H${r(k)}L0 ${r(h / 2)}Z`;
    }
    case "subroutine":
      return `M0 0H${w}V${h}H0ZM8 0V${h}M${w - 8} 0V${h}`;
    default:
      return `M0 0H${w}V${h}H0Z`;
  }
}

/** Width available for text inside a shape (diamonds and circles have less room). */
export function textRoom(shape: Shape, w: number): number {
  if (shape === "diamond") return w * 0.55;
  if (shape === "circle") return w * 0.7;
  if (shape === "parallelogram" || shape === "hexagon") return w - 40;
  if (shape === "subroutine") return w - 24;
  return w - 20;
}

/** Vertical nudge so text sits in the visual middle (below a cylinder's top rim). */
export const textShift = (shape: Shape, h: number) => (shape === "cylinder" ? Math.min(10, h / 5) / 2 : 0);

/** Hard line breaks first, then word wrap to the width. */
export function labelLines(label: string, room: number, size = FONT_SIZE): string[] {
  const out: string[] = [];
  for (const para of label.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const next = line ? line + " " + w : w;
      if (line && textWidth(next, size) > room) {
        out.push(line);
        line = w;
      } else line = next;
    }
    out.push(line);
  }
  return out.length ? out : [""];
}

/** A size that fits the label, grid aligned. */
export function fitSize(shape: Shape, label: string): { w: number; h: number } {
  const lines = label.split("\n");
  const widest = Math.max(...lines.map((l) => textWidth(l, FONT_SIZE)), 20);
  const g = (n: number) => Math.ceil(n / 10) * 10;
  let w = g(Math.min(260, Math.max(120, widest + 36)));
  const n = labelLines(label, textRoom(shape, w)).length;
  let h = g(Math.max(50, n * LINE + 22));
  if (shape === "diamond") {
    w = g(Math.max(140, Math.min(300, widest * 1.6 + 30)));
    h = g(Math.max(80, labelLines(label, textRoom(shape, w)).length * LINE * 1.8 + 30));
  } else if (shape === "circle") {
    w = h = g(Math.max(90, Math.min(200, widest + 30)));
  } else if (shape === "parallelogram" || shape === "hexagon") w = g(Math.min(300, w + 20));
  return { w, h };
}

/* ---------------------------------------------------------------- routing */

export type Route = { d: string; lx: number; ly: number; end: [number, number]; start: [number, number] };

/** How far inside the box a side point sits when it is moved `off` px along that side (pointy and round shapes). */
function inset(r: Rect, vertical: boolean, off: number): number {
  const along = vertical ? r.w : r.h,
    depth = vertical ? r.h : r.w;
  const t = Math.min(1, Math.abs(off) / (along / 2));
  if (r.shape === "diamond") return (depth / 2) * t;
  if (r.shape === "circle") return (depth / 2) * (1 - Math.sqrt(1 - t * t));
  return 0;
}

/** Orthogonal path between two node boxes, leaving and entering through side midpoints, with rounded corners. */
export function route(a: Rect, b: Rect, radius = 8, off = 0): Route {
  const ac = [a.x + a.w / 2, a.y + a.h / 2];
  const bc = [b.x + b.w / 2, b.y + b.h / 2];
  if (a === b || (a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)) {
    // Self loop off the right side.
    const sx = a.x + a.w,
      sy = a.y + a.h * 0.3,
      ey = a.y + a.h * 0.7,
      ox = sx + 30;
    return { d: `M${sx} ${sy}H${ox}V${ey}H${sx}`, lx: ox + 4, ly: a.y + a.h / 2, start: [sx, sy], end: [sx, ey] };
  }
  const dx = bc[0] - ac[0],
    dy = bc[1] - ac[1];
  // Gap between the boxes on each axis; whichever is clearer decides the main direction.
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
  const vertical = gapY >= gapX ? true : false;
  let s: [number, number], e: [number, number], d: string, lx: number, ly: number;
  if (vertical) {
    let sx = ac[0] + off,
      ex = bc[0] + off;
    if (Math.abs(sx - ex) < 6) sx = ex = (sx + ex) / 2;
    const ia = inset(a, true, sx - ac[0]),
      ib = inset(b, true, ex - bc[0]);
    s = [sx, dy >= 0 ? a.y + a.h - ia : a.y + ia];
    e = [ex, dy >= 0 ? b.y + ib : b.y + b.h - ib];
    const my = (s[1] + e[1]) / 2 + off;
    d = elbow([s, [s[0], my], [e[0], my], e], radius);
    lx = (s[0] + e[0]) / 2;
    ly = my;
  } else {
    let sy = ac[1] + off,
      ey = bc[1] + off;
    if (Math.abs(sy - ey) < 6) sy = ey = (sy + ey) / 2;
    const ia = inset(a, false, sy - ac[1]),
      ib = inset(b, false, ey - bc[1]);
    s = [dx >= 0 ? a.x + a.w - ia : a.x + ia, sy];
    e = [dx >= 0 ? b.x + ib : b.x + b.w - ib, ey];
    const mx = (s[0] + e[0]) / 2 + off;
    d = elbow([s, [mx, s[1]], [mx, e[1]], e], radius);
    lx = mx;
    ly = (s[1] + e[1]) / 2;
  }
  return { d, lx, ly, start: s, end: e };
}

/** Polyline through points with rounded corners. */
export function elbow(pts: [number, number][], radius: number): string {
  const p = pts.filter((q, i) => i === 0 || Math.abs(q[0] - pts[i - 1][0]) + Math.abs(q[1] - pts[i - 1][1]) > 0.5);
  const f = (n: number) => Math.round(n * 10) / 10;
  let d = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [x0, y0] = p[i - 1],
      [x1, y1] = p[i],
      [x2, y2] = p[i + 1];
    const r = Math.min(radius, Math.hypot(x1 - x0, y1 - y0) / 2, Math.hypot(x2 - x1, y2 - y1) / 2);
    const ax = x1 - Math.sign(x1 - x0) * r,
      ay = y1 - Math.sign(y1 - y0) * r;
    const bx = x1 + Math.sign(x2 - x1) * r,
      by = y1 + Math.sign(y2 - y1) * r;
    d += `L${f(ax)} ${f(ay)}Q${f(x1)} ${f(y1)} ${f(bx)} ${f(by)}`;
  }
  const last = p[p.length - 1];
  return d + `L${f(last[0])} ${f(last[1])}`;
}

/** Offset for each edge so parallel and opposite edges between the same two nodes do not overlap. */
export function edgeOffsets(edges: Pick<FEdge, "id" | "from" | "to">[], gap = 22): Map<string, number> {
  const groups = new Map<string, string[]>();
  for (const e of edges) {
    if (e.from === e.to) continue;
    const k = e.from < e.to ? e.from + "|" + e.to : e.to + "|" + e.from;
    groups.set(k, [...(groups.get(k) ?? []), e.id]);
  }
  const out = new Map<string, number>();
  for (const ids of groups.values()) ids.forEach((id, i) => out.set(id, (i - (ids.length - 1) / 2) * gap));
  return out;
}

/* ---------------------------------------------------------------- layout */

/**
 * Layered layout: break cycles, rank by longest path, order each layer by barycentre sweeps, then place nodes,
 * pulling each toward the average of its neighbours while keeping order and spacing. Returns new positions.
 */
export function layout(doc: FlowDoc, gap = { node: 40, rank: 70 }): FNode[] {
  const nodes = doc.nodes;
  if (!nodes.length) return nodes;
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const N = nodes.length;
  const out: number[][] = Array.from({ length: N }, () => []);
  // Cycle breaking: DFS in document order, edges that point back up the stack are reversed.
  const raw = doc.edges.map((e) => [idx.get(e.from), idx.get(e.to)] as const).filter((p): p is [number, number] => p[0] != null && p[1] != null && p[0] !== p[1]);
  const adj: number[][] = Array.from({ length: N }, () => []);
  for (const [a, b] of raw) adj[a].push(b);
  const state = new Uint8Array(N);
  const back = new Set<string>();
  for (let s = 0; s < N; s++) {
    if (state[s]) continue;
    const stack: [number, number][] = [[s, 0]];
    state[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const [v, i] = top;
      if (i < adj[v].length) {
        top[1]++;
        const w = adj[v][i];
        if (state[w] === 1) back.add(v + ">" + w);
        else if (!state[w]) {
          state[w] = 1;
          stack.push([w, 0]);
        }
      } else {
        state[v] = 2;
        stack.pop();
      }
    }
  }
  const dag: [number, number][] = raw.map(([a, b]) => (back.has(a + ">" + b) ? [b, a] : [a, b]));
  const inn: number[][] = Array.from({ length: N }, () => []);
  for (const [a, b] of dag) {
    out[a].push(b);
    inn[b].push(a);
  }
  // Longest-path ranking (topological order via Kahn).
  const rank = new Array(N).fill(0);
  const deg = inn.map((x) => x.length);
  const q = nodes.map((_, i) => i).filter((i) => !deg[i]);
  for (let k = 0; k < q.length; k++) {
    const v = q[k];
    for (const w of out[v]) {
      rank[w] = Math.max(rank[w], rank[v] + 1);
      if (--deg[w] === 0) q.push(w);
    }
  }
  // Pull sources down next to their first child so side branches do not all sit at the top.
  for (let v = 0; v < N; v++) if (!inn[v].length && out[v].length) rank[v] = Math.max(rank[v], Math.min(...out[v].map((w) => rank[w])) - 1);
  const R = Math.max(...rank) + 1;
  const layers: number[][] = Array.from({ length: R }, () => []);
  nodes.forEach((_, i) => layers[rank[i]].push(i));
  // Barycentre ordering sweeps.
  const pos = new Array(N).fill(0);
  const setPos = () => layers.forEach((L) => L.forEach((v, i) => (pos[v] = i)));
  setPos();
  const bary = (v: number, nb: number[]) => (nb.length ? nb.reduce((s, w) => s + pos[w], 0) / nb.length : pos[v]);
  for (let it = 0; it < 6; it++) {
    const down = it % 2 === 0;
    const order = down ? layers.slice(1) : layers.slice(0, -1).reverse();
    for (const L of order) {
      const b = new Map(L.map((v) => [v, bary(v, down ? inn[v] : out[v])]));
      L.sort((x, y) => b.get(x)! - b.get(y)! || pos[x] - pos[y]);
      L.forEach((v, i) => (pos[v] = i));
    }
  }
  // Coordinates. "Across" is x for TB/BT and y for LR/RL; "along" is the rank axis.
  const horiz = doc.dir === "LR" || doc.dir === "RL";
  const across = (i: number) => (horiz ? nodes[i].h : nodes[i].w);
  const alongSize = (i: number) => (horiz ? nodes[i].w : nodes[i].h);
  const c = new Array(N).fill(0); // centre on the across axis
  for (const L of layers) {
    let x = 0;
    for (const v of L) {
      c[v] = x + across(v) / 2;
      x += across(v) + gap.node;
    }
  }
  const pack = (L: number[], want: number[]) => {
    // Keep order, respect spacing, stay as close as possible to the wanted centres (simple two-pass relax).
    const res = want.slice();
    for (let i = 1; i < L.length; i++) {
      const min = res[i - 1] + (across(L[i - 1]) + across(L[i])) / 2 + gap.node;
      if (res[i] < min) res[i] = min;
    }
    for (let i = L.length - 2; i >= 0; i--) {
      const max = res[i + 1] - (across(L[i + 1]) + across(L[i])) / 2 - gap.node;
      if (res[i] > max) res[i] = (res[i] + max) / 2 > max ? max : (res[i] + max) / 2;
    }
    for (let i = 1; i < L.length; i++) {
      const min = res[i - 1] + (across(L[i - 1]) + across(L[i])) / 2 + gap.node;
      if (res[i] < min) res[i] = min;
    }
    L.forEach((v, i) => (c[v] = res[i]));
  };
  for (let it = 0; it < 4; it++) {
    const down = it % 2 === 0;
    const seq = down ? layers.slice(1) : layers.slice(0, -1).reverse();
    for (const L of seq) {
      const want = L.map((v) => {
        const nb = down ? inn[v] : out[v];
        return nb.length ? nb.reduce((s, w) => s + c[w], 0) / nb.length : c[v];
      });
      pack(L, want);
    }
  }
  const minC = Math.min(...nodes.map((_, i) => c[i] - across(i) / 2));
  // Along axis: each rank as thick as its largest node.
  const thick = layers.map((L) => Math.max(0, ...L.map(alongSize)));
  const start: number[] = [];
  let acc = 0;
  for (let r = 0; r < R; r++) {
    start.push(acc);
    acc += thick[r] + gap.rank;
  }
  const total = acc - gap.rank;
  const snap = (n: number) => Math.round(n / 10) * 10;
  return nodes.map((n, i) => {
    const a = c[i] - minC - across(i) / 2;
    let b = start[rank[i]] + (thick[rank[i]] - alongSize(i)) / 2;
    if (doc.dir === "BT" || doc.dir === "RL") b = total - b - alongSize(i);
    // Snap centres (not corners) so nodes of different sizes stay on one line.
    const sa = snap(a + across(i) / 2) - across(i) / 2,
      sb = snap(b + alongSize(i) / 2) - alongSize(i) / 2;
    return horiz ? { ...n, x: sb, y: sa } : { ...n, x: sa, y: sb };
  });
}

/* ---------------------------------------------------------------- snapping */

export type Guides = { v: number[]; h: number[] };

/** Snap a moving box to the edges and centres of other boxes within the threshold. */
export function snapAlign(m: Rect, others: Rect[], th = 6): { x: number; y: number; guides: Guides } {
  let bx = { d: th + 1, x: m.x, g: 0 },
    by = { d: th + 1, y: m.y, g: 0 };
  const xs = (r: Rect) => [r.x, r.x + r.w / 2, r.x + r.w];
  const ys = (r: Rect) => [r.y, r.y + r.h / 2, r.y + r.h];
  const mx = xs(m),
    my = ys(m);
  for (const o of others) {
    for (const ox of xs(o))
      mx.forEach((v, k) => {
        const d = Math.abs(v - ox);
        if (d < bx.d) bx = { d, x: m.x + (ox - v), g: ox };
        void k;
      });
    for (const oy of ys(o))
      my.forEach((v) => {
        const d = Math.abs(v - oy);
        if (d < by.d) by = { d, y: m.y + (oy - v), g: oy };
      });
  }
  return { x: bx.x, y: by.y, guides: { v: bx.d <= th ? [bx.g] : [], h: by.d <= th ? [by.g] : [] } };
}

/* ---------------------------------------------------------------- Mermaid */

const OPEN: [string, string, Shape][] = [
  ["([", "])", "stadium"],
  ["[[", "]]", "subroutine"],
  ["[(", ")]", "cylinder"],
  ["((", "))", "circle"],
  ["{{", "}}", "hexagon"],
  ["[/", "/]", "parallelogram"],
  ["[\\", "\\]", "parallelogram"],
  ["[/", "\\]", "parallelogram"],
  ["[", "]", "rect"],
  ["(", ")", "round"],
  ["{", "}", "diamond"],
  [">", "]", "rect"],
];
const MM_OPEN: Record<Shape, [string, string]> = {
  rect: ["[", "]"],
  round: ["(", ")"],
  stadium: ["([", "])"],
  diamond: ["{", "}"],
  circle: ["((", "))"],
  parallelogram: ["[/", "/]"],
  cylinder: ["[(", ")]"],
  hexagon: ["{{", "}}"],
  subroutine: ["[[", "]]"],
};

const decode = (s: string) =>
  s
    .trim()
    .replace(/^"(.*)"$/s, "$1")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/#quot;/g, '"')
    .replace(/#35;/g, "#")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

export type MermaidResult = { doc: FlowDoc; skipped: number[] };

/** Parse a Mermaid flowchart (graph/flowchart header, node shapes, chained and labelled links, &). */
export function parseMermaid(src: string, newId: () => string = () => Math.random().toString(36).slice(2, 9)): MermaidResult | null {
  const lines = src.replace(/\r/g, "").split("\n");
  let dir: Dir = "TB";
  let header = false;
  const nodes = new Map<string, FNode & { defined: boolean }>();
  const edges: FEdge[] = [];
  const skipped: number[] = [];
  const touch = (id: string, shape?: Shape, label?: string) => {
    let n = nodes.get(id);
    if (!n) {
      n = { id, shape: "rect", x: 0, y: 0, w: 0, h: 0, label: id, color: "", defined: false };
      nodes.set(id, n);
    }
    if (shape && !n.defined) {
      n.shape = shape;
      n.label = label ?? id;
      n.defined = true;
    }
    return n;
  };
  const ID = /^[\p{L}\p{N}_][\p{L}\p{N}_.]*/u;
  const parseNode = (s: string, p: number): { id: string; shape?: Shape; label?: string; p: number } | null => {
    while (s[p] === " ") p++;
    const m = ID.exec(s.slice(p));
    if (!m) return null;
    // Trailing hyphens belong to the link, so stop the id before a "-" or "=" run.
    const id = m[0];
    p += id.length;
    for (const [o, cl, shape] of OPEN) {
      if (!s.startsWith(o, p)) continue;
      let q = p + o.length;
      let text: string;
      if (s[q] === '"') {
        const endQ = s.indexOf('"', q + 1);
        if (endQ < 0) continue;
        text = s.slice(q + 1, endQ);
        q = endQ + 1;
        if (!s.startsWith(cl, q)) continue;
      } else {
        const endC = s.indexOf(cl, q);
        if (endC < 0) continue;
        text = s.slice(q, endC);
        q = endC;
      }
      p = q + cl.length;
      const cls = /^:::[\w-]+/.exec(s.slice(p));
      if (cls) p += cls[0].length;
      return { id, shape, label: decode(text), p };
    }
    const cls = /^:::[\w-]+/.exec(s.slice(p));
    if (cls) p += cls[0].length;
    return { id, p };
  };
  const parseGroup = (s: string, p: number) => {
    const ids: string[] = [];
    let n = parseNode(s, p);
    if (!n) return null;
    for (;;) {
      touch(n.id, n.shape, n.label);
      ids.push(n.id);
      p = n.p;
      const amp = /^\s*&\s*/.exec(s.slice(p));
      if (!amp) break;
      const next = parseNode(s, p + amp[0].length);
      if (!next) break;
      n = next;
    }
    return { ids, p };
  };
  const LINK_TEXT = /^\s*(<?)(--|==|-\.)\s+(.+?)\s+(-{2,}|={2,}|\.+-)(>|[xo](?![\p{L}\p{N}_]))?\s*/u;
  const LINK = /^\s*(<?)(-{2,}|={2,}|-\.+-)(>|[xo](?![\p{L}\p{N}_]))?\s*(?:\|([^|]*)\|\s*)?/u;
  const styleOf = (op: string): EdgeStyle => (op.includes("=") ? "thick" : op.includes(".") ? "dashed" : "solid");
  lines.forEach((rawLine, li) => {
    for (const stmt of rawLine.split(";")) {
      const s = stmt.replace(/%%.*$/, "").trim();
      if (!s) continue;
      const h = /^(?:graph|flowchart)\b\s*(TB|TD|BT|LR|RL)?\s*$/i.exec(s);
      if (h) {
        header = true;
        const d = (h[1] || "TB").toUpperCase();
        dir = d === "TD" ? "TB" : (d as Dir);
        continue;
      }
      if (/^(classDef|class|style|linkStyle|click|subgraph|end|direction|accTitle|accDescr|title)\b/.test(s)) {
        if (!/^(subgraph|end|direction)\b/.test(s)) skipped.push(li + 1);
        continue;
      }
      let g = parseGroup(s, 0);
      if (!g) {
        skipped.push(li + 1);
        continue;
      }
      let p = g.p;
      while (p < s.length) {
        const rest = s.slice(p);
        let m = LINK_TEXT.exec(rest);
        let label = "",
          op = "",
          lt = "",
          gt = "";
        if (m) {
          lt = m[1];
          op = m[2] + m[4];
          gt = m[5] ?? "";
          label = m[3];
        } else {
          m = LINK.exec(rest);
          if (!m) break;
          lt = m[1];
          op = m[2];
          gt = m[3] ?? "";
          label = m[4] ?? "";
        }
        p += m[0].length;
        const next = parseGroup(s, p);
        if (!next) break;
        const arrow: Arrow = gt ? (lt ? "both" : "end") : "none";
        for (const a of g.ids) for (const b of next.ids) edges.push({ id: newId(), from: a, to: b, label: decode(label), style: styleOf(op), arrow });
        g = next;
        p = next.p;
      }
      if (p < s.length && s.slice(p).trim()) skipped.push(li + 1);
    }
  });
  if (!nodes.size || (!header && !edges.length)) return null;
  const ids = new Map([...nodes.keys()].map((k) => [k, newId()]));
  const list: FNode[] = [...nodes.values()].map(({ defined: _d, ...n }) => ({ ...n, id: ids.get(n.id)!, ...fitSize(n.shape, n.label) }));
  const doc: FlowDoc = { dir, nodes: list, edges: edges.map((e) => ({ ...e, from: ids.get(e.from)!, to: ids.get(e.to)! })) };
  return { doc: { ...doc, nodes: layout(doc) }, skipped: [...new Set(skipped)] };
}

const mmText = (s: string) => '"' + s.replace(/"/g, "#quot;").replace(/\n/g, "<br>") + '"';

/** Mermaid flowchart source for the document (positions and colours are not part of Mermaid). */
export function toMermaid(doc: FlowDoc): string {
  const used = new Set<string>();
  const ids = new Map<string, string>();
  doc.nodes.forEach((n, i) => {
    let id = /^[A-Za-z][\w]{0,30}$/.test(n.id) && !/^(end|graph|flowchart|subgraph|style|class)$/i.test(n.id) ? n.id : "n" + (i + 1);
    while (used.has(id)) id += "_";
    used.add(id);
    ids.set(n.id, id);
  });
  const out = [`flowchart ${doc.dir === "TB" ? "TD" : doc.dir}`];
  for (const n of doc.nodes) {
    const [o, c] = MM_OPEN[n.shape];
    out.push(`  ${ids.get(n.id)}${o}${mmText(n.label)}${c}`);
  }
  for (const e of doc.edges) {
    const a = ids.get(e.from),
      b = ids.get(e.to);
    if (!a || !b) continue;
    const body = e.style === "thick" ? (e.arrow === "none" ? "===" : "==>") : e.style === "dashed" ? (e.arrow === "none" ? "-.-" : "-.->") : e.arrow === "none" ? "---" : "-->";
    const op = (e.arrow === "both" ? "<" : "") + body;
    const label = e.label ? `|${mmText(e.label.replace(/\|/g, "/"))}|` : "";
    out.push(`  ${a} ${op}${label} ${b}`);
  }
  const colored = doc.nodes.filter((n) => n.color);
  for (const n of colored) out.push(`  style ${ids.get(n.id)} fill:${n.color},color:${inkOn(n.color)}`);
  return out.join("\n") + "\n";
}

/* ---------------------------------------------------------------- render */

export function bounds(nodes: Rect[]): Rect {
  if (!nodes.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x0 = Math.min(...nodes.map((n) => n.x)),
    y0 = Math.min(...nodes.map((n) => n.y));
  const x1 = Math.max(...nodes.map((n) => n.x + n.w)),
    y1 = Math.max(...nodes.map((n) => n.y + n.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export type NodeColors = { fill: string; stroke: string; ink: string };
export function nodeColors(n: Pick<FNode, "color">, th: DiagramTheme): NodeColors {
  if (n.color) return { fill: n.color, stroke: mix(n.color, th.dark ? "#ffffff" : "#000000", 0.28), ink: inkOn(n.color) };
  return { fill: th.card, stroke: mix(th.fg, th.card, 0.45), ink: th.fg };
}
export const edgeColor = (th: DiagramTheme) => mix(th.fg, th.bg ?? th.card, 0.35);

/** Standalone SVG of the whole flowchart. */
export function renderFlow(doc: FlowDoc, th: DiagramTheme, pad = 24): { svg: string; width: number; height: number } {
  const byId = new Map(doc.nodes.map((n) => [n.id, n]));
  // Self loops and labels can stick out of the node box, so widen the frame a little for them.
  const b = bounds(doc.nodes);
  const loops = doc.edges.some((e) => e.from === e.to) ? 40 : 0;
  const ox = pad - b.x,
    oy = pad - b.y;
  const W = Math.max(1, Math.ceil(b.w + pad * 2 + loops)),
    H = Math.max(1, Math.ceil(b.h + pad * 2));
  const ec = edgeColor(th);
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${esc(th.font)}" font-size="${FONT_SIZE}">`);
  parts.push(`<defs><marker id="fa" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="${ec}"/></marker></defs>`);
  if (th.bg) parts.push(`<rect width="${W}" height="${H}" fill="${th.bg}"/>`);
  parts.push(`<g transform="translate(${ox} ${oy})">`);
  const labels: string[] = [];
  const offs = edgeOffsets(doc.edges);
  for (const e of doc.edges) {
    const a = byId.get(e.from),
      c = byId.get(e.to);
    if (!a || !c) continue;
    const r = route(a, c, 8, offs.get(e.id) ?? 0);
    const sw = e.style === "thick" ? 3 : 1.6;
    const dash = e.style === "dashed" ? ` stroke-dasharray="6 5"` : "";
    const me = e.arrow !== "none" ? ` marker-end="url(#fa)"` : "";
    const ms = e.arrow === "both" ? ` marker-start="url(#fa)"` : "";
    parts.push(`<path d="${r.d}" fill="none" stroke="${ec}" stroke-width="${sw}"${dash}${me}${ms} stroke-linejoin="round"/>`);
    if (e.label) {
      const ls = e.label.split("\n");
      const w = Math.max(...ls.map((l) => textWidth(l, 12))) + 12,
        h = ls.length * 15 + 6;
      labels.push(`<rect x="${(r.lx - w / 2).toFixed(1)}" y="${(r.ly - h / 2).toFixed(1)}" width="${w.toFixed(1)}" height="${h}" rx="4" fill="${th.bg ?? th.card}"/>`);
      ls.forEach((l, i) => labels.push(`<text x="${r.lx.toFixed(1)}" y="${(r.ly - h / 2 + 3 + 12 + i * 15).toFixed(1)}" text-anchor="middle" font-size="12" fill="${th.sub}">${esc(l)}</text>`));
    }
  }
  for (const n of doc.nodes) {
    const col = nodeColors(n, th);
    parts.push(`<g transform="translate(${n.x} ${n.y})"><path d="${shapePath(n.shape, n.w, n.h)}" fill="${col.fill}" stroke="${col.stroke}" stroke-width="1.5" stroke-linejoin="round"/>`);
    const ls = labelLines(n.label, textRoom(n.shape, n.w));
    const y0 = n.h / 2 - ((ls.length - 1) * LINE) / 2 + 5 + textShift(n.shape, n.h);
    ls.forEach((l, i) => parts.push(`<text x="${n.w / 2}" y="${(y0 + i * LINE).toFixed(1)}" text-anchor="middle" fill="${col.ink}">${esc(l)}</text>`));
    parts.push(`</g>`);
  }
  parts.push(...labels, `</g></svg>`);
  return { svg: parts.join(""), width: W, height: H };
}

/* ---------------------------------------------------------------- validation */

export function validateFlow(raw: unknown): FlowDoc | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<FlowDoc>;
  if (!Array.isArray(r.nodes) || !Array.isArray(r.edges)) return null;
  const num = (v: unknown, d: number, lo = -1e6, hi = 1e6) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  const nodes: FNode[] = r.nodes.slice(0, 2000).map((x, i) => {
    const n = (x ?? {}) as Partial<FNode>;
    const shape = SHAPES.includes(n.shape as Shape) ? (n.shape as Shape) : "rect";
    return { id: String(n.id ?? "n" + i), shape, x: num(n.x, 0), y: num(n.y, 0), w: num(n.w, 140, 20, 2000), h: num(n.h, 60, 20, 2000), label: String(n.label ?? ""), color: /^#[0-9a-f]{6}$/i.test(String(n.color)) ? String(n.color) : "" };
  });
  const ids = new Set(nodes.map((n) => n.id));
  const edges: FEdge[] = r.edges
    .slice(0, 4000)
    .map((x, i) => {
      const e = (x ?? {}) as Partial<FEdge>;
      return {
        id: String(e.id ?? "e" + i),
        from: String(e.from),
        to: String(e.to),
        label: String(e.label ?? ""),
        style: (["solid", "dashed", "thick"] as EdgeStyle[]).includes(e.style as EdgeStyle) ? (e.style as EdgeStyle) : "solid",
        arrow: (["end", "both", "none"] as Arrow[]).includes(e.arrow as Arrow) ? (e.arrow as Arrow) : "end",
      };
    })
    .filter((e) => ids.has(e.from) && ids.has(e.to));
  const dir = (["TB", "BT", "LR", "RL"] as Dir[]).includes(r.dir as Dir) ? (r.dir as Dir) : "TB";
  return { nodes, edges, dir };
}

/* ---------------------------------------------------------------- edit operations */

export type Sel = { nodes: string[]; edges: string[] };
export const NO_SEL: Sel = { nodes: [], edges: [] };

const overlaps = (a: Rect, b: Rect, m = 10) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

/** Remove the selected nodes (and their edges) and the selected edges. */
export function removeSel(doc: FlowDoc, sel: Sel): FlowDoc {
  const ns = new Set(sel.nodes),
    es = new Set(sel.edges);
  return { ...doc, nodes: doc.nodes.filter((n) => !ns.has(n.id)), edges: doc.edges.filter((e) => !es.has(e.id) && !ns.has(e.from) && !ns.has(e.to)) };
}

/** Copy of some nodes plus the edges between them, offset, with fresh ids. Returns the new ids. */
export function pasteNodes(doc: FlowDoc, clip: { nodes: FNode[]; edges: FEdge[] }, newId: () => string, d = 30): { doc: FlowDoc; ids: string[] } {
  const map = new Map(clip.nodes.map((n) => [n.id, newId()]));
  const nodes = clip.nodes.map((n) => ({ ...n, id: map.get(n.id)!, x: n.x + d, y: n.y + d }));
  const edges = clip.edges.filter((e) => map.has(e.from) && map.has(e.to)).map((e) => ({ ...e, id: newId(), from: map.get(e.from)!, to: map.get(e.to)! }));
  return { doc: { ...doc, nodes: [...doc.nodes, ...nodes], edges: [...doc.edges, ...edges] }, ids: nodes.map((n) => n.id) };
}

export function clipOf(doc: FlowDoc, ids: string[]): { nodes: FNode[]; edges: FEdge[] } {
  const s = new Set(ids);
  return { nodes: doc.nodes.filter((n) => s.has(n.id)), edges: doc.edges.filter((e) => s.has(e.from) && s.has(e.to)) };
}

/** A free spot next to a node in the flow direction, moving sideways past any node in the way. */
export function nextSpot(doc: FlowDoc, from: FNode, size: { w: number; h: number }, gap = 60): { x: number; y: number } {
  const horiz = doc.dir === "LR" || doc.dir === "RL";
  const sign = doc.dir === "BT" || doc.dir === "RL" ? -1 : 1;
  let x = horiz ? (sign > 0 ? from.x + from.w + gap : from.x - gap - size.w) : from.x + from.w / 2 - size.w / 2;
  let y = horiz ? from.y + from.h / 2 - size.h / 2 : sign > 0 ? from.y + from.h + gap : from.y - gap - size.h;
  for (let i = 0; i < 40 && doc.nodes.some((n) => overlaps({ x, y, ...size }, n)); i++) {
    if (horiz) y += size.h + 30;
    else x += size.w + 30;
  }
  return { x: Math.round(x / 10) * 10, y: Math.round(y / 10) * 10 };
}

/** Add a node after another one, connected to it. */
export function addAfter(doc: FlowDoc, fromId: string, newId: () => string, label: string, shape?: Shape): { doc: FlowDoc; id: string } {
  const from = doc.nodes.find((n) => n.id === fromId);
  const sh = shape ?? (from && from.shape !== "diamond" && from.shape !== "circle" && from.shape !== "stadium" ? from.shape : "rect");
  const size = fitSize(sh, label);
  const id = newId();
  const at = from ? nextSpot(doc, from, size) : { x: 0, y: 0 };
  const node: FNode = { id, shape: sh, ...at, ...size, label, color: from?.color ?? "" };
  const edges = from ? [...doc.edges, { id: newId(), from: from.id, to: id, label: "", style: "solid" as EdgeStyle, arrow: "end" as Arrow }] : doc.edges;
  return { doc: { ...doc, nodes: [...doc.nodes, node], edges }, id };
}

export function moveNodes(doc: FlowDoc, ids: string[], dx: number, dy: number): FlowDoc {
  const s = new Set(ids);
  return { ...doc, nodes: doc.nodes.map((n) => (s.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)) };
}

export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom" | "hspace" | "vspace";

/** Align or evenly space several nodes. */
export function alignNodes(doc: FlowDoc, ids: string[], mode: AlignMode): FlowDoc {
  const s = new Set(ids);
  const sel = doc.nodes.filter((n) => s.has(n.id));
  if (sel.length < 2) return doc;
  const b = bounds(sel);
  const pos = new Map<string, { x: number; y: number }>();
  if (mode === "hspace" || mode === "vspace") {
    const h = mode === "hspace";
    const sorted = [...sel].sort((a, c) => (h ? a.x - c.x : a.y - c.y));
    const total = sorted.reduce((t, n) => t + (h ? n.w : n.h), 0);
    const gap = ((h ? b.w : b.h) - total) / (sorted.length - 1);
    let at = h ? b.x : b.y;
    for (const n of sorted) {
      pos.set(n.id, h ? { x: Math.round(at), y: n.y } : { x: n.x, y: Math.round(at) });
      at += (h ? n.w : n.h) + gap;
    }
  } else
    for (const n of sel) {
      const x = mode === "left" ? b.x : mode === "right" ? b.x + b.w - n.w : mode === "hcenter" ? Math.round(b.x + b.w / 2 - n.w / 2) : n.x;
      const y = mode === "top" ? b.y : mode === "bottom" ? b.y + b.h - n.h : mode === "vcenter" ? Math.round(b.y + b.h / 2 - n.h / 2) : n.y;
      pos.set(n.id, { x, y });
    }
  return { ...doc, nodes: doc.nodes.map((n) => (pos.has(n.id) ? { ...n, ...pos.get(n.id)! } : n)) };
}
