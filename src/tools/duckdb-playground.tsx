"use client";
import { useState } from "react";
import { Database, Play, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DownloadButton, ErrorText, FileDrop, PaneHeader, fmt, formatBytes, type ToolProps } from "./kit";
import { ResultGrid, type GridData } from "./_database/ResultGrid";
import { DUCKDB_VERSION, arrowToGrid, loadDuckDb, type Duck } from "./_database/duckdb";
import { tableNameFrom } from "./_database/sqljs";
import { SchemaList, SqlEditor, insertAtCaret, type SchemaTable } from "./_database/ui";

const EDITOR_ID = "duck-editor";

const SAMPLE_SQL = `CREATE OR REPLACE TABLE sales AS
SELECT range AS id,
       DATE '2024-01-01' + INTERVAL (range % 366) DAY AS day,
       ['North', 'South', 'East', 'West'][1 + range % 4] AS region,
       ['Basic', 'Pro', 'Team'][1 + (range * 7) % 3] AS plan,
       round(20 + random() * 480, 2) AS amount
FROM range(200000);`;

const SAMPLE_QUERY = `SELECT region,
       date_trunc('month', day) AS month,
       count(*) AS orders,
       round(sum(amount), 2) AS revenue,
       round(median(amount), 2) AS median_order
FROM sales
GROUP BY ALL
ORDER BY month, region
LIMIT 48;`;

function sqlString(s: string) {
  return `'${s.replace(/'/g, "''")}'`;
}

export default function DuckdbPlayground({ t, c }: ToolProps) {
  const [duck, setDuck] = useState<Duck | null>(null);
  const [starting, setStarting] = useState(false);
  const [sql, setSql] = useState(SAMPLE_QUERY);
  const [grid, setGrid] = useState<GridData | null>(null);
  const [info, setInfo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [schema, setSchema] = useState<SchemaTable[]>([]);
  const [running, setRunning] = useState(false);
  const [parquet, setParquet] = useState<Blob | null>(null);
  const [lastSql, setLastSql] = useState("");

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const d = await loadDuckDb();
      setDuck(d);
      await refresh(d);
      return d;
    } catch (e) {
      setError(fmt(t.loadFailed, { msg: e instanceof Error ? e.message : String(e) }));
      return null;
    } finally {
      setStarting(false);
    }
  }

  async function refresh(d: Duck) {
    const res = await d.conn.query(
      "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'main' ORDER BY table_name, ordinal_position",
    );
    const g = arrowToGrid(res);
    const map = new Map<string, SchemaTable>();
    for (const [tn, cn, dt] of g.rows as [string, string, string][]) {
      if (!map.has(tn)) map.set(tn, { name: tn, columns: [] });
      map.get(tn)!.columns.push({ name: cn, type: dt });
    }
    for (const tb of map.values()) {
      try {
        const r = await d.conn.query(`SELECT count(*) AS n FROM "${tb.name.replace(/"/g, '""')}"`);
        tb.rows = Number(arrowToGrid(r).rows[0][0]);
      } catch {
        /* views over missing files */
      }
    }
    setSchema([...map.values()]);
  }

  async function run(text = sql) {
    const d = duck ?? (await start());
    if (!d || !text.trim()) return;
    setRunning(true);
    setError(null);
    setParquet(null);
    const t0 = performance.now();
    try {
      const res = await d.conn.query(text);
      const g = arrowToGrid(res);
      setGrid({ columns: g.columns, rows: g.rows });
      setLastSql(text.trim().replace(/;\s*$/, ""));
      setInfo(fmt(g.truncated ? t.ranTruncated : t.ran, { rows: res.numRows.toLocaleString(), ms: (performance.now() - t0).toFixed(0), max: "200,000" }));
      await refresh(d);
    } catch (e) {
      setGrid(null);
      setInfo("");
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  async function addFiles(files: File[]) {
    const d = duck ?? (await start());
    if (!d) return;
    setError(null);
    const taken = new Set(schema.map((s) => s.name));
    let lastName = "";
    for (const f of files) {
      const ext = (/\.([a-z0-9]+)$/i.exec(f.name)?.[1] ?? "").toLowerCase();
      const name = tableNameFrom(f.name, taken);
      try {
        await d.db.registerFileBuffer(f.name, new Uint8Array(await f.arrayBuffer()));
        const reader = ext === "parquet" ? "read_parquet" : ext === "json" || ext === "ndjson" || ext === "jsonl" ? "read_json_auto" : "read_csv_auto";
        await d.conn.query(`CREATE OR REPLACE TABLE "${name}" AS SELECT * FROM ${reader}(${sqlString(f.name)})`);
        lastName = name;
      } catch (e) {
        setError(fmt(t.fileFailed, { name: f.name, msg: e instanceof Error ? e.message : String(e) }));
      }
    }
    await refresh(d);
    if (lastName) setSql(`SELECT *\nFROM ${lastName}\nLIMIT 100;`);
  }

  async function loadSample() {
    const d = duck ?? (await start());
    if (!d) return;
    try {
      await d.conn.query(SAMPLE_SQL);
      setSql(SAMPLE_QUERY);
      await refresh(d);
      await run(SAMPLE_QUERY);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function exportParquet() {
    if (!duck || !lastSql) return;
    try {
      await duck.conn.query(`COPY (${lastSql}) TO 'nifkit-result.parquet' (FORMAT PARQUET)`);
      const buf: Uint8Array = await duck.db.copyFileToBuffer("nifkit-result.parquet");
      setParquet(new Blob([buf as BlobPart], { type: "application/vnd.apache.parquet" }));
    } catch (e) {
      setError(fmt(t.parquetFailed, { msg: e instanceof Error ? e.message : String(e) }));
    }
  }

  return (
    <div className="space-y-4">
      {!duck && (
        <div className="panel flex flex-wrap items-center gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-primary-light text-brand-primary">
            <Database size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 basis-60">
            <p className="text-sm font-semibold text-text-primary">{t.startTitle}</p>
            <p className="text-xs text-text-tertiary">{fmt(t.startHint, { v: DUCKDB_VERSION })}</p>
          </div>
          <Button onClick={start} isLoading={starting}>
            {t.start}
          </Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.query} htmlFor={EDITOR_ID}>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={loadSample} disabled={starting}>
              <Sparkles size={14} aria-hidden="true" />
              {t.sample}
            </Button>
            <Button size="sm" className="gap-1.5" onClick={() => run()} isLoading={running || starting}>
              <Play size={14} aria-hidden="true" />
              {t.run}
            </Button>
          </PaneHeader>
          <SqlEditor id={EDITOR_ID} value={sql} onChange={setSql} onRun={run} label={t.query} rows={12} />
          <p className="text-xs text-text-tertiary">{t.runHint}</p>
          <ErrorText msg={error} />
          {info && <p className="text-sm text-text-secondary" aria-live="polite">{info}</p>}
        </div>
        <div className="min-w-0 space-y-3">
          <FileDrop compact multiple accept=".csv,.tsv,.txt,.parquet,.json,.ndjson,.jsonl" onFiles={addFiles} c={c} hint={t.dropHint} />
          <SchemaList tables={schema} title={t.tables} empty={t.noTables} rowsLabel={(n) => fmt(t.rowsShort, { n: n.toLocaleString() })} onPick={(s) => insertAtCaret(EDITOR_ID, sql, s, setSql)} />
        </div>
      </div>

      {grid && (
        <>
          <ResultGrid grid={grid} t={t} c={c} name="duckdb-result" />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={exportParquet} disabled={!lastSql}>
              {t.toParquet}
            </Button>
            {parquet && (
              <>
                <DownloadButton data={parquet} filename="result.parquet" c={c} variant="primary" />
                <span className="text-xs text-text-tertiary">{formatBytes(parquet.size)}</span>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
