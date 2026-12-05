"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, fmt, Output, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { likelyCause, parsePython, type Trace } from "./_debug/stack";
import { commonRoot, TraceCards, traceText } from "./_debug/TraceView";
import { PY_TRACE } from "./_debug/samples";

export default function PythonTracebackFormatter({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [collapse, setCollapse] = useState(true);
  const [showCode, setShowCode] = useState(true);
  const [shorten, setShorten] = useState(true);
  const [frameOrder, setFrameOrder] = useState<"recent-last" | "recent-first">("recent-last");
  const [order, setOrder] = useState<"asis" | "root">("asis");
  const text = useDeferredValue(log.text);
  const { tr, cause } = useMemo<{ tr: Trace | null; cause: ReturnType<typeof likelyCause> }>(() => {
    if (!text.trim()) return { tr: null, cause: {} };
    const p = parsePython(text);
    const lc = likelyCause(p);
    if (frameOrder === "recent-first") for (const b of p.blocks) b.frames.reverse();
    return { tr: p, cause: lc };
  }, [text, frameOrder]);
  const root = useMemo(() => (tr && shorten ? commonRoot(tr.blocks.flatMap((b) => b.frames.map((f) => f.file ?? ""))) : ""), [tr, shorten]);
  const shortenPath = (p: string) => {
    if (root && p.startsWith(root)) return p.slice(root.length);
    const sp = /(?:site|dist)-packages[\\/](.*)$/.exec(p);
    if (sp) return sp[1];
    const lib = /[\\/]lib[\\/]python[\d.]+[\\/](.*)$/i.exec(p);
    return lib ? `<stdlib>/${lib[1]}` : p;
  };
  const labelOf = (b: { label: string }) => (b.label === "cause" ? t.label_cause : b.label === "context" ? t.label_context : "");
  const out = tr
    ? traceText(tr, { collapse, order, code: showCode, shortenPath: shorten ? shortenPath : undefined, funcFmt: (f) => f.func, hiddenLabel: (n) => fmt(t.hiddenFrames, { n }), labelOf })
    : "";
  const frames = tr?.blocks.reduce((s, b) => s + b.frames.length, 0) ?? 0;
  const own = tr?.blocks.reduce((s, b) => s + b.frames.filter((f) => !f.lib).length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.log,.err,.out,text/plain" placeholder={t.placeholder} sample={PY_TRACE} sampleLabel={t.sample} />
      <Controls>
        <Check label={t.collapse} v={collapse} set={setCollapse} />
        <Check label={t.showCode} v={showCode} set={setShowCode} />
        <Check label={t.shorten} v={shorten} set={setShorten} />
        <Segmented label={t.frameOrder} showLabel value={frameOrder} onChange={setFrameOrder} options={[{ value: "recent-last", label: t.recentLast }, { value: "recent-first", label: t.recentFirst }]} />
        <Segmented label={t.order} showLabel value={order} onChange={setOrder} options={[{ value: "asis", label: t.orderAsIs }, { value: "root", label: t.orderRoot }]} />
      </Controls>
      {tr && !tr.blocks.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {tr && tr.blocks.length > 0 && (
        <>
          <Stats>
            <Stat label={t.exceptions} value={tr.blocks.length} />
            <Stat label={t.frames} value={frames} />
            <Stat label={t.ownFrames} value={own} />
          </Stats>
          <TraceCards tr={tr} causeFrame={cause.frame} opts={{ collapse, showCode, shortenPath: shorten ? shortenPath : undefined }} t={t} order={order} />
          <Output value={out} c={c} label={t.cleaned} filename="traceback-clean.txt" rows={12} />
        </>
      )}
    </div>
  );
}
