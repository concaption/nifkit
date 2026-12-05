// Sorting algorithms recorded as operation lists for step-by-step replay.

export type Op = { t: "cmp"; i: number; j: number } | { t: "swap"; i: number; j: number } | { t: "set"; i: number; v: number } | { t: "done"; i: number };
export type Algo = "bubble" | "insertion" | "selection" | "merge" | "quick" | "heap";

export function record(algo: Algo, input: number[]): Op[] {
  const a = input.slice();
  const ops: Op[] = [];
  const n = a.length;
  const cmp = (i: number, j: number) => {
    ops.push({ t: "cmp", i, j });
    return a[i] - a[j];
  };
  const swap = (i: number, j: number) => {
    if (i === j) return;
    ops.push({ t: "swap", i, j });
    [a[i], a[j]] = [a[j], a[i]];
  };
  const set = (i: number, v: number) => {
    ops.push({ t: "set", i, v });
    a[i] = v;
  };
  const done = (i: number) => ops.push({ t: "done", i });

  if (algo === "bubble") {
    for (let end = n - 1; end > 0; end--) {
      let swapped = false;
      for (let i = 0; i < end; i++) {
        if (cmp(i, i + 1) > 0) {
          swap(i, i + 1);
          swapped = true;
        }
      }
      done(end);
      if (!swapped) {
        for (let k = end - 1; k >= 0; k--) done(k);
        return ops;
      }
    }
    if (n) done(0);
  } else if (algo === "insertion") {
    for (let i = 1; i < n; i++) {
      let j = i;
      while (j > 0 && cmp(j - 1, j) > 0) {
        swap(j - 1, j);
        j--;
      }
    }
    for (let k = 0; k < n; k++) done(k);
  } else if (algo === "selection") {
    for (let i = 0; i < n - 1; i++) {
      let mn = i;
      for (let j = i + 1; j < n; j++) if (cmp(j, mn) < 0) mn = j;
      swap(i, mn);
      done(i);
    }
    if (n) done(n - 1);
  } else if (algo === "merge") {
    const tmp = new Array<number>(n);
    const rec = (lo: number, hi: number) => {
      if (hi - lo < 1) return;
      const mid = (lo + hi) >> 1;
      rec(lo, mid);
      rec(mid + 1, hi);
      let i = lo,
        j = mid + 1,
        k = lo;
      while (i <= mid && j <= hi) {
        if (cmp(i, j) <= 0) tmp[k++] = a[i++];
        else tmp[k++] = a[j++];
      }
      while (i <= mid) tmp[k++] = a[i++];
      while (j <= hi) tmp[k++] = a[j++];
      for (let x = lo; x <= hi; x++) set(x, tmp[x]);
    };
    rec(0, n - 1);
    for (let k = 0; k < n; k++) done(k);
  } else if (algo === "quick") {
    // Lomuto partition with the last element as pivot
    const rec = (lo: number, hi: number) => {
      if (lo > hi) return;
      if (lo === hi) {
        done(lo);
        return;
      }
      let i = lo;
      for (let j = lo; j < hi; j++) {
        if (cmp(j, hi) < 0) {
          swap(i, j);
          i++;
        }
      }
      swap(i, hi);
      done(i);
      rec(lo, i - 1);
      rec(i + 1, hi);
    };
    rec(0, n - 1);
  } else {
    const sift = (start: number, end: number) => {
      let root = start;
      for (;;) {
        let child = 2 * root + 1;
        if (child > end) return;
        if (child + 1 <= end && cmp(child, child + 1) < 0) child++;
        if (cmp(root, child) < 0) {
          swap(root, child);
          root = child;
        } else return;
      }
    };
    for (let s = Math.floor(n / 2) - 1; s >= 0; s--) sift(s, n - 1);
    for (let end = n - 1; end > 0; end--) {
      swap(0, end);
      done(end);
      sift(0, end - 1);
    }
    if (n) done(0);
  }
  return ops;
}

/** Apply ops[0..k) to a copy of input. */
export function replay(input: number[], ops: Op[], k: number) {
  const a = input.slice();
  const sorted = new Set<number>();
  let cmps = 0,
    swaps = 0,
    writes = 0;
  for (let x = 0; x < k && x < ops.length; x++) {
    const o = ops[x];
    if (o.t === "cmp") cmps++;
    else if (o.t === "swap") {
      swaps++;
      [a[o.i], a[o.j]] = [a[o.j], a[o.i]];
    } else if (o.t === "set") {
      writes++;
      a[o.i] = o.v;
    } else sorted.add(o.i);
  }
  return { a, sorted, cmps, swaps, writes };
}

export function counts(ops: Op[]) {
  let cmps = 0,
    swaps = 0,
    writes = 0;
  for (const o of ops) {
    if (o.t === "cmp") cmps++;
    else if (o.t === "swap") swaps++;
    else if (o.t === "set") writes++;
  }
  return { cmps, swaps, writes };
}
