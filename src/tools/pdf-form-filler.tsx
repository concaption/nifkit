"use client";
import { useEffect, useRef, useState } from "react";
import { Upload } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, ErrorText, FileResult, Panel, baseName, download, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob, pdfjs } from "./pdf";
import { PdfPicker, usePdf } from "./_pdf-4/picker";
import { formSample } from "./_pdf-4/sample";

type Kind = "text" | "check" | "radio" | "dropdown" | "list" | "button" | "signature";
type Field = { name: string; kind: Kind; page: number; options: string[]; multi: boolean; multiline: boolean; maxLength?: number; readOnly: boolean; required: boolean; editable: boolean };
type Val = string | boolean | string[];

export default function PdfFormFiller({ t, c }: ToolProps) {
  const pdf = usePdf();
  const [fields, setFields] = useState<Field[]>([]);
  const [orig, setOrig] = useState<Record<string, Val>>({});
  const [vals, setVals] = useState<Record<string, Val>>({});
  const [pages, setPages] = useState(0);
  const [flatten, setFlatten] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [previews, setPreviews] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const jsonIn = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setFields([]);
    setVals({});
    setOut(null);
    setErr("");
    setNote("");
    setPreviews([]);
    if (!pdf.bytes) return;
    (async () => {
      const L = await loadPdfLib();
      let doc;
      try {
        doc = await L.PDFDocument.load(pdf.bytes!, { updateMetadata: false });
      } catch (e) {
        setErr(/encrypt/i.test(String(e)) ? t.encrypted : t.badPdf);
        return;
      }
      setPages(doc.getPageCount());
      const refs = doc.getPages().map((p) => p.ref.toString());
      const list: Field[] = [];
      const v: Record<string, Val> = {};
      let form;
      try {
        form = doc.getForm();
      } catch {
        setErr(t.noFields);
        return;
      }
      if (doc.catalog.lookupMaybe(L.PDFName.of("AcroForm"), L.PDFDict)?.has(L.PDFName.of("XFA"))) setNote(t.xfaNote);
      for (const f of form.getFields()) {
        const name = f.getName();
        const w = f.acroField.getWidgets()[0];
        const pref = w?.P()?.toString();
        let page = pref ? refs.indexOf(pref) + 1 : 0;
        if (!page && w) {
          // Widget without /P: find the page whose /Annots holds it.
          const wref = doc.context.getObjectRef(w.dict)?.toString();
          page = doc.getPages().findIndex((p) => p.node.Annots()?.asArray().some((a) => a.toString() === wref)) + 1;
        }
        const base = { name, page, options: [] as string[], multi: false, multiline: false, readOnly: f.isReadOnly(), required: f.isRequired(), editable: false };
        if (f instanceof L.PDFTextField) {
          list.push({ ...base, kind: "text", multiline: f.isMultiline(), maxLength: f.getMaxLength() });
          v[name] = f.getText() ?? "";
        } else if (f instanceof L.PDFCheckBox) {
          list.push({ ...base, kind: "check" });
          v[name] = f.isChecked();
        } else if (f instanceof L.PDFRadioGroup) {
          list.push({ ...base, kind: "radio", options: f.getOptions() });
          v[name] = f.getSelected() ?? "";
        } else if (f instanceof L.PDFDropdown) {
          list.push({ ...base, kind: "dropdown", options: f.getOptions(), multi: f.isMultiselect(), editable: f.isEditable() });
          v[name] = f.getSelected()[0] ?? "";
        } else if (f instanceof L.PDFOptionList) {
          list.push({ ...base, kind: "list", options: f.getOptions(), multi: f.isMultiselect() });
          v[name] = f.getSelected();
        } else if (f instanceof L.PDFSignature) list.push({ ...base, kind: "signature", readOnly: true });
        else list.push({ ...base, kind: "button", readOnly: true });
      }
      list.sort((a, b) => (a.page || 1e9) - (b.page || 1e9));
      setFields(list);
      setOrig(v);
      setVals(v);
      if (!list.length) setErr(t.noFields);
    })().catch(() => setErr(t.badPdf));
  }, [pdf.bytes, t]);

  const set = (name: string, v: Val) => (setVals((p) => ({ ...p, [name]: v })), setOut(null));

  const fill = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    setPreviews([]);
    try {
      const L = await loadPdfLib();
      const doc = await L.PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const form = doc.getForm();
      for (const f of fields) {
        if (f.readOnly) continue;
        const fld = form.getField(f.name);
        const v = vals[f.name];
        try {
          if (fld instanceof L.PDFTextField) {
            const s = String(v ?? "");
            fld.setText(f.maxLength ? s.slice(0, f.maxLength) : s);
          } else if (fld instanceof L.PDFCheckBox) (v ? fld.check() : fld.uncheck());
          else if (fld instanceof L.PDFRadioGroup) (v ? fld.select(String(v)) : fld.clear());
          else if (fld instanceof L.PDFDropdown) (v ? fld.select(String(v), f.editable && !f.options.includes(String(v))) : fld.clear());
          else if (fld instanceof L.PDFOptionList) {
            const arr = (v as string[]) ?? [];
            if (arr.length) fld.select(arr);
            else fld.clear();
          }
        } catch {
          /* a value the field refuses; keep the original */
        }
      }
      doc.catalog.lookupMaybe(L.PDFName.of("AcroForm"), L.PDFDict)?.delete(L.PDFName.of("XFA"));
      let bytes: Uint8Array;
      let fallback = false;
      try {
        if (flatten) form.flatten({ updateFieldAppearances: true });
        bytes = await doc.save();
      } catch {
        // Text the built-in font cannot draw (for example Arabic or Chinese): ask the viewer to draw the fields itself.
        fallback = true;
        form.acroForm.dict.set(L.PDFName.of("NeedAppearances"), L.PDFBool.True);
        bytes = await doc.save({ updateFieldAppearances: false });
      }
      setNote(fallback ? (flatten ? t.fallbackFlatten : t.fallback) : "");
      const blob = pdfBlob(bytes);
      setOut(blob);
      // Small previews of the first pages so the result can be checked before downloading.
      const lib = await pdfjs();
      const pd = await lib.getDocument({ data: bytes.slice() }).promise;
      const imgs: string[] = [];
      for (let i = 1; i <= Math.min(3, pd.numPages); i++) {
        const page = await pd.getPage(i);
        const vp = page.getViewport({ scale: 0.8 });
        const cv = document.createElement("canvas");
        cv.width = vp.width;
        cv.height = vp.height;
        await page.render({ canvasContext: cv.getContext("2d")!, viewport: vp, annotationMode: lib.AnnotationMode.ENABLE_FORMS }).promise;
        imgs.push(cv.toDataURL("image/png"));
      }
      pd.destroy();
      setPreviews(imgs);
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Record<string, Val>;
      const known = new Set(fields.map((x) => x.name));
      setVals((p) => ({ ...p, ...Object.fromEntries(Object.entries(data).filter(([k]) => known.has(k))) }));
      setOut(null);
    } catch {
      setErr(t.badJson);
    }
  };

  const filled = fields.filter((f) => {
    const v = vals[f.name];
    return Array.isArray(v) ? v.length : !!v;
  }).length;
  const missing = fields.filter((f) => f.required && !vals[f.name]).length;
  const label = (f: Field) => (
    <span className="flex flex-wrap items-center gap-1.5">
      <span dir="auto" className="break-all">
        {f.name}
      </span>
      {f.required && <Badge variant="warning">{t.required}</Badge>}
      {f.readOnly && <Badge>{t.readOnly}</Badge>}
    </span>
  );

  let lastPage = -1;
  return (
    <div className="space-y-4">
      <PdfPicker pdf={pdf} c={c} hint={t.hint} sample={formSample} detail={pages ? fmt(t.pagesFields, { p: pages, f: fields.length }) : undefined} />
      {note && <p className="rounded-xl border border-border bg-surface-section px-4 py-3 text-sm text-text-secondary">{note}</p>}
      <ErrorText msg={err} />
      {fields.length > 0 && (
        <>
          <Controls>
            <Check label={t.flatten} v={flatten} set={(v) => (setFlatten(v), setOut(null))} />
            <Button variant="primary" isLoading={busy} onClick={fill}>
              {t.fill}
            </Button>
            <Button variant="ghost" onClick={() => (setVals(orig), setOut(null))}>
              {t.reset}
            </Button>
            <input
              ref={jsonIn}
              type="file"
              accept=".json,application/json"
              className="hidden"
              aria-label={t.importJson}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importJson(f);
                e.target.value = "";
              }}
            />
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => jsonIn.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.importJson}
            </Button>
            <DownloadButton data={JSON.stringify(vals, null, 2)} filename={`${pdf.file ? baseName(pdf.file.name) : "form"}-values.json`} c={c} label={t.exportJson} />
          </Controls>
          <p className="text-sm text-text-secondary">
            {fmt(t.progress, { n: filled, total: fields.length })}
            {missing > 0 && <span className="text-semantic-warning"> · {fmt(t.missing, { n: missing })}</span>}
          </p>
          <FileResult c={c} blob={out} filename={`${pdf.file ? baseName(pdf.file.name) : "form"}-filled.pdf`} />
          {previews.length > 0 && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {previews.map((src, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={src} alt={fmt(t.previewAlt, { n: i + 1 })} className="h-72 rounded-lg border border-border bg-white shadow-xs" />
              ))}
            </div>
          )}
          <Panel className="space-y-4">
            {fields.map((f) => {
              const header = f.page !== lastPage ? <h3 className="border-b border-border pb-1 text-xs font-semibold uppercase tracking-wide text-text-tertiary">{f.page ? fmt(t.page, { n: f.page }) : t.noPage}</h3> : null;
              lastPage = f.page;
              const v = vals[f.name];
              const id = `ff-${f.name}`;
              let control: React.ReactNode = null;
              if (f.kind === "text")
                control = f.multiline ? (
                  <textarea id={id} className="field min-h-24" dir="auto" value={String(v ?? "")} maxLength={f.maxLength} disabled={f.readOnly} onChange={(e) => set(f.name, e.target.value)} />
                ) : (
                  <Input id={id} dir="auto" value={String(v ?? "")} maxLength={f.maxLength} disabled={f.readOnly} onChange={(e) => set(f.name, e.target.value)} />
                );
              else if (f.kind === "check") control = <Check label={v ? t.checked : t.unchecked} v={!!v} set={(b) => set(f.name, b)} disabled={f.readOnly} />;
              else if (f.kind === "radio" || (f.kind === "dropdown" && !f.editable))
                control = <Select aria-label={f.name} value={String(v ?? "")} onChange={(s) => set(f.name, s)} disabled={f.readOnly} options={[{ value: "", label: t.none }, ...f.options.map((o) => ({ value: o, label: o }))]} />;
              else if (f.kind === "dropdown")
                control = (
                  <>
                    <Input id={id} list={`${id}-l`} dir="auto" value={String(v ?? "")} disabled={f.readOnly} onChange={(e) => set(f.name, e.target.value)} />
                    <datalist id={`${id}-l`}>
                      {f.options.map((o) => (
                        <option key={o} value={o} />
                      ))}
                    </datalist>
                  </>
                );
              else if (f.kind === "list")
                control = (
                  <div className="flex flex-wrap gap-x-4">
                    {f.options.map((o) => {
                      const arr = (v as string[]) ?? [];
                      return <Check key={o} label={o} v={arr.includes(o)} disabled={f.readOnly} set={(b) => set(f.name, b ? (f.multi ? [...arr, o] : [o]) : arr.filter((x) => x !== o))} />;
                    })}
                  </div>
                );
              else control = <p className="text-sm text-text-tertiary">{f.kind === "signature" ? t.signatureField : t.buttonField}</p>;
              return (
                <div key={f.name} className="space-y-1.5">
                  {header}
                  <label htmlFor={id} className="label">
                    {label(f)}
                  </label>
                  {control}
                  {f.maxLength ? <p className="text-xs text-text-tertiary">{fmt(t.maxLength, { n: f.maxLength })}</p> : null}
                </div>
              );
            })}
          </Panel>
          {out && (
            <div className="flex justify-end">
              <Button variant="primary" onClick={() => download(out, `${pdf.file ? baseName(pdf.file.name) : "form"}-filled.pdf`)}>
                {c.download}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
