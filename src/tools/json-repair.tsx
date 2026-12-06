"use client";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle, Wand2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CopyButton, DownloadButton, ErrorText, PaneHeader, Segmented, TextInput, fmt, formatBytes, useUrlState, type ToolProps } from "./kit";
import { repairJsonDetailed, type FixCode } from "./_tk-dev/jsonfix";

type Indent = "2" | "4" | "tab" | "min";

const SAMPLE = `// Copied from a JS config, an LLM reply or a Python print
{
  name: 'Nifkit',
  "tags": ["json", "csv",],
  "active": True,
  "owner": None,
  "price": .5,
  "note": "two
lines"
  "nested": {"a": 1, "b": [1, 2
`;

export default function JsonRepair({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [indent, setIndent] = useState<Indent>("2");
  useUrlState({
    indent: {
      value: indent,
      set: (v) => {
        if (["2", "4", "tab", "min"].includes(v)) setIndent(v as Indent);
      },
      default: "2",
    },
  });
  const [deferred, setDeferred] = useState(text);
  useEffect(() => {
    if (text.length < 300_000) return setDeferred(text);
    const id = setTimeout(() => setDeferred(text), 300);
    return () => clearTimeout(id);
  }, [text]);

  const res = useMemo(() => (deferred.trim() ? repairJsonDetailed(deferred) : null), [deferred]);
  const output = useMemo(() => {
    if (!res?.ok) return "";
    const space = indent === "min" ? undefined : indent === "tab" ? "\t" : Number(indent);
    return JSON.stringify(res.value, null, space) ?? "";
  }, [res, indent]);

  const fixLabel = (k: FixCode) => t[`fix_${k}`] ?? k;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput id="jr-in" value={text} set={setText} c={c} label={t.broken} mono example={SAMPLE} accept=".json,.txt,.js,.log,application/json,text/*" placeholder={t.placeholder} />
        <div className="min-w-0">
          <PaneHeader label={t.repaired} htmlFor="jr-out">
            <DownloadButton data={output} filename="repaired.json" type="application/json" c={c} />
            <CopyButton text={output} c={c} variant="primary" />
          </PaneHeader>
          <textarea id="jr-out" readOnly value={output} className="code-field bg-surface-section" spellCheck={false} dir="ltr" placeholder={t.outPlaceholder} />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Segmented
              label={t.layout}
              value={indent}
              onChange={setIndent}
              size="sm"
              options={[
                { value: "2", label: t.spaces2 },
                { value: "4", label: t.spaces4 },
                { value: "tab", label: t.tabs },
                { value: "min", label: t.minify },
              ]}
            />
            {res?.ok && !res.wasValid && (
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => setText(output)}>
                <Wand2 size={15} aria-hidden="true" />
                {t.useRepaired}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="panel space-y-3" aria-live="polite">
        {!res && <p className="text-sm text-text-secondary">{t.empty}</p>}
        {res?.ok && res.wasValid && (
          <p className="flex items-center gap-2 text-sm text-semantic-success">
            <CheckCircle size={16} aria-hidden="true" />
            {t.alreadyValid}
          </p>
        )}
        {res?.ok && !res.wasValid && (
          <>
            <p className="flex items-center gap-2 text-sm font-medium text-text-primary">
              <CheckCircle size={16} className="text-semantic-success" aria-hidden="true" />
              {fmt(t.fixedCount, { n: res.fixes.reduce((a, [, n]) => a + n, 0) })}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {res.fixes.map(([k, n]) => (
                <li key={k}>
                  <Badge variant="default">
                    {fixLabel(k)}
                    {n > 1 ? ` (${n})` : ""}
                  </Badge>
                </li>
              ))}
            </ul>
          </>
        )}
        {res && !res.ok && <ErrorText msg={fmt(t.cannot, { msg: res.error })} />}
        {res?.ok && (
          <p className="text-xs text-text-tertiary" dir="auto">
            {fmt(t.sizes, { a: formatBytes(new TextEncoder().encode(deferred).length), b: formatBytes(new TextEncoder().encode(output).length) })}
          </p>
        )}
      </div>
    </div>
  );
}
