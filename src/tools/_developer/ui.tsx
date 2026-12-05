"use client";
// Layout pieces shared by the developer pack (on top of ../kit).
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Check as CheckIcon, Copy } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, copyText, type Common } from "../kit";

/** Debounce big inputs so typing stays smooth. */
export function useDeferredText(input: string, limit = 200_000) {
  const [v, setV] = useState(input);
  useEffect(() => {
    if (input.length < limit) return setV(input);
    const id = setTimeout(() => setV(input), 250);
    return () => clearTimeout(id);
  }, [input, limit]);
  return v;
}

/** Input pane + output pane, controlled from outside. */
export function TwoPane({
  c,
  input,
  setInput,
  output,
  inputLabel,
  outputLabel,
  placeholder,
  outName = "output.txt",
  error,
  note,
  warn,
  outputExtra,
  inputExtra,
  controls,
  ltr,
  minH = "min-h-72",
}: {
  c: Common;
  input: string;
  setInput: (s: string) => void;
  output: string;
  inputLabel?: string;
  outputLabel?: string;
  placeholder?: string;
  outName?: string;
  error?: string | null;
  note?: ReactNode;
  warn?: ReactNode;
  outputExtra?: ReactNode;
  inputExtra?: ReactNode;
  controls?: ReactNode;
  /** "in", "out" or "both": which panes hold code that must stay left-to-right. */
  ltr?: "in" | "out" | "both";
  minH?: string;
}) {
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inputLabel ?? c.input}>
            {inputExtra}
            <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea
            className={cn("code-field", minH, "max-lg:min-h-44")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            dir={ltr === "in" || ltr === "both" ? "ltr" : "auto"}
            placeholder={placeholder}
            aria-label={inputLabel ?? c.input}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output}>
            {outputExtra}
            <DownloadButton data={output} filename={outName} c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <textarea
            className={cn("code-field bg-surface-section", minH, "max-lg:min-h-44")}
            value={output}
            readOnly
            spellCheck={false}
            dir={ltr === "out" || ltr === "both" ? "ltr" : "auto"}
            aria-label={outputLabel ?? c.output}
          />
          <ErrorText msg={error} />
          {warn && !error && <p className="mt-2 text-sm text-semantic-warning">{warn}</p>}
          {note && !error && <p className="mt-2 text-sm text-text-tertiary">{note}</p>}
        </div>
      </div>
    </div>
  );
}

/** Small key/value list. */
export function KV({ rows, mono = true }: { rows: [ReactNode, ReactNode][]; mono?: boolean }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
          <dt className="text-text-secondary">{k}</dt>
          <dd className={cn("min-w-0 break-all text-end text-text-primary", mono && "font-mono text-[13px]")} dir={mono ? "ltr" : undefined}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Simple table wrapper with tokens. */
export function Table({ head, children, className }: { head: ReactNode[]; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-auto rounded-2xl border border-border bg-surface-card shadow-card", className)}>
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-surface-section text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 text-start font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

export const td = "px-3 py-2 align-top";

/** Icon-only copy button for dense rows. */
export function CopyIcon({ text, c, className }: { text: string; c: Common; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? c.copied : c.copy}
      size="sm"
      className={className}
      disabled={!text}
      onClick={async () => {
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <CheckIcon aria-hidden="true" /> : <Copy aria-hidden="true" />}
    </IconButton>
  );
}
