"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileDrop, PaneHeader, fmt, type ToolProps } from "./kit";
import { parseOraPlan } from "./_database/oraplan";
import { PlanView, num } from "./_database/plantree";

const SAMPLE = `Plan hash value: 2341197375

-------------------------------------------------------------------------------------------------------------
| Id  | Operation                     | Name        | Starts | E-Rows | A-Rows |   A-Time   | Buffers | Reads |
-------------------------------------------------------------------------------------------------------------
|   0 | SELECT STATEMENT              |             |      1 |        |     25 |00:00:01.42 |   48211 |  4102 |
|   1 |  SORT ORDER BY                |             |      1 |     12 |     25 |00:00:01.42 |   48211 |  4102 |
|   2 |   HASH GROUP BY               |             |      1 |     12 |     25 |00:00:01.41 |   48211 |  4102 |
|*  3 |    HASH JOIN                  |             |      1 |    850 |  91260 |00:00:01.33 |   48211 |  4102 |
|   4 |     TABLE ACCESS FULL         | REGIONS     |      1 |     25 |     25 |00:00:00.01 |       7 |     0 |
|*  5 |     TABLE ACCESS FULL         | ORDERS      |      1 |    850 |  91260 |00:00:01.21 |   48204 |  4102 |
-------------------------------------------------------------------------------------------------------------

Predicate Information (identified by operation id):
---------------------------------------------------

   3 - access("O"."REGION_ID"="R"."REGION_ID")
   5 - filter(TRUNC(INTERNAL_FUNCTION("O"."ORDER_DATE"))>=TO_DATE(' 2024-01-01 00:00:00', 'syyyy-mm-dd hh24:mi:ss'))

Note
-----
   - dynamic statistics used: dynamic sampling (level=2)`;

export default function OracleExplainVisualizer({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const { plan, error } = useMemo(() => {
    if (!text.trim()) return { plan: null, error: null };
    try {
      return { plan: parseOraPlan(text, (k, v) => fmt(t[k], v ?? {})), error: null };
    } catch {
      return { plan: null, error: t.parseError };
    }
  }, [text, t]);

  const summary: [string, string][] = [];
  if (plan?.elapsed !== undefined) summary.push([t.elapsed, `${num(plan.elapsed, 0)} ms`]);
  if (plan?.totalCost !== undefined) summary.push([t.totalCost, num(plan.totalCost)]);
  if (plan?.planHash) summary.push([t.planHash, plan.planHash]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="ora-explain">
            <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE)}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText("")} disabled={!text}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="ora-explain" className="code-field whitespace-pre" rows={10} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" wrap="off" placeholder="| Id | Operation | Name | Rows | Bytes | Cost (%CPU)| Time |" />
          <ErrorText msg={error} />
        </div>
        <div className="space-y-3">
          <FileDrop compact accept=".txt,.log,.sql,.lst" onFiles={async (f) => f[0] && setText(await f[0].text())} c={c} hint={t.dropHint} />
          <p className="text-xs text-text-tertiary">{t.howTo}</p>
          <code className="block whitespace-pre-wrap rounded-lg bg-surface-section p-2 font-mono text-[11px] text-text-secondary" dir="ltr">
            {"SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR(NULL, NULL, 'ALLSTATS LAST'));"}
          </code>
        </div>
      </div>
      {plan && !plan.hasActual && <p className="text-xs text-text-tertiary">{t.noActuals}</p>}
      {plan && <PlanView roots={plan.roots} t={t} summary={summary} hasTime={plan.hasActual} />}
      {plan && plan.notes.length > 0 && (
        <div className="panel">
          <p className="mb-1 text-sm font-semibold text-text-primary">{t.notes}</p>
          <ul className="list-disc space-y-0.5 ps-5 font-mono text-xs text-text-secondary" dir="ltr">
            {plan.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
