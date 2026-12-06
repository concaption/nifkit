"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Check, DataTable, DownloadButton, fmt, formatBytes, type ToolProps } from "./kit";
import { detect, sniffFile, type Detected } from "./_files/sniff";
import { extOf, tick, toCsv, type Entry } from "./_files/entries";
import { FolderDrop, Progress, Stat, Stats } from "./_files/ui";
import { sampleFolder } from "./_files/sample";

type Row = { path: string; size: number; ext: string; browser: string; det: Detected | null; match: boolean | null };

export default function FileTypeDetector({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>([]);
  const [pct, setPct] = useState<number | null>(null);
  const [onlyBad, setOnlyBad] = useState(false);

  const add = async (entries: Entry[]) => {
    setPct(0);
    const out: Row[] = [];
    for (let i = 0; i < entries.length; i++) {
      const { file, path } = entries[i];
      const det = detect(await sniffFile(file), file.name);
      const ext = extOf(file.name);
      const match = !det ? null : det.text ? (det.ext.includes(ext) ? true : null) : det.ext.includes(ext);
      out.push({ path, size: file.size, ext, browser: file.type, det, match });
      if (i % 25 === 0) {
        setPct((i / entries.length) * 100);
        await tick();
      }
    }
    setRows((cur) => [...cur, ...out]);
    setPct(null);
  };

  const bad = rows.filter((r) => r.match === false);
  const unknown = rows.filter((r) => !r.det);
  const shown = onlyBad ? rows.filter((r) => r.match === false || !r.det) : rows;
  const csv = toCsv([[t.colFile, t.colSize, t.colExt, t.colDetected, t.colMime, t.colExpected, t.colMatch], ...rows.map((r) => [r.path, r.size, r.ext, r.det?.label ?? t.unknown, r.det?.mime ?? "", r.det?.ext.filter(Boolean).join(" ") ?? "", r.match === null ? "" : r.match ? t.yes : t.no])]);

  return (
    <div className="space-y-4">
      <FolderDrop sample={{ label: t.trySample, load: () => sampleFolder() }} c={c} onEntries={add} filesLabel={t.chooseFiles} folderLabel={t.chooseFolder} hint={t.dropHint} compact={rows.length > 0} onBusy={(b) => b && setPct(0)} />
      {pct !== null && <Progress value={pct} label={c.processing} />}
      {rows.length > 0 && (
        <>
          <Stats>
            <Stat label={t.files} value={rows.length.toLocaleString()} />
            <Stat label={t.mismatches} value={bad.length.toLocaleString()} />
            <Stat label={t.unknownCount} value={unknown.length.toLocaleString()} />
            <Stat label={t.types} value={new Set(rows.map((r) => r.det?.label ?? "?")).size} />
          </Stats>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Check label={t.onlyProblems} v={onlyBad} set={setOnlyBad} />
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setRows([])}>
                {c.clear}
              </Button>
              <DownloadButton data={csv} filename="file-types.csv" type="text/csv" c={c} label={t.exportCsv} />
            </div>
          </div>
          <DataTable
            caption={t.colFile}
            maxHeight={null}
            rows={shown.slice(0, 2000)}
            columns={[
              {
                key: "path",
                header: t.colFile,
                className: "max-w-xs",
                render: (r) => (
                  <>
                    <div className="truncate font-medium" dir="auto" title={r.path}>
                      {r.path}
                    </div>
                    <div className="text-xs text-text-tertiary tabular-nums">
                      {formatBytes(r.size)}
                      {r.browser && ` · ${t.browserSays} ${r.browser}`}
                    </div>
                  </>
                ),
              },
              {
                key: "det",
                header: t.colDetected,
                render: (r) => (
                  <>
                    {r.det ? r.det.label : <span className="text-text-tertiary">{t.unknown}</span>}
                    {r.det?.encoding && <div className="text-xs text-text-tertiary">{r.det.encoding}</div>}
                  </>
                ),
              },
              { key: "mime", header: t.colMime, mono: true, className: "text-xs", render: (r) => r.det?.mime ?? "application/octet-stream" },
              {
                key: "match",
                header: t.colMatch,
                render: (r) =>
                  r.match === null ? (
                    <span className="text-text-tertiary">-</span>
                  ) : r.match ? (
                    <Badge variant="success">{t.ok}</Badge>
                  ) : (
                    <Badge variant="warning">{fmt(t.shouldBe, { ext: r.det!.ext.filter(Boolean).map((e) => "." + e).join(" / ") || "-" })}</Badge>
                  ),
              },
            ]}
          />
          {shown.length > 2000 && <p className="text-xs text-text-tertiary">{fmt(t.truncated, { n: 2000 })}</p>}
        </>
      )}
    </div>
  );
}
