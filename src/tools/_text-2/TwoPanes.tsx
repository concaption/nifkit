"use client";
// Two side-by-side text inputs (original / changed) with "open file", clear and swap. Used by the diff tools.
import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ArrowLeftRight, FolderOpen } from "@/components/icons";
import { PaneHeader, type Common, useRecordFiles } from "../kit";

function Pane({ id, label, value, set, c, openLabel, accept, placeholder, rows }: { id: string; label: ReactNode; value: string; set: (s: string) => void; c: Common; openLabel: string; accept?: string; placeholder?: string; rows?: number }) {
  const file = useRef<HTMLInputElement>(null);
  // Recorded only: with two panes, a restored file could land in the wrong one.
  const record = useRecordFiles();
  return (
    <div className="min-w-0">
      <PaneHeader label={label} htmlFor={id}>
        <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => file.current?.click()}>
          <FolderOpen size={15} aria-hidden="true" />
          {openLabel}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={!value} onClick={() => set("")}>
          {c.clear}
        </Button>
      </PaneHeader>
      <textarea id={id} className="code-field" rows={rows} value={value} onChange={(e) => set(e.target.value)} spellCheck={false} dir="ltr" placeholder={placeholder} />
      <input
        ref={file}
        type="file"
        hidden
        accept={accept}
        onChange={async (e) => {
          const f = record(e.target.files)[0];
          e.target.value = "";
          if (f) set(await f.text());
        }}
      />
    </div>
  );
}

export function TwoPanes({
  a,
  setA,
  b,
  setB,
  labelA,
  labelB,
  c,
  openLabel,
  swapLabel,
  accept,
  placeholderA,
  placeholderB,
  idPrefix = "tp",
}: {
  a: string;
  setA: (s: string) => void;
  b: string;
  setB: (s: string) => void;
  labelA: ReactNode;
  labelB: ReactNode;
  c: Common;
  openLabel: string;
  swapLabel: string;
  accept?: string;
  placeholderA?: string;
  placeholderB?: string;
  idPrefix?: string;
}) {
  return (
    <div className="relative grid gap-4 lg:grid-cols-2">
      <Pane id={`${idPrefix}-a`} label={labelA} value={a} set={setA} c={c} openLabel={openLabel} accept={accept} placeholder={placeholderA} />
      <Pane id={`${idPrefix}-b`} label={labelB} value={b} set={setB} c={c} openLabel={openLabel} accept={accept} placeholder={placeholderB} />
      <div className="flex justify-center lg:absolute lg:start-1/2 lg:top-0 lg:-translate-x-1/2 rtl:lg:translate-x-1/2">
        <IconButton
          label={swapLabel}
          variant="secondary"
          size="sm"
          onClick={() => {
            const x = a;
            setA(b);
            setB(x);
          }}
        >
          <ArrowLeftRight size={15} aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  );
}
