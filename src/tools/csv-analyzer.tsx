"use client";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { SearchInput } from "@/components/ui/SearchInput";
import { DownloadButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { inferType, isMissing, toCsv, toNumber, type ColType } from "./_data/csv";
import { SAMPLE_PEOPLE } from "./_data/sample-csv";
import { describe, histogram, nice } from "./_data/stats";
import { Bar, CsvInput, useCsv } from "./_data/ui";

type ColInfo = {
  name: string;
  type: ColType;
  filled: number;
  missing: number;
  unique: number;
  top: [string, number][];
  num?: ReturnType<typeof describe>;
  bins?: { from: number; to: number; count: number }[];
  minLen: number;
  maxLen: number;
  dateMin?: string;
  dateMax?: string;
};

const TYPE_BADGE: Record<ColType, "brand" | "info" | "success" | "warning" | "default"> = { integer: "brand", number: "brand", boolean: "success", date: "info", text: "default", empty: "warning" };

function Histo({ bins, label }: { bins: { count: number }[]; label: string }) {
  const max = Math.max(1, ...bins.map((b) => b.count));
  const w = 100 / bins.length;
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="h-12 w-full text-brand-primary" role="img" aria-label={label}>
      {bins.map((b, i) => {
        const h = (b.count / max) * 30;
        return <rect key={i} x={i * w + 0.3} y={32 - h} width={Math.max(0.4, w - 0.6)} height={h} rx={0.6} fill="currentColor" opacity={0.85} />;
      })}
    </svg>
  );
}

export default function CsvAnalyzer({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_PEOPLE);
  const { headers, rows } = csv.table;
  const [q, setQ] = useState("");

  const info = useMemo((): ColInfo[] => {
    return headers.map((name, ci) => {
      const vals = rows.map((r) => r[ci] ?? "");
      const present = vals.filter((v) => !isMissing(v)).map((v) => v.trim());
      const type = inferType(vals);
      const counts = new Map<string, number>();
      for (const v of present) counts.set(v, (counts.get(v) ?? 0) + 1);
      const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5);
      let minLen = Infinity;
      let maxLen = 0;
      for (const v of present) {
        minLen = Math.min(minLen, v.length);
        maxLen = Math.max(maxLen, v.length);
      }
      const ci2: ColInfo = { name, type, filled: present.length, missing: vals.length - present.length, unique: counts.size, top, minLen: present.length ? minLen : 0, maxLen };
      if (type === "integer" || type === "number") {
        const nums = present.map((v) => toNumber(v)).filter((n): n is number => n !== null);
        ci2.num = describe(nums);
        ci2.bins = histogram(nums, Math.min(20, Math.max(5, Math.ceil(Math.sqrt(nums.length)))));
      }
      if (type === "date") {
        const sorted = [...present].sort((a, b) => Date.parse(a.replace(" ", "T")) - Date.parse(b.replace(" ", "T")));
        ci2.dateMin = sorted[0];
        ci2.dateMax = sorted[sorted.length - 1];
      }
      return ci2;
    });
  }, [headers, rows]);

  const totals = useMemo(() => {
    const missing = info.reduce((s, x) => s + x.missing, 0);
    const seen = new Set<string>();
    let dup = 0;
    for (const r of rows) {
      const k = r.join("\u0001");
      if (seen.has(k)) dup++;
      else seen.add(k);
    }
    return { missing, dup, numeric: info.filter((x) => x.num).length };
  }, [info, rows]);

  const report = useMemo(
    () =>
      toCsv([
        ["column", "type", "filled", "missing", "unique", "min", "max", "mean", "median", "sd", "sum", "outliers", "top_value"],
        ...info.map((x) => [x.name, x.type, x.filled, x.missing, x.unique, x.num?.min ?? x.dateMin ?? "", x.num?.max ?? x.dateMax ?? "", x.num?.mean ?? "", x.num?.median ?? "", x.num?.sdS ?? "", x.num?.sum ?? "", x.num?.outliers.length ?? "", x.top[0]?.[0] ?? ""]),
      ]),
    [info],
  );
  const cells = rows.length * headers.length;
  const shown = info.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      {headers.length > 0 && (
        <>
          <Stats>
            <Stat label={t.rows} value={rows.length.toLocaleString()} />
            <Stat label={t.columns} value={headers.length} hint={fmt(t.numericCols, { count: totals.numeric })} />
            <Stat label={t.missingCells} value={totals.missing.toLocaleString()} hint={cells ? `${((totals.missing / cells) * 100).toFixed(1)}%` : undefined} />
            <Stat label={t.dupRows} value={totals.dup} />
          </Stats>
          <div className="flex flex-wrap items-center gap-3">
            {headers.length > 6 && (
              <div className="min-w-48 flex-1">
                <SearchInput value={q} onChange={setQ} placeholder={t.searchColumns} ariaLabel={t.searchColumns} />
              </div>
            )}
            <div className="ms-auto">
              <DownloadButton data={report} filename={`${csv.fileName ?? "data"}-profile.csv`} type="text/csv;charset=utf-8" c={c} label={t.downloadReport} variant="primary" />
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((col) => (
              <Panel key={col.name} className="min-w-0 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="truncate font-medium text-text-primary" title={col.name}>
                    {col.name}
                  </h3>
                  <Badge variant={TYPE_BADGE[col.type]}>{t[`type_${col.type}`]}</Badge>
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-xs text-text-tertiary">
                    <span>{t.filled}</span>
                    <span className="tabular-nums" dir="ltr">
                      {col.filled} / {rows.length}
                    </span>
                  </div>
                  <Bar value={col.filled} max={rows.length} />
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                  <dt className="text-text-tertiary">{t.unique}</dt>
                  <dd className="text-end tabular-nums text-text-primary">{col.unique}</dd>
                  <dt className="text-text-tertiary">{t.missing}</dt>
                  <dd className={`text-end tabular-nums ${col.missing ? "text-semantic-warning" : "text-text-primary"}`}>{col.missing}</dd>
                  {col.num ? (
                    <>
                      <dt className="text-text-tertiary">{t.min}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{nice(col.num.min)}</dd>
                      <dt className="text-text-tertiary">{t.max}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{nice(col.num.max)}</dd>
                      <dt className="text-text-tertiary">{t.mean}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{nice(col.num.mean, 3)}</dd>
                      <dt className="text-text-tertiary">{t.median}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{nice(col.num.median, 3)}</dd>
                      <dt className="text-text-tertiary">{t.sd}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{nice(col.num.sdS, 3)}</dd>
                      <dt className="text-text-tertiary">{t.sum}</dt>
                      <dd className="text-end tabular-nums text-text-primary">{nice(col.num.sum, 3)}</dd>
                      <dt className="text-text-tertiary">{t.outliers}</dt>
                      <dd className={`text-end tabular-nums ${col.num.outliers.length ? "text-semantic-warning" : "text-text-primary"}`}>{col.num.outliers.length}</dd>
                    </>
                  ) : col.type === "date" ? (
                    <>
                      <dt className="text-text-tertiary">{t.earliest}</dt>
                      <dd className="truncate text-end tabular-nums text-text-primary">{col.dateMin}</dd>
                      <dt className="text-text-tertiary">{t.latest}</dt>
                      <dd className="truncate text-end tabular-nums text-text-primary">{col.dateMax}</dd>
                    </>
                  ) : (
                    <>
                      <dt className="text-text-tertiary">{t.length}</dt>
                      <dd className="text-end tabular-nums text-text-primary" dir="ltr">
                        {col.minLen} - {col.maxLen}
                      </dd>
                    </>
                  )}
                </dl>
                {col.bins && col.bins.length > 1 && (
                  <div>
                    <Histo bins={col.bins} label={fmt(t.histogramOf, { name: col.name })} />
                    <div className="flex justify-between text-[11px] tabular-nums text-text-muted" dir="ltr">
                      <span>{nice(col.bins[0].from, 2)}</span>
                      <span>{nice(col.bins[col.bins.length - 1].to, 2)}</span>
                    </div>
                  </div>
                )}
                {!col.num && col.top.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-xs text-text-tertiary">{t.topValues}</p>
                    {col.top.map(([v, n]) => (
                      <div key={v} className="grid grid-cols-[minmax(0,1fr)_4rem_auto] items-center gap-2 text-xs">
                        <span className="truncate text-text-secondary" title={v} dir="auto">
                          {v}
                        </span>
                        <Bar value={n} max={col.filled} />
                        <span className="w-8 text-end tabular-nums text-text-tertiary">{n}</span>
                      </div>
                    ))}
                  </div>
                )}
              </Panel>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
