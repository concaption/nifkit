// Row/column geometry with prefix sums (hidden rows have size 0). Binary search for hit testing.
import { norm, overlaps, type Rect } from "./addr";
import { DEFAULT_H, DEFAULT_W, type Sheet } from "./engine";

export class Axis {
  readonly n: number;
  private pre: Float64Array;
  constructor(n: number, size: (i: number) => number) {
    this.n = n;
    this.pre = new Float64Array(n + 1);
    let acc = 0;
    for (let i = 0; i < n; i++) {
      this.pre[i] = acc;
      acc += size(i);
    }
    this.pre[n] = acc;
  }
  pos(i: number) {
    return this.pre[Math.max(0, Math.min(i, this.n))];
  }
  size(i: number) {
    if (i < 0 || i >= this.n) return 0;
    return this.pre[i + 1] - this.pre[i];
  }
  get total() {
    return this.pre[this.n];
  }
  /** Index whose span contains px (clamped). */
  index(px: number) {
    if (px <= 0) return 0;
    let lo = 0;
    let hi = this.n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.pre[mid] <= px) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }
}

export function rowAxis(s: Sheet, zoom: number) {
  return new Axis(s.rows, (i) => (s.hidden.has(i) ? 0 : (s.rowH.get(i) ?? DEFAULT_H) * zoom));
}
export function colAxis(s: Sheet, zoom: number) {
  return new Axis(s.cols, (i) => (s.colW.get(i) ?? DEFAULT_W) * zoom);
}

/** Grow a rectangle until it fully contains every merge it touches. */
export function expandMerges(r: Rect, merges: Rect[]): Rect {
  let cur = norm(r);
  for (let guard = 0; guard < 20; guard++) {
    let changed = false;
    for (const m of merges) {
      if (!overlaps(m, cur)) continue;
      const n = { r1: Math.min(cur.r1, m.r1), c1: Math.min(cur.c1, m.c1), r2: Math.max(cur.r2, m.r2), c2: Math.max(cur.c2, m.c2) };
      if (n.r1 !== cur.r1 || n.c1 !== cur.c1 || n.r2 !== cur.r2 || n.c2 !== cur.c2) {
        cur = n;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return cur;
}

export type Sel = { ar: number; ac: number; fr: number; fc: number; r: number; c: number };

export const selAt = (r: number, c: number): Sel => ({ ar: r, ac: c, fr: r, fc: c, r, c });

export function selRect(sel: Sel, s: Sheet): Rect {
  return expandMerges({ r1: sel.ar, c1: sel.ac, r2: sel.fr, c2: sel.fc }, s.merges);
}
