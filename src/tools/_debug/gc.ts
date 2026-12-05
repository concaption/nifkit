// JVM GC log parser. Unified logging (JDK 9+, -Xlog:gc) for G1, Parallel, Serial, ZGC and Shenandoah,
// plus the classic JDK 8 -XX:+PrintGCDetails formats for Parallel, CMS and G1.

export type GcEvent = {
  t: number; // seconds since JVM start
  id?: number;
  kind: string; // "Pause Young (Normal)", "Pause Full", "Concurrent Mark Cycle" ...
  cause?: string;
  pause: boolean; // stop-the-world?
  full: boolean;
  before?: number; // MB
  after?: number;
  committed?: number;
  ms?: number; // duration
};

export type GcLog = { collector: string; events: GcEvent[]; maxHeap?: number; lines: number; matched: number };

const UNIT: Record<string, number> = { B: 1 / 1048576, K: 1 / 1024, M: 1, G: 1024, T: 1048576 };
const mb = (v: string, u: string) => Number(v) * (UNIT[u.toUpperCase()] ?? 1);

function uptime(line: string, startAbs?: { v?: number }): number | undefined {
  const m = /\[(\d+(?:\.\d+)?)(s|ms|ns)\]/.exec(line);
  if (m) return m[2] === "s" ? Number(m[1]) : m[2] === "ms" ? Number(m[1]) / 1000 : Number(m[1]) / 1e9;
  const abs = /\[(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{4})\]/.exec(line);
  if (abs && startAbs) {
    const ms = Date.parse(abs[1].replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    if (startAbs.v === undefined) startAbs.v = ms;
    return (ms - startAbs.v) / 1000;
  }
  const j8 = /^(?:\d{4}-\d{2}-\d{2}T[\d:.]+[+-]\d{4}: )?(\d+\.\d+): \[/.exec(line);
  if (j8) return Number(j8[1]);
  return undefined;
}

export function parseGc(text: string): GcLog {
  const lines = text.split(/\r?\n/);
  const events: GcEvent[] = [];
  let collector = "";
  let maxHeap: number | undefined;
  let matched = 0;
  const abs: { v?: number } = {};
  for (const line of lines) {
    if (!line.trim()) continue;
    let m: RegExpExecArray | null;
    if ((m = /Using (G1|Parallel|Serial|Concurrent Mark Sweep|The Z Garbage Collector|ZGC|Shenandoah|Epsilon)/.exec(line))) {
      collector = m[1].replace("The Z Garbage Collector", "ZGC").replace("Concurrent Mark Sweep", "CMS");
      matched++;
      continue;
    }
    if ((m = /Heap (?:Max|Maximum) Capacity: (\d+(?:\.\d+)?)([BKMGT])/.exec(line))) {
      maxHeap = mb(m[1], m[2]);
      matched++;
      continue;
    }
    const t = uptime(line, abs);
    // ---- unified logging ----
    if ((m = /GC\((\d+)\) (Pause [\w ]+?|Concurrent [\w ]+?|Garbage Collection|Major Collection|Minor Collection|Full GC)((?: \([^)]*\))*) (\d+(?:\.\d+)?)([BKMGT])(?:\(\d+%\))?->(\d+(?:\.\d+)?)([BKMGT])(?:\(\d+%\))?(?:\((\d+(?:\.\d+)?)([BKMGT])\))?(?: (\d+(?:\.\d+)?)ms)?/.exec(line)) && t !== undefined) {
      const kind = `${m[2].trim()}${/Pause Young|Garbage Collection|Minor|Major/.test(m[2]) ? (m[3].match(/\((Normal|Concurrent Start|Prepare Mixed|Mixed|Warmup|Allocation Rate|Proactive|Allocation Stall|Major|Minor)\)/)?.[0] ?? "").replace(/^/, " ") : ""}`.trim();
      const causes = [...m[3].matchAll(/\(([^)]*)\)/g)].map((x) => x[1]).filter((x) => !/^(Normal|Concurrent Start|Prepare Mixed|Mixed|Warmup|Allocation Rate|Proactive|Allocation Stall|Major|Minor)$/.test(x));
      const isPause = /^Pause|Full GC/.test(m[2]);
      events.push({ t, id: Number(m[1]), kind, cause: causes.join(", ") || undefined, pause: isPause, full: /Full/.test(m[2]), before: mb(m[4], m[5]), after: mb(m[6], m[7]), committed: m[8] ? mb(m[8], m[9]) : undefined, ms: m[10] ? Number(m[10]) : undefined });
      matched++;
      continue;
    }
    // ZGC / Shenandoah pause phases without heap sizes: "GC(3) Pause Mark Start 0.012ms"
    if ((m = /GC\((\d+)\) (Pause [\w ]+?|Concurrent [\w ]+?)(?: \([^)]*\))* (\d+(?:\.\d+)?)ms\s*$/.exec(line)) && t !== undefined) {
      events.push({ t, id: Number(m[1]), kind: m[2].trim(), pause: m[2].startsWith("Pause"), full: false, ms: Number(m[3]) });
      matched++;
      continue;
    }
    // ---- JDK 8 ----
    // [GC (Allocation Failure) [PSYoungGen: 65536K->10720K(76288K)] 65536K->10728K(251392K), 0.0123456 secs]
    if ((m = /\[(Full GC|GC)\s*(?:\(([^)]*)\))?\s*(.*?)(\d+)K->(\d+)K\((\d+)K\)(?:,\s*\[Metaspace[^\]]*\])?,\s*(\d+\.\d+) secs\]/.exec(line)) && t !== undefined) {
      if (!collector) collector = /PSYoungGen|ParOldGen/.test(line) ? "Parallel" : /ParNew|CMS/.test(line) ? "CMS" : /DefNew|Tenured/.test(line) ? "Serial" : "";
      events.push({ t, kind: m[1] === "Full GC" ? "Pause Full" : "Pause Young", cause: m[2], pause: true, full: m[1] === "Full GC", before: Number(m[4]) / 1024, after: Number(m[5]) / 1024, committed: Number(m[6]) / 1024, ms: Number(m[7]) * 1000 });
      matched++;
      continue;
    }
    // G1 JDK 8: "[GC pause (G1 Evacuation Pause) (young), 0.0058 secs]" then "[Eden: ... Heap: 24.0M(256.0M)->5.2M(256.0M)]"
    if ((m = /\[(GC pause|GC remark|GC cleanup|Full GC)\s*((?:\([^)]*\)\s*)*),?\s*(\d+\.\d+) secs\]/.exec(line)) && t !== undefined) {
      collector ||= "G1";
      const tags = [...m[2].matchAll(/\(([^)]*)\)/g)].map((x) => x[1]);
      const sub = tags.find((x) => /young|mixed|initial-mark/.test(x));
      events.push({ t, kind: m[1] === "GC pause" ? `Pause ${sub === "mixed" ? "Mixed" : "Young"}${sub === "initial-mark" ? " (Initial Mark)" : ""}` : m[1] === "Full GC" ? "Pause Full" : `Pause ${m[1].slice(3)}`, cause: tags.filter((x) => x !== sub).join(", ") || undefined, pause: true, full: m[1] === "Full GC", ms: Number(m[3]) * 1000 });
      matched++;
      continue;
    }
    if ((m = /Heap: (\d+(?:\.\d+)?)([BKMG])\((\d+(?:\.\d+)?)([BKMG])\)->(\d+(?:\.\d+)?)([BKMG])\((\d+(?:\.\d+)?)([BKMG])\)/.exec(line))) {
      const last = events[events.length - 1];
      if (last && last.before === undefined) {
        last.before = mb(m[1], m[2]);
        last.after = mb(m[5], m[6]);
        last.committed = mb(m[7], m[8]);
      }
      matched++;
      continue;
    }
    // CMS concurrent phases: "[CMS-concurrent-mark: 0.123/0.456 secs]"
    if ((m = /\[CMS-concurrent-([\w-]+): (\d+\.\d+)\/(\d+\.\d+) secs\]/.exec(line)) && t !== undefined) {
      events.push({ t, kind: `Concurrent ${m[1]}`, pause: false, full: false, ms: Number(m[3]) * 1000 });
      matched++;
    }
  }
  // unified logs print both a start line and an end line for some events; keep the one with a duration
  const seen = new Map<string, GcEvent>();
  const out: GcEvent[] = [];
  for (const e of events) {
    const k = e.id !== undefined ? `${e.id}|${e.kind}` : "";
    if (k && seen.has(k)) {
      const prev = seen.get(k)!;
      if (prev.ms === undefined && e.ms !== undefined) Object.assign(prev, e);
      continue;
    }
    if (k) seen.set(k, e);
    out.push(e);
  }
  return { collector: collector || "?", events: out, maxHeap, lines: lines.length, matched };
}

export function percentile(xs: number[], p: number) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

export function gcStats(log: GcLog) {
  const pauses = log.events.filter((e) => e.pause && e.ms !== undefined);
  const ms = pauses.map((e) => e.ms!);
  const total = ms.reduce((s, v) => s + v, 0);
  const first = log.events[0]?.t ?? 0;
  const last = log.events[log.events.length - 1]?.t ?? 0;
  const span = Math.max(last - first, last, 0.001);
  // allocation: growth between one collection's "after" and the next one's "before"
  let alloc = 0;
  let prev: GcEvent | undefined;
  for (const e of log.events) {
    if (e.before === undefined || e.after === undefined) continue;
    if (prev?.after !== undefined && e.before > prev.after) alloc += e.before - prev.after;
    prev = e;
  }
  const withHeap = log.events.filter((e) => e.after !== undefined);
  const byKind = new Map<string, { n: number; total: number; max: number }>();
  for (const e of log.events) {
    const k = byKind.get(e.kind) ?? { n: 0, total: 0, max: 0 };
    k.n++;
    k.total += e.ms ?? 0;
    k.max = Math.max(k.max, e.ms ?? 0);
    byKind.set(e.kind, k);
  }
  return {
    pauses: pauses.length,
    totalPause: total,
    maxPause: ms.length ? Math.max(...ms) : 0,
    avgPause: ms.length ? total / ms.length : 0,
    p95: percentile(ms, 95),
    p99: percentile(ms, 99),
    throughput: Math.max(0, 100 - (total / 1000 / span) * 100),
    span,
    allocRate: alloc / span,
    fulls: log.events.filter((e) => e.full).length,
    peakAfter: withHeap.length ? Math.max(...withHeap.map((e) => e.after!)) : 0,
    peakBefore: withHeap.length ? Math.max(...withHeap.map((e) => e.before!)) : 0,
    committed: Math.max(0, ...log.events.map((e) => e.committed ?? 0)),
    byKind: [...byKind.entries()].sort((a, b) => b[1].total - a[1].total),
  };
}
