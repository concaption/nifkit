"use client";
// Two-pane "paste a config file, see structural problems" layout shared by the compose, Kubernetes,
// GitHub Actions and OpenAPI validators.
import { useState, type ReactNode } from "react";
import { Stat, Stats, type Common } from "../kit";
import { CodeInput, IssuesPanel, useDeferred, type Issue } from "./ui";
import { useAsync } from "./yaml";

export type StructResult = { issues: Issue[]; stats: [string, string | number][] };

export function StructTool({
  t,
  c,
  id,
  sample,
  accept,
  check,
  deps = [],
  controls,
  note,
  reportName,
}: {
  t: Record<string, string>;
  c: Common;
  id: string;
  sample: string;
  accept: string;
  check: (text: string) => Promise<StructResult>;
  deps?: unknown[];
  controls?: ReactNode;
  note?: string;
  reportName: string;
}) {
  const [text, setText] = useState(sample);
  const d = useDeferred(text);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const res = useAsync(async () => (d.trim() ? check(d) : null), [d, ...deps]);
  const r = res.value;
  return (
    <div className="space-y-4">
      {controls}
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id={id} value={text} onChange={setText} label={c.input} accept={accept} sample={sample} t={t} c={c} placeholder={t.placeholder} className="min-h-[32rem]" />
        <IssuesPanel
          issues={r?.issues ?? null}
          t={t}
          c={c}
          targetId={id}
          reportName={reportName}
          extra={
            r && r.stats.length ? (
              <Stats className="sm:grid-cols-3 lg:grid-cols-3">
                {r.stats.map(([k, v]) => (
                  <Stat key={k} label={k} value={v} />
                ))}
              </Stats>
            ) : null
          }
        />
      </div>
      {res.error && <p className="text-sm text-semantic-error">{res.error}</p>}
      {note && <p className="text-xs text-text-tertiary">{note}</p>}
    </div>
  );
}
