"use client";
// Paste box + file drop for logs and traces. Small files go into the textarea; big files (over 2 MB)
// are kept in memory only and shown as a chip, so the textarea does not freeze the tab.
import { useState } from "react";
import { File as FileIcon, Sparkles, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { FileDrop, formatBytes, PaneHeader, type Common } from "../kit";

const BIG = 2 * 1024 * 1024;

export type LogValue = { text: string; file?: { name: string; size: number } };

export function useLog(initial = ""): [LogValue, (v: LogValue) => void] {
  const [v, setV] = useState<LogValue>({ text: initial });
  return [v, setV];
}

export function LogInput({
  value,
  onChange,
  c,
  label,
  accept,
  placeholder,
  sample,
  sampleLabel,
  rows = 10,
  hint,
}: {
  value: LogValue;
  onChange: (v: LogValue) => void;
  c: Common;
  label: string;
  accept: string;
  placeholder?: string;
  sample?: string;
  /** Defaults to the common "Try a sample". */
  sampleLabel?: string;
  rows?: number;
  hint?: string;
}) {
  const [over, setOver] = useState(false);
  async function take(files: File[]) {
    const f = files[0];
    if (!f) return;
    let text: string;
    if (/\.gz$/i.test(f.name) && "DecompressionStream" in window) {
      const stream = f.stream().pipeThrough(new DecompressionStream("gzip"));
      text = await new Response(stream).text();
    } else text = await f.text();
    onChange({ text, file: text.length > BIG ? { name: f.name, size: f.size } : undefined });
  }
  const big = !!value.file;
  return (
    <div className="min-w-0 space-y-2">
      <PaneHeader label={label} htmlFor="log-in">
        {sample && !value.text && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => onChange({ text: sample })}>
            <Sparkles size={15} aria-hidden="true" />
            {sampleLabel ?? c.trySample}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={!value.text} onClick={() => onChange({ text: "" })}>
          {c.clear}
        </Button>
      </PaneHeader>
      {big ? (
        <div className="subpanel flex items-center gap-3 py-2.5">
          <FileIcon size={18} className="shrink-0 text-text-secondary" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-sm text-text-primary" dir="auto">
            {value.file!.name} <span className="text-text-tertiary">({formatBytes(value.file!.size)}, {value.text.split("\n").length.toLocaleString()} lines)</span>
          </span>
          <IconButton size="sm" variant="ghost" label={c.clear} onClick={() => onChange({ text: "" })}>
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
      ) : (
        <textarea
          id="log-in"
          rows={rows}
          value={value.text}
          onChange={(e) => onChange({ text: e.target.value })}
          placeholder={placeholder}
          spellCheck={false}
          dir="ltr"
          className={cn("code-field whitespace-pre", over && "border-brand-primary shadow-focus")}
          style={{ minHeight: `${rows * 1.25 + 1.5}rem` }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setOver(true);
            }
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            if (!e.dataTransfer.files.length) return;
            e.preventDefault();
            setOver(false);
            take(Array.from(e.dataTransfer.files));
          }}
        />
      )}
      {!value.text && <FileDrop accept={accept} onFiles={take} c={c} compact hint={hint} />}
    </div>
  );
}
