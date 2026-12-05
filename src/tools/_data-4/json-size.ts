// Byte sizes of JSON values as they would be serialized minified (UTF-8), cached per object/array.

export type JType = "object" | "array" | "string" | "number" | "boolean" | "null";
export type Child = { key: string | number; value: unknown; type: JType; bytes: number; contrib: number };

export function jtype(v: unknown): JType {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v === "object" ? "object" : typeof v === "string" ? "string" : typeof v === "number" ? "number" : "boolean";
}

export function utf8Len(s: string) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i++;
    } else n += 3;
  }
  return n;
}

export type Totals = { strings: number; numbers: number; literals: number; keys: number; syntax: number; nodes: number; maxDepth: number; byKey: Map<string, { bytes: number; count: number }> };

export class Sizer {
  cache = new WeakMap<object, number>();
  totals: Totals = { strings: 0, numbers: 0, literals: 0, keys: 0, syntax: 0, nodes: 0, maxDepth: 0, byKey: new Map() };

  /** Full pass: sizes every container and fills the totals. */
  run(root: unknown) {
    return this.size(root, 0);
  }

  private size(v: unknown, depth: number): number {
    const T = this.totals;
    T.nodes++;
    if (depth > T.maxDepth) T.maxDepth = depth;
    if (v === null || typeof v !== "object") {
      const s = JSON.stringify(v) ?? "null";
      const n = typeof v === "string" ? utf8Len(s) : s.length;
      if (typeof v === "string") T.strings += n;
      else if (typeof v === "number") T.numbers += n;
      else T.literals += n;
      return n;
    }
    const cached = this.cache.get(v as object);
    if (cached !== undefined) return cached;
    let n = 2;
    T.syntax += 2;
    if (Array.isArray(v)) {
      v.forEach((x, i) => {
        if (i) {
          n++;
          T.syntax++;
        }
        n += this.size(x, depth + 1);
      });
    } else {
      let i = 0;
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (i++) {
          n++;
          T.syntax++;
        }
        const kb = utf8Len(JSON.stringify(k)) + 1;
        T.keys += kb - 1;
        T.syntax += 1;
        const vb = this.size(x, depth + 1);
        n += kb + vb;
        const agg = T.byKey.get(k) ?? { bytes: 0, count: 0 };
        agg.bytes += kb + vb;
        agg.count++;
        T.byKey.set(k, agg);
      }
    }
    this.cache.set(v as object, n);
    return n;
  }

  /** Size of a value that was part of the run (containers are cached). */
  of(v: unknown): number {
    if (v !== null && typeof v === "object") return this.cache.get(v as object) ?? this.size(v, 0);
    const s = JSON.stringify(v) ?? "null";
    return typeof v === "string" ? utf8Len(s) : s.length;
  }

  children(v: unknown): Child[] {
    if (Array.isArray(v)) return v.map((x, i) => ({ key: i, value: x, type: jtype(x), bytes: this.of(x), contrib: this.of(x) + (i ? 1 : 0) }));
    if (v !== null && typeof v === "object")
      return Object.entries(v as Record<string, unknown>).map(([k, x], i) => {
        const b = this.of(x);
        return { key: k, value: x, type: jtype(x), bytes: b, contrib: b + utf8Len(JSON.stringify(k)) + 1 + (i ? 1 : 0) };
      });
    return [];
  }
}

export type Rect = { x: number; y: number; w: number; h: number; i: number };

/** Squarified treemap layout of `values` (already sorted descending) inside a w x h box. */
export function squarify(values: number[], w: number, h: number): Rect[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (!total) return [];
  const scale = (w * h) / total;
  const areas = values.map((v) => v * scale);
  const out: Rect[] = [];
  let x = 0,
    y = 0,
    W = w,
    H = h,
    i = 0;
  const worst = (row: number[], side: number) => {
    const s = row.reduce((a, b) => a + b, 0);
    const mx = Math.max(...row),
      mn = Math.min(...row);
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  while (i < areas.length) {
    const side = Math.min(W, H);
    const row = [areas[i]];
    let j = i + 1;
    while (j < areas.length && worst([...row, areas[j]], side) <= worst(row, side)) row.push(areas[j++]);
    const s = row.reduce((a, b) => a + b, 0);
    if (W >= H) {
      const cw = s / H;
      let cy = y;
      row.forEach((a, k) => {
        out.push({ x, y: cy, w: cw, h: a / cw, i: i + k });
        cy += a / cw;
      });
      x += cw;
      W -= cw;
    } else {
      const ch = s / W;
      let cx = x;
      row.forEach((a, k) => {
        out.push({ x: cx, y, w: a / ch, h: ch, i: i + k });
        cx += a / ch;
      });
      y += ch;
      H -= ch;
    }
    i = j;
  }
  return out;
}
