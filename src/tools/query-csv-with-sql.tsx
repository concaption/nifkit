"use client";
import { useEffect, useRef, useState } from "react";
import type { Database } from "sql.js";
import { Play, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, Field, FileDrop, PaneHeader, fmt, type ToolProps } from "./kit";
import { parseDelimited } from "./_database/delim";
import { ResultGrid } from "./_database/ResultGrid";
import { loadSqlJs, loadTable, quoteIdent, runSql, tableNameFrom, type StatementResult } from "./_database/sqljs";
import { SqlEditor, insertAtCaret } from "./_database/ui";

type Loaded = { name: string; source: string; columns: string[]; types: string[]; rows: number };
const EDITOR_ID = "csvsql-editor";

const SAMPLE = `city,country,population,area_km2
Tokyo,Japan,13960000,2194
Delhi,India,16787941,1484
Shanghai,China,24870895,6341
Sao Paulo,Brazil,12325232,1521
Mexico City,Mexico,9209944,1485
Cairo,Egypt,9539673,3085
Mumbai,India,12442373,603
Beijing,China,21893095,16411
Osaka,Japan,2752412,225
Lagos,Nigeria,15388000,1171`;

export default function QueryCsvWithSql({ t, c }: ToolProps) {
  const db = useRef<Database | null>(null);
  const [tables, setTables] = useState<Loaded[]>([]);
  const [delim, setDelim] = useState("auto");
  const [header, setHeader] = useState(true);
  const [paste, setPaste] = useState("");
  const [sql, setSql] = useState("");
  const [results, setResults] = useState<StatementResult[]>([]);
  const [info, setInfo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => db.current?.close(), []);

  async function getDb() {
    if (!db.current) {
      const SQL = await loadSqlJs();
      db.current = new SQL.Database();
    }
    return db.current;
  }

  async function addText(text: string, source: string) {
    setError(null);
    setBusy(true);
    try {
      const d = await getDb();
      const { rows } = parseDelimited(text, delim === "tab" ? "\t" : delim);
      if (!rows.length) throw new Error(t.emptyCsv);
      const width = Math.max(...rows.map((r) => r.length));
      const head = header ? rows[0] : Array.from({ length: width }, (_, i) => `column_${i + 1}`);
      while (head.length < width) head.push(`column_${head.length + 1}`);
      const data = header ? rows.slice(1) : rows;
      const taken = new Set(tables.map((x) => x.name));
      const name = tableNameFrom(source, taken);
      const { columns, types } = loadTable(d, name, head, data);
      const next = [...tables, { name, source, columns, types, rows: data.length }];
      setTables(next);
      if (!sql.trim()) setSql(`SELECT *\nFROM ${name}\nLIMIT 100;`);
      return name;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function onFiles(files: File[]) {
    for (const f of files) await addText(await f.text(), f.name);
  }

  function remove(name: string) {
    db.current?.run(`DROP TABLE IF EXISTS ${quoteIdent(name)}`);
    setTables((ts) => ts.filter((x) => x.name !== name));
  }

  function run(text = sql) {
    if (!db.current || !text.trim()) return;
    setError(null);
    const t0 = performance.now();
    try {
      const { results: r, changes } = runSql(db.current, text);
      setResults(r);
      setInfo(fmt(r.length ? t.ranRows : t.ranChanges, { n: r.length, changes, ms: (performance.now() - t0).toFixed(1) }));
    } catch (e) {
      setResults([]);
      setInfo("");
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <FileDrop multiple accept=".csv,.tsv,.txt,text/csv" onFiles={onFiles} c={c} hint={t.dropHint} sample={() => [new File([SAMPLE], "cities.csv", { type: "text/csv" })]} />
        <div className="min-w-0">
          <PaneHeader label={t.pasteLabel} htmlFor="csvsql-paste">
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              disabled={!paste.trim() || busy}
              onClick={async () => {
                if (await addText(paste, `pasted_${tables.length + 1}`)) setPaste("");
              }}
            >
              <Plus size={14} aria-hidden="true" />
              {t.addTable}
            </Button>
          </PaneHeader>
          <textarea id="csvsql-paste" className="code-field" rows={7} value={paste} onChange={(e) => setPaste(e.target.value)} spellCheck={false} dir="ltr" placeholder={"id,name\n1,Ada"} />
        </div>
      </div>

      <div className="panel flex flex-wrap items-end gap-4">
        <Select
          label={t.delimiter}
          size="sm"
          value={delim}
          onChange={setDelim}
          options={[
            { value: "auto", label: t.auto },
            { value: ",", label: t.comma },
            { value: ";", label: t.semicolon },
            { value: "tab", label: t.tab },
            { value: "|", label: t.pipe },
          ]}
        />
        <Check label={t.hasHeader} v={header} set={setHeader} />
        <p className="text-xs text-text-tertiary">{t.optionsNote}</p>
      </div>

      {tables.length > 0 && (
        <div className="panel space-y-2">
          <p className="text-sm font-semibold text-text-primary">{t.tables}</p>
          <ul className="divide-y divide-border">
            {tables.map((tb) => (
              <li key={tb.name} className="flex flex-wrap items-center gap-2 py-2">
                <button type="button" className="font-mono text-sm font-medium text-brand-primary hover:underline" dir="ltr" onClick={() => insertAtCaret(EDITOR_ID, sql, tb.name, setSql)}>
                  {tb.name}
                </button>
                <span className="text-xs text-text-tertiary">{fmt(t.tableInfo, { rows: tb.rows.toLocaleString(), cols: tb.columns.length, file: tb.source })}</span>
                <div className="flex min-w-0 flex-1 flex-wrap gap-1" dir="ltr">
                  {tb.columns.map((col, i) => (
                    <button key={col} type="button" onClick={() => insertAtCaret(EDITOR_ID, sql, /^[a-z_][a-z0-9_]*$/i.test(col) ? col : quoteIdent(col), setSql)} className="rounded-md border border-border bg-surface-section px-1.5 py-0.5 font-mono text-[11px] text-text-secondary hover:border-border-hover">
                      {col} <span className="text-text-muted">{tb.types[i]}</span>
                    </button>
                  ))}
                </div>
                <IconButton label={fmt(t.removeTable, { name: tb.name })} size="sm" variant="ghost" onClick={() => remove(tb.name)}>
                  <Trash2 size={14} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="min-w-0 space-y-3">
        <PaneHeader label={t.query} htmlFor={EDITOR_ID}>
          <Button size="sm" onClick={() => run()} disabled={!tables.length} className="gap-1.5">
            <Play size={14} aria-hidden="true" />
            {t.run}
          </Button>
        </PaneHeader>
        <SqlEditor id={EDITOR_ID} value={sql} onChange={setSql} onRun={run} label={t.query} rows={8} placeholder={t.queryPlaceholder} />
        <p className="text-xs text-text-tertiary">{t.runHint}</p>
        <ErrorText msg={error} />
        {info && <p className="text-sm text-text-secondary" aria-live="polite">{info}</p>}
      </div>

      {results.map((r, i) => (
        <ResultGrid key={i} grid={r} t={t} c={c} name={`query-result-${i + 1}`} title={results.length > 1 ? `#${i + 1}` : undefined} />
      ))}
    </div>
  );
}
