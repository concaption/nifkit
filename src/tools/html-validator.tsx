"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, useDeferred } from "./_dev-validate/ui";
import { checkHtml } from "./_dev-validate/html-check";

const SAMPLE = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Shop</title>
</head>
<body>
  <p>Welcome <div>to our shop</div></p>
  <ul>
    <li>Lamps
    <li>Chairs
  </ul>
  <img src="hero.jpg">
  <div id="main">
    <span id="main">Duplicate id</span>
  <a href="/buy"><button>Buy</button></a>
  <center>Old markup</center>
  <label for="email">Email</label>
  <input id="mail" type="email">
</body>
</html>
`;

export default function HtmlValidator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [a11y, setA11y] = useState(true);
  const [practice, setPractice] = useState(true);
  const [fragment, setFragment] = useState<"auto" | "yes" | "no">("auto");
  const d = useDeferred(text);
  const res = useMemo(() => (d.trim() ? checkHtml(d, { a11y, practice, fragment }) : null), [d, a11y, practice, fragment]);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          value={fragment}
          onChange={setFragment}
          label={t.mode}
          showLabel
          options={[
            { value: "auto", label: t.auto },
            { value: "no", label: t.document },
            { value: "yes", label: t.fragment },
          ]}
        />
        <Check label={t.a11y} v={a11y} set={setA11y} />
        <Check label={t.practice} v={practice} set={setPractice} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="html-validator-in" value={text} onChange={setText} label={c.input} accept=".html,.htm,.xhtml,.vue,.svelte,text/html,text/plain" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-[32rem]" />
        <IssuesPanel
          issues={res?.issues ?? null}
          t={t}
          c={c}
          targetId="html-validator-in"
          reportName="html-report.txt"
          extra={
            res ? (
              <Stats className="sm:grid-cols-3 lg:grid-cols-3">
                <Stat label={t.elements} value={res.stats.elements.toLocaleString()} />
                <Stat label={t.depth} value={res.stats.maxDepth} />
                <Stat label={t.ids} value={res.stats.ids} />
              </Stats>
            ) : null
          }
        />
      </div>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
