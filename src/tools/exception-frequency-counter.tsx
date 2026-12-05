"use client";
import { Fragment, useDeferredValue, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "@/components/icons";
import { Check, Controls, DownloadButton, fmt, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { fmtTs, parseLog } from "./_debug/logs";
import { APP_LOG } from "./_debug/samples";

type Group = { key: string; type: string; msg: string; count: number; first?: number; last?: number; firstLine: number; lastLine: number; example: string; at?: string; lines: number[] };

const EXC = /(?:^|\s|:\s)((?:[a-zA-Z_$][\w$]*\.)+[A-Z][\w$]*(?:Exception|Error|Throwable|Fault)|[A-Z][\w]*(?:Exception|Error|Warning|Exit|Interrupt)|panic|fatal error)(?::\s?(.*))?$/;
const FRAME = /^\s*(?:at\s+(\S+?)\s*\((?:[^)]*?([\w.-]+:\d+))?|File "([^"]+)", line (\d+), in (\S+))/;

/** Replace the variable parts of a message so similar errors group together. */
function normalize(m: string) {
  return m
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "<uuid>")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, "<ip>")
    .replace(/\b0x[0-9a-f]+\b/gi, "<hex>")
    .replace(/\b[0-9a-f]{12,}\b/gi, "<hex>")
    .replace(/"[^"]{1,200}"|'[^']{1,200}'/g, "<str>")
    .replace(/(?<![A-Za-z])\d+(?:\.\d+)?/g, "<n>")
    .replace(/\s+/g, " ")
    .trim();
}

export default function ExceptionFrequencyCounter({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [norm, setNorm] = useState(true);
  const [root, setRoot] = useState(false);
  const [by, setBy] = useState<"type" | "message">("message");
  const [open, setOpen] = useState<string | null>(null);
  const text = useDeferredValue(log.text);

  const { groups, total, entries } = useMemo(() => {
    const { entries } = parseLog(text, "auto");
    const map = new Map<string, Group>();
    let total = 0;
    for (const e of entries) {
      const lines = e.raw.split("\n");
      // the exceptions in this entry, in order (top first, then Caused by ...)
      const found: { type: string; msg: string; idx: number }[] = [];
      lines.forEach((l, idx) => {
        const s = l.replace(/^\s*(?:Caused by|Suppressed|\[cause\]|Uncaught|Unhandled exception\.)\s*:?\s*/, "");
        const m = EXC.exec(s.length < 2000 ? s : s.slice(0, 2000));
        if (m && !/^\s+at\s/.test(l) && !FRAME.test(l)) found.push({ type: m[1], msg: (m[2] ?? "").trim(), idx });
      });
      if (!found.length) continue;
      // Python prints the chain oldest first, so the raised exception is the last one
      if (/Traceback \(most recent call last\)/.test(e.raw)) found.reverse();
      const pick = root ? found[found.length - 1] : found[0];
      total++;
      const msgKey = norm ? normalize(pick.msg) : pick.msg;
      const key = by === "type" ? pick.type : `${pick.type}: ${msgKey}`;
      let at: string | undefined;
      for (const l of lines.slice(pick.idx + 1)) {
        const f = FRAME.exec(l);
        if (f) {
          at = f[1] ? `${f[1]}${f[2] ? ` (${f[2]})` : ""}` : `${f[5]} (${f[3].split(/[\\/]/).pop()}:${f[4]})`;
          if (!/^(?:java\.|javax\.|jdk\.|sun\.|org\.springframework|node:|internal\/)/.test(at)) break;
        }
      }
      const g = map.get(key);
      if (g) {
        g.count++;
        if (e.ts !== undefined) {
          g.first = g.first === undefined ? e.ts : Math.min(g.first, e.ts);
          g.last = g.last === undefined ? e.ts : Math.max(g.last, e.ts);
        }
        g.lastLine = e.n;
        if (g.lines.length < 200) g.lines.push(e.n);
      } else map.set(key, { key, type: pick.type, msg: by === "type" ? "" : msgKey, count: 1, first: e.ts, last: e.ts, firstLine: e.n, lastLine: e.n, example: e.raw.slice(0, 4000), at, lines: [e.n] });
    }
    return { groups: [...map.values()].sort((a, b) => b.count - a.count), total, entries: entries.length };
  }, [text, norm, root, by]);

  const csv = useMemo(() => ["count,type,message,first_seen,last_seen,first_line,last_line,origin", ...groups.map((g) => [g.count, g.type, g.msg, fmtTs(g.first), fmtTs(g.last), g.firstLine, g.lastLine, g.at ?? ""].map((x) => (/[",\n]/.test(String(x)) ? `"${String(x).replace(/"/g, '""')}"` : x)).join(","))].join("\n"), [groups]);
  const max = groups[0]?.count ?? 1;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,.json,.jsonl,.out,.gz,text/plain" placeholder={t.placeholder} sample={APP_LOG} sampleLabel={t.sample} />
      <Controls>
        <Segmented label={t.groupBy} showLabel value={by} onChange={setBy} options={[{ value: "message", label: t.byMessage }, { value: "type", label: t.byType }]} />
        <Check label={t.normalize} v={norm} set={setNorm} />
        <Check label={t.root} v={root} set={setRoot} />
      </Controls>
      {text.trim() && (
        <>
          <Stats>
            <Stat label={t.entries} value={entries.toLocaleString()} />
            <Stat label={t.exceptions} value={total.toLocaleString()} />
            <Stat label={t.distinct} value={groups.length} />
          </Stats>
          {!groups.length && <p className="text-sm text-text-secondary">{t.none}</p>}
          {groups.length > 0 && (
            <>
              <div className="flex justify-end">
                <DownloadButton data={csv} filename="exceptions.csv" c={c} label={t.csv} type="text/csv" />
              </div>
              <Panel className="overflow-x-auto p-0">
                <table className="w-full min-w-[40rem] text-sm">
                  <thead className="bg-surface-section text-text-secondary">
                    <tr>
                      <th className="w-8" />
                      <th className="px-3 py-2 text-end font-medium">{t.count}</th>
                      <th className="px-3 py-2 text-start font-medium">{t.exception}</th>
                      <th className="px-3 py-2 text-start font-medium">{t.firstSeen}</th>
                      <th className="px-3 py-2 text-start font-medium">{t.lastSeen}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {groups.map((g) => (
                      <Fragment key={g.key}>
                        <tr className="cursor-pointer hover:bg-surface-section" onClick={() => setOpen(open === g.key ? null : g.key)}>
                          <td className="ps-2 text-text-tertiary">{open === g.key ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</td>
                          <td className="px-3 py-1.5 text-end">
                            <div className="flex items-center justify-end gap-2">
                              <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-surface-section sm:block">
                                <div className="h-full rounded-full bg-semantic-error" style={{ width: `${(g.count / max) * 100}%` }} />
                              </div>
                              <span className="font-semibold tabular-nums">{g.count}</span>
                            </div>
                          </td>
                          <td className="px-3 py-1.5" dir="ltr">
                            <div className="font-mono text-[12px] font-semibold text-semantic-error">{g.type}</div>
                            {g.msg && <div className="break-words text-[12px] text-text-primary">{g.msg}</div>}
                            {g.at && <div className="font-mono text-[11px] text-text-tertiary">at {g.at}</div>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[12px] text-text-secondary" dir="ltr">
                            {fmtTs(g.first) || fmt(t.lineN, { n: g.firstLine })}
                          </td>
                          <td className="whitespace-nowrap px-3 py-1.5 font-mono text-[12px] text-text-secondary" dir="ltr">
                            {fmtTs(g.last) || fmt(t.lineN, { n: g.lastLine })}
                          </td>
                        </tr>
                        {open === g.key && (
                          <tr>
                            <td colSpan={5} className="bg-surface-section px-3 py-2">
                              <p className="mb-1 text-xs text-text-tertiary">{fmt(t.onLines, { lines: g.lines.slice(0, 30).join(", ") + (g.lines.length > 30 ? ", ..." : "") })}</p>
                              <pre dir="ltr" className="max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px] text-text-primary">
                                {g.example}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
}
