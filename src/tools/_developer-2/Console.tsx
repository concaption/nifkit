"use client";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { LogLine } from "./sandbox";

/** Console output pane shared by the playgrounds. */
export function ConsolePane({ lines, onClear, t, className }: { lines: LogLine[]; onClear: () => void; t: Record<string, string>; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);
  return (
    <div className={cn("flex min-w-0 flex-col rounded-xl border border-border bg-surface-card", className)}>
      <div className="flex items-center justify-between border-b border-border px-3 py-1.5">
        <span className="text-sm font-medium text-text-primary">
          {t.console} <span className="text-text-tertiary">({lines.length})</span>
        </span>
        <Button type="button" size="sm" variant="ghost" onClick={onClear} disabled={!lines.length}>
          {t.clearConsole}
        </Button>
      </div>
      <div ref={box} dir="ltr" role="log" aria-live="polite" className="min-h-32 flex-1 overflow-auto font-mono text-[12.5px] leading-5">
        {lines.length === 0 && <p className="px-3 py-2 text-text-muted">{t.consoleEmpty}</p>}
        {lines.map((l, i) => (
          <pre
            key={i}
            className={cn(
              "whitespace-pre-wrap break-words border-b border-border/60 px-3 py-1",
              l.level === "error" && "bg-semantic-error/10 text-semantic-error",
              l.level === "warn" && "bg-semantic-warning/10 text-semantic-warning",
              l.level === "info" && "text-text-primary",
              l.level === "debug" && "text-text-tertiary",
              l.level === "result" && "text-brand-primary",
              l.level === "system" && "text-text-tertiary italic",
              l.level === "log" && "text-text-primary",
            )}
          >
            {l.level === "result" ? "< " : ""}
            {l.text}
          </pre>
        ))}
      </div>
    </div>
  );
}
