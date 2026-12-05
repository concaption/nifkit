"use client";
// One .docx picker for the docs pack: drop zone, then a file card with "Change".
import { FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { FileDrop, formatBytes, type Common } from "../kit";
import { DEFAULT_DOC, buildDocx } from "./md-docx";

const SAMPLE_MD = `# Quarterly Update

Revenue grew **18%** over the last quarter, led by the *new self-serve plan*.

## Highlights

- 2,400 new customers
- Support response time down to 3 hours
  - Weekend cover added
- Launched in two new countries

## Numbers

| Metric | Q2 | Q3 |
|---|---|---|
| Revenue | 410k | 484k |
| Churn | 3.1% | 2.6% |

1. Hire two engineers
2. Ship the mobile app

Full report on [our site](https://example.com/report).
`;

export async function sampleDocx(): Promise<File[]> {
  const blob = await buildDocx(SAMPLE_MD, "markdown", DEFAULT_DOC);
  return [new File([blob], "quarterly-update.docx", { type: blob.type })];
}

export const DOCX_ACCEPT = ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function DocxPicker({ file, onFile, c, hint }: { file: File | null; onFile: (f: File | null) => void; c: Common; hint?: string }) {
  if (!file) return <FileDrop c={c} accept={DOCX_ACCEPT} hint={hint} sample={sampleDocx} onFiles={(f) => onFile(f[0] ?? null)} />;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-card p-3 shadow-xs">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-brand-primary-light text-brand-primary">
        <FileText size={18} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-text-primary" dir="auto">
          {file.name}
        </div>
        <div className="text-xs text-text-secondary">{formatBytes(file.size)}</div>
      </div>
      <Button type="button" size="sm" variant="secondary" onClick={() => onFile(null)}>
        {c.change}
      </Button>
    </div>
  );
}
