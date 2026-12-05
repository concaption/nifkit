// Line diff (Myers O(ND) on interned line ids) plus helpers shared by the text-2 diff tools.
export type Op = { k: "eq" | "add" | "del"; a?: number; b?: number };

/** Myers diff over two id arrays. Returns ops with indexes into a and b. Falls back to delete+add past maxD edits. */
export function myers(A: ArrayLike<number>, B: ArrayLike<number>, maxD = 4000): Op[] {
  let s = 0;
  const n0 = A.length,
    m0 = B.length;
  while (s < n0 && s < m0 && A[s] === B[s]) s++;
  let ea = n0,
    eb = m0;
  while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) {
    ea--;
    eb--;
  }
  const head: Op[] = [];
  for (let i = 0; i < s; i++) head.push({ k: "eq", a: i, b: i });
  const tail: Op[] = [];
  for (let i = 0; i < n0 - ea; i++) tail.push({ k: "eq", a: ea + i, b: eb + i });
  const n = ea - s,
    m = eb - s;
  const mid: Op[] = [];
  if (n === 0 || m === 0) {
    for (let i = 0; i < n; i++) mid.push({ k: "del", a: s + i });
    for (let j = 0; j < m; j++) mid.push({ k: "add", b: s + j });
    return [...head, ...mid, ...tail];
  }
  const max = Math.min(n + m, maxD);
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let found = -1;
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && A[s + x] === B[s + y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    if (found >= 0) break;
  }
  if (found < 0) {
    for (let i = 0; i < n; i++) mid.push({ k: "del", a: s + i });
    for (let j = 0; j < m; j++) mid.push({ k: "add", b: s + j });
    return [...head, ...mid, ...tail];
  }
  // Backtrack. trace[d] holds v[-d-1 .. d+1] as it was before step d.
  let x = n,
    y = m;
  const rev: Op[] = [];
  for (let d = found; d > 0; d--) {
    const tv = trace[d];
    const get = (k: number) => tv[k + d + 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1;
    const px = get(prevK);
    const py = px - prevK;
    while (x > px && y > py) rev.push({ k: "eq", a: s + --x, b: s + --y });
    if (x === px) rev.push({ k: "add", b: s + --y });
    else rev.push({ k: "del", a: s + --x });
  }
  while (x > 0 && y > 0) rev.push({ k: "eq", a: s + --x, b: s + --y });
  rev.reverse();
  return [...head, ...rev, ...tail];
}

/** Split text into lines (handles CRLF and CR). A trailing newline does not make an extra empty line. */
export function splitLines(s: string): string[] {
  if (!s) return [];
  const l = s.split(/\r\n|\r|\n/);
  if (l[l.length - 1] === "") l.pop();
  return l;
}

/** Diff two line arrays, comparing by `norm(line)` (identity by default). */
export function diffLines(a: string[], b: string[], norm: (s: string) => string = (s) => s): Op[] {
  const ids = new Map<string, number>();
  const id = (s: string) => {
    const k = norm(s);
    let v = ids.get(k);
    if (v === undefined) ids.set(k, (v = ids.size));
    return v;
  };
  return myers(Int32Array.from(a, id), Int32Array.from(b, id));
}

export type Row = { k: "eq" | "add" | "del" | "chg"; l?: string; r?: string; ln?: number; rn?: number };

/** Turn ops into display rows, pairing a run of deletions with the following run of additions as changed lines. */
export function toRows(ops: Op[], a: string[], b: string[]): Row[] {
  const rows: Row[] = [];
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (o.k === "eq") {
      rows.push({ k: "eq", l: a[o.a!], r: b[o.b!], ln: o.a! + 1, rn: o.b! + 1 });
      continue;
    }
    const dels: number[] = [];
    const adds: number[] = [];
    while (i < ops.length && ops[i].k === "del") dels.push(ops[i++].a!);
    while (i < ops.length && ops[i].k === "add") adds.push(ops[i++].b!);
    i--;
    const n = Math.max(dels.length, adds.length);
    for (let j = 0; j < n; j++) {
      const d = dels[j],
        ad = adds[j];
      const hasD = d !== undefined,
        hasA = ad !== undefined;
      rows.push({ k: hasD && hasA ? "chg" : hasD ? "del" : "add", l: hasD ? a[d] : undefined, r: hasA ? b[ad] : undefined, ln: hasD ? d + 1 : undefined, rn: hasA ? ad + 1 : undefined });
    }
  }
  return rows;
}

export function countRows(rows: Row[]) {
  const n = { add: 0, del: 0, chg: 0, eq: 0 };
  for (const r of rows) n[r.k]++;
  return n;
}

/** Word-level diff of two strings for inline highlights: segments flagged as changed or not, per side. */
export function wordDiff(l: string, r: string): { left: [string, boolean][]; right: [string, boolean][] } {
  const tok = (s: string) => s.match(/\w+|\s+|[^\w\s]/g) ?? [];
  const A = tok(l),
    B = tok(r);
  if (A.length * B.length > 250_000) return { left: [[l, true]], right: [[r, true]] };
  const ids = new Map<string, number>();
  const id = (s: string) => {
    let v = ids.get(s);
    if (v === undefined) ids.set(s, (v = ids.size));
    return v;
  };
  const ops = myers(Int32Array.from(A, id), Int32Array.from(B, id));
  const left: [string, boolean][] = [];
  const right: [string, boolean][] = [];
  const push = (arr: [string, boolean][], s: string, ch: boolean) => {
    const last = arr[arr.length - 1];
    if (last && last[1] === ch) last[0] += s;
    else arr.push([s, ch]);
  };
  for (const o of ops) {
    if (o.k === "eq") {
      push(left, A[o.a!], false);
      push(right, B[o.b!], false);
    } else if (o.k === "del") push(left, A[o.a!], true);
    else push(right, B[o.b!], true);
  }
  return { left, right };
}

/** Unified diff (patch) with hunks and `context` lines around each change. Empty string when nothing changed. */
export function unifiedDiff(aText: string, bText: string, opts: { aName?: string; bName?: string; context?: number; git?: boolean; norm?: (s: string) => string } = {}) {
  const { aName = "a.txt", bName = "b.txt", context = 3, git = false } = opts;
  const a = splitLines(aText),
    b = splitLines(bText);
  const aNoEol = aText.length > 0 && !/[\r\n]$/.test(aText);
  const bNoEol = bText.length > 0 && !/[\r\n]$/.test(bText);
  const ops = diffLines(a, b, opts.norm);
  // If only the final newline differs, mark the last line as changed so the patch shows it.
  if (aNoEol !== bNoEol && a.length && b.length) {
    const last = ops[ops.length - 1];
    if (last?.k === "eq" && last.a === a.length - 1 && last.b === b.length - 1) ops.splice(ops.length - 1, 1, { k: "del", a: last.a }, { k: "add", b: last.b });
  }
  if (!ops.some((o) => o.k !== "eq")) return "";
  const out: string[] = [];
  if (git) out.push(`diff --git a/${aName} b/${bName}`);
  out.push(git ? `--- ${a.length || aText ? "a/" + aName : "/dev/null"}` : `--- ${aName}`);
  out.push(git ? `+++ ${b.length || bText ? "b/" + bName : "/dev/null"}` : `+++ ${bName}`);
  // group change indexes into hunks
  const idx: number[] = [];
  ops.forEach((o, i) => o.k !== "eq" && idx.push(i));
  let i = 0;
  while (i < idx.length) {
    let start = Math.max(0, idx[i] - context);
    let end = Math.min(ops.length - 1, idx[i] + context);
    let j = i + 1;
    while (j < idx.length && idx[j] - context <= end + 1) {
      end = Math.min(ops.length - 1, idx[j] + context);
      j++;
    }
    // line numbers at hunk start
    let aStart = 0,
      bStart = 0;
    for (let q = 0; q < start; q++) {
      if (ops[q].k !== "add") aStart++;
      if (ops[q].k !== "del") bStart++;
    }
    let aLen = 0,
      bLen = 0;
    const body: string[] = [];
    for (let q = start; q <= end; q++) {
      const o = ops[q];
      if (o.k === "eq") {
        aLen++;
        bLen++;
        body.push(" " + a[o.a!]);
        if (o.a === a.length - 1 && aNoEol && bNoEol) body.push("\\ No newline at end of file");
      } else if (o.k === "del") {
        aLen++;
        body.push("-" + a[o.a!]);
        if (o.a === a.length - 1 && aNoEol) body.push("\\ No newline at end of file");
      } else {
        bLen++;
        body.push("+" + b[o.b!]);
        if (o.b === b.length - 1 && bNoEol) body.push("\\ No newline at end of file");
      }
    }
    const range = (st: number, len: number) => (len === 1 ? `${len ? st + 1 : st}` : `${len ? st + 1 : st},${len}`);
    out.push(`@@ -${range(aStart, aLen)} +${range(bStart, bLen)} @@`);
    out.push(...body);
    i = j;
    start = end;
  }
  return out.join("\n") + "\n";
}

/** Read a File as text (UTF-8). */
export function readText(f: File) {
  return f.text();
}
