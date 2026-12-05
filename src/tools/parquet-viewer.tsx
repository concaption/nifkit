"use client";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import type { AsyncBuffer, FileMetaData, SchemaTree } from "hyparquet";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Tabs } from "@/components/ui/Tabs";
import { ChevronLeft, ChevronRight, Download } from "@/components/icons";
import { ErrorText, FileDrop, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { FileLine, KV, Progress, TableBox, cell, jsonReplacer, td, th, toCsv } from "./_files-2/ui";

const fileBuffer = (f: File): AsyncBuffer => ({ byteLength: f.size, slice: (s, e) => f.slice(s, e).arrayBuffer() });
const lib = () => Promise.all([import("hyparquet"), import("hyparquet-compressors")]);

function typeOf(t: SchemaTree) {
  const e = t.element;
  const logical = e.logical_type ? (e.logical_type as { type?: string }).type ?? JSON.stringify(e.logical_type, jsonReplacer) : e.converted_type;
  if (t.children.length) return logical ?? "group";
  return [e.type, logical && logical !== e.type ? logical : null].filter(Boolean).join(" / ");
}

function SchemaRows({ node, depth }: { node: SchemaTree; depth: number }) {
  return (
    <>
      {node.children.map((ch) => (
        <Fragment key={ch.path.join(".")}>
          <tr>
            <td className={`${td} font-mono text-[13px]`} dir="ltr" style={{ paddingInlineStart: 12 + depth * 16 }}>{ch.element.name}</td>
            <td className={`${td} font-mono text-xs`} dir="ltr">{typeOf(ch)}</td>
            <td className={`${td} text-xs text-text-secondary`}>{ch.element.repetition_type ?? ""}</td>
          </tr>
          <SchemaRows node={ch} depth={depth + 1} />
        </Fragment>
      ))}
    </>
  );
}

export default function ParquetViewer({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<FileMetaData | null>(null);
  const [schema, setSchema] = useState<SchemaTree | null>(null);
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState("100");
  const [tab, setTab] = useState("data");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [expPct, setExpPct] = useState(0);

  async function open(f: File) {
    setFile(f);
    setMeta(null);
    setRows(null);
    setErr(null);
    setPage(0);
    setBusy(true);
    try {
      const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      const tail = new Uint8Array(await f.slice(Math.max(0, f.size - 4)).arrayBuffer());
      const magic = (b: Uint8Array) => String.fromCharCode(...b);
      if (magic(head) !== "PAR1" || magic(tail) !== "PAR1") throw new Error(magic(tail) === "PARE" ? t.encrypted : t.notParquet);
      const [hp] = await lib();
      const m = await hp.parquetMetadataAsync(fileBuffer(f));
      setMeta(m);
      setSchema(hp.parquetSchema(m));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const total = meta ? Number(meta.num_rows) : 0;
  const per = Number(size);
  const pages = Math.max(1, Math.ceil(total / per));
  const columns = useMemo(() => schema?.children.map((ch) => ch.element.name) ?? [], [schema]);

  useEffect(() => {
    if (!file || !meta) return;
    let live = true;
    setBusy(true);
    lib()
      .then(([hp, cp]) => hp.parquetReadObjects({ file: fileBuffer(file), metadata: meta, compressors: cp.compressors, rowStart: page * per, rowEnd: Math.min(total, (page + 1) * per) }))
      .then((r) => live && setRows(r as Record<string, unknown>[]))
      .catch((e) => live && setErr(fmt(t.readError, { msg: e instanceof Error ? e.message : String(e) })))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [file, meta, page, per, total, t.readError]);

  async function exportAll(kind: "csv" | "json") {
    if (!file || !meta) return;
    setExporting(t.exporting);
    setExpPct(0);
    try {
      const [hp, cp] = await lib();
      const out: Record<string, unknown>[] = [];
      const STEP = 50_000;
      for (let s = 0; s < total; s += STEP) {
        setExpPct(total ? (s / total) * 100 : 0);
        setExporting(fmt(t.exportingN, { done: s.toLocaleString(), total: total.toLocaleString() }));
        out.push(...((await hp.parquetReadObjects({ file: fileBuffer(file), metadata: meta, compressors: cp.compressors, rowStart: s, rowEnd: Math.min(total, s + STEP) })) as Record<string, unknown>[]));
        await new Promise((r) => setTimeout(r, 0));
      }
      if (kind === "csv") download(toCsv(columns, out.map((r) => columns.map((col) => r[col]))), `${baseName(file.name)}.csv`, "text/csv");
      else download(JSON.stringify(out, jsonReplacer, 2), `${baseName(file.name)}.json`, "application/json");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setExporting(null);
    }
  }

  const colStats = useMemo(() => {
    if (!meta) return [];
    const m = new Map<string, { type: string; codec: Set<string>; comp: number; raw: number; nulls: number | null }>();
    for (const rg of meta.row_groups)
      for (const ch of rg.columns) {
        const md = ch.meta_data;
        if (!md) continue;
        const k = md.path_in_schema.join(".");
        const v = m.get(k) ?? { type: md.type, codec: new Set<string>(), comp: 0, raw: 0, nulls: 0 };
        v.codec.add(md.codec);
        v.comp += Number(md.total_compressed_size);
        v.raw += Number(md.total_uncompressed_size);
        const nc = md.statistics?.null_count;
        v.nulls = nc === undefined || v.nulls === null ? null : v.nulls + Number(nc);
        m.set(k, v);
      }
    return [...m];
  }, [meta]);
  const codecs = [...new Set(colStats.flatMap(([, v]) => [...v.codec]))];
  const big = total > 1_000_000;

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept=".parquet,.parq,.pq,application/vnd.apache.parquet" compact={!!file} onFiles={(f) => open(f[0])} hint={t.dropHint} />
      {file && <FileLine name={file.name} size={formatBytes(file.size)} />}
      <ErrorText msg={err} />
      {meta && schema && (
        <>
          <Stats>
            <Stat label={t.rows} value={total.toLocaleString()} />
            <Stat label={t.columns} value={columns.length} hint={fmt(t.leafCols, { n: colStats.length })} />
            <Stat label={t.rowGroups} value={meta.row_groups.length} />
            <Stat label={t.compression} value={codecs.join(", ") || "-"} />
          </Stats>
          <Tabs activeTab={tab} onChange={setTab} tabs={[{ id: "data", label: t.data }, { id: "schema", label: t.schema }, { id: "cols", label: t.columnStats }, { id: "meta", label: t.metadata }]} />
          {tab === "data" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <IconButton label={t.prev} variant="secondary" size="sm" disabled={page === 0 || busy} onClick={() => setPage(page - 1)}><ChevronLeft size={15} className="rtl:rotate-180" /></IconButton>
                  <span className="text-sm tabular-nums text-text-secondary">{fmt(t.pageOf, { page: (page + 1).toLocaleString(), pages: pages.toLocaleString() })}</span>
                  <IconButton label={t.next} variant="secondary" size="sm" disabled={page + 1 >= pages || busy} onClick={() => setPage(page + 1)}><ChevronRight size={15} className="rtl:rotate-180" /></IconButton>
                  <Select value={size} onChange={(v) => (setSize(v), setPage(0))} size="sm" aria-label={t.perPageLabel} options={["50", "100", "500", "1000"].map((v) => ({ value: v, label: fmt(t.perPage, { n: v }) }))} containerClassName="w-36" />
                </div>
                <div className="flex gap-2">
                  {rows && <Button size="sm" variant="secondary" onClick={() => download(toCsv(columns, rows.map((r) => columns.map((col) => r[col]))), `${baseName(file!.name)}-page${page + 1}.csv`, "text/csv")}>{t.pageCsv}</Button>}
                  <Button size="sm" variant="secondary" className="gap-1.5" disabled={!!exporting} onClick={() => exportAll("csv")}><Download size={14} aria-hidden="true" />CSV</Button>
                  <Button size="sm" variant="secondary" className="gap-1.5" disabled={!!exporting} onClick={() => exportAll("json")}><Download size={14} aria-hidden="true" />JSON</Button>
                </div>
              </div>
              {big && <p className="text-xs text-semantic-warning">{t.bigExport}</p>}
              {exporting && <Progress value={expPct} label={exporting} />}
              {busy && !rows && <p className="text-sm text-text-secondary">{c.processing}</p>}
              {rows && (
                <TableBox>
                  <thead>
                    <tr>
                      <th className={`${th} text-end`}>#</th>
                      {columns.map((col) => <th key={col} className={th}>{col}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i}>
                        <td className={`${td} text-end tabular-nums text-text-muted`}>{(page * per + i + 1).toLocaleString()}</td>
                        {columns.map((col) => {
                          const v = r[col];
                          return <td key={col} className={`${td} max-w-[360px] truncate font-mono text-[12.5px] ${v === null || v === undefined ? "italic text-text-muted" : ""}`} dir="auto">{v === null || v === undefined ? "null" : cell(v)}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </TableBox>
              )}
            </div>
          )}
          {tab === "schema" && (
            <TableBox>
              <thead><tr><th className={th}>{t.name}</th><th className={th}>{t.type}</th><th className={th}>{t.repetition}</th></tr></thead>
              <tbody><SchemaRows node={schema} depth={0} /></tbody>
            </TableBox>
          )}
          {tab === "cols" && (
            <TableBox>
              <thead>
                <tr><th className={th}>{t.column}</th><th className={th}>{t.type}</th><th className={th}>{t.compression}</th><th className={`${th} text-end`}>{t.compressed}</th><th className={`${th} text-end`}>{t.uncompressed}</th><th className={`${th} text-end`}>{t.nulls}</th></tr>
              </thead>
              <tbody>
                {colStats.map(([k, v]) => (
                  <tr key={k}>
                    <td className={`${td} font-mono text-[13px]`} dir="ltr">{k}</td>
                    <td className={`${td} font-mono text-xs`}>{v.type}</td>
                    <td className={`${td} text-xs`}>{[...v.codec].join(", ")}</td>
                    <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(v.comp)}</td>
                    <td className={`${td} whitespace-nowrap text-end tabular-nums`} dir="ltr">{formatBytes(v.raw)}</td>
                    <td className={`${td} text-end tabular-nums`}>{v.nulls === null ? "-" : v.nulls.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </TableBox>
          )}
          {tab === "meta" && (
            <KV
              rows={[
                [t.createdBy, meta.created_by ?? "-"],
                [t.formatVersion, String(meta.version)],
                [t.footer, formatBytes(meta.metadata_length)],
                ...meta.row_groups.slice(0, 50).map((rg, i) => [fmt(t.rowGroupN, { n: i + 1 }), `${Number(rg.num_rows).toLocaleString()} ${t.rowsWord}, ${formatBytes(Number(rg.total_byte_size))}`] as [string, string]),
                ...(meta.key_value_metadata ?? []).map((kv) => [kv.key, <code key={kv.key} dir="ltr" className="block max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-xs">{(kv.value ?? "").slice(0, 5000)}</code>] as [string, ReactNode]),
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}
