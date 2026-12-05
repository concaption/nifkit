"use client";
import { useCallback, useState } from "react";
import { Check, Segmented, type ToolProps } from "./kit";
import { TextIO } from "./_data-2/ui";
import { sqlToMongo, type Style } from "./_data-3/sqlmongo";

const SAMPLE = `SELECT country, COUNT(*) AS customers, AVG(lifetime_value) AS avg_ltv
FROM customers
WHERE signup_date >= '2026-01-01' AND plan IN ('pro', 'team') AND email LIKE '%@gmail.com'
GROUP BY country
HAVING COUNT(*) > 10
ORDER BY customers DESC
LIMIT 5;`;

export default function SqlToMongodb({ t, c }: ToolProps) {
  const [style, setStyle] = useState<Style>("shell");
  const [pretty, setPretty] = useState(true);
  const transform = useCallback(
    (s: string) => {
      try {
        const r = sqlToMongo(s, style, pretty);
        return { text: r.code + "\n", notes: r.notes };
      } catch (e) {
        throw new Error(`${t.cannot}: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [t, style, pretty],
  );
  return (
    <div className="space-y-4">
      <TextIO
        t={t}
        c={c}
        initial={SAMPLE}
        accept=".sql,.txt,application/sql,text/plain"
        inputLabel="SQL"
        outputLabel="MongoDB"
        outName={() => "query.js"}
        transform={transform}
        controls={
          <>
            <Segmented
              label={t.style}
              showLabel
              value={style}
              onChange={setStyle}
              options={[
                { value: "shell", label: t.styleShell },
                { value: "node", label: t.styleNode },
              ]}
            />
            <Check label={t.pretty} v={pretty} set={setPretty} />
          </>
        }
      />
      <p className="text-[13px] text-text-tertiary">{t.supported}</p>
    </div>
  );
}
