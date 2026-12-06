"use client";
// Shared UI bits for the security-2 pack: a text box that also opens / takes dropped files
// (binary DER is turned into PEM), and a key/value list.
import { useRef, useState, type ReactNode } from "react";
import { Sparkles, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { CopyButton, PaneHeader, type Common, useRecordFiles } from "../kit";
import { toPem } from "./asn1";

async function readFileText(f: File, binaryLabel?: string): Promise<string> {
  const buf = new Uint8Array(await f.arrayBuffer());
  const looksText = buf.length > 0 && buf.subarray(0, Math.min(buf.length, 512)).every((b) => b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127));
  if (looksText || !binaryLabel) return new TextDecoder().decode(buf);
  return toPem(binaryLabel, buf);
}

export function TextFile({
  id,
  label,
  value,
  set,
  c,
  accept,
  openLabel,
  placeholder,
  rows = 8,
  binaryLabel,
  sample,
  sampleLabel,
  mono = true,
  extra,
}: {
  id: string;
  label: ReactNode;
  value: string;
  set: (s: string) => void;
  c: Common;
  accept: string;
  openLabel: string;
  placeholder?: string;
  rows?: number;
  /** PEM label used when a binary (DER) file is opened. */
  binaryLabel?: string;
  sample?: string;
  /** Defaults to the common "Try a sample". */
  sampleLabel?: string;
  mono?: boolean;
  extra?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = async (f?: File) => f && set(await readFileText(f, binaryLabel));
  const record = useRecordFiles({ accept, restore: (fs) => void take(fs[0]) });
  return (
    <div className="min-w-0">
      <PaneHeader label={label} htmlFor={id}>
        {extra}
        {sample && !value && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set(sample)}>
            <Sparkles size={15} aria-hidden="true" />
            {sampleLabel ?? c.trySample}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => input.current?.click()}>
          <Upload size={15} aria-hidden="true" />
          {openLabel}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={!value} onClick={() => set("")}>
          {c.clear}
        </Button>
      </PaneHeader>
      <textarea
        id={id}
        rows={rows}
        value={value}
        onChange={(e) => set(e.target.value)}
        placeholder={placeholder}
        spellCheck={false}
        dir="ltr"
        className={cn(mono ? "code-field" : "field resize-y", over && "border-brand-primary shadow-focus")}
        style={mono ? { minHeight: `${rows * 1.25 + 1.5}rem` } : undefined}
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
          take(record(e.dataTransfer.files)[0]);
        }}
      />
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => {
          take(record(e.target.files)[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

export type Row = [ReactNode, ReactNode, string?];

/** Two-column key/value list. A third string makes the row copyable. */
export function Rows({ rows, c, className }: { rows: Row[]; c?: Common; className?: string }) {
  return (
    <dl className={cn("divide-y divide-border overflow-hidden rounded-xl border border-border", className)}>
      {rows.map(([k, v, copy], i) => (
        <div key={i} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[minmax(0,12rem)_1fr] sm:gap-4">
          <dt className="text-[13px] font-medium text-text-secondary">{k}</dt>
          <dd className="flex min-w-0 items-start justify-between gap-2 text-sm text-text-primary">
            <span className="min-w-0 [overflow-wrap:anywhere]">{v}</span>
            {copy && c && <CopyButton text={copy} c={c} variant="ghost" />}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Mono({ children }: { children: ReactNode }) {
  return (
    <span dir="ltr" className="font-mono text-[13px]">
      {children}
    </span>
  );
}

export function Section({ title, children, aside }: { title: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="panel space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
