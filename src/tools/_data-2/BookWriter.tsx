"use client";
// Text in -> spreadsheet file out, with a preview. Used by json-to-excel and csv-to-excel.
// Reads t keys: openFile, example, format, autoWidth, preview, sheetsCount ("{n} sheets"), rowsCols ("{rows} rows, {cols} columns"),
// downloadFile ("Download {ext}"), rowsShown.
import { useMemo, useState, type ReactNode } from "react";
import { FileSpreadsheet } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, PaneHeader, Segmented, download, fmt, formatBytes, type Common } from "../kit";
import { writeBook, type BookFormat, type SheetData } from "./sheet";
import { ClearOrExample, CodeArea, DataTable, Notes, OpenFileButton, useDeferredText } from "./ui";

type T = Record<string, string>;

export function BookWriter({
  t,
  c,
  initial,
  accept,
  inputLabel,
  parse,
  controls,
}: {
  t: T;
  c: Common;
  initial: string;
  accept: string;
  inputLabel: string;
  parse: (s: string) => { sheets: SheetData[]; notes?: string[] };
  controls?: ReactNode;
}) {
  const [text, setText] = useState(initial);
  const [file, setFile] = useState<string | null>(null);
  const [format, setFormat] = useState<BookFormat>("xlsx");
  const [autoWidth, setAutoWidth] = useState(true);
  const [tab, setTab] = useState("0");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const deferred = useDeferredText(text);
  const res = useMemo(() => {
    if (!deferred.trim()) return { sheets: [] as SheetData[], notes: undefined, error: null };
    try {
      return { ...parse(deferred), error: null };
    } catch (e) {
      return { sheets: [] as SheetData[], notes: undefined, error: e instanceof Error ? e.message : String(e) };
    }
  }, [deferred, parse]);
  const sheet = res.sheets[Math.min(+tab, res.sheets.length - 1)];
  const load = (s: string, f: File) => {
    setText(s);
    setFile(f.name.replace(/\.[^.]+$/, ""));
  };
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      const blob = await writeBook(res.sheets, format, autoWidth);
      download(blob, `${file ?? "data"}.${format}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <Controls>
        {controls}
        <Select
          label={t.format}
          size="sm"
          containerClassName="w-52"
          value={format}
          onChange={(v) => setFormat(v as BookFormat)}
          options={[
            { value: "xlsx", label: "Excel (.xlsx)" },
            { value: "xls", label: "Excel 97-2003 (.xls)" },
            { value: "ods", label: "OpenDocument (.ods)" },
          ]}
        />
        <Check label={t.autoWidth} v={autoWidth} set={setAutoWidth} />
      </Controls>
      <div className="min-w-0">
        <PaneHeader label={inputLabel}>
          <OpenFileButton label={t.openFile} accept={accept} onText={load} />
          <ClearOrExample empty={!text} sample={initial} t={t} c={c} onClear={() => (setText(""), setFile(null))} onSample={() => (setText(initial), setFile(null))} />
        </PaneHeader>
        <CodeArea className="min-h-48 lg:min-h-56" value={text} onChange={setText} label={inputLabel} onFile={load} />
        <ErrorText msg={res.error} />
        <Notes notes={res.notes} />
      </div>
      {sheet && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text-primary">{t.preview}</p>
              <p className="text-xs text-text-tertiary">
                {res.sheets.length > 1 && <>{fmt(t.sheetsCount, { n: res.sheets.length })} · </>}
                {fmt(t.rowsCols, { rows: sheet.rows.length, cols: sheet.headers.length })} · {formatBytes(new Blob([deferred]).size)}
              </p>
            </div>
            <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} onClick={save}>
              <FileSpreadsheet size={16} aria-hidden="true" />
              {fmt(t.downloadFile, { ext: `.${format}` })}
            </Button>
          </div>
          {res.sheets.length > 1 && <Segmented label={t.preview} value={String(Math.min(+tab, res.sheets.length - 1))} onChange={setTab} options={res.sheets.map((s, i) => ({ value: String(i), label: s.name }))} />}
          <DataTable headers={sheet.headers} rows={sheet.rows} t={t} />
          <ErrorText msg={err} />
        </div>
      )}
    </div>
  );
}
