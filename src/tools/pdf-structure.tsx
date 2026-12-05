"use client";
import { useState } from "react";
import { DownloadButton, ErrorText, Segmented, Stat, Stats, baseName, formatBytes, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { pageList, type Report } from "./_pdf-2/inspect";
import { AnnotTable, FontTable, ImageTable, SecurityPanel } from "./_pdf-2/report";
import { DataTable, KeyValues, Progress, YesNo, useAnalysis } from "./_pdf-2/ui";
import { orientationOf, paperName, round } from "./_pdf-2/util";

type Tab = "overview" | "pages" | "fonts" | "images" | "annots";

function pageGroups(r: Report) {
  const map = new Map<string, number[]>();
  r.pageSizes.forEach((p, i) => {
    const vis = p.rot % 180 ? { w: p.h, h: p.w } : p;
    const key = `${round(vis.w, 1)}|${round(vis.h, 1)}|${p.rot}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(i + 1);
  });
  return [...map.entries()].map(([k, pages]) => {
    const [w, h, rot] = k.split("|").map(Number);
    return { w, h, rot, pages };
  });
}

export default function PdfStructure({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { report: r, failed, busy } = useAnalysis(pdf);
  const [tab, setTab] = useState<Tab>("overview");
  const yn = (v: boolean) => <YesNo v={v} yes={t.yes} no={t.no} />;
  const json = r ? JSON.stringify({ ...r, attachments: r.attachments.map(({ data: _d, ...a }) => a) }, null, 2) : "";
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={failed ? t.failed : ""} />
      {r && (
        <>
          <Stats>
            <Stat label={t.version} value={`PDF ${r.version || "?"}`} />
            <Stat label={t.pagesLabel} value={r.pages} />
            <Stat label={t.fileSize} value={formatBytes(r.size)} />
            <Stat label={t.objects} value={r.objects} />
            <Stat label={t.fonts} value={r.fonts.length} />
            <Stat label={t.images} value={r.images.length} />
            <Stat label={t.annotations} value={r.annotations.reduce((s, a) => s + a.count, 0)} />
            <Stat label={t.attachments} value={r.attachments.length} />
          </Stats>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented
              label={t.view}
              value={tab}
              onChange={setTab}
              options={[
                { value: "overview", label: t.overview },
                { value: "pages", label: t.pagesLabel },
                { value: "fonts", label: t.fonts },
                { value: "images", label: t.images },
                { value: "annots", label: t.annotations },
              ]}
            />
            <DownloadButton data={json} filename={`${baseName(pdf.file?.name ?? "pdf")}-structure.json`} type="application/json" c={c} label={t.downloadJson} />
          </div>
          {tab === "overview" && (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <KeyValues
                title={t.docInfo}
                items={[
                  [t.title, r.info.title],
                  [t.author, r.info.author],
                  [t.subject, r.info.subject],
                  [t.keywords, r.info.keywords],
                  [t.creator, r.info.creator],
                  [t.producer, r.info.producer],
                  [t.created, r.info.created],
                  [t.modified, r.info.modified],
                  [t.language, r.lang],
                ]}
              />
              <KeyValues
                title={t.fileStructure}
                items={[
                  [t.headerVersion, r.header],
                  [t.catalogVersion, r.catalogVersion],
                  [t.linearized, yn(r.linearized)],
                  [t.xrefStream, yn(r.xrefStream)],
                  [t.objectStreams, r.objectStreams],
                  [t.updates, r.updates],
                  [t.xmp, yn(r.xmp)],
                  [t.standards, [r.pdfa, r.pdfua, r.pdfx].filter(Boolean).join(", ")],
                  [t.outputIntents, r.outputIntents.join("; ")],
                ]}
              />
              <KeyValues
                title={t.features}
                items={[
                  [t.tagged, yn(r.tagged || r.structTree)],
                  [t.outlines, r.outlines],
                  [t.formFields, r.formFields],
                  [t.signatures, r.signatures],
                  [t.xfa, yn(r.xfa)],
                  [t.javascript, <YesNo key="js" v={r.javascript} yes={t.yes} no={t.no} good={false} />],
                  [t.layers, r.layers],
                  [t.pageLabels, yn(r.pageLabels)],
                  [t.attachments, r.attachments.map((a) => a.name).join(", ") || 0],
                ]}
              />
              <SecurityPanel t={t} report={r} needsOpenPassword={pdf.usedPassword} />
            </div>
          )}
          {tab === "pages" && (
            <DataTable
              head={[t.size, t.paper, t.orientation, t.rotation, t.onPages]}
              rows={pageGroups(r).map((g) => [
                <span key="s" dir="ltr">
                  {g.w} × {g.h} pt
                </span>,
                paperName(g.w, g.h) || "-",
                t[orientationOf(g.w, g.h)],
                `${g.rot}°`,
                <span key="p" dir="ltr">
                  {pageList(g.pages)}
                </span>,
              ])}
            />
          )}
          {tab === "fonts" && <FontTable t={t} fonts={r.fonts} />}
          {tab === "images" && <ImageTable t={t} images={r.images} />}
          {tab === "annots" && <AnnotTable t={t} report={r} />}
        </>
      )}
    </div>
  );
}
