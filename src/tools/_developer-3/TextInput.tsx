"use client";
// Copied from src/tools/_text/TextInput.tsx (packs do not import each other).
// Labelled textarea with Open file + Clear, and drop-a-file-onto-it support.
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Sparkles, Upload } from "@/components/icons";
import { cn } from "@/lib/utils";
import { PaneHeader, type Common, useRecordFiles } from "../kit";

export function TextInput({
  value,
  set,
  c,
  label,
  openLabel,
  placeholder,
  accept = ".txt,.md,.markdown,.csv,.html,.htm,.json,.xml,.log,text/*",
  className,
  mono,
  id = "text-in",
  example,
  exampleLabel,
  rows,
  onFile,
  actions,
}: {
  value: string;
  set: (s: string) => void;
  c: Common;
  label?: string;
  openLabel: string;
  placeholder?: string;
  accept?: string;
  className?: string;
  mono?: boolean;
  id?: string;
  /** Sample text offered by a "Try an example" button while the box is empty. */
  example?: string;
  exampleLabel?: string;
  rows?: number;
  /** Called with the opened or dropped file (after its text is set), e.g. to reuse its name. */
  onFile?: (f: File) => void;
  /** Extra buttons placed before Open file. */
  actions?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const record = useRecordFiles({ accept, restore: (fs) => void read(fs[0]) });
  const read = async (f?: File) => {
    if (!f) return;
    set(await f.text());
    onFile?.(f);
  };
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.input} htmlFor={id}>
        {example && exampleLabel && !value && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set(example)}>
            <Sparkles size={15} aria-hidden="true" />
            {exampleLabel}
          </Button>
        )}
        {actions}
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
        className={cn(mono ? "code-field" : "field resize-y text-[15px] leading-6", "min-h-72", over && "border-brand-primary shadow-focus", className)}
        value={value}
        onChange={(e) => set(e.target.value)}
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
          read(record(e.dataTransfer.files)[0]);
        }}
        spellCheck={false}
        dir={mono ? "ltr" : "auto"}
        rows={rows}
        placeholder={placeholder}
      />
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        onChange={(e) => {
          read(record(e.target.files)[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
}
