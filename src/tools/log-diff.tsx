"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, ErrorText, Field, type ToolProps } from "./kit";
import { DiffView } from "./_text-2/DiffView";
import { TwoPanes } from "./_text-2/TwoPanes";

const MASKS: { id: string; re: RegExp; to: string }[] = [
  // ISO 8601 / RFC 3339 and common "2026-12-05 10:01:22,123" forms
  { id: "ts", re: /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?\b/g, to: "<TS>" },
  // syslog "Dec  5 10:01:22", Apache "[05/Dec/2026:10:01:22 +0000]"
  { id: "ts", re: /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\b/g, to: "<TS>" },
  { id: "ts", re: /\b\d{2}\/(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\/\d{4}:\d{2}:\d{2}:\d{2}(?:\s[+-]\d{4})?/g, to: "<TS>" },
  { id: "ts", re: /\b\d{2}:\d{2}:\d{2}(?:[.,]\d+)?\b/g, to: "<TIME>" },
  { id: "epoch", re: /\b1[5-9]\d{8}(?:\d{3})?\b/g, to: "<EPOCH>" },
  { id: "uuid", re: /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, to: "<UUID>" },
  { id: "hex", re: /\b0x[0-9a-f]+\b|\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{8,}\b/gi, to: "<HEX>" },
  { id: "thread", re: /\[(?:thread|pool|worker|t|tid)[-\w]*?[-:# ]?\d+\]|\b(?:tid|pid|thread|thread_id|threadId)[=:# ]\s*\d+\b|\[[\w.-]*-\d+\]/gi, to: "<THREAD>" },
  { id: "ip", re: /\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, to: "<IP>" },
  { id: "dur", re: /\b\d+(?:\.\d+)?\s?(?:ns|µs|us|ms|s|sec|secs|seconds|m|min)\b/g, to: "<DUR>" },
  { id: "num", re: /\b\d+(?:\.\d+)?\b/g, to: "<N>" },
];

const A = `2026-12-05T10:01:22.104Z INFO  [worker-3] Starting job 8f14e45f-ceea-467a-9575-6a1b2c3d4e5f
2026-12-05T10:01:22.381Z INFO  [worker-3] Connected to 10.0.0.12:5432 in 41ms
2026-12-05T10:01:23.002Z DEBUG [worker-1] Cache warm, 1200 keys
2026-12-05T10:01:24.517Z INFO  [worker-3] Processed 500 rows
2026-12-05T10:01:25.990Z INFO  [worker-3] Job finished`;
const B = `2026-12-06T08:44:01.551Z INFO  [worker-7] Starting job 45c48cce-2e2d-4fbd-8f3a-7b8c9d0e1f2a
2026-12-06T08:44:01.903Z INFO  [worker-7] Connected to 10.0.0.14:5432 in 63ms
2026-12-06T08:44:02.410Z DEBUG [worker-2] Cache warm, 1200 keys
2026-12-06T08:44:03.776Z WARN  [worker-7] Retrying batch 2 after timeout
2026-12-06T08:44:05.120Z INFO  [worker-7] Processed 500 rows
2026-12-06T08:44:06.004Z INFO  [worker-7] Job finished`;

export default function LogDiff({ t, c }: ToolProps) {
  const [a, setA] = useState(A);
  const [b, setB] = useState(B);
  const [on, setOn] = useState<Record<string, boolean>>({ ts: true, epoch: true, uuid: true, hex: true, thread: true, ip: false, dur: true, num: false });
  const [custom, setCustom] = useState("");
  const [sortLines, setSortLines] = useState(false);
  const [ws, setWs] = useState(true);
  const da = useDeferredValue(a),
    db = useDeferredValue(b);
  const { norm, err } = useMemo(() => {
    let extra: RegExp | null = null;
    let err: string | null = null;
    if (custom.trim()) {
      try {
        extra = new RegExp(custom, "g");
      } catch (e) {
        err = e instanceof Error ? e.message : String(e);
      }
    }
    const active = MASKS.filter((m) => on[m.id]);
    const norm = (s: string) => {
      let x = s;
      if (extra) x = x.replace(extra, "<X>");
      for (const m of active) x = x.replace(m.re, m.to);
      if (ws) x = x.replace(/\s+/g, " ").trim();
      return x;
    };
    return { norm, err };
  }, [on, custom, ws]);
  const [sa, sb] = useMemo(() => {
    if (!sortLines) return [da, db];
    const s = (x: string) => x.split(/\r\n|\r|\n/).sort((p, q) => norm(p).localeCompare(norm(q))).join("\n");
    return [s(da), s(db)];
  }, [da, db, sortLines, norm]);
  const preview = useMemo(() => norm(da.split(/\r\n|\r|\n/).find((l) => l.trim()) ?? ""), [da, norm]);
  const toggle = (id: string) => (v: boolean) => setOn((o) => ({ ...o, [id]: v }));
  return (
    <div className="space-y-4">
      <TwoPanes a={a} setA={setA} b={b} setB={setB} labelA={t.original} labelB={t.changed} c={c} openLabel={t.open} swapLabel={t.swap} accept=".log,.txt,.out,.err,.json,.jsonl,text/*" idPrefix="ld" />
      <Controls>
        <span className="w-full text-sm font-medium text-text-primary">{t.ignore}</span>
        <Check label={t.m_ts} v={on.ts} set={toggle("ts")} />
        <Check label={t.m_epoch} v={on.epoch} set={toggle("epoch")} />
        <Check label={t.m_uuid} v={on.uuid} set={toggle("uuid")} />
        <Check label={t.m_hex} v={on.hex} set={toggle("hex")} />
        <Check label={t.m_thread} v={on.thread} set={toggle("thread")} />
        <Check label={t.m_ip} v={on.ip} set={toggle("ip")} />
        <Check label={t.m_dur} v={on.dur} set={toggle("dur")} />
        <Check label={t.m_num} v={on.num} set={toggle("num")} />
        <Check label={t.m_ws} v={ws} set={setWs} />
        <Check label={t.sortLines} v={sortLines} set={setSortLines} />
        <Field label={t.custom} htmlFor="ld-re" hint={t.customHint}>
          <input id="ld-re" className="field w-64 font-mono" dir="ltr" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="req=\w+" />
        </Field>
      </Controls>
      <ErrorText msg={err} />
      {preview && (
        <p className="break-all text-xs text-text-tertiary" dir="ltr">
          <span dir="auto">{t.preview}</span> <code className="font-mono text-text-secondary">{preview}</code>
        </p>
      )}
      <DiffView a={sa} b={sb} t={t} c={c} norm={norm} aName="a.log" bName="b.log" />
    </div>
  );
}
