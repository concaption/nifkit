// Line diff (LCS) and unified-diff parsing for the code diff image tool.
export type DiffRow = { type: "add" | "del" | "ctx" | "hunk" | "gap"; a?: number; b?: number; text: string; count?: number };

/** Line-level diff of two texts. Falls back to "all removed, all added" for very large inputs. */
export function diffLines(before: string, after: string): DiffRow[] {
  const A = before.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const B = after.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  // Trim common prefix/suffix to keep the table small.
  let s = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let e = 0;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const a = A.slice(s, A.length - e), b = B.slice(s, B.length - e);
  const rows: DiffRow[] = [];
  for (let i = 0; i < s; i++) rows.push({ type: "ctx", a: i + 1, b: i + 1, text: A[i] });
  const n = a.length, m = b.length;
  if (n * m > 4_000_000) {
    a.forEach((t, i) => rows.push({ type: "del", a: s + i + 1, text: t }));
    b.forEach((t, i) => rows.push({ type: "add", b: s + i + 1, text: t }));
  } else {
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        rows.push({ type: "ctx", a: s + i + 1, b: s + j + 1, text: a[i] });
        i++;
        j++;
      } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) {
        rows.push({ type: "add", b: s + j + 1, text: b[j] });
        j++;
      } else {
        rows.push({ type: "del", a: s + i + 1, text: a[i] });
        i++;
      }
    }
    // Show removals before additions inside each changed block.
    for (let k = 0; k < rows.length; ) {
      if (rows[k].type === "ctx") {
        k++;
        continue;
      }
      let end = k;
      while (end < rows.length && rows[end].type !== "ctx") end++;
      const block = rows.slice(k, end);
      rows.splice(k, block.length, ...block.filter((r) => r.type === "del"), ...block.filter((r) => r.type === "add"));
      k = end;
    }
  }
  for (let i = 0; i < e; i++) rows.push({ type: "ctx", a: A.length - e + i + 1, b: B.length - e + i + 1, text: A[A.length - e + i] });
  return rows;
}

/** Parse a unified diff (git diff output). Hunk headers set the line numbers. */
export function parseUnified(src: string): DiffRow[] {
  const rows: DiffRow[] = [];
  let a = 1, b = 1;
  for (const line of src.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n")) {
    if (/^(diff --git|index |--- |\+\+\+ |new file|deleted file|similarity|rename |old mode|new mode)/.test(line)) continue;
    const h = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/.exec(line);
    if (h) {
      a = +h[1];
      b = +h[2];
      rows.push({ type: "hunk", text: line });
      continue;
    }
    if (line.startsWith("\\")) continue;
    if (line.startsWith("+")) rows.push({ type: "add", b: b++, text: line.slice(1) });
    else if (line.startsWith("-")) rows.push({ type: "del", a: a++, text: line.slice(1) });
    else rows.push({ type: "ctx", a: a++, b: b++, text: line.startsWith(" ") ? line.slice(1) : line });
  }
  return rows;
}

/** Hide unchanged lines further than `ctx` lines from any change. */
export function collapse(rows: DiffRow[], ctx: number): DiffRow[] {
  if (ctx < 0) return rows;
  const near = rows.map(() => false);
  rows.forEach((r, i) => {
    if (r.type === "add" || r.type === "del" || r.type === "hunk") for (let k = Math.max(0, i - ctx); k <= Math.min(rows.length - 1, i + ctx); k++) near[k] = true;
  });
  const out: DiffRow[] = [];
  let hidden = 0;
  rows.forEach((r, i) => {
    if (near[i] || r.type !== "ctx") {
      if (hidden) out.push({ type: "gap", text: "", count: hidden });
      hidden = 0;
      out.push(r);
    } else hidden++;
  });
  if (hidden) out.push({ type: "gap", text: "", count: hidden });
  return out;
}
