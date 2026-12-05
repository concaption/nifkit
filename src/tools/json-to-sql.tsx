"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, ErrorText, Output, PaneHeader, Panel, fmt, type ToolProps } from "./kit";
import { parseJsonOr } from "./_data/json";
import { buildSql, columnFromValues, sqlName } from "./_data/sql";
import { ColumnEditor, SqlControls, useSqlOpts } from "./_data/sqlui";
import { ClearOrExample, DropTextarea, OpenFileButton, useDeferredText } from "./_data/ui";

const SAMPLE = JSON.stringify(
  [
    { id: 1, name: "Ada Lovelace", email: "ada@example.com", active: true, joined: "2024-03-01", address: { city: "London", zip: "N1" }, tags: ["admin"] },
    { id: 2, name: "Linus O'Neil", email: "linus@example.com", active: false, joined: "2024-04-12", address: { city: "Helsinki", zip: null }, tags: [] },
    { id: 3, name: "Grace Hopper", email: null, active: true, joined: "2024-05-30", score: 91.5 },
  ],
  null,
  2,
);

/** Find the records: an array of objects, one object, an array under a key, or NDJSON. */
function records(text: string, invalid: string, notArray: string): Record<string, unknown>[] {
  let data: unknown;
  try {
    data = parseJsonOr(text, invalid);
  } catch (e) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length > 1) {
      try {
        data = lines.map((l) => JSON.parse(l));
      } catch {
        throw e;
      }
    } else throw e;
  }
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const arr = Object.values(data).find((v) => Array.isArray(v) && v.length && v.every((x) => x && typeof x === "object" && !Array.isArray(x)));
    data = arr ?? [data];
  }
  if (!Array.isArray(data)) throw new Error(notArray);
  return data.map((x) => (x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : { value: x }));
}

export default function JsonToSql({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [file, setFile] = useState<string | null>(null);
  const [flat, setFlat] = useState(true);
  const s = useSqlOpts("users");
  const { set } = s;
  useEffect(() => {
    if (file) set({ table: sqlName(file) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);
  const deferred = useDeferredText(text);
  const parsed = useMemo(() => {
    if (!deferred.trim()) return { recs: [] as Record<string, unknown>[], error: null as string | null };
    try {
      const recs = records(deferred, t.invalidAt, t.notArray);
      return { recs: flat ? recs.map(flattenObjects) : recs, error: null };
    } catch (e) {
      return { recs: [], error: e instanceof Error ? e.message : String(e) };
    }
  }, [deferred, flat, t.invalidAt, t.notArray]);
  const keys = useMemo(() => [...new Set(parsed.recs.flatMap((r) => Object.keys(r)))], [parsed.recs]);
  const inferred = useMemo(() => keys.map((k) => columnFromValues(k, parsed.recs.map((r) => r[k]))), [keys, parsed.recs]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cols = useMemo(() => s.apply(inferred), [inferred, s.clean, s.over]);
  const rows = useMemo(() => parsed.recs.map((r) => keys.map((k) => r[k])), [parsed.recs, keys]);
  const sql = useMemo(() => (cols.length ? buildSql(cols, rows, s.o) : ""), [cols, rows, s.o]);
  return (
    <div className="space-y-4">
      <Panel>
        <PaneHeader label={t.json}>
          <OpenFileButton label={t.openFile} accept=".json,.ndjson,.jsonl,application/json" onText={(x, f) => (setText(x), setFile(f.name.replace(/\.[^.]+$/, "")))} />
          <ClearOrExample empty={!text} sample={SAMPLE} t={t} c={c} onClear={() => setText("")} onSample={() => (setText(SAMPLE), setFile(null))} />
        </PaneHeader>
        <DropTextarea className="min-h-48" value={text} onChange={setText} label={t.json} dir="ltr" onFile={(x, f) => (setText(x), setFile(f.name.replace(/\.[^.]+$/, "")))} />
        <ErrorText msg={parsed.error} />
      </Panel>
      <Panel className="space-y-3">
        <SqlControls s={s} t={t} />
        <Check label={t.flatten} v={flat} set={setFlat} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <Panel className="min-w-0">
          <ColumnEditor s={s} cols={cols} t={t} />
        </Panel>
        <Panel className="min-w-0 space-y-2">
          <Output c={c} label={t.sql} value={sql} rows={16} filename={`${s.o.table || "data"}.sql`} />
          {rows.length > 0 && <p className="text-xs text-text-tertiary">{fmt(t.summary, { rows: rows.length, n: Math.ceil(rows.length / Math.max(1, s.o.batch)) })}</p>}
        </Panel>
      </div>
    </div>
  );
}

/** Nested objects become address_city style columns; arrays stay whole and are stored as JSON text. */
function flattenObjects(rec: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  const walk = (o: Record<string, unknown>, p: string, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      const key = p ? `${p}_${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v) && depth < 8 && Object.keys(v).length) walk(v as Record<string, unknown>, key, depth + 1);
      else out[key] = v;
    }
  };
  walk(rec, "", 0);
  return out;
}
