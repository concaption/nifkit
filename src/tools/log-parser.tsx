"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, fmt, Output, Panel, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { compilePattern, fmtTs, GROK_TYPES, parseLog, type Entry, type Format } from "./_debug/logs";
import { APP_LOG } from "./_debug/samples";

const PRESETS: { id: string; p: string }[] = [
  { id: "logback", p: "%{TIMESTAMP:timestamp} %{LEVEL:level} [%{DATA:thread}] %{NOTSPACE:logger} - %{GREEDYDATA:message}" },
  { id: "python", p: "%{TIMESTAMP:timestamp} - %{NOTSPACE:logger} - %{LEVEL:level} - %{GREEDYDATA:message}" },
  { id: "nginxerr", p: "%{DATA:date} %{TIME:time} [%{LEVEL:level}] %{INT:pid}#%{INT:tid}: %{GREEDYDATA:message}" },
  { id: "apacheerr", p: "[%{DATA:timestamp}] [%{DATA:module}:%{LEVEL:level}] [pid %{INT:pid}] %{GREEDYDATA:message}" },
  { id: "k8s", p: "%{TIMESTAMP:timestamp} %{WORD:stream} %{WORD:tag} %{GREEDYDATA:message}" },
];

function row(e: Entry, extra: boolean): Record<string, string> {
  const base: Record<string, string> = {};
  base.line = String(e.n);
  if (e.format === "json" || e.format === "logfmt" || e.format === "access" || e.format === "custom" || e.format === "syslog") Object.assign(base, e.fields);
  if (e.ts !== undefined) base.time_iso = new Date(e.ts).toISOString();
  if (e.level) base.level_norm = e.level;
  if (e.format === "app" || e.format === "plain") {
    if (e.tsRaw) base.timestamp = e.tsRaw;
    if (e.level) base.level = e.level;
    if (e.thread) base.thread = e.thread;
    if (e.logger) base.logger = e.logger;
    base.message = e.msg;
  }
  if (extra && e.extra.length) base.stack = e.extra.join("\n");
  return base;
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export default function LogParser({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [format, setFormat] = useState<Format>("auto");
  const [pattern, setPattern] = useState(PRESETS[0].p);
  const [extra, setExtra] = useState(true);
  const [out, setOut] = useState<"json" | "ndjson" | "csv">("json");
  const text = useDeferredValue(log.text);
  const dp = useDeferredValue(pattern);

  const compiled = useMemo(() => {
    if (format !== "custom") return { re: undefined, err: "" };
    try {
      return { re: compilePattern(dp).re, err: "" };
    } catch (e) {
      return { re: undefined, err: (e as Error).message };
    }
  }, [format, dp]);

  const parsed = useMemo(() => (text.trim() ? parseLog(text, format, compiled.re) : null), [text, format, compiled.re]);
  const rows = useMemo(() => parsed?.entries.map((e) => row(e, extra)) ?? [], [parsed, extra]);
  const cols = useMemo(() => {
    const s: string[] = [];
    for (const r of rows.slice(0, 2000)) for (const k of Object.keys(r)) if (!s.includes(k)) s.push(k);
    return s;
  }, [rows]);
  const unmatched = parsed?.entries.filter((e) => e.format === "plain").length ?? 0;
  const output = useMemo(() => {
    if (!rows.length) return "";
    if (out === "json") return JSON.stringify(rows, null, 2);
    if (out === "ndjson") return rows.map((r) => JSON.stringify(r)).join("\n");
    return [cols.join(","), ...rows.map((r) => cols.map((k) => csvCell(r[k] ?? "")).join(","))].join("\n");
  }, [rows, cols, out]);

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,.json,.jsonl,.ndjson,.out,.gz,text/plain" placeholder={t.placeholder} sample={APP_LOG} sampleLabel={t.sample} />
      <Controls>
        <Select
          label={t.format}
          value={format}
          onChange={(v) => setFormat(v as Format)}
          containerClassName="w-56"
          options={[{ value: "auto", label: parsed && format === "auto" ? fmt(t.formatAuto, { f: t[`fmt_${parsed.format}`] ?? parsed.format }) : t.fmt_auto }, ...(["app", "json", "logfmt", "access", "syslog", "custom"] as const).map((f) => ({ value: f, label: t[`fmt_${f}`] }))]}
        />
        <Check label={t.extra} v={extra} set={setExtra} />
      </Controls>
      {format === "custom" && (
        <Panel className="space-y-3">
          <Select label={t.preset} value={PRESETS.find((p) => p.p === pattern)?.id ?? ""} onChange={(v) => setPattern(PRESETS.find((p) => p.id === v)?.p ?? pattern)} containerClassName="w-64" options={[{ value: "", label: t.presetCustom }, ...PRESETS.map((p) => ({ value: p.id, label: t[`preset_${p.id}`] }))]} />
          <Input label={t.pattern} value={pattern} onChange={(e) => setPattern(e.target.value)} dir="ltr" className="font-mono text-[13px]" />
          <ErrorText msg={compiled.err ? fmt(t.badPattern, { e: compiled.err }) : null} />
          <p className="text-xs text-text-tertiary">{t.patternHelp}</p>
          <p dir="ltr" className="font-mono text-[11px] text-text-tertiary">
            {GROK_TYPES.map((g) => `%{${g}}`).join("  ")}
          </p>
        </Panel>
      )}
      {parsed && (
        <>
          <Stats>
            <Stat label={t.entries} value={rows.length.toLocaleString()} />
            <Stat label={t.columns} value={cols.length} />
            <Stat label={t.unmatched} value={unmatched.toLocaleString()} />
            <Stat label={t.first} value={fmtTs(parsed.entries.find((e) => e.ts !== undefined)?.ts) || "-"} />
          </Stats>
          {rows.length > 0 && (
            <Panel className="max-h-[26rem] overflow-auto p-0">
              <table className="w-full text-[12px]" dir="ltr">
                <thead className="sticky top-0 bg-surface-section text-text-secondary">
                  <tr>
                    {cols.map((k) => (
                      <th key={k} className="whitespace-nowrap px-2 py-1.5 text-start font-medium">
                        {k}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono">
                  {rows.slice(0, 300).map((r, i) => (
                    <tr key={i}>
                      {cols.map((k) => (
                        <td key={k} className="max-w-[28rem] truncate px-2 py-1 text-text-primary" title={r[k]}>
                          {r[k] ?? ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 300 && <p className="p-2 text-xs text-text-tertiary">{fmt(t.previewLimit, { n: rows.length.toLocaleString() })}</p>}
            </Panel>
          )}
          <Segmented label={t.output} showLabel value={out} onChange={setOut} options={[{ value: "json", label: "JSON" }, { value: "ndjson", label: "NDJSON" }, { value: "csv", label: "CSV" }]} />
          <Output value={output} c={c} label={t.result} filename={out === "csv" ? "log.csv" : out === "ndjson" ? "log.ndjson" : "log.json"} rows={12} />
        </>
      )}
    </div>
  );
}
