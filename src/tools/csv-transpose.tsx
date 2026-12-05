"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { toCsv } from "./csv";
import { Check, Output, Panel, PaneHeader, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { CsvInput, MiniTable, useCsv } from "./_data-4/csv-input";

const SAMPLE = "Metric,Jan,Feb,Mar,Apr\nVisitors,1200,1350,1610,1580\nSignups,85,97,120,114\nRevenue,4200,4800,5650,5400";

export default function CsvTranspose({ t, c }: ToolProps) {
  // The header row is just another row here: it becomes the first column.
  const csv = useCsv(SAMPLE, false);
  const { state } = csv;
  const [outDelim, setOutDelim] = useState("same");
  const [fill, setFill] = useState("");
  const [trimEmpty, setTrimEmpty] = useState(true);

  const result = useMemo(() => {
    const rows = state.rows;
    if (!rows.length) return [] as string[][];
    const w = rows.reduce((m, r) => Math.max(m, r.length), 0);
    let out = Array.from({ length: w }, (_, i) => rows.map((r) => r[i] ?? fill));
    if (trimEmpty) out = out.filter((r) => r.some((v) => v.trim() !== ""));
    return out;
  }, [state.rows, fill, trimEmpty]);

  const d = outDelim === "same" ? state.delim : outDelim;
  const text = toCsv(result, d);
  const ext = d === "\t" ? "tsv" : "csv";
  const srcW = state.rows.reduce((m, r) => Math.max(m, r.length), 0);
  const ragged = state.rows.some((r) => r.length !== srcW);

  return (
    <div className="space-y-4">
      <CsvInput csv={csv} t={t} c={c} sample={SAMPLE} noHeader />
      <Panel className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className="w-full sm:w-48">
          <Select
            label={t.outDelim}
            value={outDelim}
            onChange={setOutDelim}
            options={[
              { value: "same", label: t.same },
              { value: ",", label: t.comma },
              { value: ";", label: t.semicolon },
              { value: "\t", label: t.tab },
              { value: "|", label: t.pipe },
            ]}
          />
        </div>
        <div className="w-full sm:w-40">
          <label className="label" htmlFor="ct-fill">
            {t.fill}
          </label>
          <input id="ct-fill" className="field" dir="auto" value={fill} onChange={(e) => setFill(e.target.value)} placeholder={t.fillPh} />
        </div>
        <Check label={t.dropEmpty} v={trimEmpty} set={setTrimEmpty} />
      </Panel>
      {state.rows.length > 0 && (
        <Stats>
          <Stat label={t.before} value={fmt(t.dims, { r: state.rows.length, c: srcW })} />
          <Stat label={t.after} value={fmt(t.dims, { r: result.length, c: result[0]?.length ?? 0 })} />
        </Stats>
      )}
      {ragged && <p className="text-xs text-text-tertiary">{t.raggedHint}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Output value={text} c={c} label={t.result} rows={14} filename={`${state.fileName ? baseName(state.fileName) : "data"}-transposed.${ext}`} />
        <div className="min-w-0">
          <PaneHeader label={t.preview} />
          {result.length > 0 ? <MiniTable rows={result} max={60} /> : <p className="text-sm text-text-tertiary">{t.empty}</p>}
        </div>
      </div>
    </div>
  );
}
