"use client";
import { useState } from "react";
import { Controls, CopyButton, DownloadButton, ErrorText, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { pageList } from "./_pdf-2/inspect";
import { FontTable } from "./_pdf-2/report";
import { Progress, useAnalysis } from "./_pdf-2/ui";

type Filter = "all" | "embedded" | "missing";

export default function PdfFonts({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { report: r, failed, busy } = useAnalysis(pdf);
  const [filter, setFilter] = useState<Filter>("all");
  const fonts = r?.fonts ?? [];
  const missing = fonts.filter((f) => !f.embedded && !f.standard);
  const shown = filter === "embedded" ? fonts.filter((f) => f.embedded) : filter === "missing" ? fonts.filter((f) => !f.embedded) : fonts;
  const list = fonts.map((f) => [f.name, f.type, f.embedded ? (f.subset ? "embedded subset" : "embedded") : f.standard ? "standard" : "not embedded", f.encoding, f.toUnicode ? "unicode" : "no unicode", `pages ${pageList(f.pages, 999)}`].join("\t")).join("\n");
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={failed ? t.failed : ""} />
      {r && (
        <>
          <Stats>
            <Stat label={t.total} value={fonts.length} />
            <Stat label={t.embedded} value={fonts.filter((f) => f.embedded).length} />
            <Stat label={t.subset} value={fonts.filter((f) => f.subset).length} />
            <Stat label={t.notEmbedded} value={missing.length} />
          </Stats>
          {fonts.length > 0 && (
            <div className={`panel text-sm ${missing.length ? "text-semantic-warning" : "text-semantic-success"}`}>{missing.length ? fmt(t.warnMissing, { n: missing.length }) : t.allGood}</div>
          )}
          {fonts.some((f) => !f.toUnicode && f.type.startsWith("Type0")) && <p className="text-sm text-text-secondary">{t.warnUnicode}</p>}
          {fonts.length > 0 && (
            <Controls>
              <Segmented
                label={t.show}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: t.all },
                  { value: "embedded", label: t.embedded },
                  { value: "missing", label: t.notEmbedded },
                ]}
              />
              <div className="ms-auto flex gap-2">
                <CopyButton text={list} c={c} />
                <DownloadButton data={list} filename={`${baseName(pdf.file?.name ?? "pdf")}-fonts.txt`} c={c} />
              </div>
            </Controls>
          )}
          <FontTable t={t} fonts={shown} />
          <p className="text-xs text-text-tertiary">{t.legend}</p>
        </>
      )}
    </div>
  );
}
