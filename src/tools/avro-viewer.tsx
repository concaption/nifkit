"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { ChevronLeft, ChevronRight, Download } from "@/components/icons";
import { CopyButton, ErrorText, FileDrop, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { FileLine, KV, TableBox, cell, jsonReplacer, td, th, toCsv } from "./_files-2/ui";
import { AvroError, SUPPORTED_CODECS, columnsOf, openAvro, readRecords, typeLabel, type AvroFile, type SchemaObj } from "./_files-2/avro";

const MAX_BYTES = 1024 * 1024 * 1024;

export default function AvroViewer({ t, c }: ToolProps) {
  const [name, setName] = useState("");
  const [size, setSize] = useState(0);
  const [file, setFile] = useState<AvroFile | null>(null);
  const [rows, setRows] = useState<unknown[] | null>(null);
  const [page, setPage] = useState(0);
  const [per, setPer] = useState("100");
  const [tab, setTab] = useState("data");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function message(e: unknown) {
    if (e instanceof AvroError) {
      if (e.code === "magic") return t.notAvro;
      if (e.code === "noschema") return t.noSchema;
      if (e.code === "codec") return fmt(t.codec, { codec: e.message, list: SUPPORTED_CODECS.join(", ") });
    }
    return fmt(t.readError, { msg: e instanceof Error ? e.message : String(e) });
  }

  async function open(f: File) {
    setName(f.name);
    setSize(f.size);
    setFile(null);
    setRows(null);
    setErr(null);
    setPage(0);
    if (f.size > MAX_BYTES) return setErr(t.tooBig);
    setBusy(true);
    try {
      setFile(openAvro(new Uint8Array(await f.arrayBuffer())));
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }

  const n = Number(per);
  const total = file?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / n));
  const columns = useMemo(() => (file ? columnsOf(file) : []), [file]);
  const isRecord = columns.length > 1 || columns[0] !== "value";

  useEffect(() => {
    if (!file) return;
    let live = true;
    setBusy(true);
    readRecords(file, page * n, (page + 1) * n)
      .then((r) => live && setRows(r))
      .catch((e) => live && setErr(message(e)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, page, n]);

  const asRow = (r: unknown) => (isRecord ? (r as Record<string, unknown>) : { value: r });

  async function exportAll(kind: "json" | "ndjson" | "csv") {
    if (!file) return;
    setBusy(true);
    try {
      const all = await readRecords(file, 0, total);
      const base = baseName(name);
      if (kind === "json") download(JSON.stringify(all, jsonReplacer, 2), `${base}.json`, "application/json");
      else if (kind === "ndjson") download(all.map((r) => JSON.stringify(r, jsonReplacer)).join("\n"), `${base}.ndjson`, "application/x-ndjson");
      else download(toCsv(columns, all.map((r) => columns.map((col) => asRow(r)[col]))), `${base}.csv`, "text/csv");
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }

  const fields = useMemo(() => {
    if (!file) return [];
    const s = file.schema;
    const root = typeof s === "object" && !Array.isArray(s) ? (s as SchemaObj) : null;
    return root?.fields ?? [];
  }, [file]);
  const schemaPretty = useMemo(() => {
    if (!file) return "";
    try {
      return JSON.stringify(JSON.parse(file.schemaText), null, 2);
    } catch {
      return file.schemaText;
    }
  }, [file]);
  const rootName = file && typeof file.schema === "object" && !Array.isArray(file.schema) ? file.schema.name : undefined;
  const userMeta = file ? Object.entries(file.meta).filter(([k]) => k !== "avro.schema") : [];

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".avro,application/avro" compact={!!name} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      {name && <FileLine name={name} size={formatBytes(size)} />}
      <ErrorText msg={err} />
      {busy && !file && <p className="text-sm text-text-secondary">{c.processing}</p>}
      {file && (
        <>
          <Stats>
            <Stat label={t.records} value={total.toLocaleString()} />
            <Stat label={t.fields} value={isRecord ? columns.length : 1} hint={rootName} />
            <Stat label={t.blocks} value={file.blocks.length.toLocaleString()} />
            <Stat label={t.codecLabel} value={file.codec} />
          </Stats>
          {file.trailing > 0 && <p className="text-sm text-semantic-warning">{fmt(t.truncated, { size: formatBytes(file.trailing) })}</p>}
          <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "data", label: t.data }, { id: "schema", label: t.schema }, { id: "meta", label: t.metadata }]} />
          {tab === "data" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconButton label={t.prev} variant="secondary" size="sm" disabled={page === 0 || busy} onClick={() => setPage(page - 1)}><ChevronLeft size={15} className="rtl:rotate-180" /></IconButton>
                  <span className="text-sm tabular-nums text-text-secondary">{fmt(t.pageOf, { page: (page + 1).toLocaleString(), pages: pages.toLocaleString() })}</span>
                  <IconButton label={t.next} variant="secondary" size="sm" disabled={page + 1 >= pages || busy} onClick={() => setPage(page + 1)}><ChevronRight size={15} className="rtl:rotate-180" /></IconButton>
                  <Select aria-label={t.perPageLabel} value={per} onChange={(v) => (setPer(v), setPage(0))} size="sm" options={["50", "100", "500", "1000"].map((v) => ({ value: v, label: fmt(t.perPage, { n: v }) }))} containerClassName="w-36" />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" className="gap-1.5" disabled={busy} onClick={() => exportAll("json")}><Download size={14} aria-hidden="true" />JSON</Button>
                  <Button size="sm" variant="secondary" className="gap-1.5" disabled={busy} onClick={() => exportAll("ndjson")}><Download size={14} aria-hidden="true" />NDJSON</Button>
                  <Button size="sm" variant="secondary" className="gap-1.5" disabled={busy} onClick={() => exportAll("csv")}><Download size={14} aria-hidden="true" />CSV</Button>
                </div>
              </div>
              {rows && (
                <TableBox>
                  <thead>
                    <tr>
                      <th className={`${th} text-end`}>#</th>
                      {columns.map((col) => <th key={col} className={th}>{col}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const o = asRow(r);
                      return (
                        <tr key={i}>
                          <td className={`${td} text-end tabular-nums text-text-muted`}>{(page * n + i + 1).toLocaleString()}</td>
                          {columns.map((col) => {
                            const v = o[col];
                            return <td key={col} className={`${td} max-w-[360px] truncate font-mono text-[12.5px] ${v === null || v === undefined ? "italic text-text-muted" : ""}`} dir="auto" title={typeof v === "object" && v !== null ? cell(v, 2000) : undefined}>{v === null || v === undefined ? "null" : cell(v)}</td>;
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </TableBox>
              )}
            </div>
          )}
          {tab === "schema" && (
            <div className="space-y-3">
              {fields.length > 0 && (
                <TableBox maxH="max-h-[360px]">
                  <thead><tr><th className={th}>{t.name}</th><th className={th}>{t.type}</th><th className={th}>{t.doc}</th></tr></thead>
                  <tbody>
                    {fields.map((f) => (
                      <tr key={f.name}>
                        <td className={`${td} font-mono text-[13px]`} dir="ltr">{f.name}</td>
                        <td className={`${td} font-mono text-xs`} dir="ltr">{typeLabel(f.type)}</td>
                        <td className={`${td} text-xs text-text-secondary`}>{f.doc ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableBox>
              )}
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-text-primary">{t.schemaJson}</p>
                <div className="flex gap-2">
                  <CopyButton text={schemaPretty} c={c} />
                  <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(schemaPretty, `${baseName(name)}.avsc`, "application/json")}><Download size={14} aria-hidden="true" />.avsc</Button>
                </div>
              </div>
              <pre dir="ltr" className="max-h-[420px] overflow-auto rounded-xl border border-border bg-surface-section p-3 text-start font-mono text-xs text-text-primary">{schemaPretty}</pre>
            </div>
          )}
          {tab === "meta" && (
            <KV
              rows={[
                [t.codecLabel, file.codec],
                [t.blocks, file.blocks.length.toLocaleString()],
                [t.avgBlock, file.blocks.length ? formatBytes(file.blocks.reduce((a, b) => a + b.size, 0) / file.blocks.length) : "-"],
                ...userMeta.map(([k, v]) => [<span key={k} dir="ltr" className="font-mono text-xs">{k}</span>, <code key={k} dir="ltr" className="block max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-xs">{v.slice(0, 5000)}</code>] as [ReactNode, ReactNode]),
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}
