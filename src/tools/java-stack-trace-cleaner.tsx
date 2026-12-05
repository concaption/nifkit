"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Check, Controls, fmt, Output, Panel, Segmented, type ToolProps } from "./kit";
import { LogInput, useLog } from "./_debug/LogInput";
import { likelyCause, parseJava } from "./_debug/stack";
import { TraceCards, traceText } from "./_debug/TraceView";
import { JAVA_TRACE } from "./_debug/samples";

/** Guess the user's base package: the most common 2-3 segment prefix among non-library frames. */
function guessPackages(text: string): string {
  const counts = new Map<string, number>();
  for (const b of parseJava(text).blocks)
    for (const f of b.frames)
      if (!f.lib) {
        const p = f.func.split(".").slice(0, 2).join(".");
        counts.set(p, (counts.get(p) ?? 0) + 1);
      }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

export default function JavaStackTraceCleaner({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [pkgs, setPkgs] = useState("");
  const [collapse, setCollapse] = useState(true);
  const [order, setOrder] = useState<"asis" | "root">("asis");
  const text = useDeferredValue(log.text);
  const own = useMemo(() => pkgs.split(/[\s,]+/).filter(Boolean), [pkgs]);
  const tr = useMemo(() => {
    if (!text.trim()) return null;
    const parsed = parseJava(text, own);
    if (own.length) for (const b of parsed.blocks) for (const f of b.frames) f.lib = !own.some((p) => f.func.startsWith(p));
    return parsed;
  }, [text, own]);
  const guess = useMemo(() => (text.trim() && !pkgs ? guessPackages(text) : ""), [text, pkgs]);
  const cause = tr ? likelyCause(tr) : {};
  const labelOf = (b: { label: string }) => b.label;
  const cleaned = tr ? traceText(tr, { collapse, order, hiddenLabel: (n) => fmt(t.hiddenFrames, { n }), labelOf }) : "";
  const total = tr?.blocks.reduce((s, b) => s + b.frames.length, 0) ?? 0;
  const kept = tr?.blocks.reduce((s, b) => s + b.frames.filter((f) => !f.lib).length, 0) ?? 0;

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".txt,.log,.trace,.out,text/plain" placeholder={t.placeholder} sample={JAVA_TRACE} sampleLabel={t.sample} />
      <Controls>
        <div className="w-80 max-w-full">
          <Input label={t.packages} value={pkgs} onChange={(e) => setPkgs(e.target.value)} placeholder={guess ? fmt(t.packagesGuess, { p: guess }) : "com.mycompany"} dir="ltr" />
        </div>
        <Check label={t.collapse} v={collapse} set={setCollapse} />
        <Segmented label={t.order} showLabel value={order} onChange={setOrder} options={[{ value: "asis", label: t.orderAsIs }, { value: "root", label: t.orderRoot }]} />
      </Controls>
      {tr && tr.blocks.length > 0 && (
        <>
          <Panel className="space-y-2">
            <h2 className="text-base font-semibold text-text-primary">{t.chain}</h2>
            <ol className="space-y-1 text-sm">
              {tr.blocks.map((b, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-2" dir="ltr">
                  <span className="text-text-tertiary">{i === 0 ? t.thrown : "↳"}</span>
                  <span className="font-mono font-semibold text-text-primary">{b.type.split(".").pop()}</span>
                  <span className="min-w-0 truncate text-text-secondary">{b.message.split("\n")[0]}</span>
                  {i === tr.blocks.length - 1 && tr.blocks.length > 1 && <span className="text-xs font-medium text-semantic-error">{t.root}</span>}
                </li>
              ))}
            </ol>
            <p className="text-xs text-text-tertiary">{fmt(t.summary, { kept, total })}</p>
          </Panel>
          <TraceCards tr={tr} causeFrame={cause.frame} opts={{ collapse }} t={t} order={order} />
          <Output value={cleaned} c={c} label={t.cleaned} filename="stacktrace-clean.txt" rows={12} />
        </>
      )}
    </div>
  );
}
