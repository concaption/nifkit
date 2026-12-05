"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, fmt, Output, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { likelyCause, parseNode, type Trace } from "./_debug/stack";
import { commonRoot, TraceCards, traceText } from "./_debug/TraceView";
import { NODE_TRACE } from "./_debug/samples";

/** Strip URL schemes, query strings and webpack prefixes so paths read like files. */
function tidyPath(p: string) {
  return p
    .replace(/^file:\/\//, "")
    .replace(/^webpack(?:-internal)?:\/\/\/?(?:\.\/)?/, "")
    .replace(/\?[^:]*$/, "");
}

export default function NodeStackTraceFormatter({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [collapse, setCollapse] = useState(true);
  const [shorten, setShorten] = useState(true);
  const [hideInternal, setHideInternal] = useState(false);
  const [cols, setCols] = useState(true);
  const text = useDeferredValue(log.text);
  const tr = useMemo<Trace | null>(() => {
    if (!text.trim()) return null;
    const p = parseNode(text);
    for (const b of p.blocks) {
      for (const f of b.frames) {
        if (f.file) f.file = tidyPath(f.file);
        if (!cols) f.col = undefined;
      }
      if (hideInternal) b.frames = b.frames.filter((f) => !/^node:|^internal\/|node:internal/.test(f.file ?? ""));
    }
    return p;
  }, [text, hideInternal, cols]);
  const root = useMemo(() => (tr && shorten ? commonRoot(tr.blocks.flatMap((b) => b.frames.map((f) => f.file ?? ""))) : ""), [tr, shorten]);
  const shortenPath = (p: string) => {
    const nm = /node_modules[\\/](@[^\\/]+[\\/][^\\/]+|[^\\/]+)[\\/](.*)$/.exec(p);
    if (nm) return `${nm[1]}/${nm[2]}`;
    return root && p.startsWith(root) ? p.slice(root.length) : p;
  };
  const cause = tr ? likelyCause(tr) : {};
  const labelOf = (b: { label: string }) => (b.label ? t.label_cause : "");
  const out = tr ? traceText(tr, { collapse, shortenPath: shorten ? shortenPath : undefined, hiddenLabel: (n) => fmt(t.hiddenFrames, { n }), labelOf }) : "";
  const frames = tr?.blocks.reduce((s, b) => s + b.frames.length, 0) ?? 0;
  const own = tr?.blocks.reduce((s, b) => s + b.frames.filter((f) => !f.lib).length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.log,.err,.out,text/plain" placeholder={t.placeholder} sample={NODE_TRACE} sampleLabel={t.sample} />
      <Controls>
        <Check label={t.collapse} v={collapse} set={setCollapse} />
        <Check label={t.shorten} v={shorten} set={setShorten} />
        <Check label={t.hideInternal} v={hideInternal} set={setHideInternal} />
        <Check label={t.cols} v={cols} set={setCols} />
      </Controls>
      {root && <p className="text-xs text-text-tertiary">{t.rootLabel} <span dir="ltr" className="font-mono">{root}</span></p>}
      {tr && !tr.blocks.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {tr && tr.blocks.length > 0 && (
        <>
          <Stats>
            <Stat label={t.errors} value={tr.blocks.length} />
            <Stat label={t.frames} value={frames} />
            <Stat label={t.ownFrames} value={own} />
          </Stats>
          <TraceCards tr={tr} causeFrame={cause.frame} opts={{ collapse, shortenPath: shorten ? shortenPath : undefined }} t={t} />
          <Output value={out} c={c} label={t.cleaned} filename="stack-clean.txt" rows={12} />
        </>
      )}
    </div>
  );
}
