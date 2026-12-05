// HotSpot thread dump parser (jstack, jcmd Thread.print, kill -3): threads, states, locks, deadlocks.
export type LockRef = { id: string; cls: string; kind: "locked" | "waiting to lock" | "waiting on" | "parking to wait for" | "eliminated" };
export type Thread = {
  name: string;
  num?: number;
  daemon: boolean;
  prio?: number;
  cpuMs?: number;
  elapsedS?: number;
  nid?: string;
  state: string; // RUNNABLE, BLOCKED, WAITING, TIMED_WAITING, NEW, TERMINATED, or "" for VM threads
  stateDetail?: string;
  header: string;
  frames: string[];
  locks: LockRef[];
  virtual?: boolean;
};

export type Dump = { threads: Thread[]; jvmDeadlocks: string[]; jvm?: string; time?: string };

export function parseThreadDump(text: string): Dump {
  const lines = text.split(/\r?\n/);
  const threads: Thread[] = [];
  const jvmDeadlocks: string[] = [];
  let cur: Thread | null = null;
  let jvm: string | undefined;
  let time: string | undefined;
  let inDeadlock = false;
  let dl: string[] = [];
  for (const line of lines) {
    if (/^Full thread dump (.*):?$/.test(line)) {
      jvm = line.replace(/^Full thread dump /, "").replace(/:$/, "");
      continue;
    }
    if (!time && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(line.trim())) time = line.trim();
    if (/^Found (?:one|\d+) Java-level deadlock/.test(line)) {
      inDeadlock = true;
      dl = [line];
      cur = null;
      continue;
    }
    if (inDeadlock) {
      if (/^Java stack information for the threads listed above|^Found \d+ deadlock|^JNI global/.test(line)) {
        jvmDeadlocks.push(dl.join("\n"));
        inDeadlock = false;
        continue;
      }
      if (!line.trim() && dl.length > 3) {
        jvmDeadlocks.push(dl.join("\n"));
        inDeadlock = false;
        continue;
      }
      dl.push(line);
      continue;
    }
    const h = /^"(.+)"\s*(.*)$/.exec(line);
    if (h) {
      const rest = h[2];
      cur = {
        name: h[1],
        num: /#(\d+)/.exec(rest) ? Number(/#(\d+)/.exec(rest)![1]) : undefined,
        daemon: /\bdaemon\b/.test(rest),
        prio: /\bprio=(\d+)/.exec(rest) ? Number(/\bprio=(\d+)/.exec(rest)![1]) : undefined,
        cpuMs: /\bcpu=([\d.]+)(ms|s)/.exec(rest) ? Number(/\bcpu=([\d.]+)(ms|s)/.exec(rest)![1]) * (/\bcpu=[\d.]+s\b/.test(rest) ? 1000 : 1) : undefined,
        elapsedS: /\belapsed=([\d.]+)s/.exec(rest) ? Number(/\belapsed=([\d.]+)s/.exec(rest)![1]) : undefined,
        nid: /\bnid=(\S+)/.exec(rest)?.[1],
        state: "",
        header: line,
        frames: [],
        locks: [],
        virtual: /virtual/.test(rest),
      };
      // VM internal threads have no Thread.State line; infer from the header
      if (/\brunnable\b/.test(rest)) cur.state = "RUNNABLE";
      threads.push(cur);
      continue;
    }
    if (!cur) continue;
    const st = /^\s*java\.lang\.Thread\.State: (\w+)(?: \((.+)\))?/.exec(line);
    if (st) {
      cur.state = st[1];
      cur.stateDetail = st[2];
      continue;
    }
    const fr = /^\s+at (.+)$/.exec(line);
    if (fr) {
      cur.frames.push(fr[1].trim());
      continue;
    }
    const lk = /^\s+- (locked|waiting to lock|waiting on|parking to wait for|eliminated)\s+<(0x[0-9a-f]+|no object reference available)>(?: \(a (.+?)\))?/.exec(line);
    if (lk) {
      cur.locks.push({ kind: lk[1] as LockRef["kind"], id: lk[2], cls: lk[3] ?? "" });
      continue;
    }
    if (/^\s+- waiting to re-lock in wait\(\) <(0x[0-9a-f]+)> \(a (.+?)\)/.test(line)) {
      const m = /<(0x[0-9a-f]+)> \(a (.+?)\)/.exec(line)!;
      cur.locks.push({ kind: "waiting to lock", id: m[1], cls: m[2] });
    }
  }
  if (inDeadlock && dl.length) jvmDeadlocks.push(dl.join("\n"));
  for (const t of threads) if (!t.state) t.state = "OTHER";
  return { threads, jvmDeadlocks, jvm, time };
}

export type LockInfo = { id: string; cls: string; owner?: Thread; waiters: Thread[]; parked: Thread[] };

export function lockTable(d: Dump): LockInfo[] {
  const m = new Map<string, LockInfo>();
  const get = (id: string, cls: string) => {
    let l = m.get(id);
    if (!l) {
      l = { id, cls, waiters: [], parked: [] };
      m.set(id, l);
    }
    if (!l.cls && cls) l.cls = cls;
    return l;
  };
  for (const t of d.threads)
    for (const l of t.locks) {
      if (!l.id.startsWith("0x")) continue;
      const info = get(l.id, l.cls);
      if (l.kind === "locked") {
        // a thread in Object.wait() releases the monitor it reports as "locked" after "waiting on"
        const waitingOnSame = t.locks.some((x) => x.kind === "waiting on" && x.id === l.id);
        if (!waitingOnSame) info.owner = t;
      } else if (l.kind === "waiting to lock") info.waiters.push(t);
      else info.parked.push(t);
    }
  return [...m.values()].sort((a, b) => b.waiters.length + b.parked.length - (a.waiters.length + a.parked.length));
}

/** Cycles in the wait-for graph: thread waits for a monitor owned by another thread. */
export function findDeadlocks(d: Dump, locks: LockInfo[]): { threads: Thread[]; locks: LockInfo[] }[] {
  const ownerOf = new Map(locks.filter((l) => l.owner).map((l) => [l.id, l]));
  const next = new Map<Thread, { t: Thread; l: LockInfo }>();
  for (const t of d.threads) {
    const w = t.locks.find((l) => l.kind === "waiting to lock" || (l.kind === "parking to wait for" && ownerOf.has(l.id)));
    const li = w && ownerOf.get(w.id);
    if (li?.owner && li.owner !== t) next.set(t, { t: li.owner, l: li });
  }
  const cycles: { threads: Thread[]; locks: LockInfo[] }[] = [];
  const done = new Set<Thread>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const path: Thread[] = [];
    const idx = new Map<Thread, number>();
    let cur: Thread | undefined = start;
    while (cur && !idx.has(cur) && !done.has(cur)) {
      idx.set(cur, path.length);
      path.push(cur);
      cur = next.get(cur)?.t;
    }
    if (cur && idx.has(cur)) {
      const cyc = path.slice(idx.get(cur)!);
      cycles.push({ threads: cyc, locks: cyc.map((t) => next.get(t)!.l) });
    }
    for (const p of path) done.add(p);
  }
  return cycles;
}

/** Thread pool name: strip trailing numbers ("http-nio-8080-exec-12" -> "http-nio-8080-exec-#"). */
export function poolName(n: string) {
  return n.replace(/(?:[-_ #.]?\d+)+$/, "-#").replace(/#\d+/g, "#");
}
