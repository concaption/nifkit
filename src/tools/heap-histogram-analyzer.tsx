"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, fmt, formatBytes, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { HEAP_HISTO } from "./_debug/samples";

type Row = { cls: string; raw: string; module?: string; instances: number; bytes: number };

const PRIM: Record<string, string> = { B: "byte", C: "char", D: "double", F: "float", I: "int", J: "long", S: "short", Z: "boolean" };

/** Turn JVM internal names like [Ljava.lang.String; into String[]. */
function prettyClass(raw: string): string {
  let dims = 0;
  let s = raw;
  while (s.startsWith("[")) {
    dims++;
    s = s.slice(1);
  }
  if (dims) s = PRIM[s] ?? s.replace(/^L/, "").replace(/;$/, "");
  return s + "[]".repeat(dims);
}

function parseHisto(text: string): { rows: Row[]; total?: { instances: number; bytes: number } } {
  const rows: Row[] = [];
  let total: { instances: number; bytes: number } | undefined;
  for (const line of text.split(/\r?\n/)) {
    let m = /^\s*\d+:\s+(\d+)\s+(\d+)\s+(\S+)(?:\s+\((.+)\))?\s*$/.exec(line);
    if (m) {
      rows.push({ raw: m[3], cls: prettyClass(m[3]), module: m[4], instances: Number(m[1]), bytes: Number(m[2]) });
      continue;
    }
    m = /^\s*Total\s+(\d+)\s+(\d+)/.exec(line);
    if (m) total = { instances: Number(m[1]), bytes: Number(m[2]) };
  }
  return { rows, total };
}

const pkgOf = (cls: string, depth: number, prim: string) => {
  const base = cls.replace(/\[\]/g, "");
  return base.includes(".") ? base.split(".").slice(0, depth).join(".") : prim;
};

export default function HeapHistogramAnalyzer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [log2, setLog2] = useLog();
  const [compare, setCompare] = useState(false);
  const [sort, setSort] = useState<"bytes" | "instances" | "avg">("bytes");
  const [group, setGroup] = useState("0");
  const [q, setQ] = useState("");
  const [n, setN] = useState("25");
  const [jdk, setJdk] = useState(true);
  const text = useDeferredValue(log.text);
  const text2 = useDeferredValue(log2.text);
  const a = useMemo(() => parseHisto(text), [text]);
  const b = useMemo(() => (compare ? parseHisto(text2) : { rows: [] as Row[] }), [text2, compare]);

  const rows = useMemo(() => {
    const depth = Number(group);
    const agg = (rs: Row[]) => {
      if (!depth) return new Map(rs.map((r) => [r.cls, { ...r }]));
      const m = new Map<string, Row>();
      for (const r of rs) {
        const k = pkgOf(r.cls, depth, t.primitives);
        const g = m.get(k) ?? { cls: k, raw: k, instances: 0, bytes: 0 };
        g.instances += r.instances;
        g.bytes += r.bytes;
        m.set(k, g);
      }
      return m;
    };
    const A = agg(a.rows);
    const B = agg(b.rows);
    const keys = new Set([...A.keys(), ...(compare ? B.keys() : [])]);
    const out = [...keys].map((k) => {
      const ra = A.get(k);
      const rb = B.get(k);
      const cur = compare ? rb : ra;
      return { cls: k, module: ra?.module ?? rb?.module, instances: cur?.instances ?? 0, bytes: cur?.bytes ?? 0, dBytes: compare ? (rb?.bytes ?? 0) - (ra?.bytes ?? 0) : 0, dInst: compare ? (rb?.instances ?? 0) - (ra?.instances ?? 0) : 0 };
    });
    const s = q.trim().toLowerCase();
    return out
      .filter((r) => (!s || r.cls.toLowerCase().includes(s)) && (jdk || !/^(?:java\.|javax\.|jdk\.|sun\.|com\.sun\.|byte\[\]|char\[\]|int\[\]|long\[\]|short\[\]|double\[\]|float\[\]|boolean\[\]|java\.lang\.Object\[\])/.test(r.cls)) && (jdk || r.cls !== t.primitives))
      .sort((x, y) => (compare && sort === "bytes" ? y.dBytes - x.dBytes : sort === "instances" ? (compare ? y.dInst - x.dInst : y.instances - x.instances) : sort === "avg" ? y.bytes / (y.instances || 1) - x.bytes / (x.instances || 1) : y.bytes - x.bytes));
  }, [a, b, compare, group, q, jdk, sort, t.primitives]);

  const tot = a.total ?? { instances: a.rows.reduce((s, r) => s + r.instances, 0), bytes: a.rows.reduce((s, r) => s + r.bytes, 0) };
  const tot2 = compare ? { instances: b.rows.reduce((s, r) => s + r.instances, 0), bytes: b.rows.reduce((s, r) => s + r.bytes, 0) } : null;
  const shown = rows.slice(0, Number(n));
  const maxV = Math.max(1, ...shown.map((r) => Math.abs(compare ? (sort === "instances" ? r.dInst : r.dBytes) : sort === "instances" ? r.instances : r.bytes)));
  const signed = (v: number, f: (x: number) => string) => `${v > 0 ? "+" : v < 0 ? "-" : ""}${f(Math.abs(v))}`;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={compare ? t.inputBefore : t.input} accept=".txt,.histo,.log,text/plain" placeholder={t.placeholder} sample={HEAP_HISTO} sampleLabel={t.sample} rows={8} />
      <Check label={t.compare} v={compare} set={setCompare} />
      {compare && <LogInput value={log2} onChange={setLog2} c={c} label={t.inputAfter} accept=".txt,.histo,.log,text/plain" placeholder={t.placeholder2} rows={8} />}
      {text.trim() && !a.rows.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {a.rows.length > 0 && (
        <>
          <Stats>
            <Stat label={t.totalBytes} value={formatBytes(tot.bytes)} hint={tot2 ? signed(tot2.bytes - tot.bytes, formatBytes) : undefined} />
            <Stat label={t.totalInstances} value={tot.instances.toLocaleString()} hint={tot2 ? signed(tot2.instances - tot.instances, (x) => x.toLocaleString()) : undefined} />
            <Stat label={t.classes} value={a.rows.length.toLocaleString()} />
            <Stat label={t.top1} value={a.rows[0] ? `${((a.rows[0].bytes / tot.bytes) * 100).toFixed(1)}%` : "-"} hint={a.rows[0]?.cls} />
          </Stats>
          <Controls>
            <Segmented label={t.sort} showLabel value={sort} onChange={setSort} options={[{ value: "bytes", label: compare ? t.growthBytes : t.byBytes }, { value: "instances", label: compare ? t.growthInst : t.byInstances }, { value: "avg", label: t.byAvg }]} />
            <Select label={t.group} value={group} onChange={setGroup} containerClassName="w-44" options={[{ value: "0", label: t.groupClass }, { value: "2", label: fmt(t.groupPkg, { n: 2 }) }, { value: "3", label: fmt(t.groupPkg, { n: 3 }) }, { value: "4", label: fmt(t.groupPkg, { n: 4 }) }]} />
            <Select label={t.show} value={n} onChange={setN} containerClassName="w-28" options={["10", "25", "50", "100", "500"].map((x) => ({ value: x, label: x }))} />
            <div className="w-56 max-w-full">
              <Input label={t.filter} value={q} onChange={(e) => setQ(e.target.value)} placeholder="com.acme" dir="ltr" />
            </div>
            <Check label={t.jdk} v={jdk} set={setJdk} />
          </Controls>
          <Panel className="overflow-x-auto p-0">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="bg-surface-section text-text-secondary">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t.cls}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.bytes}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.instances}</th>
                  <th className="px-3 py-2 text-end font-medium">{compare ? t.delta : t.avgSize}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.share}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.map((r) => {
                  const v = compare ? (sort === "instances" ? r.dInst : r.dBytes) : sort === "instances" ? r.instances : r.bytes;
                  return (
                    <tr key={r.cls}>
                      <td className="relative px-3 py-1.5">
                        <div className={cn("absolute inset-y-1 start-0 rounded-e", v < 0 ? "bg-semantic-success-muted" : "bg-brand-primary-light")} style={{ width: `${(Math.abs(v) / maxV) * 100}%` }} />
                        <span dir="ltr" className="relative font-mono text-[12px] text-text-primary" title={r.module}>
                          {r.cls}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{formatBytes(r.bytes)}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums">{r.instances.toLocaleString()}</td>
                      <td className={cn("px-3 py-1.5 text-end tabular-nums", compare && (r.dBytes > 0 ? "text-semantic-error" : r.dBytes < 0 ? "text-semantic-success" : ""))}>{compare ? signed(r.dBytes, formatBytes) : `${(r.bytes / (r.instances || 1)).toFixed(0)} B`}</td>
                      <td className="px-3 py-1.5 text-end tabular-nums text-text-secondary">{(((r.bytes || 0) / ((tot2 ?? tot).bytes || 1)) * 100).toFixed(1)}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Panel>
          <p className="text-xs text-text-tertiary">{t.hint}</p>
        </>
      )}
    </div>
  );
}
