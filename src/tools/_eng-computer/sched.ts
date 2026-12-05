// CPU scheduling simulator: FCFS, SJF, SRTF, priority (both), round robin and HRRN with optional context switch time.

export type Proc = { id: string; at: number; bt: number; pr: number };
export type Algo = "fcfs" | "sjf" | "srtf" | "prio" | "prio-p" | "rr" | "hrrn";
export type Slice = { id: string | null; kind: "run" | "idle" | "cs"; start: number; end: number };
export type ProcStat = Proc & { ct: number; tat: number; wt: number; rt: number; start: number };
export type SchedResult = { slices: Slice[]; stats: ProcStat[]; avgTat: number; avgWt: number; avgRt: number; makespan: number; util: number; throughput: number; switches: number };

export const ALGOS: Algo[] = ["fcfs", "sjf", "srtf", "prio", "prio-p", "rr", "hrrn"];

const EPS = 1e-9;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

export function schedule(procs: Proc[], algo: Algo, opt: { quantum?: number; cs?: number; highIsLarger?: boolean } = {}): SchedResult {
  const q = Math.max(opt.quantum ?? 2, 1e-6);
  const cs = Math.max(opt.cs ?? 0, 0);
  const P = procs.map((p, i) => ({ ...p, i, rem: p.bt, first: -1, ct: -1 }));
  const n = P.length;
  const slices: Slice[] = [];
  let t = 0;
  let last: number | null = null; // index of the process that last ran
  let switches = 0;
  const prioKey = (p: (typeof P)[number]) => (opt.highIsLarger ? -p.pr : p.pr);

  const push = (s: Slice) => {
    if (s.end - s.start < EPS) return;
    const prev = slices[slices.length - 1];
    if (prev && prev.kind === s.kind && prev.id === s.id && Math.abs(prev.end - s.start) < EPS) prev.end = s.end;
    else slices.push(s);
  };
  const dispatch = (k: number) => {
    if (last !== null && last !== k && cs > 0) {
      push({ id: null, kind: "cs", start: t, end: t + cs });
      t = r6(t + cs);
    }
    if (last !== null && last !== k) switches++;
    last = k;
  };
  const run = (k: number, dur: number) => {
    const p = P[k];
    if (p.first < 0) p.first = t;
    push({ id: p.id, kind: "run", start: t, end: t + dur });
    t = r6(t + dur);
    p.rem = r6(p.rem - dur);
    if (p.rem <= EPS) {
      p.rem = 0;
      p.ct = t;
    }
  };
  const nextArrival = (after: number) => {
    let m = Infinity;
    for (const p of P) if (p.ct < 0 && p.at > after + EPS) m = Math.min(m, p.at);
    return m;
  };
  const idleTo = (to: number) => {
    push({ id: null, kind: "idle", start: t, end: to });
    t = to;
  };

  if (algo === "rr") {
    const order = P.map((_, i) => i).sort((a, b) => P[a].at - P[b].at || a - b);
    let ai = 0;
    const queue: number[] = [];
    const admit = () => {
      while (ai < order.length && P[order[ai]].at <= t + EPS) queue.push(order[ai++]);
    };
    let done = 0;
    while (done < n) {
      admit();
      if (!queue.length) {
        idleTo(P[order[ai]].at);
        continue;
      }
      const k = queue.shift()!;
      dispatch(k);
      admit(); // arrivals during the switch
      const dur = Math.min(q, P[k].rem);
      run(k, dur);
      admit(); // arrivals up to and including now go before the preempted process
      if (P[k].rem > 0) queue.push(k);
      else done++;
    }
  } else {
    const preemptive = algo === "srtf" || algo === "prio-p";
    let done = 0;
    while (done < n) {
      const ready = P.map((_, i) => i).filter((i) => P[i].ct < 0 && P[i].at <= t + EPS);
      if (!ready.length) {
        idleTo(nextArrival(t));
        continue;
      }
      const key = (i: number): number[] => {
        const p = P[i];
        switch (algo) {
          case "fcfs": return [p.at, i];
          case "sjf": return [p.bt, p.at, i];
          case "srtf": return [p.rem, p.at, i];
          case "prio":
          case "prio-p": return [prioKey(p), p.at, i];
          case "hrrn": return [-((t - p.at + p.bt) / p.bt), p.at, i];
          default: return [i];
        }
      };
      const cmp = (a: number, b: number) => {
        const ka = key(a), kb = key(b);
        for (let j = 0; j < ka.length; j++) if (Math.abs(ka[j] - kb[j]) > EPS) return ka[j] - kb[j];
        return 0;
      };
      ready.sort(cmp);
      let k = ready[0];
      // A running process keeps the CPU on a tie.
      if (preemptive && last !== null && P[last].ct < 0 && ready.includes(last) && Math.abs(key(last)[0] - key(k)[0]) < EPS) k = last;
      dispatch(k);
      if (!preemptive) run(k, P[k].rem);
      else {
        const na = nextArrival(t);
        run(k, Math.min(P[k].rem, na - t));
      }
      if (P[k].ct >= 0) done++;
    }
  }

  const stats: ProcStat[] = P.map((p) => ({ id: p.id, at: p.at, bt: p.bt, pr: p.pr, ct: p.ct, tat: r6(p.ct - p.at), wt: r6(p.ct - p.at - p.bt), rt: r6(p.first - p.at), start: p.first }));
  const avg = (f: (s: ProcStat) => number) => (n ? stats.reduce((a, s) => a + f(s), 0) / n : 0);
  const makespan = slices.length ? slices[slices.length - 1].end : 0;
  const busy = P.reduce((a, p) => a + p.bt, 0);
  return {
    slices,
    stats,
    avgTat: avg((s) => s.tat),
    avgWt: avg((s) => s.wt),
    avgRt: avg((s) => s.rt),
    makespan,
    util: makespan > 0 ? busy / makespan : 0,
    throughput: makespan > 0 ? n / makespan : 0,
    switches,
  };
}
