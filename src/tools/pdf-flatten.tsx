"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, DownloadButton, ErrorText, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { SKIP_ANNOTS, flattenAnnotations } from "./_pdf-2/flatten";
import { pdfSample } from "./_pdf/sample";
import { DataTable } from "./_pdf-2/ui";

type FieldRow = { name: string; type: string; value: string };

export default function PdfFlatten({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [fields, setFields] = useState<FieldRow[]>([]);
  const [annotCount, setAnnotCount] = useState(0);
  const [doForms, setDoForms] = useState(true);
  const [doAnnots, setDoAnnots] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setFields([]);
    setOut(null);
    setAnnotCount(0);
    if (!pdf.bytes) return;
    (async () => {
      const L = await loadPdfLib();
      const doc = await L.PDFDocument.load(pdf.bytes!, { updateMetadata: false });
      const rows: FieldRow[] = [];
      try {
        for (const f of doc.getForm().getFields()) {
          let value = "",
            type = t.typeOther;
          if (f instanceof L.PDFTextField) ((value = f.getText() ?? ""), (type = t.typeText));
          else if (f instanceof L.PDFCheckBox) ((value = f.isChecked() ? t.checked : t.unchecked), (type = t.typeCheck));
          else if (f instanceof L.PDFRadioGroup) ((value = f.getSelected() ?? ""), (type = t.typeRadio));
          else if (f instanceof L.PDFDropdown) ((value = f.getSelected().join(", ")), (type = t.typeDropdown));
          else if (f instanceof L.PDFOptionList) ((value = f.getSelected().join(", ")), (type = t.typeList));
          else if (f instanceof L.PDFButton) type = t.typeButton;
          else if (f instanceof L.PDFSignature) type = t.typeSignature;
          rows.push({ name: f.getName(), type, value });
        }
      } catch {
        /* no or broken form */
      }
      let n = 0;
      for (const p of doc.getPages()) {
        const a = p.node.Annots();
        if (a)
          for (let i = 0; i < a.size(); i++) {
            const d = a.lookup(i);
            const st = d instanceof L.PDFDict ? d.lookup(L.PDFName.of("Subtype")) : undefined;
            if (st instanceof L.PDFName && !SKIP_ANNOTS.has(st.decodeText())) n++;
          }
      }
      setFields(rows);
      setAnnotCount(n);
      setDoAnnots(false);
    })().catch(() => setErr(t.failed));
  }, [pdf.bytes, t]);

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const L = await loadPdfLib();
      const doc = await L.PDFDocument.load(pdf.bytes, { updateMetadata: false });
      if (doForms) {
        const form = doc.getForm();
        // Drop XFA so viewers use the (now flattened) AcroForm content.
        doc.catalog.lookupMaybe(L.PDFName.of("AcroForm"), L.PDFDict)?.delete(L.PDFName.of("XFA"));
        try {
          form.flatten({ updateFieldAppearances: true });
        } catch {
          // Values the standard font cannot encode: keep the existing appearances instead.
          form.flatten({ updateFieldAppearances: false });
        }
      }
      if (doAnnots) await flattenAnnotations(doc, L);
      setOut(pdfBlob(await doc.save()));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const name = pdf.file ? `${baseName(pdf.file.name)}-flattened.pdf` : "flattened.pdf";
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} sample={pdfSample({ form: true, comments: true })} />
      {pdf.bytes && (
        <>
          <p className="text-sm tabular-nums text-text-secondary">{[`${t.fields}: ${fields.length}`, `${t.filled}: ${fields.filter((f) => f.value && f.value !== t.unchecked).length}`, `${t.annotations}: ${annotCount}`].join(" · ")}</p>
          <Controls>
            <Check label={t.flattenForms} v={doForms} set={setDoForms} disabled={!fields.length} />
            <Check label={t.flattenAnnots} v={doAnnots} set={setDoAnnots} disabled={!annotCount} />
            <Button variant="primary" isLoading={busy} disabled={(!doForms || !fields.length) && (!doAnnots || !annotCount)} onClick={run}>
              {t.flatten}
            </Button>
          </Controls>
          {!fields.length && <p className="text-sm text-text-secondary">{t.noFields}</p>}
          <ErrorText msg={err} />
          {out && (
            <div className="panel flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-text-secondary">{fmt(t.done, { size: formatBytes(out.size) })}</span>
              <DownloadButton data={out} filename={name} c={c} variant="primary" size="md" />
            </div>
          )}
          {fields.length > 0 && (
            <DataTable
              head={[t.fieldName, t.fieldType, t.fieldValue]}
              rows={fields.map((f) => [
                <span key="n" dir="auto">
                  {f.name}
                </span>,
                f.type,
                <span key="v" dir="auto" className="break-all">
                  {f.value}
                </span>,
              ])}
            />
          )}
        </>
      )}
    </div>
  );
}
