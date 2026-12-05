// Line and word diffs by longest common subsequence, after trimming the common head and tail.
export type Op<T> = { k: "eq" | "add" | "del"; a?: T; b?: T };

export function diffSeq<T>(a: T[], b: T[], eq: (x: T, y: T) => boolean, cap = 25_000_000): Op<T>[] {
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
      if (eq(A[i], B[j])) {
        mid.push({ k: "eq", a: A[i++], b: B[j++] });
      } else if (dp[i + 1][j] >= dp[i][j + 1]) mid.push({ k: "del", a: A[i++] });
      else mid.push({ k: "add", b: B[j++] });
    }
    while (i < n) mid.push({ k: "del", a: A[i++] });
    while (j < m) mid.push({ k: "add", b: B[j++] });
  }
  return [...head, ...mid, ...tail];
}

/** Word-level diff of two lines: returns segments for each side. */
export function wordDiff(x: string, y: string) {
  const tok = (s: string) => s.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  const ops = diffSeq(tok(x), tok(y), (p, q) => p === q, 400_000);
  const left: { s: string; ch: boolean }[] = [];
  const right: { s: string; ch: boolean }[] = [];
  for (const o of ops) {
    if (o.k === "eq") {
      left.push({ s: o.a!, ch: false });
      right.push({ s: o.b!, ch: false });
    } else if (o.k === "del") left.push({ s: o.a!, ch: true });
    else right.push({ s: o.b!, ch: true });
  }
  return { left, right };
}
