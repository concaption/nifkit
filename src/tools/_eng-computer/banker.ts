// Banker's algorithm: safety check with a step log, every safe sequence, and resource-request evaluation.

export type Vec = number[];
export type SafetyStep = { pass: number; p: number; need: Vec; work: Vec; ok: boolean; workAfter: Vec | null };
export type Safety = { safe: boolean; sequence: number[]; steps: SafetyStep[]; finish: boolean[] };

export const le = (a: Vec, b: Vec) => a.every((x, i) => x <= b[i]);
export const add = (a: Vec, b: Vec) => a.map((x, i) => x + b[i]);
export const sub = (a: Vec, b: Vec) => a.map((x, i) => x - b[i]);
export const needOf = (max: Vec[], alloc: Vec[]) => max.map((r, i) => sub(r, alloc[i]));

/** Safety algorithm: repeated passes over P0..Pn-1, granting any process whose need fits the current work vector. */
export function safety(avail: Vec, alloc: Vec[], need: Vec[]): Safety {
  const n = alloc.length;
  let work = avail.slice();
  const finish = Array(n).fill(false);
  const sequence: number[] = [];
  const steps: SafetyStep[] = [];
  let pass = 0;
  let progress = true;
  while (progress && sequence.length < n) {
    progress = false;
    pass++;
    for (let i = 0; i < n; i++) {
      if (finish[i]) continue;
      const ok = le(need[i], work);
      const after = ok ? add(work, alloc[i]) : null;
      steps.push({ pass, p: i, need: need[i], work: work.slice(), ok, workAfter: after });
      if (ok) {
        work = after!;
        finish[i] = true;
        sequence.push(i);
        progress = true;
      }
    }
  }
  return { safe: sequence.length === n, sequence, steps, finish };
}

/** All safe sequences (depth-first), up to `cap`. */
export function allSafe(avail: Vec, alloc: Vec[], need: Vec[], cap = 500): { list: number[][]; truncated: boolean } {
  const n = alloc.length;
  const list: number[][] = [];
  let truncated = false;
  const done = Array(n).fill(false);
  const seq: number[] = [];
  const rec = (work: Vec) => {
    if (list.length >= cap) {
      truncated = true;
      return;
    }
    if (seq.length === n) {
      list.push(seq.slice());
      return;
    }
    for (let i = 0; i < n; i++) {
      if (done[i] || !le(need[i], work)) continue;
      done[i] = true;
      seq.push(i);
      rec(add(work, alloc[i]));
      seq.pop();
      done[i] = false;
      if (truncated) return;
    }
  };
  rec(avail);
  return { list, truncated };
}

export type RequestResult =
  | { status: "exceedsNeed" | "mustWait" }
  | { status: "granted" | "unsafe"; avail: Vec; alloc: Vec[]; need: Vec[]; safety: Safety };

export function request(p: number, req: Vec, avail: Vec, alloc: Vec[], need: Vec[]): RequestResult {
  if (!le(req, need[p])) return { status: "exceedsNeed" };
  if (!le(req, avail)) return { status: "mustWait" };
  const a2 = sub(avail, req);
  const al2 = alloc.map((r, i) => (i === p ? add(r, req) : r.slice()));
  const n2 = need.map((r, i) => (i === p ? sub(r, req) : r.slice()));
  const s = safety(a2, al2, n2);
  return { status: s.safe ? "granted" : "unsafe", avail: a2, alloc: al2, need: n2, safety: s };
}
