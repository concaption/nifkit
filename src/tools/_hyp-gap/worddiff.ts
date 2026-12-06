// Word-level diff (Myers O(ND), no dependencies). Pure: used by pdf-compare's Text mode and
// unit-tested in node. Tokens carry the page they came from and whether a paragraph ends after them.

export type Tok = { w: string; page: number; br?: boolean };
export type Op = "eq" | "del" | "ins";
export type Part = { op: Op; toks: Tok[] };
export type DiffResult = { parts: Part[]; added: number; removed: number; same: number; approximate: boolean };

/** Split paragraphs into word tokens. */
export function tokenize(paragraphs: string[], page: number): Tok[] {
  const out: Tok[] = [];
  for (const p of paragraphs) {
    const words = p.match(/\S+/g);
    if (!words) continue;
    for (const w of words) out.push({ w, page });
    out[out.length - 1].br = true;
  }
  return out;
}

type Edit = [Op, number, number]; // op, index in a (for eq/del), index in b (for eq/ins)

/** Myers' greedy diff over integer arrays. Returns null when the edit distance exceeds maxD. */
function myers(a: Int32Array, b: Int32Array, maxD: number): Edit[] | null {
  const n = a.length,
    m = b.length,
    max = Math.min(n + m, maxD);
  const off = max + 1;
  let v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2)); // keep only the band this step reads
    const nv = v.slice();
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) x++, y++;
      nv[off + k] = x;
      if (x >= n && y >= m) return backtrack(trace, d, n, m);
    }
    v = nv;
  }
  return null;
}

function backtrack(trace: Int32Array[], dEnd: number, n: number, m: number): Edit[] {
  const out: Edit[] = [];
  let x = n,
    y = m;
  for (let d = dEnd; d > 0; d--) {
    const band = trace[d]; // v before step d, indices k = -d-1 .. d+1
    const get = (k: number) => band[k + d + 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1;
    const prevX = get(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) out.push(["eq", --x, --y]);
    if (prevK === k + 1) out.push(["ins", x, --y]);
    else out.push(["del", --x, y]);
  }
  while (x > 0 && y > 0) out.push(["eq", --x, --y]);
  return out.reverse();
}

const keyOf = (ignoreCase: boolean) => (w: string) => (ignoreCase ? w.toLocaleLowerCase() : w);

/**
 * Diff two token lists. Common head and tail are trimmed first; when the middle is too different
 * for a full word diff (more than `maxD` edits), it falls back to diffing paragraphs, then words
 * inside each changed paragraph run, and reports `approximate`.
 */
export function diffWords(A: Tok[], B: Tok[], o: { ignoreCase?: boolean; maxD?: number } = {}): DiffResult {
  const key = keyOf(!!o.ignoreCase);
  const ids = new Map<string, number>();
  const id = (s: string) => {
    let v = ids.get(s);
    if (v === undefined) ids.set(s, (v = ids.size));
    return v;
  };
  const a = Int32Array.from(A, (t) => id(key(t.w)));
  const b = Int32Array.from(B, (t) => id(key(t.w)));
  const edits: Edit[] = [];
  let approximate = false;
  const run = (a0: number, a1: number, b0: number, b1: number, maxD: number): boolean => {
    let s = 0;
    while (a0 + s < a1 && b0 + s < b1 && a[a0 + s] === b[b0 + s]) s++;
    let e = 0;
    while (a1 - e > a0 + s && b1 - e > b0 + s && a[a1 - 1 - e] === b[b1 - 1 - e]) e++;
    for (let i = 0; i < s; i++) edits.push(["eq", a0 + i, b0 + i]);
    const r = myers(a.subarray(a0 + s, a1 - e), b.subarray(b0 + s, b1 - e), maxD);
    if (!r) return false;
    for (const [op, x, y] of r) edits.push([op, x + a0 + s, y + b0 + s]);
    for (let i = e; i > 0; i--) edits.push(["eq", a1 - i, b1 - i]);
    return true;
  };
  const before = edits.length;
  if (!run(0, a.length, 0, b.length, o.maxD ?? 4000)) {
    edits.length = before;
    approximate = true;
    byParagraph(A, B, a, b, edits, run);
  }
  return collect(edits, A, B, approximate);
}

/** Fallback: diff paragraphs (as whole units), then words inside each changed run. */
function byParagraph(A: Tok[], B: Tok[], a: Int32Array, b: Int32Array, edits: Edit[], run: (a0: number, a1: number, b0: number, b1: number, maxD: number) => boolean) {
  const paras = (T: Tok[], ids: Int32Array) => {
    const out: { s: number; e: number; key: string }[] = [];
    let s = 0;
    T.forEach((t, i) => {
      if (t.br || i === T.length - 1) {
        out.push({ s, e: i + 1, key: Array.from(ids.subarray(s, i + 1)).join(",") });
        s = i + 1;
      }
    });
    return out;
  };
  const pa = paras(A, a),
    pb = paras(B, b);
  const pid = new Map<string, number>();
  const id = (k: string) => {
    let v = pid.get(k);
    if (v === undefined) pid.set(k, (v = pid.size));
    return v;
  };
  const r = myers(Int32Array.from(pa, (p) => id(p.key)), Int32Array.from(pb, (p) => id(p.key)), Infinity)!;
  let i = 0;
  while (i < r.length) {
    if (r[i][0] === "eq") {
      const P = pa[r[i][1]],
        Q = pb[r[i][2]];
      for (let j = 0; j < P.e - P.s; j++) edits.push(["eq", P.s + j, Q.s + j]);
      i++;
      continue;
    }
    // a run of changed paragraphs: word-diff it, or mark it all removed + added if still too big
    let j = i;
    while (j < r.length && r[j][0] !== "eq") j++;
    const dels = r.slice(i, j).filter((x) => x[0] === "del").map((x) => pa[x[1]]);
    const ins = r.slice(i, j).filter((x) => x[0] === "ins").map((x) => pb[x[2]]);
    const a0 = dels.length ? dels[0].s : nextStart(pa, r, i, "a");
    const a1 = dels.length ? dels[dels.length - 1].e : a0;
    const b0 = ins.length ? ins[0].s : nextStart(pb, r, i, "b");
    const b1 = ins.length ? ins[ins.length - 1].e : b0;
    const mark = edits.length;
    if (!run(a0, a1, b0, b1, 2000)) {
      edits.length = mark;
      for (let x = a0; x < a1; x++) edits.push(["del", x, b0]);
      for (let y = b0; y < b1; y++) edits.push(["ins", a1, y]);
    }
    i = j;
  }
}

/** Where a run with nothing on one side sits: right after the previous unchanged paragraph. */
function nextStart(ps: { s: number; e: number }[], r: Edit[], i: number, side: "a" | "b") {
  for (let j = i - 1; j >= 0; j--) if (r[j][0] === "eq") return ps[r[j][side === "a" ? 1 : 2]].e;
  return 0;
}

function collect(edits: Edit[], A: Tok[], B: Tok[], approximate: boolean): DiffResult {
  const parts: Part[] = [];
  let added = 0,
    removed = 0,
    same = 0;
  for (const [op, x, y] of edits) {
    const tok = op === "del" ? A[x] : B[y];
    if (op === "eq") same++;
    else if (op === "del") removed++;
    else added++;
    const last = parts[parts.length - 1];
    if (last && last.op === op) last.toks.push(tok);
    else parts.push({ op, toks: [tok] });
  }
  // Show each change as "removed, then added" for readability.
  for (let i = 0; i + 1 < parts.length; i++)
    if (parts[i].op === "ins" && parts[i + 1].op === "del") [parts[i], parts[i + 1]] = [parts[i + 1], parts[i]];
  return { parts, added, removed, same, approximate };
}

/**
 * Effective paragraph breaks for display: breaks follow the new document. A removed word's break
 * only counts when the removal is whole paragraphs and nothing replaces it.
 */
export function layout(parts: Part[]): { op: Op; w: string; br: boolean; page: number }[] {
  const out: { op: Op; w: string; br: boolean; page: number }[] = [];
  parts.forEach((p, pi) => {
    const lineStart = out.length === 0 || out[out.length - 1].br;
    const next = parts[pi + 1];
    p.toks.forEach((t, i) => {
      let br = !!t.br;
      if (p.op === "del" && i === p.toks.length - 1) br = br && lineStart && next?.op !== "ins";
      out.push({ op: p.op, w: t.w, br, page: t.page });
    });
  });
  return out;
}

/** Plain-text report in wdiff style: [-removed-] {+added+}. Paragraph breaks are kept. */
export function diffToText(parts: Part[]): string {
  let out = "";
  let open: Op = "eq";
  const close = () => (open === "del" ? "-]" : open === "ins" ? "+}" : "");
  for (const t of layout(parts)) {
    if (t.op !== open) {
      const tail = /[ \n]$/.exec(out)?.[0] ?? "";
      out = out.slice(0, out.length - tail.length) + close() + tail;
      out += t.op === "del" ? "[-" : t.op === "ins" ? "{+" : "";
      open = t.op;
    }
    out += t.w + (t.br ? "\n" : " ");
  }
  const tail = /[ \n]$/.exec(out)?.[0] ?? "";
  return (out.slice(0, out.length - tail.length) + close()).trim() + "\n";
}
