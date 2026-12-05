"use client";
import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle, Wand2, Warning } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, PaneHeader, Panel, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { byteSize, errorSnippet, jsonStats, jsonType, repairJson, validateJson } from "./_data/json";
import { ClearOrExample, DropTextarea, OpenFileButton, useDeferredText } from "./_data/ui";

const SAMPLE = '{\n  "name": "Nifkit",\n  "version": 2,\n  "tags": ["json", "csv",],\n  "private": true\n}';

export default function JsonValidator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [dupes, setDupes] = useState(true);
  const s = useDeferredText(text);
  const res = useMemo(() => {
    if (!s.trim()) return null;
    const r = validateJson(s);
    if (r.error) return { ...r, stats: null, type: null };
    const v = JSON.parse(s);
    return { ...r, stats: jsonStats(v), type: jsonType(v) };
  }, [s]);
  const err = res?.error;
  const repaired = useMemo(() => (err ? repairJson(s) : null), [err, s]);
  const jump = (line: number, col: number) => {
    const ta = document.querySelector<HTMLTextAreaElement>("#json-validator-wrap > *");
    if (!ta) return;
    const lines = text.split("\n");
    let pos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    pos += col - 1;
    ta.focus();
    ta.setSelectionRange(pos, Math.min(text.length, pos + 1));
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    ta.scrollTop = Math.max(0, (line - 4) * lh);
  };
  const format = () => {
    try {
      setText(JSON.stringify(JSON.parse(text), null, 2));
    } catch {
      /* invalid: leave as is */
    }
  };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <PaneHeader label={c.input}>
            <OpenFileButton label={t.openFile} accept=".json,application/json,text/plain" onText={(x) => setText(x)} />
            <Button type="button" size="sm" variant="ghost" disabled={!res || !!err} onClick={format}>
              {t.format}
            </Button>
            <ClearOrExample empty={!text} sample={SAMPLE} t={t} c={c} onClear={() => setText("")} onSample={() => setText(SAMPLE)} />
          </PaneHeader>
          <div id="json-validator-wrap">
            <DropTextarea className="min-h-96" value={text} onChange={setText} label={c.input} onFile={(x) => setText(x)} dir="ltr" placeholder={t.placeholder} />
          </div>
          <div className="mt-3">
            <Check label={t.checkDupes} v={dupes} set={setDupes} />
          </div>
        </div>
        <div className="min-w-0 space-y-4" aria-live="polite">
          {!res && <Panel className="text-sm text-text-tertiary">{t.empty}</Panel>}
          {err && (
            <Panel className="space-y-3 border-semantic-error/40">
              <div className="flex items-start gap-2 text-semantic-error">
                <AlertCircle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
                <div>
                  <p className="font-semibold">{t.invalid}</p>
                  <p className="text-sm text-text-secondary">{t[err.code] ?? err.code}</p>
                </div>
              </div>
              <p className="text-sm text-text-secondary">
                {fmt(t.position, { line: err.line, col: err.col })}{" "}
                <button type="button" className="font-medium text-brand-primary hover:underline" onClick={() => jump(err.line, err.col)}>
                  {t.jump}
                </button>
              </p>
              <pre dir="ltr" className="overflow-auto rounded-lg bg-surface-section p-3 font-mono text-xs leading-5 text-text-primary">{errorSnippet(s, err.line, err.col)}</pre>
              {repaired && (
                <div className="space-y-1.5 border-t border-border pt-3">
                  <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => setText(JSON.stringify(JSON.parse(repaired), null, 2))}>
                    <Wand2 size={15} aria-hidden="true" />
                    {t.autoFix}
                  </Button>
                  <p className="text-xs text-text-tertiary">{t.autoFixHint}</p>
                </div>
              )}
            </Panel>
          )}
          {res && !err && (
            <Panel className="space-y-3">
              <div className="flex items-center gap-2 text-semantic-success">
                <CheckCircle size={18} aria-hidden="true" />
                <p className="font-semibold">{t.valid}</p>
              </div>
              {res.stats && (
                <Stats className="sm:grid-cols-2 lg:grid-cols-2">
                  <Stat label={t.rootType} value={t[`type_${res.type}`] ?? res.type} />
                  <Stat label={t.size} value={formatBytes(byteSize(s))} />
                  <Stat label={t.keys} value={res.stats.keys.toLocaleString()} />
                  <Stat label={t.depth} value={res.stats.depth} />
                </Stats>
              )}
            </Panel>
          )}
          {res && dupes && res.duplicates.length > 0 && (
            <Panel className="space-y-2">
              <div className="flex items-center gap-2 text-semantic-warning">
                <Warning size={18} aria-hidden="true" />
                <p className="font-semibold">{fmt(t.dupesFound, { n: res.duplicates.length })}</p>
              </div>
              <p className="text-xs text-text-tertiary">{t.dupesHint}</p>
              <ul className="max-h-56 space-y-1 overflow-auto text-sm">
                {res.duplicates.slice(0, 200).map((d, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <code dir="ltr" className="truncate font-mono text-xs text-text-primary">
                      {d.path}
                    </code>
                    <button type="button" className="shrink-0 text-xs text-brand-primary hover:underline" onClick={() => jump(d.line, d.col)}>
                      {fmt(t.lineShort, { line: d.line })}
                    </button>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
