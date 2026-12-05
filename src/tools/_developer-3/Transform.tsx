"use client";
// Copied from src/tools/_text/Transform.tsx (packs do not import each other). Pack version of kit's TextTransform: same two panes, plus Open file / drop on the input,
// a "Try an example" button while empty, and a short before/after summary on the output.
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Controls, CopyButton, DownloadButton, ErrorText, PaneHeader, type Common } from "../kit";
import { TextInput } from "./TextInput";

export function Transform({
  c,
  t,
  transform,
  initial = "",
  example,
  inputLabel,
  outputLabel,
  controls,
  outName = "output.txt",
  placeholder,
  summary,
  mono = true,
}: {
  c: Common;
  /** Tool strings; uses t.openFile and t.example. */
  t: Record<string, string>;
  transform: (s: string) => string;
  initial?: string;
  example?: string;
  inputLabel?: string;
  outputLabel?: string;
  controls?: ReactNode;
  outName?: string;
  placeholder?: string;
  /** Short result note shown over the output, e.g. "3 duplicates removed". */
  summary?: (input: string, output: string) => ReactNode;
  mono?: boolean;
}) {
  const [input, setInput] = useState(initial);
  const [deferred, setDeferred] = useState(initial);
  useEffect(() => {
    if (input.length < 200_000) return setDeferred(input);
    const id = setTimeout(() => setDeferred(input), 250);
    return () => clearTimeout(id);
  }, [input]);
  let output = "";
  let error: string | null = null;
  try {
    output = deferred ? transform(deferred) : "";
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const note = deferred && !error ? summary?.(deferred, output) : null;
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput id="tt-in" value={input} set={setInput} c={c} label={inputLabel} openLabel={t.openFile} placeholder={placeholder} example={example} exampleLabel={t.example} mono={mono} />
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output} htmlFor="tt-out">
            <DownloadButton data={output} filename={outName} c={c} />
            <CopyButton text={output} c={c} />
          </PaneHeader>
          <textarea id="tt-out" className={mono ? "code-field min-h-72 bg-surface-section" : "field min-h-72 resize-y bg-surface-section text-[15px] leading-6"} value={output} readOnly spellCheck={false} dir="auto" />
          {summary && (
            <div className="mt-2 min-h-6" aria-live="polite">
              {note ? <Badge variant="brand">{note}</Badge> : null}
            </div>
          )}
          <ErrorText msg={error} />
        </div>
      </div>
    </div>
  );
}
