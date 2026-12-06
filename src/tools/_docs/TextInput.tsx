"use client";
// Text pane with "Open file", sample and clear, for the docs pack's text-in tools. Accepts dropped files.
import { useRef, useState, type ReactNode } from "react";
import { FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { PaneHeader, type Common, useRecordFiles } from "../kit";

export async function readTextFile(f: File): Promise<string> {
  const b = new Uint8Array(await f.arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}

export function TextInput({ value, onChange, onFile, accept, t, c, label, sample, id, placeholder, rows }: { value: string; onChange: (s: string) => void; onFile?: (name: string) => void; accept: string; t: Record<string, string>; c: Common; label?: ReactNode; sample?: string; id: string; placeholder?: string; rows?: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const record = useRecordFiles({ accept, restore: (fs) => void load(fs[0]) });
  const load = async (f: File) => {
    onChange(await readTextFile(f));
    onFile?.(f.name);
  };
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.input} htmlFor={id}>
        <input
          ref={ref}
          type="file"
          accept={accept}
          className="hidden"
          aria-label={t.openFile}
          onChange={(e) => {
            const f = record(e.target.files)[0];
            if (f) load(f);
            e.target.value = "";
          }}
        />
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => ref.current?.click()}>
          <FileText size={15} aria-hidden="true" />
          {t.openFile}
        </Button>
        {sample && (
          <Button type="button" size="sm" variant="ghost" onClick={() => onChange(sample)}>
            {t.sample}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={!value} onClick={() => onChange("")}>
          {c.clear}
        </Button>
      </PaneHeader>
      <textarea
        id={id}
        className={`code-field ${over ? "border-brand-primary" : ""}`}
        style={rows ? { minHeight: `${rows * 1.4}rem` } : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          const f = record(e.dataTransfer.files)[0];
          setOver(false);
          if (f) {
            e.preventDefault();
            load(f);
          }
        }}
        spellCheck={false}
        dir="auto"
        placeholder={placeholder}
        aria-label={typeof label === "string" ? label : c.input}
      />
    </div>
  );
}
