"use client";
import { useState } from "react";
import { Check, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { minifySql } from "./_developer/sql";
import { TwoPane, useDeferredText } from "./_developer/ui";

const SAMPLE = `-- Monthly revenue per customer
SELECT
  c.id,
  c.name,
  SUM(o.total) AS revenue  /* gross */
FROM customers AS c
JOIN orders AS o
  ON o.customer_id = c.id
WHERE o.created_at >= '2026-01-01'
  AND o.note <> 'test  order'
GROUP BY c.id, c.name
ORDER BY revenue DESC;`;

export default function SqlMinifier({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const [keep, setKeep] = useState(false);
  const d = useDeferredText(input);
  const output = d ? minifySql(d, keep) : "";
  const before = new Blob([d]).size;
  const after = new Blob([output]).size;
  return (
    <div className="space-y-4">
      <TwoPane
        c={c}
        input={input}
        setInput={setInput}
        output={output}
        ltr="both"
        outName="minified.sql"
        placeholder="SELECT ..."
        controls={<Check label={t.keepComments} v={keep} set={setKeep} />}
        note={t.note}
      />
      {d && (
        <Stats className="lg:grid-cols-3">
          <Stat label={t.before} value={formatBytes(before)} />
          <Stat label={t.after} value={formatBytes(after)} />
          <Stat label={t.saved} value={before ? fmt(t.percent, { n: Math.round((1 - after / before) * 100) }) : "-"} />
        </Stats>
      )}
    </div>
  );
}
