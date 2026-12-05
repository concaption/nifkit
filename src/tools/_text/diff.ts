// Longest-common-subsequence diff after trimming the common head and tail.
export type Op<T> = { k: "eq" | "add" | "del"; a?: T; b?: T };

export function diffSeq<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean, cap = 6_000_000): Op<T>[] {
  let start = 0;
  while (start < a.length && start < b.length && eq(a[start], b[start])) start++;
  let ea = a.length,
    eb = b.length;
  while (ea > start && eb > start && eq(a[ea - 1], b[eb - 1])) {
    ea--;
    eb--;
  }
  const head: Op<T>[] = a.slice(0, start).map((x, i) => ({ k: "eq", a: x, b: b[i] }));
  const tail: Op<T>[] = a.slice(ea).map((x, i) => ({ k: "eq", a: x, b: b[eb + i] }));
  const A = a.slice(start, ea);
  const B = b.slice(start, eb);
  const n = A.length,
    m = B.length;
  const mid: Op<T>[] = [];
  if (n * m > cap) {
    A.forEach((x) => mid.push({ k: "del", a: x }));
    B.forEach((x) => mid.push({ k: "add", b: x }));
  } else {
    const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(A[i], B[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    let i = 0,
      j = 0;
    while (i < n && j < m) {
      if (eq(A[i], B[j])) mid.push({ k: "eq", a: A[i++], b: B[j++] });
      else if (dp[i + 1][j] >= dp[i][j + 1]) mid.push({ k: "del", a: A[i++] });
      else mid.push({ k: "add", b: B[j++] });
    }
    while (i < n) mid.push({ k: "del", a: A[i++] });
    while (j < m) mid.push({ k: "add", b: B[j++] });
  }
  return [...head, ...mid, ...tail];
}

export type Seg = { s: string; k: "eq" | "add" | "del" };

export function tokenize(s: string, unit: "words" | "chars") {
  if (unit === "chars") return Array.from(s);
  return s.match(/\s+|[\p{L}\p{N}_'’]+|[^\s\p{L}\p{N}_]/gu) ?? [];
}

/** Inline diff of two strings into one merged segment list. */
export function inlineDiff(x: string, y: string, unit: "words" | "chars", norm: (s: string) => string = (s) => s): Seg[] {
  const ops = diffSeq(tokenize(x, unit), tokenize(y, unit), (p, q) => norm(p) === norm(q), 4_000_000);
  const out: Seg[] = [];
  for (const o of ops) {
    const seg: Seg = o.k === "eq" ? { s: o.b!, k: "eq" } : o.k === "del" ? { s: o.a!, k: "del" } : { s: o.b!, k: "add" };
    const last = out[out.length - 1];
    if (last && last.k === seg.k) last.s += seg.s;
    else out.push(seg);
  }
  return out;
}

export type Row = { k: "eq" | "add" | "del" | "chg"; l?: string; r?: string; ln?: number; rn?: number };

export function lineRows(a: string[], b: string[], norm: (s: string) => string): Row[] {
  const ops = diffSeq(
    a.map((s, i) => ({ s, i })),
    b.map((s, i) => ({ s, i })),
    (x, y) => norm(x.s) === norm(y.s),
  );
  const rows: Row[] = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o.k === "eq") {
      rows.push({ k: "eq", l: o.a!.s, r: o.b!.s, ln: o.a!.i + 1, rn: o.b!.i + 1 });
      continue;
    }
    const dels: typeof ops = [];
    const adds: typeof ops = [];
    while (i < ops.length && ops[i].k === "del") dels.push(ops[i++]);
    while (i < ops.length && ops[i].k === "add") adds.push(ops[i++]);
    i--;
    const n = Math.max(dels.length, adds.length);
    for (let j = 0; j < n; j++) {
      const d = dels[j]?.a,
        ad = adds[j]?.b;
      rows.push({ k: d && ad ? "chg" : d ? "del" : "add", l: d?.s, r: ad?.s, ln: d ? d.i + 1 : undefined, rn: ad ? ad.i + 1 : undefined });
    }
  }
  return rows;
}

/** Unified diff text with 3 lines of context and @@ hunk headers. */
export function unifiedPatch(rows: Row[], aName: string, bName: string, ctx = 3) {
  type L = { t: " " | "-" | "+"; s: string; ln?: number; rn?: number };
  const flat: L[] = [];
  for (const r of rows) {
    if (r.k === "eq") flat.push({ t: " ", s: r.l!, ln: r.ln, rn: r.rn });
    if (r.k === "del" || r.k === "chg") flat.push({ t: "-", s: r.l!, ln: r.ln });
    if (r.k === "add" || r.k === "chg") flat.push({ t: "+", s: r.r!, rn: r.rn });
  }
  const out = [`--- ${aName}`, `+++ ${bName}`];
  let i = 0;
  let lnA = 1,
    lnB = 1;
  const posA: number[] = [],
    posB: number[] = [];
  for (const l of flat) {
    posA.push(lnA);
    posB.push(lnB);
    if (l.t !== "+") lnA++;
    if (l.t !== "-") lnB++;
  }
  while (i < flat.length) {
    if (flat[i].t === " ") {
      i++;
      continue;
    }
    const start = Math.max(0, i - ctx);
    let end = i;
    let lastChange = i;
    while (end < flat.length && (flat[end].t !== " " || end - lastChange <= ctx * 2)) {
      if (flat[end].t !== " ") lastChange = end;
      end++;
    }
    end = Math.min(flat.length, lastChange + ctx + 1);
    const hunk = flat.slice(start, end);
    const aCount = hunk.filter((l) => l.t !== "+").length;
    const bCount = hunk.filter((l) => l.t !== "-").length;
    out.push(`@@ -${aCount ? posA[start] : posA[start] - 1},${aCount} +${bCount ? posB[start] : posB[start] - 1},${bCount} @@`);
    for (const l of hunk) out.push(l.t + l.s);
    i = end;
  }
  return out.join("\n") + "\n";
}
