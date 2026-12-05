"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { FileText, Info, X } from "@/components/icons";
import { Check, Controls, ErrorText, Field, FileDrop, FileResult, PaneHeader, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, openPdfjs, renderPageWidth, type PdfjsDoc } from "./_pdf/core";
import { pdfBlob } from "./pdf";
import { analyse, makeSample, remove, type Findings, type Options } from "./_vision-sc/pdfwm";

type Loaded = { name: string; bytes: Uint8Array; findings: Findings };

function Preview({ doc, page, label }: { doc: PdfjsDoc | null; page: number; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    const el = host.current;
    if (!doc || !el) return;
    const n = Math.min(page, doc.numPages);
    renderPageWidth(doc, n, Math.min(900, Math.max(240, el.clientWidth)) * Math.min(2, window.devicePixelRatio || 1))
      .then((cv) => {
        if (!live) return;
        cv.className = "h-auto w-full rounded-lg border border-border-subtle bg-white";
        cv.setAttribute("role", "img");
        cv.setAttribute("aria-label", label);
        el.replaceChildren(cv);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [doc, page, label]);
  return <div ref={host} className="min-h-40" />;
}

export default function PdfWatermarkRemover({ t, c }: ToolProps) {
  const [file, setFile] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [opt, setOpt] = useState<Options>({ artifact: true, layers: true, wmAnnots: true, stampAnnots: false, pieceForms: true, text: "", matchCase: false, repeated: [] });
  const [out, setOut] = useState<{ blob: Blob; removed: number } | null>(null);
  const [before, setBefore] = useState<PdfjsDoc | null>(null);
  const [after, setAfter] = useState<PdfjsDoc | null>(null);
  const [page, setPage] = useState(1);
  const [view, setView] = useState<"after" | "before">("after");
  const run = useRef(0);

  const open = async (name: string, bytes: Uint8Array) => {
    setErr("");
    setOut(null);
    setAfter(null);
    setPage(1);
    try {
      const lib = await loadPdfLib();
      const doc = await lib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
      if (doc.isEncrypted) throw new Error("encrypted");
      const findings = await analyse(lib, doc);
      setFile({ name, bytes, findings });
      setOpt((o) => ({ ...o, repeated: [] }));
      setBefore(await openPdfjs(bytes));
    } catch (e) {
      setFile(null);
      setBefore(null);
      setErr((e as Error).message === "encrypted" ? t.encrypted : fmt(t.readError, { name }));
    }
  };

  // Re-run the removal whenever the options change, so the preview is always live.
  useEffect(() => {
    if (!file) return;
    const id = ++run.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const lib = await loadPdfLib();
        const doc = await lib.PDFDocument.load(file.bytes, { ignoreEncryption: true, updateMetadata: false });
        const r = await remove(lib, doc, opt);
        const bytes = await doc.save();
        if (id !== run.current) return;
        setOut({ blob: pdfBlob(bytes), removed: r.removed });
        setAfter(await openPdfjs(bytes));
      } catch {
        if (id === run.current) setErr(t.processError);
      } finally {
        if (id === run.current) setBusy(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [file, opt, t.processError]);

  const f = file?.findings;
  const found = f ? f.artifact + f.layerBlocks + f.wmAnnots + f.stampAnnots + f.pieceForms + f.repeated.length : 0;
  const set = <K extends keyof Options>(k: K) => (v: Options[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const pages = before?.numPages ?? 0;

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop
          accept="application/pdf,.pdf"
          c={c}
          hint={t.dropHint}
          onFiles={async ([fl]) => open(fl.name, new Uint8Array(await fl.arrayBuffer()))}
          sample={async () => {
            const bytes = await makeSample(await loadPdfLib());
            return [new File([bytes as BlobPart], "watermarked-sample.pdf", { type: "application/pdf" })];
          }}
          sampleLabel={t.sample}
        />
      ) : (
        <div className="panel flex flex-wrap items-center gap-3">
          <FileText size={20} aria-hidden="true" className="shrink-0 text-text-secondary" />
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary" dir="auto" title={file.name}>
            {file.name}
          </p>
          <Button variant="secondary" size="sm" onClick={() => (setFile(null), setBefore(null), setAfter(null), setOut(null))}>
            <X size={16} aria-hidden="true" />
            {t.change}
          </Button>
        </div>
      )}
      <ErrorText msg={err} />

      {f && (
        <>
          <Stats>
            <Stat label={t.pages} value={f.pages} />
            <Stat label={t.found} value={found} hint={found ? undefined : t.noneFound} live />
            <Stat label={t.removed} value={busy ? "..." : (out?.removed ?? 0)} live />
          </Stats>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <Controls className="space-y-3">
              <PaneHeader label={t.whatToRemove} />
              <Check label={fmt(t.artifacts, { n: f.artifact })} v={opt.artifact} set={set("artifact")} />
              <Check label={fmt(t.layers, { n: f.layerBlocks })} v={opt.layers} set={set("layers")} />
              {f.layers.length > 0 && (
                <p className="ms-7 text-[13px] text-text-secondary" dir="auto">
                  {f.layers.join(", ")}
                </p>
              )}
              <Check label={fmt(t.pieceForms, { n: f.pieceForms })} v={opt.pieceForms} set={set("pieceForms")} />
              <Check label={fmt(t.wmAnnots, { n: f.wmAnnots })} v={opt.wmAnnots} set={set("wmAnnots")} />
              <Check label={fmt(t.stampAnnots, { n: f.stampAnnots })} v={opt.stampAnnots} set={set("stampAnnots")} />
              {f.repeated.length > 0 && (
                <div className="space-y-2 border-t border-border-subtle pt-3">
                  <p className="text-sm font-medium text-text-primary">{t.repeated}</p>
                  <p className="text-[13px] text-text-secondary">{t.repeatedHint}</p>
                  {f.repeated.map((r) => (
                    <Check
                      key={r.key}
                      label={fmt(r.kind === "Image" ? t.repeatedImage : t.repeatedForm, { name: r.label, n: r.pages, size: r.size })}
                      v={opt.repeated.includes(r.key)}
                      set={(v) => setOpt((o) => ({ ...o, repeated: v ? [...o.repeated, r.key] : o.repeated.filter((k) => k !== r.key) }))}
                    />
                  ))}
                </div>
              )}
              <div className="space-y-2 border-t border-border-subtle pt-3">
                <Field label={t.textMatch} htmlFor="wm-text" hint={t.textHint}>
                  <Input id="wm-text" value={opt.text} placeholder={t.textPlaceholder} onChange={(e) => set("text")(e.target.value)} dir="auto" />
                </Field>
                <Check label={t.matchCase} v={opt.matchCase} set={set("matchCase")} />
              </div>
            </Controls>

            <div className="min-w-0 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  value={view}
                  onChange={setView}
                  label={t.preview}
                  options={[
                    { value: "after", label: t.after },
                    { value: "before", label: t.before },
                  ]}
                />
                {pages > 1 && (
                  <div className="ms-auto flex items-center gap-2">
                    <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                      {t.prev}
                    </Button>
                    <span className="text-sm text-text-secondary" aria-live="polite">
                      {fmt(t.pageOf, { n: page, total: pages })}
                    </span>
                    <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
                      {t.next}
                    </Button>
                  </div>
                )}
              </div>
              <Preview doc={view === "after" ? (after ?? before) : before} page={page} label={view === "after" ? t.after : t.before} />
            </div>
          </div>

          {out && !busy && (
            <FileResult
              c={c}
              blob={out.blob}
              filename={`${baseName(file!.name)}-clean.pdf`}
              before={file!.bytes.length}
              extra={
                out.removed === 0 ? (
                  <span className="flex items-center gap-1 text-[13px] text-text-secondary">
                    <Info size={14} aria-hidden="true" />
                    {t.nothingRemoved}
                  </span>
                ) : undefined
              }
            />
          )}
          <p className="text-[13px] text-text-secondary">{t.limits}</p>
        </>
      )}
    </div>
  );
}
