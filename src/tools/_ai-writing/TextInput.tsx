"use client";
// Labelled textarea with Open file + Clear, and drop-a-file-onto-it support.
import { useRef, useState } from "react";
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
  spellCheck = false,
  textareaRef,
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
  /** Let the browser underline misspellings. */
  spellCheck?: boolean;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const read = async (f?: File) => f && set(await f.text());
  const record = useRecordFiles({ accept, restore: (fs) => void read(fs[0]) });
  return (
    <div className="min-w-0">
      <PaneHeader label={label ?? c.input} htmlFor={id}>
        {example && exampleLabel && !value && (
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => set(example)}>
            <Sparkles size={15} aria-hidden="true" />
            {exampleLabel}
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
        className={cn(
          // Both grow with their content (field-sizing), so a short example does not sit in a giant empty box.
          mono ? "code-field" : "field min-h-40 max-h-[70vh] resize-y text-[15px] leading-6 [field-sizing:content]",
          over && "border-brand-primary shadow-focus",
          className,
        )}
        value={value}
        onChange={(e) => set(e.target.value)}
        // While the example is showing, the first click selects it all, so typing or pasting replaces it.
        onFocus={(e) => {
          if (example && value === example) {
            const el = e.currentTarget;
            requestAnimationFrame(() => el.select());
          }
        }}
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
        spellCheck={spellCheck}
        ref={textareaRef}
        dir="auto"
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
