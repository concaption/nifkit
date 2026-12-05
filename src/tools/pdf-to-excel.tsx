"use client";
// PDF to Excel: tables (or whole pages as a grid, for bank statements) -> .xlsx with real numbers,
// one sheet per table or page, spreadsheet-style preview, CSV and copy-for-Sheets.
import { useEffect, useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, ErrorText, FileResult, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { extractText, type PageText } from "./_pdf-2/text";
import { Progress } from "./_pdf-2/ui";
import { parseRanges } from "./_pdf/core";
import { extractSheets, type Sheet, type SheetOpts } from "./_pdf-3/sheets";
import { buildXlsx, colName, parseNumber, toDelimited, type Dec } from "./_pdf-3/xlsx";
import { sampleStatement } from "./_pdf-3/samples";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";

type Settings = SheetOpts & { numbers: boolean; dec: Dec; header: boolean };
const DEFAULTS: Settings = { mode: "auto", sheets: "table", joinPages: true, joinWrapped: true, headers: true, numbers: true, dec: "auto", header: true };
const PREVIEW_ROWS = 300;

export default function PdfToExcel({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [text, setText] = useState<PageText[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [range, setRange] = useState("");
  const [s, set, reset, changed] = useStoredSettings("pdf-to-excel", DEFAULTS);
  const [active, setActive] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);

  useEffect(() => {
    setText([]);
    setErr("");
    setBlob(null);
    setRange("");
    if (!pdf.bytes) return;
    let live = true;
    extractText(pdf.bytes, (n, total) => live && setProgress(fmt(t.reading, { n, total })), true)
      .then((p) => live && setText(p))
      .catch(() => live && setErr(t.failed))
      .finally(() => live && setProgress(""));
    return () => {
      live = false;
    };
  }, [pdf.bytes, t]);

  const { picked, rangeErr } = useMemo(() => {
    if (!text.length || !range.trim()) return { picked: text, rangeErr: "" };
    try {
      const idx = parseRanges(range, text.length);
      if (!idx.length) return { picked: text, rangeErr: t.badRange };
      return { picked: [...new Set(idx)].sort((a, b) => a - b).map((i) => text[i]), rangeErr: "" };
    } catch {
      return { picked: text, rangeErr: t.badRange };
    }
  }, [text, range, t]);

  const result = useMemo(() => (picked.length ? extractSheets(picked, s, { table: t.tableName, page: t.pageName, sheet: t.sheetName }) : null), [picked, s, t]);
  const sheets = result?.sheets ?? [];
  const sheet: Sheet | undefined = sheets[Math.min(active, sheets.length - 1)];
  // Open the biggest sheet first (the transactions, not a small details block).
  useEffect(() => {
    const list = result?.sheets ?? [];
    setActive(list.reduce((best, x, i) => (x.rows.length > list[best].rows.length ? i : best), 0));
  }, [result]);

  useEffect(() => {
    if (!sheets.length) return setBlob(null);
    let live = true;
    const id = setTimeout(() => {
      buildXlsx(sheets, { numbers: s.numbers, dec: s.dec, header: s.header, title: baseName(pdf.file?.name ?? "tables") })
        .then((b) => live && setBlob(b))
        .catch(() => live && setErr(t.failed));
    }, 150);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [sheets, s.numbers, s.dec, s.header, pdf.file, t]);

  const base = baseName(pdf.file?.name ?? "tables");
  const rows = sheets.reduce((n, x) => n + x.rows.filter((r) => r.length).length, 0);
  const scanned = text.length > 0 && picked.every((p) => p.text.replace(/\s/g, "").length < 12);

  if (!pdf.file || !text.length)
    return (
      <div className="space-y-4">
        <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} hint={t.hint} sample={() => sampleStatement().then((f) => [f])} />
        <Progress text={progress} />
        <ErrorText msg={err} />
      </div>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
        <Progress text={progress} />
        <ErrorText msg={err || (scanned ? t.noText : !sheets.length ? t.nothing : "")} />
        {blob && sheets.length > 0 && (
          <FileResult
            c={c}
            blob={blob}
            filename={`${base}.xlsx`}
            extra={
              sheet && (
                <div className="flex flex-wrap gap-2">
                  <DownloadButton data={toDelimited(sheet.rows, ",")} filename={`${base}${sheets.length > 1 ? `-${sheet.name}` : ""}.csv`} type="text/csv;charset=utf-8" c={c} label="CSV" />
                  <CopyButton text={toDelimited(sheet.rows, "\t")} c={c} />
                </div>
              )
            }
          />
        )}
        {result?.used === "grid" && s.mode === "auto" && sheets.length > 0 && <Note icon={<Info size={16} aria-hidden="true" />}>{t.gridNote}</Note>}
        {result && sheets.length > 0 && (
          <Stats>
            <Stat label={t.sheetsLabel} value={sheets.length} />
            <Stat label={t.rowsLabel} value={rows.toLocaleString()} />
            <Stat label={t.columnsLabel} value={sheet ? Math.max(...sheet.rows.map((r) => r.length)) : 0} />
            <Stat label={t.pagesLabel} value={picked.length} />
          </Stats>
        )}
        {sheet && (
          <section aria-label={t.preview} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.preview}</h2>
              {sheets.length > 1 &&
                (sheets.length <= 4 ? (
                  <Segmented label={t.sheetsLabel} value={String(active)} onChange={(v) => setActive(+v)} options={sheets.map((x, i) => ({ value: String(i), label: x.name }))} />
                ) : (
                  <div className="w-56">
                    <Select aria-label={t.sheetsLabel} value={String(active)} onChange={(v) => setActive(+v)} options={sheets.map((x, i) => ({ value: String(i), label: `${x.name} (${x.rows.length})` }))} />
                  </div>
                ))}
            </div>
            <Grid sheet={sheet} numbers={s.numbers} dec={s.dec} header={s.header && sheet.header !== false} />
            {sheet.rows.length > PREVIEW_ROWS && <p className="text-xs text-text-tertiary">{fmt(t.previewMore, { n: PREVIEW_ROWS, total: sheet.rows.length })}</p>}
          </section>
        )}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.remembered}>
        <Group title={t.find}>
          <Segmented
            label={t.find}
            value={s.mode}
            onChange={(v) => set({ mode: v })}
            options={[
              { value: "auto", label: t.modeAuto },
              { value: "tables", label: t.modeTables },
              { value: "grid", label: t.modeGrid },
            ]}
          />
          <p className="text-xs text-text-tertiary">{s.mode === "auto" ? t.modeAutoHint : s.mode === "tables" ? t.modeTablesHint : t.modeGridHint}</p>
        </Group>
        <Group title={t.pagesLabel}>
          <Input label={t.pageRange} placeholder={fmt(t.allPages, { n: text.length })} value={range} onChange={(e) => setRange(e.target.value)} error={rangeErr || undefined} dir="ltr" inputMode="numeric" />
          <Toggle label={t.removeHeaders} hint={t.removeHeadersHint} v={s.headers} set={(v) => set({ headers: v })} />
        </Group>
        <Group title={t.sheetsLabel}>
          <Select
            label={t.splitInto}
            value={s.sheets}
            onChange={(v) => set({ sheets: v as Settings["sheets"] })}
            options={[
              { value: "table", label: t.perTable },
              { value: "page", label: t.perPage },
              { value: "one", label: t.oneSheet },
            ]}
          />
          {s.sheets !== "one" && <Toggle label={t.joinPages} hint={t.joinPagesHint} v={s.joinPages} set={(v) => set({ joinPages: v })} />}
          {result?.used === "grid" && <Toggle label={t.joinWrapped} hint={t.joinWrappedHint} v={s.joinWrapped} set={(v) => set({ joinWrapped: v })} />}
          <Toggle label={t.headerRow} hint={t.headerRowHint} v={s.header} set={(v) => set({ header: v })} />
        </Group>
        <Group title={t.numbersGroup}>
          <Toggle label={t.convertNumbers} hint={t.convertNumbersHint} v={s.numbers} set={(v) => set({ numbers: v })} />
          {s.numbers && (
            <Select
              label={t.decimal}
              value={s.dec}
              onChange={(v) => set({ dec: v as Dec })}
              options={[
                { value: "auto", label: t.decAuto },
                { value: "dot", label: t.decDot },
                { value: "comma", label: t.decComma },
              ]}
            />
          )}
        </Group>
      </SettingsPanel>
    </div>
  );
}

/** Spreadsheet-style preview: column letters, row numbers, numbers right-aligned as they will be in Excel. */
function Grid({ sheet, numbers, dec, header }: { sheet: Sheet; numbers: boolean; dec: Dec; header: boolean }) {
  const width = Math.max(1, ...sheet.rows.map((r) => r.length));
  const rows = sheet.rows.slice(0, PREVIEW_ROWS);
  const show = (v: string, head: boolean) => {
    const n = numbers && !head ? parseNumber(v, dec) : null;
    if (!n) return { text: v, num: false };
    const pct = n.fmt === 9 || n.fmt === 10;
    const digits = n.fmt === 2 || n.fmt === 4 || n.fmt === 10 ? 2 : 0;
    const val = pct ? n.v * 100 : n.v;
    const text = val.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: n.fmt === 0 ? 10 : digits, useGrouping: n.fmt === 3 || n.fmt === 4 }) + (pct ? "%" : "");
    return { text, num: true };
  };
  return (
    <div className="max-h-[34rem] overflow-auto rounded-xl border border-border bg-surface-card" dir="ltr">
      <table className="w-max min-w-full border-collapse text-[13px]">
        <thead className="sticky top-0 z-10">
          <tr className="bg-surface-section">
            <th className="sticky start-0 z-10 w-10 border-b border-e border-border bg-surface-section px-2 py-1 text-xs font-normal text-text-tertiary" />
            {Array.from({ length: width }, (_, i) => (
              <th key={i} scope="col" className="min-w-20 border-b border-e border-border px-2 py-1 text-center text-xs font-normal text-text-tertiary">
                {colName(i)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => {
            const head = header && ri === 0;
            return (
              <tr key={ri} className={cn(head && "bg-surface-section font-semibold")}>
                <td className="sticky start-0 border-b border-e border-border bg-surface-section px-2 py-1 text-end text-xs text-text-tertiary tabular-nums">{ri + 1}</td>
                {Array.from({ length: width }, (_, ci) => {
                  const cell = r[ci] ? show(r[ci], head) : { text: "", num: false };
                  return (
                    <td key={ci} dir="auto" className={cn("max-w-80 truncate border-b border-e border-border px-2 py-1 text-text-primary", cell.num && "text-end tabular-nums")} title={r[ci] || undefined}>
                      {cell.text}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
