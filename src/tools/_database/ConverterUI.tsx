"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Controls, CopyButton, DownloadButton, ErrorText, FileDrop, PaneHeader, fmt, type Common } from "../kit";
import type { Result } from "./convert";

/** Two-pane SQL dialect converter with a list of what still needs manual review. */
export function ConverterUI({ t, c, sample, convert, controls, outName }: { t: Record<string, string>; c: Common; sample: string; convert: (sql: string) => Result; controls: ReactNode; outName: string }) {
  const [input, setInput] = useState(sample);
  const { out, error } = useMemo(() => {
    if (!input.trim()) return { out: null, error: null };
    try {
      return { out: convert(input), error: null };
    } catch (e) {
      return { out: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [input, convert]);
  return (
    <div className="space-y-4">
      <Controls>{controls}</Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0 space-y-2">
          <PaneHeader label={t.input} htmlFor="conv-in">
            <Button size="sm" variant="ghost" onClick={() => setInput(sample)}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setInput("")} disabled={!input}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="conv-in" className="code-field" rows={18} value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir="ltr" />
          <FileDrop compact accept=".sql,.txt,.ddl" onFiles={async (f) => f[0] && setInput(await f[0].text())} c={c} hint={t.dropHint} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={t.output}>
            <DownloadButton data={out?.sql} filename={outName} c={c} />
            <CopyButton text={out?.sql ?? ""} c={c} />
          </PaneHeader>
          <textarea className="code-field bg-surface-section" rows={18} value={out?.sql ?? ""} readOnly spellCheck={false} dir="ltr" aria-label={t.output} />
          <ErrorText msg={error} />
        </div>
      </div>
      {out && (
        <div className="panel space-y-2" aria-live="polite">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-text-primary">
            <Info size={15} aria-hidden="true" />
            {out.notes.length ? t.reviewTitle : t.reviewNone}
          </p>
          {out.notes.length > 0 && (
            <ul className="list-disc space-y-1 ps-5 text-sm text-text-secondary">
              {out.notes.map(([k, n]) => (
                <li key={k}>
                  {t[k] ?? k}
                  {n > 1 && <span className="text-text-muted"> {fmt(t.times, { n })}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-text-tertiary">{t.disclaimer}</p>
        </div>
      )}
    </div>
  );
}
