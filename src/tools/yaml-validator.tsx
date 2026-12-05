"use client";
import { useMemo, useState } from "react";
import { Check, Controls, Output, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { CodeInput, IssuesPanel, useDeferred, type Issue } from "./_dev-validate/ui";
import { isObj, loadYaml, useAsync } from "./_dev-validate/yaml";

const SAMPLE = `# Service settings
name: api
port: 8080
debug: no
replicas: 3
tags:
  - web
  - public
database:
  host: db.internal
  user: app
  host: db.backup
---
second: document
`;

export default function YamlValidator({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [version, setVersion] = useState<"1.2" | "1.1">("1.2");
  const [unique, setUnique] = useState(true);
  const [lint, setLint] = useState(true);
  const d = useDeferred(text);
  const res = useAsync(async () => (d.trim() ? loadYaml(d, { version, uniqueKeys: unique }) : null), [d, version, unique]);
  const issues = useMemo(() => {
    const r = res.value;
    if (!r) return null;
    const out: Issue[] = [...r.issues];
    if (lint) {
      d.split("\n").forEach((ln, i) => {
        if (/[ \t]+$/.test(ln) && ln.trim()) out.push({ severity: "info", code: "trailingSpace", line: i + 1, col: ln.trimEnd().length + 1 });
        // Values that YAML 1.1 parsers read as booleans (the "Norway problem").
        const m = /^\s*(?:-\s+)?[^#:]+:\s+(yes|no|on|off|y|n|YES|NO|ON|OFF|Yes|No|On|Off)\s*(#.*)?$/.exec(ln);
        if (m) out.push({ severity: "warning", code: "ambiguousBool", vars: { v: m[1] }, line: i + 1, col: ln.indexOf(m[1]) + 1 });
        const ind = /^( *)\S/.exec(ln)?.[1].length ?? 0;
        if (ind % 2 === 1 && !ln.trim().startsWith("#")) out.push({ severity: "info", code: "oddIndent", vars: { n: ind }, line: i + 1, col: 1 });
      });
      out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
    }
    return out;
  }, [res.value, lint, d]);
  const docs = res.value?.docs ?? [];
  const okDocs = issues && !issues.some((i) => i.severity === "error");
  const json = useMemo(() => {
    if (!okDocs) return "";
    const vals = docs.map((x) => x.value);
    return JSON.stringify(vals.length === 1 ? vals[0] : vals, null, 2);
  }, [okDocs, docs]);
  const first = docs[0]?.value;
  const kind = (v: unknown) => (Array.isArray(v) ? t.typeList : isObj(v) ? t.typeMap : v == null ? t.typeEmpty : t.typeScalar);
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented value={version} onChange={setVersion} label={t.version} showLabel options={[{ value: "1.2", label: "YAML 1.2" }, { value: "1.1", label: "YAML 1.1" }]} />
        <Check label={t.uniqueKeys} v={unique} set={setUnique} />
        <Check label={t.style} v={lint} set={setLint} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeInput id="yaml-validator-in" value={text} onChange={setText} label={c.input} accept=".yaml,.yml,text/yaml,text/plain" sample={SAMPLE} t={t} c={c} placeholder={t.placeholder} className="min-h-96" />
        <div className="min-w-0 space-y-4">
          <IssuesPanel
            issues={issues}
            t={t}
            c={c}
            targetId="yaml-validator-in"
            reportName="yaml-report.txt"
            extra={
              okDocs && docs.length > 0 ? (
                <Stats className="sm:grid-cols-3 lg:grid-cols-3">
                  <Stat label={t.documents} value={docs.length} />
                  <Stat label={t.topLevel} value={kind(first)} />
                  <Stat label={t.lines} value={d.split("\n").length} />
                </Stats>
              ) : null
            }
          />
        </div>
      </div>
      {json && <Output value={json} c={c} label={t.parsed} filename="parsed.json" rows={10} />}
    </div>
  );
}
