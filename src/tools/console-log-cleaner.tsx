"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { Check, Controls, fmt, Output, Panel, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { stripAnsi } from "./_debug/ansi";
import { CONSOLE_LOG } from "./_debug/samples";

type Kind = "error" | "warn" | "network" | "info";
type Entry = { text: string; kind: Kind; count: number };

const TS = /^\s*(?:\[?\d{1,2}:\d{2}:\d{2}(?:[.,]\d{1,6})?\]?|\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)\s+/;
const SRC = /^(?:(?:VM\d+|[\w.@~/-]+\.(?:m?js|jsx|tsx?|vue|svelte|html)(?:\?[^\s:]*)?|<anonymous>|debugger eval code|chrome-extension:\/\/\S+|moz-extension:\/\/\S+):\d+(?::\d+)?)\s+/;
const NOISE: [string, RegExp][] = [
  ["hmr", /\[(?:HMR|WDS|vite|webpack-dev-server)\]|\bhot update\b|Fast Refresh|\[Fast Refresh\]/i],
  ["devtools", /Download the (?:React|Vue|Apollo|Redux) DevTools|DevTools failed to load source map|Source map error|Angular is running in development mode/i],
  ["violation", /^\[Violation\]/],
  ["extension", /chrome-extension:\/\/|moz-extension:\/\/|Unchecked runtime\.lastError|A listener indicated an asynchronous response/i],
  ["navigated", /^Navigated to |^Navigation to .* was (?:aborted|cancelled)/],
  ["deprecation", /\[Deprecation\]|is deprecated and will be removed/i],
];

function classify(s: string): Kind {
  if (/^(?:Uncaught|Unhandled)|\b(?:Error|Exception)\b[:\s]|^\s*✖|Failed to load resource|Refused to |CORS policy/i.test(s)) return "error";
  if (/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) https?:\/\/\S+ \d{3}/.test(s)) return /\s(?:[45]\d\d)\b/.test(s) ? "error" : "network";
  if (/^Warning\b|^\[?warn(?:ing)?\]?\b|^⚠/i.test(s)) return "warn";
  return "info";
}

export default function ConsoleLogCleaner({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [ts, setTs] = useState(true);
  const [src, setSrc] = useState(true);
  const [dedupe, setDedupe] = useState(true);
  const [noise, setNoise] = useState(true);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [counts, setCounts] = useState(true);
  const text = useDeferredValue(log.text);

  const res = useMemo(() => {
    const lines = stripAnsi(text).split(/\r?\n/);
    // group stack/continuation lines with their message
    const groups: string[] = [];
    for (const l of lines) {
      if (!l.trim()) continue;
      if (groups.length && (/^\s+(?:at |@|\S+@\S+:\d+)/.test(l) || /^\s{2,}\S/.test(l) || /^[}\]]/.test(l))) groups[groups.length - 1] += `\n${l}`;
      else groups.push(l);
    }
    let removed = 0;
    let dupes = 0;
    const out: Entry[] = [];
    for (let g of groups) {
      if (ts) g = g.replace(TS, "");
      if (src) g = g.replace(SRC, "").replace(/\s+(?:VM\d+|[\w.-]+\.m?js):\d+(?::\d+)?$/, "");
      const head = g.split("\n")[0];
      if (noise && NOISE.some(([, re]) => re.test(head))) {
        removed++;
        continue;
      }
      const kind = classify(head);
      if (onlyProblems && kind !== "error" && kind !== "warn") {
        removed++;
        continue;
      }
      const prev = out[out.length - 1];
      const key = g.replace(/\d+(?:\.\d+)?ms\b/g, "#ms");
      if (dedupe && prev && prev.text.replace(/\d+(?:\.\d+)?ms\b/g, "#ms") === key) {
        prev.count++;
        dupes++;
        continue;
      }
      out.push({ text: g, kind, count: 1 });
    }
    return { out, groups: groups.length, removed, dupes };
  }, [text, ts, src, dedupe, noise, onlyProblems]);

  const plain = res.out.map((e) => (counts && e.count > 1 ? `${e.text} (x${e.count})` : e.text)).join("\n");
  const errs = res.out.filter((e) => e.kind === "error").reduce((s, e) => s + e.count, 0);
  const warns = res.out.filter((e) => e.kind === "warn").reduce((s, e) => s + e.count, 0);

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,text/plain" placeholder={t.placeholder} sample={CONSOLE_LOG} sampleLabel={t.sample} hint={t.hint} />
      <Controls>
        <Check label={t.ts} v={ts} set={setTs} />
        <Check label={t.src} v={src} set={setSrc} />
        <Check label={t.dedupe} v={dedupe} set={setDedupe} />
        <Check label={t.noise} v={noise} set={setNoise} />
        <Check label={t.onlyProblems} v={onlyProblems} set={setOnlyProblems} />
        <Check label={t.counts} v={counts} set={setCounts} />
      </Controls>
      {text.trim() && (
        <>
          <Stats>
            <Stat label={t.before} value={res.groups} />
            <Stat label={t.after} value={res.out.length} />
            <Stat label={t.removed} value={res.removed} />
            <Stat label={t.dupes} value={res.dupes} />
            <Stat label={t.errors} value={errs} />
            <Stat label={t.warnings} value={warns} />
          </Stats>
          <Panel className="max-h-[28rem] space-y-1 overflow-auto">
            {res.out.map((e, i) => (
              <div key={i} className={cn("flex items-start gap-2 rounded-md px-2 py-1", e.kind === "error" ? "bg-semantic-error-muted" : e.kind === "warn" ? "bg-semantic-warning-muted" : "")}>
                <pre dir="ltr" className={cn("min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[12px]", e.kind === "error" ? "text-semantic-error" : e.kind === "warn" ? "text-semantic-warning" : e.kind === "network" ? "text-text-secondary" : "text-text-primary")}>
                  {e.text}
                </pre>
                {e.count > 1 && <Badge>{fmt(t.times, { n: e.count })}</Badge>}
              </div>
            ))}
          </Panel>
          <Output value={plain} c={c} label={t.cleaned} filename="console-clean.log" rows={10} />
        </>
      )}
    </div>
  );
}
