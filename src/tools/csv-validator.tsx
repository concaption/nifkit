"use client";
import { useMemo, useState } from "react";
import { CheckCircle, AlertCircle } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Select } from "@/components/ui/Select";
import { Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { lintCsv, stripBom, type CsvIssue } from "./_data/csv";
import { CsvInput, useCsv } from "./_data/ui";

const SEVERE = new Set(["unclosedQuote", "strayQuote", "ragged", "duplicateHeader", "emptyHeader"]);
const SHOW = 500;

function message(t: Record<string, string>, i: CsvIssue) {
  switch (i.kind) {
    case "unclosedQuote":
      return fmt(t.unclosedQuote, { line: i.line });
    case "strayQuote":
      return fmt(t.strayQuote, { line: i.line, row: i.row });
    case "ragged":
      return fmt(t.ragged, { line: i.line, row: i.row, got: i.got, want: i.want });
    case "emptyHeader":
      return fmt(t.emptyHeader, { col: i.col });
    case "duplicateHeader":
      return fmt(t.duplicateHeader, { col: i.col, name: i.name });
    case "blankLine":
      return fmt(t.blankLine, { line: i.line });
    case "bom":
      return t.bom;
    case "mixedEol":
      return fmt(t.mixedEol, { crlf: i.crlf, lf: i.lf });
    case "whitespace":
      return fmt(t.whitespace, { line: i.line, row: i.row, col: i.col });
  }
}

export default function CsvValidator({ t, c }: ToolProps) {
  const csv = useCsv('id,name,email,email\n1,Ada,ada@example.com\n2,"Linus,Helsinki,linus@example.com\n\n3, Grace ,grace@example.com,x,y');
  const [kind, setKind] = useState("all");
  const res = useMemo(() => (csv.text ? lintCsv(csv.text, csv.eff, csv.header) : null), [csv.text, csv.eff, csv.header]);
  const lines = useMemo(() => stripBom(csv.text).split(/\r\n|\n|\r/), [csv.text]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    res?.issues.forEach((i) => m.set(i.kind, (m.get(i.kind) ?? 0) + 1));
    return m;
  }, [res]);
  const errors = res ? res.issues.filter((i) => SEVERE.has(i.kind)).length : 0;
  const warnings = res ? res.issues.length - errors : 0;
  const list = res ? res.issues.filter((i) => kind === "all" || i.kind === kind) : [];
  const kinds = ["unclosedQuote", "strayQuote", "ragged", "emptyHeader", "duplicateHeader", "blankLine", "whitespace", "bom", "mixedEol"];
  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      {res && (
        <>
          <Stats>
            <Stat label={t.rows} value={res.rows} />
            <Stat label={t.columns} value={res.cols} />
            <Stat label={t.errors} value={errors} />
            <Stat label={t.warnings} value={warnings} />
          </Stats>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              {errors === 0 ? (
                <p className="flex items-center gap-2 font-medium text-semantic-success">
                  <CheckCircle size={18} aria-hidden="true" />
                  {warnings ? t.validWithWarnings : t.valid}
                </p>
              ) : (
                <p className="flex items-center gap-2 font-medium text-semantic-error">
                  <AlertCircle size={18} aria-hidden="true" />
                  {fmt(t.invalid, { n: errors })}
                </p>
              )}
              {res.issues.length > 0 && (
                <Select
                  label={t.show}
                  size="sm"
                  containerClassName="ms-auto w-60"
                  value={kind}
                  onChange={setKind}
                  options={[{ value: "all", label: fmt(t.allIssues, { n: res.issues.length }) }, ...kinds.filter((k) => counts.get(k)).map((k) => ({ value: k, label: `${t["k_" + k]} (${counts.get(k)})` }))]}
                />
              )}
            </div>
            {list.length > 0 && (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {list.slice(0, SHOW).map((i, idx) => {
                  const ln = "line" in i ? i.line : i.kind === "emptyHeader" || i.kind === "duplicateHeader" ? 1 : 0;
                  return (
                    <li key={idx} className="space-y-1 px-3 py-2">
                      <div className="flex items-start gap-2">
                        <Badge variant={SEVERE.has(i.kind) ? "error" : "warning"}>{SEVERE.has(i.kind) ? t.error : t.warning}</Badge>
                        <span className="text-sm text-text-primary">{message(t, i)}</span>
                      </div>
                      {ln > 0 && lines[ln - 1] !== undefined && (
                        <pre className="overflow-auto rounded-lg bg-surface-section px-2 py-1 font-mono text-xs text-text-secondary" dir="ltr">
                          {ln}: {lines[ln - 1].slice(0, 300) || " "}
                        </pre>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {(list.length > SHOW || res.total > res.issues.length) && <p className="text-xs text-text-tertiary">{fmt(t.moreIssues, { shown: Math.min(SHOW, list.length), total: res.total })}</p>}
          </Panel>
        </>
      )}
    </div>
  );
}
