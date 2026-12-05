"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Check, Controls, fmt, Output, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { likelyCause, parseDotnet, type Frame, type Trace } from "./_debug/stack";
import { commonRoot, TraceCards, traceText } from "./_debug/TraceView";
import { DOTNET_TRACE } from "./_debug/samples";

const ASYNC_NOISE = /^System\.Runtime\.(?:CompilerServices\.(?:TaskAwaiter|ConfiguredTaskAwaitable|AsyncTaskMethodBuilder|AsyncMethodBuilderCore|ValueTaskAwaiter)|ExceptionServices\.ExceptionDispatchInfo)|^System\.Threading\.(?:ExecutionContext|Tasks\.(?:Task\.|AwaitTaskContinuation|ValueTask))/;

/** Turn compiler-generated async/lambda names into what the developer wrote. */
export function readableName(func: string, keepParams: boolean): string {
  let s = func;
  const params = /\((.*)\)$/.exec(s)?.[1] ?? "";
  s = s.replace(/\(.*\)$/, "");
  let isAsync = false;
  // Namespace.Class.<Method>d__12.MoveNext -> async Namespace.Class.Method
  s = s.replace(/\.<([^>]+)>d__\d+\.MoveNext$/, (_, m) => {
    isAsync = true;
    return `.${m}`;
  });
  // <>c__DisplayClass5_0.<Method>b__0 -> Method (lambda)
  let lambda = false;
  s = s.replace(/\.<>c(?:__DisplayClass[\d_]+)?\.<([^>]+)>b__[\d_]+$/, (_, m) => {
    lambda = true;
    return `.${m}`;
  });
  // <Outer>g__Local|7_0 -> Outer.Local (local function)
  s = s.replace(/\.<([^>]+)>g__([^|]+)\|[\d_]+$/, ".$1.$2");
  s = s.replace(/`\d+/g, "");
  return `${isAsync ? "async " : ""}${s}${keepParams ? `(${params})` : "()"}${lambda ? " [lambda]" : ""}`;
}

export default function DotnetStackTraceFormatter({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [collapse, setCollapse] = useState(true);
  const [noAsync, setNoAsync] = useState(true);
  const [params, setParams] = useState(false);
  const [shorten, setShorten] = useState(true);
  const [order, setOrder] = useState<"asis" | "root">("root");
  const text = useDeferredValue(log.text);
  const tr = useMemo<Trace | null>(() => {
    if (!text.trim()) return null;
    const p = parseDotnet(text);
    if (noAsync) for (const b of p.blocks) b.frames = b.frames.filter((f) => !ASYNC_NOISE.test(f.func));
    return p;
  }, [text, noAsync]);
  const funcFmt = (f: Frame) => readableName(f.func, params);
  const root = useMemo(() => (tr && shorten ? commonRoot(tr.blocks.flatMap((b) => b.frames.map((f) => f.file ?? ""))) : ""), [tr, shorten]);
  const shortenPath = (p: string) => (root && p.startsWith(root) ? p.slice(root.length) : p);
  const cause = tr ? likelyCause(tr) : {};
  const labelOf = (b: { label: string }, i: number) => (b.label === "inner" ? fmt(t.innerN, { n: i }) : t.label_top);
  const out = tr ? traceText(tr, { collapse, order, funcFmt, shortenPath: shorten ? shortenPath : undefined, hiddenLabel: (n) => fmt(t.hiddenFrames, { n }), labelOf }) : "";
  const frames = tr?.blocks.reduce((s, b) => s + b.frames.length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.log,.err,.out,text/plain" placeholder={t.placeholder} sample={DOTNET_TRACE} sampleLabel={t.sample} />
      <Controls>
        <Check label={t.collapse} v={collapse} set={setCollapse} />
        <Check label={t.noAsync} v={noAsync} set={setNoAsync} />
        <Check label={t.params} v={params} set={setParams} />
        <Check label={t.shorten} v={shorten} set={setShorten} />
        <Segmented label={t.order} showLabel value={order} onChange={setOrder} options={[{ value: "root", label: t.orderRoot }, { value: "asis", label: t.orderAsIs }]} />
      </Controls>
      {tr && !tr.blocks.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {tr && tr.blocks.length > 0 && (
        <>
          <Stats>
            <Stat label={t.exceptions} value={tr.blocks.length} />
            <Stat label={t.frames} value={frames} />
            <Stat label={t.innerCount} value={tr.blocks.length - 1} />
          </Stats>
          <TraceCards tr={tr} causeFrame={cause.frame} opts={{ collapse, funcFmt, shortenPath: shorten ? shortenPath : undefined }} t={t} order={order} />
          <Output value={out} c={c} label={t.cleaned} filename="exception-clean.txt" rows={12} />
        </>
      )}
    </div>
  );
}
