"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Database } from "sql.js";
import { Play, RotateCcw, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { DownloadButton, ErrorText, FileDrop, PaneHeader, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { ResultGrid } from "./_database/ResultGrid";
import { SAMPLE_DB, SAMPLE_QUERY } from "./_database/sample";
import { loadSqlJs, runSql, schemaOf, type StatementResult, type TableInfo } from "./_database/sqljs";
import { SchemaList, SqlEditor, insertAtCaret } from "./_database/ui";

const EDITOR_ID = "sqlpg-editor";

export default function SqlPlayground({ t, c }: ToolProps) {
  const db = useRef<Database | null>(null);
  const [ready, setReady] = useState(false);
  const [sql, setSql] = useState(SAMPLE_QUERY);
  const [results, setResults] = useState<StatementResult[]>([]);
  const [info, setInfo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [schema, setSchema] = useState<TableInfo[]>([]);
  const [source, setSource] = useState(t.sourceSample);
  const [exported, setExported] = useState<Blob | null>(null);

  const refresh = useCallback(() => {
    if (db.current) setSchema(schemaOf(db.current));
    setExported(null);
  }, []);

  const open = useCallback(
    async (data?: Uint8Array, sample = true, label = "") => {
      setError(null);
      try {
        const SQL = await loadSqlJs();
        db.current?.close();
        db.current = new SQL.Database(data);
        if (!data && sample) db.current.run(SAMPLE_DB);
        setResults([]);
        setInfo("");
        setSource(label || (sample && !data ? t.sourceSample : t.sourceEmpty));
        setReady(true);
        refresh();
      } catch (e) {
        setError(fmt(t.loadFailed, { msg: e instanceof Error ? e.message : String(e) }));
      }
    },
    [refresh, t],
  );

  useEffect(() => {
    open();
    return () => {
      db.current?.close();
      db.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function run(text = sql) {
    if (!db.current || !text.trim()) return;
    setError(null);
    const t0 = performance.now();
    try {
      const { results: r, changes } = runSql(db.current, text);
      const ms = performance.now() - t0;
      setResults(r);
      setInfo(fmt(r.length ? t.ranRows : t.ranChanges, { n: r.length, changes, ms: ms.toFixed(1) }));
    } catch (e) {
      setResults([]);
      setInfo("");
      setError(e instanceof Error ? e.message : String(e));
    }
    refresh();
  }

  async function openFile(files: File[]) {
    const f = files[0];
    if (!f) return;
    const buf = new Uint8Array(await f.arrayBuffer());
    const head = new TextDecoder().decode(buf.slice(0, 15));
    if (head !== "SQLite format 3") {
      // Not a database file: treat it as a .sql script.
      const text = new TextDecoder().decode(buf);
      await open(undefined, false, f.name);
      try {
        db.current?.run(text);
        refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
      return;
    }
    await open(buf, false, `${f.name} (${formatBytes(f.size)})`);
  }

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-2">
        <Button onClick={() => run()} disabled={!ready} className="gap-1.5">
          <Play size={15} aria-hidden="true" />
          {t.run}
        </Button>
        <span className="text-xs text-text-tertiary">{t.runHint}</span>
        <div className="ms-auto flex flex-wrap gap-1.5">
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => open()}>
            <RotateCcw size={14} aria-hidden="true" />
            {t.sampleDb}
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => open(undefined, false)}>
            <Trash2 size={14} aria-hidden="true" />
            {t.emptyDb}
          </Button>
          <DownloadButton
            data={exported}
            filename={`${baseName(source.split(" (")[0] || "database") || "database"}.sqlite`}
            c={c}
            label={t.exportDb}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.query} htmlFor={EDITOR_ID}>
            <Button size="sm" variant="ghost" onClick={() => setSql("")} disabled={!sql}>
              {c.clear}
            </Button>
          </PaneHeader>
          <SqlEditor id={EDITOR_ID} value={sql} onChange={setSql} onRun={run} label={t.query} rows={12} placeholder="SELECT * FROM employees;" />
          {!ready && !error && (
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Spinner size="sm" />
              {t.loading}
            </p>
          )}
          <ErrorText msg={error} />
          {info && <p className="text-sm text-text-secondary" aria-live="polite">{info}</p>}
        </div>
        <div className="min-w-0 space-y-3">
          <SchemaList tables={schema} title={fmt(t.schema, { name: source })} empty={t.noTables} rowsLabel={(n) => fmt(t.rowsShort, { n })} onPick={(s) => insertAtCaret(EDITOR_ID, sql, s, setSql)} />
          <FileDrop compact accept=".sqlite,.sqlite3,.db,.db3,.sql" onFiles={openFile} c={c} hint={t.openHint} />
        </div>
      </div>

      {results.map((r, i) => (
        <ResultGrid key={i} grid={r} t={t} c={c} name={`result-${i + 1}`} title={results.length > 1 ? `#${i + 1}` : undefined} />
      ))}
      <ExportHelper db={db} ready={ready} setExported={setExported} exported={exported} />
    </div>
  );
}

/** Keeps a fresh export Blob ready (export is cheap, but only rebuild when the DB changed). */
function ExportHelper({ db, ready, exported, setExported }: { db: React.RefObject<Database | null>; ready: boolean; exported: Blob | null; setExported: (b: Blob) => void }) {
  useEffect(() => {
    if (!ready || exported || !db.current) return;
    const id = setTimeout(() => {
      if (db.current) setExported(new Blob([db.current.export() as BlobPart], { type: "application/vnd.sqlite3" }));
    }, 300);
    return () => clearTimeout(id);
  }, [db, ready, exported, setExported]);
  return null;
}
