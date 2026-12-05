"use client";
import { useState } from "react";
import { Download, Paperclip } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ErrorText, Stat, Stats, baseName, download, formatBytes, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { DataTable, Progress, useAnalysis } from "./_pdf-2/ui";
import { pdfSample } from "./_pdf/sample";
import { downloadZip } from "./_pdf-2/util";

export default function PdfAttachments({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { report: r, failed, busy } = useAnalysis(pdf);
  const [zipping, setZipping] = useState(false);
  const list = r?.attachments ?? [];
  const saveable = list.filter((a) => a.data);
  const save = (a: (typeof list)[number]) => a.data && download(new Blob([a.data as BlobPart], { type: a.mime || "application/octet-stream" }), a.name.split(/[\\/]/).pop() || "attachment");
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} sample={pdfSample({ attach: true })} />
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={failed ? t.failed : ""} />
      {r && (
        <>
          <Stats>
            <Stat label={t.attachments} value={list.length} />
            <Stat label={t.totalSize} value={formatBytes(list.reduce((s, a) => s + a.size, 0))} />
            <Stat label={t.inComments} value={list.filter((a) => a.source === "annotation").length} />
          </Stats>
          {!list.length ? (
            <div className="panel flex items-center gap-3 text-sm text-text-secondary">
              <Paperclip size={18} aria-hidden="true" />
              {t.none}
            </div>
          ) : (
            <>
              {saveable.length > 0 && (
                <div className="flex justify-end">
                  <Button
                    variant="primary"
                    className="gap-1.5"
                    isLoading={zipping}
                    onClick={async () => {
                      if (saveable.length === 1) return save(saveable[0]);
                      setZipping(true);
                      await downloadZip(
                        saveable.map((a) => ({ name: a.name.split(/[\\/]/).pop() || "attachment", data: a.data! })),
                        `${baseName(pdf.file?.name ?? "pdf")}-attachments.zip`,
                      );
                      setZipping(false);
                    }}
                  >
                    <Download size={16} aria-hidden="true" />
                    {saveable.length === 1 ? c.download : `${c.downloadAll} (ZIP)`}
                  </Button>
                </div>
              )}
              <DataTable
                numeric={[2]}
                head={[t.name, t.type, t.size, t.modified, t.where, ""]}
                rows={list.map((a, i) => [
                  <span key="n" dir="auto" className="font-medium">
                    {a.name}
                    {a.desc && <span className="block text-xs font-normal text-text-tertiary">{a.desc}</span>}
                  </span>,
                  a.mime || "-",
                  formatBytes(a.size),
                  a.modified || "-",
                  a.source === "annotation" ? `${t.page} ${a.page}` : t.document,
                  a.data ? (
                    <IconButton key={i} size="sm" variant="secondary" label={`${c.download} ${a.name}`} onClick={() => save(a)}>
                      <Download size={15} aria-hidden="true" />
                    </IconButton>
                  ) : (
                    <span key={i} className="text-xs text-text-tertiary">
                      {t.cannotExtract}
                    </span>
                  ),
                ])}
              />
              <p className="text-xs text-text-tertiary">{t.caution}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
