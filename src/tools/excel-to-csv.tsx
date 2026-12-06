"use client";
import { useEffect, useMemo, useState } from "react";
import { Archive, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, CopyButton, EmptyState, ErrorText, FileDrop, MoreOptions, Panel, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { cellJson, readBook, sampleBook, type ReadSheet } from "./_data-2/sheet";
import { DataTable } from "./_data-2/ui";

const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "_").trim() || "sheet";

export default function ExcelToCsv({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<ReadSheet[]>([]);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [delim, setDelim] = useState(",");
  const [eol, setEol] = useState("\n");
  const [bom, setBom] = useState(false);
  const [formatted, setFormatted] = useState(true);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(0);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setBusy(true);
    setErr(null);
    readBook(file, formatted)
      .then((s) => live && setSheets(s))
      .catch((e) => live && (setSheets([]), setErr(`${t.readError}: ${e instanceof Error ? e.message : String(e)}`)))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [file, formatted, t]);

  const ext = delim === "\t" ? "tsv" : "csv";
  const outs = useMemo(
    () =>
      sheets
        .filter((s) => hidden || !s.hidden)
        .map((s) => {
          const rows = s.aoa.map((r) => r.map((v) => {
            const j = cellJson(v);
            return j === null ? "" : j;
          }));
          return { name: s.name, rows, csv: (bom ? "\uFEFF" : "") + toCsv(rows, delim).replace(/\n/g, eol) + (rows.length ? eol : "") };
        }),
    [sheets, hidden, delim, eol, bom],
  );
  const base = file ? baseName(file.name) : "workbook";
  const fileName = (n: string) => (outs.length > 1 ? `${base}-${safe(n)}.${ext}` : `${base}.${ext}`);

  async function zipAll() {
    setZipping(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (const o of outs) zip.file(fileName(o.name), o.csv);
      download(await zip.generateAsync({ type: "blob" }), `${base}-csv.zip`);
    } finally {
      setZipping(false);
    }
  }

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop accept=".xlsx,.xlsm,.xlsb,.xls,.ods,.fods,.numbers" c={c} hint={t.dropHint} onFiles={(f) => (setFile(f[0]), setOpen(0))} sample={async () => [await sampleBook()]} />
      ) : (
        <Panel className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-text-primary" dir="auto">
              {file.name}
            </p>
            <p className="text-xs text-text-tertiary" dir="ltr">
              {formatBytes(file.size)} · {fmt(t.sheetsCount, { n: outs.length })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {outs.length > 1 && (
              <Button type="button" variant="primary" size="sm" className="gap-1.5" isLoading={zipping} onClick={zipAll}>
                <Archive size={15} aria-hidden="true" />
                {c.downloadAll}
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => (setFile(null), setSheets([]), setErr(null))}>
              {c.change}
            </Button>
          </div>
        </Panel>
      )}
      <ErrorText msg={err} />
      {file && !err && (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <Select
              label={t.delimiter}
              size="sm"
              containerClassName="w-44"
              value={delim}
              onChange={setDelim}
              options={[
                { value: ",", label: ", (comma)" },
                { value: ";", label: "; (semicolon)" },
                { value: "\t", label: t.tab },
                { value: "|", label: "| (pipe)" },
              ]}
            />
            <Check label={t.formatted} v={formatted} set={setFormatted} />
            <MoreOptions c={c} className="w-full">
              <Select
                label={t.lineEndings}
                size="sm"
                containerClassName="w-48"
                value={eol}
                onChange={setEol}
                options={[
                  { value: "\n", label: "LF (Unix, macOS)" },
                  { value: "\r\n", label: "CRLF (Windows)" },
                ]}
              />
              <Check label={t.bom} v={bom} set={setBom} />
              <Check label={t.hiddenSheets} v={hidden} set={setHidden} />
            </MoreOptions>
          </div>
          {busy && <p className="text-sm text-text-tertiary">{c.processing}</p>}
          <div className="space-y-3">
            {outs.map((o, i) => (
              <div key={o.name} className="panel space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" className="min-w-0 rounded-lg text-start focus-visible:shadow-focus focus-visible:outline-none" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                    <p className="truncate text-sm font-medium text-text-primary" dir="auto">
                      {o.name}
                    </p>
                    <p className="text-xs text-text-tertiary">{fmt(t.rowsCount, { n: o.rows.length })} · {formatBytes(new Blob([o.csv]).size)}</p>
                  </button>
                  <div className="flex flex-wrap gap-1.5">
                    <CopyButton text={o.csv} c={c} />
                    <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(o.csv, fileName(o.name), "text/csv;charset=utf-8")}>
                      <Download size={15} aria-hidden="true" />
                      {`.${ext}`}
                    </Button>
                  </div>
                </div>
                {open === i && (o.rows.length ? <DataTable headers={(o.rows[0] ?? []).map(String)} rows={o.rows.slice(1)} t={t} /> : <EmptyState bare compact icon={null} title={t.emptySheet} />)}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
