"use client";
import { useEffect, useRef, useState } from "react";
import type { Database, QueryExecResult, SqlJsStatic } from "sql.js";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Tabs } from "@/components/ui/Tabs";
import { ChevronLeft, ChevronRight, Play, Table } from "@/components/icons";
import { DataTable, DownloadButton, EmptyState, ErrorText, FileDrop, Panel, PaneHeader, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { FileLine, cell, jsonReplacer, toCsv } from "./_files-2/ui";

const SQLJS_VERSION = "1.15.2";
let sqlJs: Promise<SqlJsStatic> | null = null;
function loadSqlJs() {
  sqlJs ??= import("sql.js").then((m) => m.default({ locateFile: (f) => `https://cdn.jsdelivr.net/npm/sql.js@${SQLJS_VERSION}/dist/${f}` }));
  sqlJs.catch(() => (sqlJs = null));
  return sqlJs;
}

type Obj = { name: string; type: string; sql: string; rows: number | null };
const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
const PAGE = 100;

function ResultTable({ r, onSort, sort }: { r: QueryExecResult; onSort?: (col: string) => void; sort?: { col: string; desc: boolean } | null }) {
  type Row = QueryExecResult["values"][number];
  return (
    <DataTable
      dense
      maxHeight="32.5rem"
      rows={r.values}
      columns={r.columns.map((col, j) => ({
        key: `${j}`,
        header: onSort ? (
          <button type="button" className="rounded-sm font-medium transition-colors hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none" onClick={() => onSort(col)}>
            {col}
            {sort?.col === col ? (sort.desc ? " ↓" : " ↑") : ""}
          </button>
        ) : (
          col
        ),
        render: (row: Row) => {
          const v = row[j];
          return (
            <span className={`block max-w-[420px] truncate font-mono text-[13px] ${v === null ? "italic text-text-muted" : ""}`} dir="auto" title={typeof v === "string" && v.length > 60 ? v.slice(0, 2000) : undefined}>
              {v === null ? "NULL" : cell(v, 300)}
            </span>
          );
        },
      }))}
    />
  );
}

export default function SqliteViewer({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [objs, setObjs] = useState<Obj[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ col: string; desc: boolean } | null>(null);
  const [browse, setBrowse] = useState<QueryExecResult | null>(null);
  const [sql, setSql] = useState("");
  const [res, setRes] = useState<{ r: QueryExecResult[]; ms: number; changed: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [qErr, setQErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("browse");
  const [dirty, setDirty] = useState(false);
  const db = useRef<Database | null>(null);

  useEffect(() => () => db.current?.close(), []);

  function refresh() {
    const d = db.current!;
    const r = d.exec("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY type, name");
    const list: Obj[] = (r[0]?.values ?? []).map(([name, type, s]) => {
      let rows: number | null = null;
      try {
        rows = Number(d.exec(`SELECT COUNT(*) FROM ${q(String(name))}`)[0].values[0][0]);
      } catch {}
      return { name: String(name), type: String(type), sql: String(s ?? ""), rows };
    });
    setObjs(list);
    return list;
  }

  async function open(f: File | null) {
    setErr(null);
    setBusy(true);
    try {
      const SQL = await loadSqlJs();
      db.current?.close();
      if (f) {
        const b = new Uint8Array(await f.arrayBuffer());
        if (new TextDecoder().decode(b.subarray(0, 15)) !== "SQLite format 3") throw new Error(t.notSqlite);
        db.current = new SQL.Database(b);
      } else db.current = new SQL.Database();
      setFile(f ?? new File([], "new.sqlite"));
      const list = refresh();
      setSel(list[0]?.name ?? null);
      setPage(0);
      setSort(null);
      setRes(null);
      setDirty(false);
      setSql(list[0] ? `SELECT * FROM ${q(list[0].name)} LIMIT 50;` : "CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, created TEXT DEFAULT CURRENT_TIMESTAMP);\nINSERT INTO notes (title) VALUES ('hello'), ('world');\nSELECT * FROM notes;");
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(/fetch|wasm|import/i.test(m) ? t.loadFailed : m);
      setFile(null);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!db.current || !sel) return setBrowse(null);
    try {
      const order = sort ? ` ORDER BY ${q(sort.col)} ${sort.desc ? "DESC" : "ASC"}` : "";
      const r = db.current.exec(`SELECT * FROM ${q(sel)}${order} LIMIT ${PAGE} OFFSET ${page * PAGE}`);
      const cols = db.current.exec(`PRAGMA table_info(${q(sel)})`)[0]?.values.map((v) => String(v[1])) ?? [];
      setBrowse(r[0] ?? { columns: cols, values: [] });
    } catch (e) {
      setBrowse(null);
      setErr(e instanceof Error ? e.message : String(e));
    }
  }, [sel, page, sort, objs]);

  function run() {
    if (!db.current || !sql.trim()) return;
    setQErr(null);
    const t0 = performance.now();
    try {
      const r = db.current.exec(sql);
      const changed = db.current.getRowsModified();
      setRes({ r, ms: performance.now() - t0, changed });
      if (/\b(insert|update|delete|create|drop|alter|replace)\b/i.test(sql)) (setDirty(true), refresh());
    } catch (e) {
      setRes(null);
      setQErr(e instanceof Error ? e.message : String(e));
    }
  }

  const cur = objs.find((o) => o.name === sel);
  const pages = cur?.rows ? Math.ceil(cur.rows / PAGE) : 1;
  const last = res?.r[res.r.length - 1];
  const schema = db.current && sel ? db.current.exec(`PRAGMA table_info(${q(sel)})`)[0] : undefined;
  const idx = db.current && sel ? db.current.exec(`SELECT name, sql FROM sqlite_master WHERE type='index' AND tbl_name=${`'${sel.replace(/'/g, "''")}'`}`)[0] : undefined;

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".db,.sqlite,.sqlite3,.db3,.s3db,.sl3,application/vnd.sqlite3,application/x-sqlite3" compact={!!file} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      {!file && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" isLoading={busy} onClick={() => open(null)}>{t.newDb}</Button>
          <span className="text-xs text-text-tertiary">{t.engineNote}</span>
        </div>
      )}
      {busy && <p className="text-sm text-text-secondary">{t.loading}</p>}
      <ErrorText msg={err} />
      {file && db.current && (
        <>
          <FileLine name={file.name} size={formatBytes(file.size)} />
          <Stats>
            <Stat label={t.tables} value={objs.filter((o) => o.type === "table").length} />
            <Stat label={t.views} value={objs.filter((o) => o.type === "view").length} />
            <Stat label={t.totalRows} value={objs.filter((o) => o.type === "table").reduce((a, o) => a + (o.rows ?? 0), 0).toLocaleString()} />
            <Stat label={t.status} value={dirty ? t.modified : t.unchanged} />
          </Stats>
          <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
            <Panel className="max-h-[640px] space-y-1 overflow-auto p-2 lg:self-start">
              {objs.length === 0 && <EmptyState bare compact icon={null} title={t.noTables} />}
              {objs.map((o) => (
                <button key={o.name} type="button" onClick={() => (setSel(o.name), setPage(0), setSort(null), setTab("browse"))} aria-current={sel === o.name || undefined} className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-sm transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11 ${sel === o.name ? "bg-brand-primary/10 text-brand-primary-ink dark:text-brand-primary" : "text-text-primary hover:bg-surface-section"}`}>
                  <Table size={14} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px]" dir="ltr">{o.name}</span>
                  <span className="text-xs tabular-nums text-text-tertiary">{o.type === "view" ? t.view : o.rows?.toLocaleString()}</span>
                </button>
              ))}
            </Panel>
            <div className="min-w-0 space-y-3">
              <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "browse", label: t.browse }, { id: "schema", label: t.schema }, { id: "sql", label: t.query }]} />
              {tab === "browse" && sel && browse && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm text-text-secondary">{fmt(t.rowsRange, { from: (page * PAGE + 1).toLocaleString(), to: Math.min((page + 1) * PAGE, cur?.rows ?? 0).toLocaleString(), total: (cur?.rows ?? 0).toLocaleString() })}</span>
                    <div className="flex items-center gap-1">
                      <IconButton label={t.prev} variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={15} className="rtl:rotate-180" /></IconButton>
                      <span className="px-2 text-xs tabular-nums text-text-secondary">{page + 1} / {pages}</span>
                      <IconButton label={t.next} variant="secondary" size="sm" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={15} className="rtl:rotate-180" /></IconButton>
                      <Button size="sm" variant="secondary" onClick={() => {
                        const all = db.current!.exec(`SELECT * FROM ${q(sel)}`)[0];
                        if (all) download(toCsv(all.columns, all.values), `${sel}.csv`, "text/csv");
                      }}>CSV</Button>
                    </div>
                  </div>
                  <ResultTable r={browse} sort={sort} onSort={(col) => (setSort(sort?.col === col ? { col, desc: !sort.desc } : { col, desc: false }), setPage(0))} />
                </>
              )}
              {tab === "schema" && cur && (
                <div className="space-y-3">
                  <pre className="overflow-auto whitespace-pre-wrap subpanel font-mono text-[13px] text-text-primary" dir="ltr">{cur.sql}{idx ? "\n\n" + idx.values.map((v) => v[1] ?? `-- ${v[0]} (auto)`).join(";\n") + ";" : ""}</pre>
                  {schema && <ResultTable r={schema} />}
                </div>
              )}
              {tab === "sql" && (
                <div className="space-y-3">
                  <div>
                    <PaneHeader label={t.query} htmlFor="sqlv-q">
                      <Button size="sm" variant="primary" className="gap-1.5" onClick={run} disabled={!sql.trim()}>
                        <Play size={15} aria-hidden="true" />
                        {t.run}
                      </Button>
                    </PaneHeader>
                    <textarea id="sqlv-q" className="code-field min-h-36" dir="ltr" value={sql} onChange={(e) => setSql(e.target.value)} spellCheck={false} onKeyDown={(e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && (e.preventDefault(), run())} />
                    <p className="mt-1 text-xs text-text-tertiary">{t.runHint}</p>
                  </div>
                  <ErrorText msg={qErr} />
                  {res && (
                    <>
                      <p className="text-sm text-text-secondary">{fmt(t.ran, { ms: res.ms.toFixed(1), rows: last?.values.length ?? 0, changed: res.changed })}</p>
                      {last && (
                        <>
                          <div className="flex gap-2">
                            <DownloadButton data={toCsv(last.columns, last.values)} filename="query.csv" type="text/csv" c={c} label="CSV" />
                            <DownloadButton data={JSON.stringify(last.values.map((r) => Object.fromEntries(r.map((v, i) => [last.columns[i], v]))), jsonReplacer, 2)} filename="query.json" type="application/json" c={c} label="JSON" />
                          </div>
                          <ResultTable r={{ columns: last.columns, values: last.values.slice(0, 1000) }} />
                          {last.values.length > 1000 && <p className="text-xs text-text-tertiary">{fmt(t.firstRows, { n: 1000 })}</p>}
                        </>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant={dirty ? "primary" : "secondary"} onClick={() => download(new Blob([db.current!.export() as BlobPart]), `${baseName(file.name) || "database"}${dirty ? "-edited" : ""}.sqlite`, "application/vnd.sqlite3")}>
              {t.saveDb}
            </Button>
            <span className="text-xs text-text-tertiary">{t.saveHint}</span>
          </div>
        </>
      )}
    </div>
  );
}
