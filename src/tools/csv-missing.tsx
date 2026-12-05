"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Panel, PaneHeader, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type Table } from "./_data/csv";
import { CsvResult } from "./_data/CsvResult";
import { SAMPLE_PEOPLE } from "./_data/sample-csv";
import { Bar, CsvInput, DataTable, Seg, useCsv } from "./_data/ui";

const TOKENS = ["NA", "N/A", "null", "NULL", "NaN", "-", "none", "?"];

export default function CsvMissing({ t, c }: ToolProps) {
  const csv = useCsv(SAMPLE_PEOPLE);
  const { headers, rows } = csv.table;
  const [tokens, setTokens] = useState<Set<string>>(new Set(["NA", "N/A", "null", "NULL", "NaN"]));
  const [custom, setCustom] = useState("");
  const [action, setAction] = useState<"none" | "fill" | "drop" | "only">("none");
  const [fill, setFill] = useState("");
  const [fillMode, setFillMode] = useState("value");

  const missingSet = useMemo(() => {
    const s = new Set([...tokens].map((x) => x.toLowerCase()));
    custom
      .split(",")
      .map((x) => x.trim().toLowerCase())
      .filter(Boolean)
      .forEach((x) => s.add(x));
    return s;
  }, [tokens, custom]);

  const isMiss = (v: string | undefined) => v === undefined || v.trim() === "" || missingSet.has(v.trim().toLowerCase());

  const res = useMemo(() => {
    const per = headers.map(() => 0);
    let rowsWithMissing = 0;
    let cells = 0;
    const missRow = rows.map((r) => {
      let any = false;
      headers.forEach((_, i) => {
        if (isMiss(r[i])) {
          per[i]++;
          cells++;
          any = true;
        }
      });
      if (any) rowsWithMissing++;
      return any;
    });
    return { per, rowsWithMissing, cells, missRow };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, headers, missingSet]);

  const gapRows = useMemo(() => rows.filter((_, i) => res.missRow[i]), [rows, res.missRow]);

  const out = useMemo((): Table | null => {
    if (action === "none") return null;
    if (action === "drop") return { headers, rows: rows.filter((_, i) => !res.missRow[i]) };
    if (action === "only") return { headers, rows: rows.filter((_, i) => res.missRow[i]) };
    // fill
    const fills = headers.map((_, ci) => {
      if (fillMode === "value") return fill;
      const vals = rows.map((r) => r[ci]).filter((v) => !isMiss(v)).map((v) => v.trim());
      if (!vals.length) return fill;
      const nums = vals.map(Number);
      const numeric = nums.every((n) => Number.isFinite(n));
      if (fillMode === "mean" && numeric) return String(Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(4)));
      if (fillMode === "median" && numeric) {
        const s = [...nums].sort((a, b) => a - b);
        const m = s.length >> 1;
        return String(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
      }
      if (fillMode === "mode" || !numeric) {
        const cnt = new Map<string, number>();
        vals.forEach((v) => cnt.set(v, (cnt.get(v) ?? 0) + 1));
        return [...cnt].sort((a, b) => b[1] - a[1])[0][0];
      }
      return fill;
    });
    const prev: string[] = headers.map(() => "");
    return {
      headers,
      rows: rows.map((r) =>
        r.map((v, ci) => {
          if (!isMiss(v)) {
            prev[ci] = v;
            return v;
          }
          if (fillMode === "previous") return prev[ci] || fill;
          return fills[ci];
        }),
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action, rows, headers, res, fill, fillMode, missingSet]);

  const max = Math.max(1, rows.length);
  const totalCells = rows.length * headers.length;

  return (
    <div className="space-y-4">
      <Panel>
        <CsvInput csv={csv} t={t} c={c} />
      </Panel>
      <Panel className="space-y-3">
        <p className="label">{t.countAsMissing}</p>
        <div className="flex flex-wrap items-end gap-x-4">
          <Check label={t.emptyCells} v disabled set={() => {}} />
          {TOKENS.map((tok) => (
            <Check
              key={tok}
              label={<span dir="ltr">{tok}</span>}
              v={tokens.has(tok)}
              set={(v) =>
                setTokens((p) => {
                  const n = new Set(p);
                  if (v) n.add(tok);
                  else n.delete(tok);
                  return n;
                })
              }
            />
          ))}
          <div className="w-56">
            <Input label={t.customTokens} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="missing, unknown" dir="auto" />
          </div>
        </div>
      </Panel>
      <Stats>
        <Stat label={t.rows} value={rows.length} />
        <Stat label={t.missingCells} value={res.cells} hint={totalCells ? `${((res.cells / totalCells) * 100).toFixed(1)}%` : undefined} />
        <Stat label={t.rowsWithMissing} value={res.rowsWithMissing} />
        <Stat label={t.completeRows} value={rows.length - res.rowsWithMissing} />
      </Stats>
      {headers.length > 0 && (
        <Panel>
          <PaneHeader label={t.perColumn} />
          <div className="space-y-2">
            {headers.map((h, i) => {
              const pct = rows.length ? (res.per[i] / rows.length) * 100 : 0;
              return (
                <div key={i} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
                  <span className="truncate text-text-primary" title={h}>
                    {h}
                  </span>
                  <Bar value={res.per[i]} max={max} />
                  <span className={`w-28 text-end tabular-nums ${res.per[i] ? "text-text-primary" : "text-text-muted"}`} dir="ltr">
                    {res.per[i]} · {pct.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>
      )}
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-4">
          <Seg
            label={t.action}
            value={action}
            onChange={setAction}
            options={[
              { value: "none", label: t.actNone },
              { value: "fill", label: t.actFill },
              { value: "drop", label: t.actDrop },
              { value: "only", label: t.actOnly },
            ]}
          />
          {action === "fill" && (
            <>
              <Select
                label={t.fillWith}
                size="sm"
                containerClassName="w-52"
                value={fillMode}
                onChange={setFillMode}
                options={[
                  { value: "value", label: t.fillValue },
                  { value: "mean", label: t.fillMean },
                  { value: "median", label: t.fillMedian },
                  { value: "mode", label: t.fillMode },
                  { value: "previous", label: t.fillPrevious },
                ]}
              />
              <div className="w-44">
                <Input label={fillMode === "value" ? t.value : t.fallback} value={fill} onChange={(e) => setFill(e.target.value)} dir="auto" />
              </div>
            </>
          )}
        </div>
        {action === "fill" && <p className="text-xs text-text-tertiary">{t.fillNote}</p>}
      </Panel>
      {action === "none" && res.rowsWithMissing > 0 && (
        <div className="min-w-0 space-y-2">
          <PaneHeader label={fmt(t.gapRowsTitle, { count: res.rowsWithMissing })} />
          <DataTable
            headers={headers}
            rows={gapRows}
            t={t}
            highlight={(r, ci) => (isMiss(gapRows[r]?.[ci]) ? "bg-semantic-warning/15" : undefined)}
          />
        </div>
      )}
      {out && (
        <CsvResult
          table={out}
          t={t}
          c={c}
          delim={csv.eff}
          fileBase={csv.fileName}
          suffix={action === "fill" ? "-filled" : action === "drop" ? "-complete" : "-missing"}
          label={fmt(t.resultRows, { count: out.rows.length })}
        />
      )}
    </div>
  );
}
