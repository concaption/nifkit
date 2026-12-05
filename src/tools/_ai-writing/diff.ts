// Token diff between an original and a corrected text, returned as replacements on the original's offsets.
// Used when a model returns only corrected text (Prompt API) or no per-correction offsets.

export type Change = { start: number; end: number; replacement: string };

type T = { s: string; i: number };
function tokens(s: string): T[] {
  return [...s.matchAll(/\s+|[\p{L}\p{N}'’]+|[^\s\p{L}\p{N}]/gu)].map((m) => ({ s: m[0], i: m.index ?? 0 }));
}

function diffTokens(a: T[], b: T[]): Change[] {
  const n = a.length;
  const m = b.length;
  // LCS table, row-major in a flat typed array.
  const w = m + 1;
  const L = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i * w + j] = a[i].s === b[j].s ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  const out: Change[] = [];
  let i = 0;
  let j = 0;
  let cur: { aStart: number; aEnd: number; rep: string } | null = null;
  const aPos = (k: number) => (k < n ? a[k].i : a.length ? a[n - 1].i + a[n - 1].s.length : 0);
  const flush = () => {
    if (cur) out.push({ start: cur.aStart, end: cur.aEnd, replacement: cur.rep });
    cur = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && a[i].s === b[j].s) {
      flush();
      i++;
      j++;
    } else if (j < m && (i >= n || L[i * w + j + 1] >= L[(i + 1) * w + j])) {
      if (!cur) cur = { aStart: aPos(i), aEnd: aPos(i), rep: "" };
      cur.rep += b[j].s;
      j++;
    } else {
      if (!cur) cur = { aStart: aPos(i), aEnd: aPos(i), rep: "" };
      cur.aEnd = a[i].i + a[i].s.length;
      i++;
    }
  }
  flush();
  return out;
}

/** Changes that turn `a` into `b`, diffed paragraph by paragraph so long texts stay fast. */
export function diffText(a: string, b: string): Change[] {
  const pa = a.split(/(\n\s*\n)/);
  const pb = b.split(/(\n\s*\n)/);
  // Same paragraph structure: diff pairwise; otherwise diff whole text (capped).
  if (pa.length === pb.length) {
    const out: Change[] = [];
    let off = 0;
    for (let k = 0; k < pa.length; k++) {
      if (pa[k] !== pb[k]) for (const c of diffTokens(tokens(pa[k]), tokens(pb[k]))) out.push({ start: c.start + off, end: c.end + off, replacement: c.replacement });
      off += pa[k].length;
    }
    return out;
  }
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length * tb.length > 25_000_000) return [{ start: 0, end: a.length, replacement: b }];
  return diffTokens(ta, tb);
}
