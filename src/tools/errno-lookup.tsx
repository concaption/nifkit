"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { fmt, type ToolProps } from "./kit";
import { BrowseTable, HitCard, QueryBox } from "./_debug/CodeUi";
import { ERRNO, errnoHits } from "./_debug/errno";

export default function ErrnoLookup({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const dq = useDeferredValue(q);
  const hits = useMemo(() => errnoHits(dq), [dq]);
  const rows = useMemo(() => ERRNO.map((e) => [String(e[0]), e[1], e[2]]), []);
  return (
    <div className="space-y-4">
      <QueryBox id="errno-q" label={t.query} value={q} onChange={setQ} placeholder={t.placeholder} examples={["2", "ECONNREFUSED", "-13", "No space left"]} onExample={t.examples} c={c} />
      {dq.trim() && !hits.length && <p className="text-sm text-text-secondary">{t.noMatch}</p>}
      {hits.length > 0 && (
        <div className="space-y-3">
          <p className="text-sm text-text-secondary">{fmt(t.found, { n: hits.length })}</p>
          {hits.map((h) => (
            <HitCard key={h.code} h={h} c={c} />
          ))}
          <p className="text-xs text-text-tertiary">{t.negative}</p>
        </div>
      )}
      <h2 className="text-base font-semibold text-text-primary">{t.all}</h2>
      <BrowseTable rows={rows} cols={[t.colNum, t.colName, t.colMeaning]} filterLabel={t.filter} empty={t.noMatch} />
    </div>
  );
}
