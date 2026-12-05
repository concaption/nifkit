"use client";
// Spreadsheet editor: open xlsx / xls / ods / csv / tsv / json, edit with formulas and formatting, export. All in the browser.
import { useEffect, useState } from "react";
import { FilePlus, FileSpreadsheet } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { ErrorText, FileDrop, fmt, type ToolProps } from "./kit";
import Editor from "./_ed-spreadsheet-editor/Editor";
import { readFile, writeFile } from "./_ed-spreadsheet-editor/io";
import { clearRecovery, loadRecovery, type Recovery } from "./_ed-spreadsheet-editor/recovery";
import { sampleBook } from "./_ed-spreadsheet-editor/sample";
import type { BookData } from "./_ed-spreadsheet-editor/types";

const blank = (): BookData => ({ sheets: [{ name: "Sheet1", cells: [], colW: [], rowH: [], merges: [], freezeR: 0, freezeC: 0 }], styles: [] });

type Doc = { data: BookData; name: string; restored: boolean; key: number };

export default function SpreadsheetEditor({ t, c }: ToolProps) {
  const [doc, setDoc] = useState<Doc | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [rec, setRec] = useState<Recovery | null>(null);

  useEffect(() => {
    let live = true;
    loadRecovery()
      .then((r) => live && r && Array.isArray(r.book?.sheets) && r.book.sheets.length > 0 && setRec(r))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  async function open(file: File) {
    setErr("");
    setBusy(fmt(t.opening, { name: file.name }));
    try {
      const data = await readFile(file);
      if (!data.sheets.length) throw new Error("empty");
      setDoc({ data, name: file.name, restored: false, key: Date.now() });
      setRec(null);
    } catch {
      setErr(fmt(t.openFailed, { name: file.name }));
    } finally {
      setBusy("");
    }
  }

  const newBlank = () => {
    setErr("");
    setDoc({ data: blank(), name: t.untitled, restored: false, key: Date.now() });
    setRec(null);
  };

  const sample = async () => {
    const buf = await writeFile(sampleBook(), "xlsx");
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    return [new File([ab], "sales-sample.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })];
  };

  const busyBar = busy && (
    <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-section px-3 py-2 text-[13px] text-text-secondary" role="status">
      <Spinner size="sm" />
      {busy}
    </div>
  );

  if (doc)
    return (
      <div className="space-y-2">
        {busyBar}
        <ErrorText msg={err} />
        <Editor
          key={doc.key}
          t={t}
          c={c}
          data={doc.data}
          name={doc.name}
          restored={doc.restored}
          onReplace={(f) => (f ? open(f) : newBlank())}
          onClose={() => {
            setDoc(null);
            setErr("");
          }}
        />
      </div>
    );

  return (
    <div className="space-y-4">
      {rec && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-primary/30 bg-brand-primary-light px-4 py-3" role="region" aria-label={t.restoreTitle}>
          <FileSpreadsheet size={20} className="shrink-0 text-brand-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-text-primary">{t.restoreTitle}</p>
            <p className="truncate text-[13px] text-text-secondary" dir="auto">
              {fmt(t.restoreBody, { name: rec.name, time: new Date(rec.savedAt).toLocaleString() })}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                clearRecovery().catch(() => {});
                setRec(null);
              }}
            >
              {t.discard}
            </Button>
            <Button size="sm" variant="primary" onClick={() => setDoc({ data: { ...rec.book, active: rec.active }, name: rec.name, restored: true, key: Date.now() })}>
              {t.restore}
            </Button>
          </div>
        </div>
      )}
      <FileDrop c={c} accept=".xlsx,.xlsm,.xls,.ods,.csv,.tsv,.txt,.json" onFiles={(f) => f[0] && open(f[0])} hint={t.dropHint} sample={sample} sampleLabel={t.trySample} />
      {busyBar}
      <ErrorText msg={err} />
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" className="gap-2" onClick={newBlank}>
          <FilePlus size={16} aria-hidden="true" />
          {t.newBlank}
        </Button>
        <p className="min-w-0 flex-1 text-[13px] text-text-tertiary">{t.limitsShort}</p>
      </div>
    </div>
  );
}
