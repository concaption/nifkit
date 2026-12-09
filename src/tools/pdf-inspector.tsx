"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { DateTimePicker } from "@/components/ui/DatePicker";
import { Check, ErrorText, Field, Output, Stat, Stats, baseName, formatBytes, type ToolProps, useResultCard } from "./kit";
import { loadPdfLib, openPdfLib, pdfBlob } from "./_pdf/core";
import { parsePdfDate, readInfo, readXmp } from "./_pdf/meta";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

type Facts = { version: string; sizes: string; forms: number; attachments: number; outlines: boolean; js: boolean; tagged: boolean; images: number; fonts: number; xmp: string; custom: Record<string, string> };

const EDIT = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer"] as const;

const toLocalInput = (d: Date | null) => {
  if (!d) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

export default function PdfInspector({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [created, setCreated] = useState("");
  const [modified, setModified] = useState("");
  const [touchMod, setTouchMod] = useState(true);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!pdf.bytes) return setFacts(null);
    (async () => {
      const lib = await loadPdfLib();
      const { PDFName, PDFDict, PDFRawStream } = lib;
      const doc = await openPdfLib(pdf.bytes!);
      const info = await readInfo(doc);
      setFields(Object.fromEntries(EDIT.map((k) => [k, info[k] ?? ""])));
      setCreated(toLocalInput(info.CreationDate ? parsePdfDate(info.CreationDate) : null));
      setModified(toLocalInput(info.ModDate ? parsePdfDate(info.ModDate) : null));
      const head = new TextDecoder("latin1").decode(pdf.bytes!.subarray(0, 1024)).match(/%PDF-(\d\.\d)/);
      const catVer = doc.catalog.lookup(PDFName.of("Version"));
      const sizes = new Map<string, number>();
      for (const p of doc.getPages()) {
        const { width, height } = p.getSize();
        const k = `${Math.round(width)} x ${Math.round(height)} pt (${((width / 72) * 25.4).toFixed(0)} x ${((height / 72) * 25.4).toFixed(0)} mm)`;
        sizes.set(k, (sizes.get(k) ?? 0) + 1);
      }
      let images = 0,
        fonts = 0;
      for (const [, o] of doc.context.enumerateIndirectObjects()) {
        const d = o instanceof PDFRawStream ? o.dict : o instanceof PDFDict ? o : null;
        if (!d) continue;
        if (d.get(PDFName.of("Subtype")) === PDFName.of("Image")) images++;
        if (d.get(PDFName.of("Type")) === PDFName.of("Font")) fonts++;
      }
      const names = doc.catalog.lookup(PDFName.of("Names"));
      const ef = names instanceof PDFDict ? names.lookup(PDFName.of("EmbeddedFiles")) : undefined;
      const efNames = ef instanceof PDFDict ? ef.lookup(PDFName.of("Names")) : undefined;
      const mark = doc.catalog.lookup(PDFName.of("MarkInfo"));
      let forms = 0;
      try {
        forms = doc.getForm().getFields().length;
      } catch {
        forms = 0;
      }
      setFacts({
        version: catVer ? catVer.toString().replace("/", "") : (head?.[1] ?? "?"),
        sizes: [...sizes.entries()].map(([k, n]) => (sizes.size > 1 ? `${k} x${n}` : k)).join("\n"),
        forms,
        attachments: efNames && "size" in efNames ? (efNames as { size(): number }).size() / 2 : 0,
        outlines: !!doc.catalog.get(PDFName.of("Outlines")),
        js: !!(names instanceof PDFDict && names.get(PDFName.of("JavaScript"))) || !!doc.catalog.get(PDFName.of("OpenAction")),
        tagged: mark instanceof PDFDict && String(mark.get(PDFName.of("Marked"))) === "true",
        images,
        fonts,
        xmp: await readXmp(doc),
        custom: Object.fromEntries(Object.entries(info).filter(([k]) => !EDIT.includes(k as (typeof EDIT)[number]) && k !== "CreationDate" && k !== "ModDate")),
      });
    })().catch(() => setErr(t.failed));
  }, [pdf.bytes, t.failed]);

  const save = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const doc = await openPdfLib(pdf.bytes);
      doc.setTitle(fields.Title ?? "");
      doc.setAuthor(fields.Author ?? "");
      doc.setSubject(fields.Subject ?? "");
      doc.setKeywords((fields.Keywords ?? "").split(/[,;]\s*/).filter(Boolean));
      doc.setCreator(fields.Creator ?? "");
      doc.setProducer(fields.Producer ?? "");
      if (created) doc.setCreationDate(new Date(created));
      if (touchMod) doc.setModificationDate(new Date());
      else if (modified) doc.setModificationDate(new Date(modified));
      res.show(pdfBlob(await doc.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const yes = (b: boolean) => (b ? t.yes : t.no);
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && facts && (
        <>
          <div className="panel space-y-4">
            <p className="text-sm font-medium text-text-primary">{t.editInfo}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {EDIT.map((k) => (
                <Input key={k} label={t[`f${k}`]} value={fields[k] ?? ""} dir="auto" onChange={(e) => setFields({ ...fields, [k]: e.target.value })} />
              ))}
              <DateTimePicker label={t.fCreationDate} value={created} onChange={setCreated} clearable />
              <DateTimePicker label={t.fModDate} value={modified} disabled={touchMod} onChange={setModified} clearable />
            </div>
            <Check label={t.touchMod} v={touchMod} set={setTouchMod} />
            {Object.keys(facts.custom).length > 0 && (
              <Field label={t.customKeys}>
                <dl className="grid gap-1 text-xs sm:grid-cols-[auto_1fr]">
                  {Object.entries(facts.custom).map(([k, v]) => (
                    <div key={k} className="contents">
                      <dt className="font-mono text-text-tertiary">{k}</dt>
                      <dd className="break-all text-text-secondary">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Field>
            )}
            <div className="flex justify-end">
              <Button className="gap-1.5" isLoading={busy} onClick={save}>
                <Download size={16} aria-hidden="true" />
                {t.save}
              </Button>
            </div>
          </div>
          <Stats>
            <Stat label={t.pagesStat} value={pdf.pages} />
            <Stat label={t.fileSize} value={formatBytes(pdf.file!.size)} />
            <Stat label={t.version} value={`PDF ${facts.version}`} />
            <Stat label={t.encrypted} value={yes(pdf.encrypted)} />
            <Stat label={t.formFields} value={facts.forms} />
            <Stat label={t.images} value={facts.images} />
            <Stat label={t.fonts} value={facts.fonts} />
            <Stat label={t.attachments} value={facts.attachments} />
            <Stat label={t.bookmarks} value={yes(facts.outlines)} />
            <Stat label={t.tagged} value={yes(facts.tagged)} />
            <Stat label={t.javascript} value={yes(facts.js)} />
          </Stats>
          <div className="panel">
            <span className="label">{t.pageSizes}</span>
            <pre className="whitespace-pre-wrap font-mono text-xs text-text-secondary" dir="ltr">
              {facts.sizes}
            </pre>
          </div>
          {facts.xmp && <Output label={t.xmp} value={facts.xmp} c={c} rows={10} filename={`${baseName(pdf.file!.name)}-xmp.xml`} />}
        </>
      )}
      <ErrorText msg={err} />
      {res.card}
    </div>
  );
}
