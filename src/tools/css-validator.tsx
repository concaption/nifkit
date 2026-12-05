"use client";
import { useState } from "react";
import { Check, Controls, Stat, Stats, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, useDeferred } from "./_dev-validate/ui";
import { useAsync } from "./_dev-validate/yaml";
import { checkCss } from "./_dev-validate/css-check";

const SAMPLE = `.card {
  display: flex;
  colr: #333;
  padding: 12px 16px;
  margin: 0 auto 10;
  background: linear-gradient(to right, #fff, #eee);
  border-radius: 8px;
  -webkit-border-radius: 8px;
}

.card:hovr { box-shadow: 0 2px 6px rgba(0,0,0,.2); }

@media (max-width: 600px) {
  .card { flex-direction: colum; }
}

.empty { }

.title { font-weight: bold; font-size: 1.4rem
`;

export default function CssValidator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [prefixes, setPrefixes] = useState(true);
  const [practice, setPractice] = useState(true);
  const d = useDeferred(text);
  const res = useAsync(async () => (d.trim() ? checkCss(d, { prefixes, practice }) : null), [d, prefixes, practice]);
  const r = res.value;
  return (
    <div className="space-y-4">
      <Controls>
        <Check label={t.prefixes} v={prefixes} set={setPrefixes} />
        <Check label={t.practice} v={practice} set={setPractice} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="css-validator-in" value={text} onChange={setText} label={c.input} accept=".css,text/css,text/plain" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-[28rem]" />
        <IssuesPanel
          issues={r?.issues ?? null}
          t={t}
          c={c}
          targetId="css-validator-in"
          reportName="css-report.txt"
          extra={
            r ? (
              <Stats>
                <Stat label={t.rules} value={r.stats.rules} />
                <Stat label={t.decls} value={r.stats.decls} />
                <Stat label="!important" value={r.stats.important} />
                <Stat label={t.prefixed} value={r.stats.prefixed} />
              </Stats>
            ) : null
          }
        />
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
