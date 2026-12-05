"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileDrop, PaneHeader, fmt, type ToolProps } from "./kit";
import { parsePgPlan } from "./_database/pgplan";
import { PlanView, num } from "./_database/plantree";

const SAMPLE = `Sort  (cost=1834.21..1834.46 rows=100 width=44) (actual time=48.912..48.920 rows=100 loops=1)
  Sort Key: (sum(o.total)) DESC
  Sort Method: quicksort  Memory: 32kB
  ->  HashAggregate  (cost=1829.64..1830.89 rows=100 width=44) (actual time=48.801..48.850 rows=100 loops=1)
        Group Key: c.id
        Batches: 1  Memory Usage: 64kB
        ->  Hash Join  (cost=3.25..1579.64 rows=50000 width=16) (actual time=0.081..36.402 rows=49870 loops=1)
              Hash Cond: (o.customer_id = c.id)
              ->  Seq Scan on orders o  (cost=0.00..1443.00 rows=50000 width=12) (actual time=0.010..21.950 rows=49870 loops=1)
                    Filter: (placed_at >= '2024-01-01'::date)
                    Rows Removed by Filter: 950130
              ->  Hash  (cost=2.00..2.00 rows=100 width=8) (actual time=0.060..0.061 rows=100 loops=1)
                    Buckets: 1024  Batches: 1  Memory Usage: 12kB
                    ->  Seq Scan on customers c  (cost=0.00..2.00 rows=100 width=8) (actual time=0.004..0.025 rows=100 loops=1)
Planning Time: 0.412 ms
Execution Time: 49.015 ms`;

export default function PostgresExplainVisualizer({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const { plan, error } = useMemo(() => {
    if (!text.trim()) return { plan: null, error: null };
    try {
      return { plan: parsePgPlan(text, (k, v) => fmt(t[k], v ?? {})), error: null };
    } catch {
      return { plan: null, error: t.parseError };
    }
  }, [text, t]);

  const summary: [string, string][] = [];
  if (plan?.executionTime !== undefined) summary.push([t.execTime, `${num(plan.executionTime, 3)} ms`]);
  if (plan?.planningTime !== undefined) summary.push([t.planTime, `${num(plan.planningTime, 3)} ms`]);
  if (plan?.totalCost !== undefined) summary.push([t.totalCost, num(plan.totalCost)]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
          <PaneHeader label={t.input} htmlFor="pg-explain">
            <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE)}>
              {t.sample}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setText("")} disabled={!text}>
              {c.clear}
            </Button>
          </PaneHeader>
          <textarea id="pg-explain" className="code-field" rows={10} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} dir="ltr" placeholder="EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT ..." />
          <ErrorText msg={error} />
        </div>
        <div className="space-y-3">
          <FileDrop compact accept=".json,.txt,.sql" onFiles={async (f) => f[0] && setText(await f[0].text())} c={c} hint={t.dropHint} />
          <p className="text-xs text-text-tertiary">{t.howTo}</p>
          <code className="block rounded-lg bg-surface-section p-2 font-mono text-[11px] text-text-secondary" dir="ltr">
            EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT ...;
          </code>
        </div>
      </div>
      {plan && !plan.hasActual && <p className="text-xs text-text-tertiary">{t.noAnalyze}</p>}
      {plan && <PlanView roots={plan.roots} t={t} summary={summary} hasTime={plan.hasActual} />}
      {plan && plan.triggers.length > 0 && (
        <pre className="panel overflow-x-auto font-mono text-xs text-text-secondary" dir="ltr">
          {plan.triggers.join("\n")}
        </pre>
      )}
    </div>
  );
}
