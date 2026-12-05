"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, Panel, Segmented, fmt, type ToolProps } from "./kit";
import { zIndexes, type ZEntry } from "./_web-dev-3/css";
import { CodeTabs } from "./_design/w2";
import { TextInput } from "./_text/TextInput";
import { MiniStats } from "./_text/MiniStats";

const SAMPLE = `.header { position: sticky; top: 0; z-index: 100; }
.dropdown { position: absolute; z-index: 1000; }
.modal-backdrop { position: fixed; inset: 0; z-index: 9998; }
.modal { position: fixed; z-index: 9999; }
.tooltip { z-index: 137; }
.toast { position: fixed; z-index: 2147483647 !important; }
.card:hover { z-index: 2; }
.background-art { position: relative; z-index: -1; }
@media (max-width: 600px) {
  .header { position: static; z-index: 100; }
}
.chat { position: fixed; z-index: var(--z-chat); }`;

const WARN = new Set(["huge", "magic", "noPosition", "staticPosition", "notInteger", "important"]);

export default function ZIndexAnalyzer({ t, c }: ToolProps) {
  const [s, setS] = useState(SAMPLE);
  const [order, setOrder] = useState<"stack" | "source">("stack");
  const [onlyIssues, setOnlyIssues] = useState(false);
  const text = useDeferredValue(s);
  const all = useMemo(() => zIndexes(text), [text]);
  const rows = useMemo(() => {
    let r = [...all];
    if (onlyIssues) r = r.filter((e) => e.flags.some((f) => WARN.has(f)));
    if (order === "stack") r.sort((a, b) => (b.n ?? -Infinity) - (a.n ?? -Infinity) || a.line - b.line);
    return r;
  }, [all, order, onlyIssues]);
  const nums = all.filter((e) => e.n !== null).map((e) => e.n!);
  const distinct = [...new Set(nums)].sort((a, b) => a - b);
  const issues = all.reduce((n, e) => n + e.flags.filter((f) => WARN.has(f)).length, 0);
  // Suggested scale: map each distinct positive value to a named token in the same order.
  const NAMES = ["base", "raised", "dropdown", "sticky", "overlay", "modal", "popover", "toast", "tooltip", "max"];
  const pos = distinct.filter((n) => n > 0);
  const tokens = pos.map((n, i) => ({ n, name: NAMES[i] ?? `layer-${i + 1}`, v: (i + 1) * 10 }));
  const tokenCss = `:root {\n${distinct.filter((n) => n < 0).map((n, i) => `  --z-below${i ? "-" + (i + 1) : ""}: -1; /* was ${n} */`).join("\n")}${distinct.some((n) => n < 0) ? "\n" : ""}${tokens.map((x) => `  --z-${x.name}: ${x.v}; /* was ${x.n} */`).join("\n")}\n}`;
  const flagText = (e: ZEntry, f: string) => fmt(t[`f_${f}`] ?? f, { v: e.value });
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.order} showLabel value={order} onChange={setOrder} options={[{ value: "stack", label: t.byStack }, { value: "source", label: t.bySource }]} />
        <Check label={t.onlyIssues} v={onlyIssues} set={setOnlyIssues} />
      </Controls>
      <MiniStats
        items={[
          [t.declarations, all.length.toLocaleString()],
          [t.distinct, distinct.length.toLocaleString()],
          [t.highest, nums.length ? Math.max(...nums).toLocaleString() : "-"],
          [t.issues, issues.toLocaleString()],
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <TextInput value={s} set={setS} c={c} label="CSS" openLabel={t.openFile} accept=".css,.scss,.less,.html,.txt,text/*" example={SAMPLE} exampleLabel={t.example} placeholder={t.placeholder} mono className="min-h-72" />
        <Panel className="min-w-0">
          <h2 className="mb-2 text-sm font-medium text-text-primary">{order === "stack" ? t.stackTitle : t.sourceTitle}</h2>
          {!rows.length && <p className="text-sm text-text-tertiary">{t.none}</p>}
          <ul className="max-h-[36rem] space-y-2 overflow-auto">
            {rows.map((e, i) => (
              <li key={i} className="rounded-xl border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <code dir="ltr" className="break-all font-mono text-[13px] text-text-primary">
                      {e.selector}
                    </code>
                    <div className="mt-0.5 text-xs text-text-tertiary">
                      {fmt(t.line, { n: e.line })}
                      {e.context && <span dir="ltr"> · {e.context}</span>}
                    </div>
                  </div>
                  <span dir="ltr" className="shrink-0 rounded-lg bg-surface-section px-2 py-0.5 font-mono text-sm font-semibold tabular-nums text-text-primary">
                    {e.value}
                  </span>
                </div>
                {e.flags.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {e.flags.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-xs text-text-secondary">
                        <Badge variant={WARN.has(f) ? "warning" : "info"} className="shrink-0">
                          {t[`l_${f}`] ?? f}
                        </Badge>
                        <span>{flagText(e, f)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      {tokens.length > 0 && (
        <Panel className="min-w-0 space-y-2">
          <h2 className="text-sm font-medium text-text-primary">{t.scaleTitle}</h2>
          <p className="text-sm text-text-secondary">{t.scaleHint}</p>
          <CodeTabs c={c} tabs={[{ id: "css", label: "CSS", code: tokenCss, filename: "z-index-scale.css" }]} />
        </Panel>
      )}
    </div>
  );
}
