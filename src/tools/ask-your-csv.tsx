"use client";
import { useEffect, useRef, useState } from "react";
import type { Database } from "sql.js";
import { FileSpreadsheet, Play } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, ChipGroup, ErrorText, Field, FileDrop, fmt, formatBytes, Panel, Segmented, type ToolProps } from "./kit";
import { parseDelimited } from "./_database/delim";
import { ResultGrid, type GridData } from "./_database/ResultGrid";
import { inferColumnTypes, loadSqlJs, loadTable, runSql } from "./_database/sqljs";
import { Chat, type Msg } from "./_tk-ai/Chat";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { parseJsonReply } from "./_tk-ai/gemini";
import { RunBar, useCtrlEnter, useRunner } from "./_tk-ai/ui";

const TABLE = "data";
const SAMPLE_ROWS = 5;
/** Whole-file mode limit: what we are willing to paste into one request. */
const FULL_MAX = 400_000;
const SAMPLE_CSV = `date,region,product,units,unit_price,customer_type
2026-01-04,North,Espresso Machine,3,249.00,Business
2026-01-05,South,Grinder,7,89.50,Consumer
2026-01-09,West,Espresso Machine,1,249.00,Consumer
2026-01-12,North,Milk Frother,12,29.99,Consumer
2026-01-15,East,Grinder,4,89.50,Business
2026-02-02,West,Milk Frother,9,29.99,Consumer
2026-02-03,North,Grinder,2,89.50,Consumer
2026-02-11,South,Espresso Machine,5,249.00,Business
2026-02-19,East,Milk Frother,15,29.99,Business
2026-02-24,West,Grinder,6,89.50,Consumer
2026-03-01,North,Espresso Machine,4,249.00,Business
2026-03-07,South,Milk Frother,8,29.99,Consumer
2026-03-14,East,Espresso Machine,2,249.00,Consumer
2026-03-21,West,Grinder,11,89.50,Business
2026-03-28,North,Milk Frother,6,29.99,Consumer`;

type Table = { name: string; size: number; header: string[]; types: string[]; rows: string[][]; raw: string };
type Mode = "sql" | "full";

export default function AskYourCsv({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const db = useRef<Database | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("sql");
  const [withRows, setWithRows] = useState(true);
  const [q, setQ] = useState("");
  const [sql, setSql] = useState("");
  const [why, setWhy] = useState("");
  const [grid, setGrid] = useState<GridData | null>(null);
  const [sqlErr, setSqlErr] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [pending, setPending] = useState<string | null>(null);
  useEffect(() => () => db.current?.close(), []);

  async function open(files: File[]) {
    const f = files[0];
    if (!f) return;
    setLoadErr(null);
    try {
      const raw = await f.text();
      const { rows } = parseDelimited(raw, "auto");
      const [header, ...data] = rows.filter((r) => r.some((x) => x.trim()));
      if (!header || !data.length) throw new Error(t.emptyCsv);
      const SQL = await loadSqlJs();
      db.current?.close();
      const d = new SQL.Database();
      loadTable(d, TABLE, header, data);
      db.current = d;
      const cols = d.exec(`PRAGMA table_info(${TABLE})`)[0]?.values.map((v) => String(v[1])) ?? header;
      setTable({ name: f.name, size: f.size, header: cols, types: inferColumnTypes(data, cols.length), rows: data, raw });
      setGrid(null);
      setSql("");
      setWhy("");
      setMsgs([]);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : String(e));
    }
  }

  function exec(s: string) {
    if (!db.current) return;
    setSqlErr(null);
    try {
      const { results } = runSql(db.current, s);
      const last = results[results.length - 1];
      setGrid(last ? { columns: last.columns, rows: last.rows } : { columns: [], rows: [] });
    } catch (e) {
      setGrid(null);
      setSqlErr(fmt(t.sqlFail, { msg: e instanceof Error ? e.message : String(e) }));
    }
  }

  const schemaText = table ? `CREATE TABLE ${TABLE} (\n${table.header.map((h, i) => `  "${h.replace(/"/g, '""')}" ${table.types[i]}`).join(",\n")}\n); -- ${table.rows.length} rows` : "";
  const sampleText = table ? [table.header.join(","), ...table.rows.slice(0, SAMPLE_ROWS).map((r) => r.join(","))].join("\n") : "";
  const tooBig = !!table && table.raw.length > FULL_MAX;

  async function askSql() {
    if (!table || !q.trim()) return;
    const r = await run.go((signal) =>
      ai.run({
        system: `You write one SQLite SELECT query that answers the user's question about the table below. Use only its columns, quote column names with double quotes, and never modify data. Put the query in sql and one short sentence on what it does in explanation. Reply in JSON.`,
        prompt: `${schemaText}${withRows ? `\n\nFirst ${SAMPLE_ROWS} rows:\n${sampleText}` : ""}\n\nQuestion: ${q.trim()}`,
        schema: { type: "object", properties: { sql: { type: "string" }, explanation: { type: "string" } }, required: ["sql"] },
        temperature: 0.1,
        signal,
      }),
    );
    if (r == null) return;
    try {
      const j = parseJsonReply<{ sql: string; explanation?: string }>(r);
      const s = String(j.sql || "").replace(/^```\w*\n?|```$/g, "").trim();
      setSql(s);
      setWhy(j.explanation ?? "");
      exec(s);
    } catch {
      run.setErr(t.gErrJson);
    }
  }
  const ref = useCtrlEnter(askSql);

  async function askFull(question: string) {
    if (!table) return;
    const history = msgs.slice(-6);
    setMsgs((m) => [...m, { role: "user", text: question }]);
    setPending("");
    const r = await run.go((signal) =>
      ai.run({
        system: "You answer questions about the CSV data you are given. Base every number on the data; say when the data cannot answer. Be concise. Answer in the language of the question.",
        prompt: `File "${table.name}":\n${table.raw.slice(0, FULL_MAX)}\n\nQuestion: ${question}`,
        history,
        temperature: 0.2,
        signal,
        onText: setPending,
      }),
    );
    setPending(null);
    if (r != null) setMsgs((m) => [...m, { role: "model", text: r.trim() }]);
    else setMsgs((m) => (m[m.length - 1]?.role === "user" ? m.slice(0, -1) : m));
  }

  const suggestions = [t.q1, t.q2, t.q3, t.q4];

  return (
    <div className="space-y-4" ref={ref}>
      <AiEngine ai={ai} t={t} c={c} />
      {!table ? (
        <>
          <FileDrop accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" onFiles={open} c={c} sample={() => [new File([SAMPLE_CSV], "coffee-sales.csv", { type: "text/csv" })]} sampleLabel={c.trySample} />
          <ErrorText msg={loadErr} />
        </>
      ) : (
        <>
          <Panel className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <FileSpreadsheet size={20} aria-hidden="true" className="shrink-0 text-brand-primary" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium text-text-primary" dir="auto">
                  {table.name}
                </p>
                <p className="text-xs text-text-tertiary">{fmt(t.tableInfo, { rows: table.rows.length.toLocaleString(), cols: table.header.length, size: formatBytes(table.size) })}</p>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={() => setTable(null)} disabled={run.busy}>
                {c.change}
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5" dir="ltr">
              {table.header.map((h, i) => (
                <span key={i} className="rounded-md bg-surface-section px-2 py-0.5 font-mono text-xs text-text-secondary">
                  {h} <span className="text-text-muted">{table.types[i].toLowerCase()}</span>
                </span>
              ))}
            </div>
          </Panel>

          <div className="space-y-2">
            <Segmented
              label={t.mode}
              showLabel
              value={mode}
              onChange={setMode}
              options={[
                { value: "sql", label: t.modeSql },
                { value: "full", label: t.modeFull },
              ]}
            />
            <p className="text-xs text-text-tertiary">{mode === "sql" ? (withRows ? fmt(t.sendsSchemaRows, { n: SAMPLE_ROWS }) : t.sendsSchema) : tooBig ? fmt(t.sendsFullCut, { n: formatBytes(FULL_MAX) }) : t.sendsFull}</p>
            {mode === "sql" && <Check label={fmt(t.withRows, { n: SAMPLE_ROWS })} v={withRows} set={setWithRows} />}
          </div>

          {mode === "sql" ? (
            <>
              <Field label={t.ask} htmlFor="csv-q">
                <textarea
                  id="csv-q"
                  className="field min-h-11 resize-y [field-sizing:content]"
                  dir="auto"
                  rows={2}
                  value={q}
                  placeholder={t.askPh}
                  onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      askSql();
                    }
                  }}
                />
              </Field>
              <ChipGroup size="sm" label={t.suggest} showLabel options={suggestions.map((s, i) => ({ value: String(i), label: s }))} onPick={(v) => setQ(suggestions[+v])} />
              <RunBar ai={ai} t={t} label={t.answer} busy={run.busy} disabled={!q.trim()} onRun={askSql} onStop={run.stop} />
              <ErrorText msg={run.err} />
              {sql && (
                <div className="space-y-2">
                  <Field label={t.query} htmlFor="csv-sql" hint={why || t.queryHint}>
                    <textarea id="csv-sql" className="code-field resize-y [field-sizing:content]" dir="ltr" spellCheck={false} rows={3} value={sql} onChange={(e) => setSql(e.target.value)} />
                  </Field>
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => exec(sql)}>
                    <Play size={14} aria-hidden="true" />
                    {t.runAgain}
                  </Button>
                </div>
              )}
              <ErrorText msg={sqlErr} />
              {grid && <ResultGrid grid={grid} t={t} c={c} name="answer" />}
            </>
          ) : (
            <>
              <Chat t={t} c={c} msgs={msgs} pending={pending} busy={run.busy} disabled={!ai.ready} suggestions={suggestions} onSend={askFull} onStop={run.stop} onClear={() => setMsgs([])} filename="csv-answers.md" />
              <ErrorText msg={run.err} />
            </>
          )}
        </>
      )}
    </div>
  );
}
