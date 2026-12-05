"use client";
// Shared layout bits for the text-3 pack.
import type { ReactNode } from "react";
import { DownloadButton, CopyButton, PaneHeader, type Common } from "../kit";
import { TextInput } from "../_text/TextInput";

/** Input pane (open file, clear, example) next to a read-only output pane with copy and download. */
export function TwoPane({
  value,
  set,
  output,
  c,
  openLabel,
  example,
  exampleLabel,
  placeholder,
  outName = "output.txt",
  outLabel,
  inLabel,
  below,
  mono,
}: {
  value: string;
  set: (s: string) => void;
  output: string;
  c: Common;
  openLabel: string;
  example?: string;
  exampleLabel?: string;
  placeholder?: string;
  outName?: string;
  outLabel?: string;
  inLabel?: string;
  below?: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <TextInput value={value} set={set} c={c} label={inLabel} openLabel={openLabel} example={example} exampleLabel={exampleLabel} placeholder={placeholder} className="min-h-56" mono={mono} />
      <div className="min-w-0">
        <PaneHeader label={outLabel ?? c.output}>
          <DownloadButton data={output} filename={outName} c={c} disabled={!output} />
          <CopyButton text={output} c={c} />
        </PaneHeader>
        <textarea readOnly value={output} spellCheck={false} dir="auto" aria-label={outLabel ?? c.output} className={"code-field min-h-56 bg-surface-section" + (mono ? "" : " font-sans")} />
        {below}
      </div>
    </div>
  );
}
