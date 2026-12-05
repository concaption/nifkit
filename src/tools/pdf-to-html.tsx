"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Controls, DownloadButton, ErrorText, Output, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { buildHtml } from "./_pdf-2/html";
import { extractText, type PageText } from "./_pdf-2/text";
import { HtmlPreview, Progress } from "./_pdf-2/ui";

export default function PdfToHtml({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [pages, setPages] = useState<PageText[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [headings, setHeadings] = useState(true);
  const [styles, setStyles] = useState(true);
  const [breaks, setBreaks] = useState(true);
  const [full, setFull] = useState<"doc" | "body">("doc");
  const [view, setView] = useState<"preview" | "code">("preview");

  useEffect(() => {
    setPages([]);
    setErr("");
    if (!pdf.bytes) return;
    let live = true;
    extractText(pdf.bytes, (n, total) => live && setProgress(fmt(t.reading, { n, total })), true)
      .then((p) => live && setPages(p))
      .catch(() => live && setErr(t.failed))
      .finally(() => live && setProgress(""));
    return () => {
      live = false;
    };
  }, [pdf.bytes, t]);

  const { html, doc, counts } = useMemo(
    () => (pages.length ? buildHtml(pages, { headings, styles, breaks, title: baseName(pdf.file?.name ?? "document") }) : { html: "", doc: "", counts: { h: 0, p: 0, li: 0 } }),
    [pages, headings, styles, breaks, pdf.file],
  );

  const empty = pages.length > 0 && pages.every((p) => !p.text.trim());
  const code = full === "doc" ? doc : html;
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <Progress text={progress} />
      <ErrorText msg={err || (empty ? t.noText : "")} />
      {pages.length > 0 && !empty && (
        <>
          <Controls>
            <Check label={t.detectHeadings} v={headings} set={setHeadings} />
            <Check label={t.keepStyles} v={styles} set={setStyles} />
            <Check label={t.pageBreaks} v={breaks} set={setBreaks} />
            <Segmented
              label={t.output}
              value={full}
              onChange={setFull}
              options={[
                { value: "doc", label: t.fullDoc },
                { value: "body", label: t.bodyOnly },
              ]}
            />
          </Controls>
          <Stats>
            <Stat label={t.pagesLabel} value={pages.length} />
            <Stat label={t.headings} value={counts.h} />
            <Stat label={t.paragraphs} value={counts.p} />
            <Stat label={t.listItems} value={counts.li} />
          </Stats>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label={t.view}
              value={view}
              onChange={setView}
              options={[
                { value: "preview", label: t.preview },
                { value: "code", label: "HTML" },
              ]}
            />
            <DownloadButton data={code} filename={`${baseName(pdf.file?.name ?? "document")}.html`} type="text/html" c={c} label={`${c.download} HTML`} variant="primary" size="md" />
          </div>
          {view === "preview" ? <HtmlPreview html={doc} title={t.preview} /> : <Output value={code} c={c} label="HTML" filename={`${baseName(pdf.file?.name ?? "document")}.html`} rows={22} />}
          {view === "preview" && <Output value={code} c={c} label="HTML" filename={`${baseName(pdf.file?.name ?? "document")}.html`} rows={6} />}
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
    </div>
  );
}
