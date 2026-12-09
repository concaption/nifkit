"use client";
// PDF to Word: rebuilds the PDF as an editable .docx (headings, paragraphs, lists, tables) with a live
// Word-style preview and a settings sidebar. Scanned pages go in as pictures.
import { useEffect, useMemo, useRef, useState } from "react";
import { Info, Layers } from "@/components/icons";
import Modal from "@/components/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ErrorText, FileResult, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { extractText, type PageText } from "./_pdf-2/text";
import { HtmlPreview, Progress } from "./_pdf-2/ui";
import { canvasBlob, formatRanges, openPdfjs, parseRanges, renderPage, tryRanges, type PdfjsDoc } from "./_pdf/core";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { DEFAULT_LAYOUT, layout, type LayoutOpts } from "./_pdf-3/layout";
import { buildDocx } from "./_pdf-3/docx";
import { previewHtml } from "./_pdf-3/preview";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";

type Settings = LayoutOpts & { size: "pdf" | "a4" | "letter"; font: string };
const DEFAULTS: Settings = { ...DEFAULT_LAYOUT, size: "pdf", font: "auto" };
const FONTS = ["Calibri", "Arial", "Times New Roman", "Georgia", "Cambria", "Verdana"];
const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

export default function PdfToWord({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [text, setText] = useState<PageText[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [range, setRange] = useState("");
  const [s, set, reset, changed] = useStoredSettings("pdf-to-word", DEFAULTS);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [building, setBuilding] = useState(false);
  const [view, setView] = useState<"word" | "pdf">("word");
  const [picking, setPicking] = useState(false);
  const [images, setImages] = useState<Map<number, { png: Uint8Array; url: string }>>(new Map());
  const docRef = useRef<PdfjsDoc | null>(null);

  // Read the text layer (with fonts, for bold/italic) once per file.
  useEffect(() => {
    setText([]);
    setErr("");
    setBlob(null);
    setRange("");
    setImages((m) => {
      m.forEach((v) => URL.revokeObjectURL(v.url));
      return new Map();
    });
    docRef.current?.destroy();
    docRef.current = null;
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

  // Page range.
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

  const doc = useMemo(() => (picked.length ? layout(picked, s) : null), [picked, s]);
  const first = picked[0];
  const [pageW, pageH] = useMemo(() => {
    if (!first) return [595.28, 841.89];
    if (s.size === "pdf") return [first.width, first.height];
    const [w, h] = SIZES[s.size];
    return first.width > first.height ? [h, w] : [w, h];
  }, [first, s.size]);
  const margin = s.size === "pdf" && doc ? Math.min(90, Math.max(36, doc.margin)) : 72;
  const font = s.font === "auto" ? doc?.font ?? "" : s.font;

  // Pages that go in as pictures (scans, or every page in "exact look" mode): render each once.
  const need = useMemo(() => (doc ? doc.blocks.flatMap((b) => (b.k === "img" ? [b.page] : [])) : []), [doc]);
  const missing = need.filter((n) => !images.has(n));
  useEffect(() => {
    if (!pdf.bytes || !missing.length) return;
    let live = true;
    (async () => {
      docRef.current ??= await openPdfjs(pdf.bytes!);
      const add = new Map<number, { png: Uint8Array; url: string }>();
      for (const [k, n] of missing.entries()) {
        if (!live) return;
        setProgress(fmt(t.rendering, { n: k + 1, total: missing.length }));
        const cv = await renderPage(docRef.current, n, 2);
        const b = await canvasBlob(cv, "image/png");
        add.set(n, { png: new Uint8Array(await b.arrayBuffer()), url: URL.createObjectURL(b) });
        cv.width = cv.height = 0;
      }
      if (live) setImages((m) => new Map([...m, ...add]));
    })()
      .catch(() => live && setErr(t.failed))
      .finally(() => live && setProgress(""));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf.bytes, missing.join(","), t]);

  // Build the .docx whenever the document or settings change (debounced).
  const ready = !!doc && !missing.length;
  useEffect(() => {
    if (!ready || !doc) return;
    let live = true;
    setBuilding(true);
    const id = setTimeout(() => {
      buildDocx(doc.blocks, { title: baseName(pdf.file?.name ?? "document"), font, pageW, pageH, margin, images: new Map([...images].map(([k, v]) => [k, v.png])) })
        .then((b) => live && setBlob(b))
        .catch(() => live && setErr(t.failed))
        .finally(() => live && setBuilding(false));
    }, 200);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [ready, doc, font, pageW, pageH, margin, images, pdf.file, t]);

  const html = useMemo(
    () => (doc ? previewHtml(doc.blocks, { pageW, margin, font, images: new Map([...images].map(([k, v]) => [k, v.url])), labels: { page: t.pageLabel, scanned: t.scannedPage } }) : ""),
    [doc, pageW, margin, font, images, t],
  );

  const name = `${baseName(pdf.file?.name ?? "document")}.docx`;
  const scans = s.mode === "edit" && doc ? doc.counts.images : 0;
  const allScanned = s.mode === "edit" && !!doc && doc.counts.images === doc.counts.pages && !s.scanned;

  if (!pdf.file || !text.length)
    return (
      <div className="space-y-4">
        <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} hint={t.hint} />
        <Progress text={progress} />
        <ErrorText msg={err} />
      </div>
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
        <Progress text={progress} />
        <ErrorText msg={err || (allScanned ? t.noText : "")} />
        {blob && !building ? (
          <FileResult c={c} blob={blob} filename={name} extra={<span className="text-[13px] text-text-secondary">{t.opensIn}</span>} />
        ) : (
          <div className="panel flex items-center gap-3 text-sm text-text-secondary" aria-live="polite">
            <span className="skeleton h-10 w-10 rounded-xl" />
            {t.building}
          </div>
        )}
        {scans > 0 && (
          <Note icon={<Info size={16} aria-hidden="true" />}>{fmt(t.scansNote, { n: scans })}</Note>
        )}
        {doc && (
          <Stats>
            <Stat label={t.pagesLabel} value={doc.counts.pages} />
            <Stat label={t.words} value={doc.counts.words.toLocaleString()} />
            <Stat label={t.headings} value={doc.counts.headings} />
            <Stat label={t.tablesLabel} value={doc.counts.tables} hint={doc.counts.lists ? fmt(t.listItemsHint, { n: doc.counts.lists }) : undefined} />
          </Stats>
        )}
        <section aria-label={t.preview} className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.preview}</h2>
            <span className="me-auto hidden text-xs text-text-tertiary sm:inline">{view === "word" ? t.previewNote : t.originalNote}</span>
            <Segmented
              label={t.preview}
              size="sm"
              value={view}
              onChange={setView}
              options={[
                { value: "word", label: t.viewWord },
                { value: "pdf", label: t.viewPdf },
              ]}
            />
          </div>
          {view === "word" ? <HtmlPreview html={html} title={t.preview} className="h-[30rem] sm:h-[44rem]" /> : <Original bytes={pdf.bytes} pages={picked.map((p) => p.n)} t={t} />}
        </section>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.remembered}>
        <Group title={t.conversion}>
          <Segmented
            label={t.conversion}
            value={s.mode}
            onChange={(v) => set({ mode: v })}
            options={[
              { value: "edit", label: t.modeEdit },
              { value: "image", label: t.modeImage },
            ]}
          />
          <p className="text-xs text-text-tertiary">{s.mode === "edit" ? t.modeEditHint : t.modeImageHint}</p>
        </Group>

        <Group title={t.pagesLabel}>
          <Input label={t.pageRange} placeholder={fmt(t.allPages, { n: text.length })} value={range} onChange={(e) => setRange(e.target.value)} error={rangeErr || undefined} dir="ltr" inputMode="numeric" />
          {text.length > 1 && (
            <Button variant="secondary" size="sm" className="gap-1.5 self-start" onClick={() => setPicking(true)}>
              <Layers size={14} aria-hidden="true" />
              {t.choosePages}
            </Button>
          )}
        </Group>

        {s.mode === "edit" && (
          <Group title={t.structure}>
            <Toggle label={t.detectHeadings} hint={t.detectHeadingsHint} v={s.headings} set={(v) => set({ headings: v })} />
            <Toggle label={t.detectLists} v={s.lists} set={(v) => set({ lists: v })} />
            <Toggle label={t.detectTables} hint={t.detectTablesHint} v={s.tables} set={(v) => set({ tables: v })} />
            <Toggle label={t.keepStyles} v={s.styles} set={(v) => set({ styles: v })} />
            <Toggle label={t.keepSizes} hint={t.keepSizesHint} v={s.sizes} set={(v) => set({ sizes: v })} />
            <Toggle label={t.removeHeaders} hint={doc?.counts.removed ? fmt(t.removedHint, { n: doc.counts.removed }) : t.removeHeadersHint} v={s.headers} set={(v) => set({ headers: v })} />
            <Toggle label={t.scannedImages} hint={t.scannedImagesHint} v={s.scanned} set={(v) => set({ scanned: v })} />
          </Group>
        )}

        <Group title={t.page}>
          <Toggle label={t.pageBreaks} hint={t.pageBreaksHint} v={s.breaks} set={(v) => set({ breaks: v })} />
          <Select
            label={t.pageSize}
            value={s.size}
            onChange={(v) => set({ size: v as Settings["size"] })}
            options={[
              { value: "pdf", label: t.sameAsPdf },
              { value: "a4", label: "A4" },
              { value: "letter", label: "Letter" },
            ]}
          />
          {s.mode === "edit" && (
            <Select
              label={t.font}
              value={s.font}
              onChange={(v) => set({ font: v })}
              options={[{ value: "auto", label: doc?.font ? fmt(t.fontFromPdf, { font: doc.font }) : t.fontDefault }, ...FONTS.map((f) => ({ value: f, label: f }))]}
            />
          )}
        </Group>
      </SettingsPanel>
      {picking && pdf.bytes && (
        <PickPages
          bytes={pdf.bytes}
          total={text.length}
          range={range}
          t={t}
          onClose={() => setPicking(false)}
          onSave={(r) => setRange(r)}
        />
      )}
    </div>
  );
}

/** The PDF's own pages, rendered, so the Word preview can be checked against the original. */
function Original({ bytes, pages, t }: { bytes: Uint8Array | null; pages: number[]; t: Record<string, string> }) {
  const { doc } = usePdfjs(bytes);
  const thumbs = useThumbs(doc, 760);
  return (
    <div className="h-[30rem] space-y-4 overflow-auto rounded-xl border border-border bg-surface-section p-4 sm:h-[44rem]">
      {pages.map((n) => (
        <figure key={n} className="mx-auto max-w-[760px] space-y-1">
          {thumbs[n - 1] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbs[n - 1]} alt={fmt(t.pageN, { n })} className="w-full bg-white shadow-xs" />
          ) : (
            <span className="block aspect-[3/4] w-full animate-pulse rounded-sm bg-surface-elevated" />
          )}
          <figcaption className="text-center text-xs tabular-nums text-text-tertiary">{fmt(t.pageN, { n })}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function PickPages({ bytes, total, range, t, onClose, onSave }: { bytes: Uint8Array; total: number; range: string; t: Record<string, string>; onClose: () => void; onSave: (r: string) => void }) {
  const { doc } = usePdfjs(bytes);
  const thumbs = useThumbs(doc, 140);
  const [sel, setSel] = useState(() => new Set(tryRanges(range, total) ?? []));
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t.choosePages}
      closeLabel={t.close}
      footer={
        <>
          <span className="me-auto text-sm tabular-nums text-text-secondary">{fmt(t.selectedCount, { n: sel.size, total })}</span>
          <Button variant="ghost" onClick={onClose}>
            {t.cancel}
          </Button>
          <Button
            disabled={!sel.size}
            onClick={() => {
              onSave(sel.size === total ? "" : formatRanges([...sel]));
              onClose();
            }}
          >
            {t.done}
          </Button>
        </>
      }
    >
      <PagePicker total={total} thumbs={thumbs} selected={sel} onChange={setSel} t={{ ...t, page: t.pageN, pagesLabel: t.pageRange }} label={t.pageRange} />
    </Modal>
  );
}

