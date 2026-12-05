"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { FileText, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, CopyButton, ErrorText, FileDrop, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { openPdfjs, renderPageWidth, type PdfjsDoc } from "./_pdf/core";
import { docxToHtml, htmlDocument } from "./_docs/docx-read";
import { readBook, type ReadSheet } from "./_data-2/sheet";
import { DataTable } from "./_data-2/ui";
import { PROSE, renderMarkdown } from "./_text/md";
import { decodeText, hexDump, prettyJson, sniff, textStats, type Kind } from "./_vision-sc/viewer";

const TEXT_LIMIT = 2_000_000;
const PDF_STEP = 10;

type Opened = { file: File; kind: Kind; bytes: Uint8Array; url: string };

const SAMPLE_MD = `# Trip plan

A small Markdown file to show how the viewer works. Drop any file here: PDF, Word, Excel, CSV, images, audio, video, code or plain text.

## Packing list

- [x] Passport
- [ ] Charger
- [ ] Rain jacket

| Day | City | Budget |
| --- | --- | ---: |
| 1 | Lisbon | 120 EUR |
| 2 | Porto | 95 EUR |

> Everything opens in your browser. Nothing is uploaded.
`;

const colName = (i: number) => {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
};

function Frame({ html, title }: { html: string; title: string }) {
  // No scripts, forms, popups or same-origin access: the document is shown, never run.
  return <iframe title={title} sandbox="" srcDoc={html} className="h-[70vh] min-h-80 w-full resize-y rounded-xl border border-border bg-white" />;
}

function PdfView({ bytes, t, onInfo }: { bytes: Uint8Array; t: Record<string, string>; onInfo: (n: number) => void }) {
  const [doc, setDoc] = useState<PdfjsDoc | null>(null);
  const [shown, setShown] = useState(PDF_STEP);
  const [err, setErr] = useState("");
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    openPdfjs(bytes)
      .then((d) => live && (setDoc(d), onInfo(d.numPages)))
      .catch(() => live && setErr(t.pdfError));
    return () => {
      live = false;
    };
  }, [bytes, onInfo, t.pdfError]);
  useEffect(() => {
    const el = host.current;
    if (!doc || !el) return;
    let live = true;
    (async () => {
      const width = Math.min(1000, el.clientWidth || 600) * Math.min(2, window.devicePixelRatio || 1);
      for (let i = el.childElementCount + 1; i <= Math.min(shown, doc.numPages) && live; i++) {
        const cv = await renderPageWidth(doc, i, width);
        if (!live) return;
        cv.className = "h-auto w-full rounded-lg border border-border-subtle bg-white shadow-xs";
        cv.setAttribute("role", "img");
        cv.setAttribute("aria-label", fmt(t.pageN, { n: i }));
        el.appendChild(cv);
      }
    })().catch(() => live && setErr(t.pdfError));
    return () => {
      live = false;
    };
  }, [doc, shown, t]);
  return (
    <div className="space-y-3">
      <ErrorText msg={err} />
      <div ref={host} className="mx-auto max-w-3xl space-y-3" />
      {doc && shown < doc.numPages && (
        <div className="text-center">
          <Button variant="secondary" onClick={() => setShown((s) => s + PDF_STEP)}>
            {fmt(t.morePages, { n: Math.min(PDF_STEP, doc.numPages - shown), total: doc.numPages })}
          </Button>
        </div>
      )}
    </div>
  );
}

function TextView({ text, t, c, lang }: { text: string; t: Record<string, string>; c: ToolProps["c"]; lang?: "json" }) {
  const [wrap, setWrap] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [pretty, setPretty] = useState(true);
  const formatted = useMemo(() => (lang === "json" && pretty ? prettyJson(text) : null), [lang, pretty, text]);
  const body = formatted ?? text;
  const cut = body.length > TEXT_LIMIT;
  const shown = cut ? body.slice(0, TEXT_LIMIT) : body;
  const lines = useMemo(() => shown.split(/\r\n|\r|\n/), [shown]);
  const gutter = String(lines.length).length;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Check label={t.wrap} v={wrap} set={setWrap} />
        <Check label={t.lineNumbers} v={numbers} set={setNumbers} />
        {lang === "json" && <Check label={t.prettyJson} v={pretty} set={setPretty} />}
        <CopyButton text={body} c={c} className="ms-auto" />
      </div>
      {lang === "json" && pretty && formatted === null && <p className="text-[13px] text-text-secondary">{t.invalidJson}</p>}
      <div className="max-h-[70vh] overflow-auto rounded-xl border border-border bg-surface-section" dir="ltr" tabIndex={0} aria-label={t.contents}>
        <pre className={cn("p-3 font-mono text-[13px] leading-5 text-text-primary", wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre")}>
          {numbers
            ? lines.map((l, i) => (
                <div key={i} className="flex">
                  <span className="me-3 shrink-0 select-none text-end text-text-muted" style={{ width: `${gutter}ch` }}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">{l || " "}</span>
                </div>
              ))
            : shown}
        </pre>
      </div>
      {cut && <p className="text-[13px] text-text-secondary">{fmt(t.truncated, { n: formatBytes(TEXT_LIMIT) })}</p>}
    </div>
  );
}

function SheetView({ file, t, onInfo }: { file: File; t: Record<string, string>; onInfo: (s: ReadSheet[]) => void }) {
  const [sheets, setSheets] = useState<ReadSheet[] | null>(null);
  const [open, setOpen] = useState(0);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    readBook(file, true)
      .then((s) => live && (setSheets(s), onInfo(s)))
      .catch(() => live && setErr(t.sheetError));
    return () => {
      live = false;
    };
  }, [file, onInfo, t.sheetError]);
  if (err) return <ErrorText msg={err} />;
  if (!sheets) return <p className="text-sm text-text-secondary">{t.loading}</p>;
  const s = sheets[open];
  const width = Math.max(0, ...s.aoa.map((r) => r.length));
  return (
    <div className="space-y-3">
      {sheets.length > 1 && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={t.sheets}>
          {sheets.map((sh, i) => (
            <Button key={i} role="tab" aria-selected={i === open} variant={i === open ? "primary" : "secondary"} size="sm" onClick={() => setOpen(i)}>
              <span dir="auto">{sh.name}</span>
            </Button>
          ))}
        </div>
      )}
      {s.aoa.length ? <DataTable headers={Array.from({ length: width }, (_, i) => colName(i))} rows={s.aoa} t={t} max={500} /> : <p className="text-sm text-text-secondary">{t.emptySheet}</p>}
    </div>
  );
}

function ZipView({ file, t, onInfo }: { file: File; t: Record<string, string>; onInfo: (n: number) => void }) {
  const [list, setList] = useState<{ name: string; size: number; dir: boolean; date: Date }[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    import("jszip")
      .then(async ({ default: JSZip }) => {
        const zip = await JSZip.loadAsync(await file.arrayBuffer());
        const rows = Object.values(zip.files).map((f) => ({
          name: f.name,
          dir: f.dir,
          date: f.date,
          size: (f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
        }));
        rows.sort((a, b) => a.name.localeCompare(b.name));
        if (live) (setList(rows), onInfo(rows.filter((r) => !r.dir).length));
      })
      .catch(() => live && setErr(t.zipError));
    return () => {
      live = false;
    };
  }, [file, onInfo, t.zipError]);
  if (err) return <ErrorText msg={err} />;
  if (!list) return <p className="text-sm text-text-secondary">{t.loading}</p>;
  return (
    <DataTable
      headers={[t.colName, t.colSize, t.colModified]}
      rows={list.map((r) => [r.name, r.dir ? "" : formatBytes(r.size), r.date.toLocaleString()])}
      t={t}
      max={1000}
    />
  );
}

function HtmlLike({ html, title, t, c, source }: { html: string; title: string; t: Record<string, string>; c: ToolProps["c"]; source: string }) {
  const [view, setView] = useState<"page" | "source">("page");
  return (
    <div className="space-y-3">
      <Segmented
        value={view}
        onChange={setView}
        label={t.view}
        options={[
          { value: "page", label: t.rendered },
          { value: "source", label: t.source },
        ]}
      />
      {view === "page" ? <Frame html={html} title={title} /> : <TextView text={source} t={t} c={c} />}
    </div>
  );
}

export default function FileViewer({ t, c }: ToolProps) {
  const [cur, setCur] = useState<Opened | null>(null);
  const [err, setErr] = useState("");
  const [extra, setExtra] = useState<{ label: string; value: ReactNode } | null>(null);
  const [doc, setDoc] = useState<{ html: string; source: string } | null>(null);
  const [md, setMd] = useState<{ html: string; source: string } | null>(null);
  const [mdView, setMdView] = useState<"page" | "source">("page");

  useEffect(() => () => void (cur && URL.revokeObjectURL(cur.url)), [cur]);

  const open = async (f: File) => {
    setErr("");
    setExtra(null);
    setDoc(null);
    setMd(null);
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const kind = sniff(bytes.subarray(0, 8192), f.name, f.type);
      const type = kind === "image" && /\.svg$/i.test(f.name) ? "image/svg+xml" : f.type;
      const url = URL.createObjectURL(type && type !== f.type ? new Blob([bytes as BlobPart], { type }) : f);
      setCur({ file: f, kind, bytes, url });
      if (kind === "docx") {
        const r = await docxToHtml(bytes.slice().buffer, "embed");
        setDoc({ html: htmlDocument(r.html, f.name), source: r.html });
      } else if (kind === "markdown") {
        const src = decodeText(bytes);
        setMd({ html: await renderMarkdown(src), source: src });
        const s = textStats(src);
        setExtra({ label: t.words, value: s.words.toLocaleString() });
      } else if (kind === "text" || kind === "json" || kind === "html") {
        const s = textStats(decodeText(bytes));
        setExtra({ label: t.lines, value: s.lines.toLocaleString() });
      }
    } catch {
      setErr(fmt(t.readError, { name: f.name }));
    }
  };

  const text = useMemo(() => (cur && ["text", "json", "html"].includes(cur.kind) ? decodeText(cur.bytes) : ""), [cur]);
  const onPdf = useMemo(() => (n: number) => setExtra({ label: t.pages, value: n }), [t.pages]);
  const onSheets = useMemo(() => (s: ReadSheet[]) => setExtra({ label: t.sheets, value: s.length }), [t.sheets]);
  const onZip = useMemo(() => (n: number) => setExtra({ label: t.files, value: n }), [t.files]);

  const kindLabel: Record<Kind, string> = {
    pdf: t.kPdf,
    image: t.kImage,
    video: t.kVideo,
    audio: t.kAudio,
    docx: t.kDocx,
    sheet: t.kSheet,
    markdown: t.kMarkdown,
    html: t.kHtml,
    json: t.kJson,
    text: t.kText,
    zip: t.kZip,
    binary: t.kBinary,
  };

  return (
    <div className="space-y-4">
      {!cur ? (
        <FileDrop c={c} hint={t.dropHint} onFiles={([f]) => open(f)} sample={() => [new File([SAMPLE_MD], "trip-plan.md", { type: "text/markdown" })]} sampleLabel={t.sample} />
      ) : (
        <div className="panel flex flex-wrap items-center gap-3">
          <FileText size={20} aria-hidden="true" className="shrink-0 text-text-secondary" />
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-text-primary" dir="auto" title={cur.file.name}>
            {cur.file.name}
          </p>
          <Button variant="secondary" size="sm" onClick={() => setCur(null)}>
            <X size={16} aria-hidden="true" />
            {t.openAnother}
          </Button>
        </div>
      )}
      <ErrorText msg={err} />

      {cur && (
        <>
          <Stats>
            <Stat label={t.type} value={kindLabel[cur.kind]} hint={cur.file.type || undefined} />
            <Stat label={t.size} value={formatBytes(cur.file.size)} />
            {cur.file.lastModified > 0 && <Stat label={t.modified} value={new Date(cur.file.lastModified).toLocaleDateString()} />}
            {extra && <Stat label={extra.label} value={extra.value} live />}
          </Stats>

          {cur.kind === "pdf" && <PdfView key={cur.url} bytes={cur.bytes} t={t} onInfo={onPdf} />}
          {cur.kind === "image" && (
            <div className="grid place-items-center rounded-xl border border-border bg-[conic-gradient(#8882_25%,transparent_0_50%,#8882_0_75%,transparent_0)] bg-[length:20px_20px] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={cur.url}
                alt={cur.file.name}
                className="max-h-[70vh] max-w-full object-contain"
                onLoad={(e) => setExtra({ label: t.dimensions, value: `${e.currentTarget.naturalWidth} x ${e.currentTarget.naturalHeight} px` })}
                onError={() => setErr(t.imageError)}
              />
            </div>
          )}
          {cur.kind === "video" && (
            <video
              src={cur.url}
              controls
              className="max-h-[70vh] w-full rounded-xl bg-black"
              onLoadedMetadata={(e) => setExtra({ label: t.duration, value: `${e.currentTarget.videoWidth} x ${e.currentTarget.videoHeight}, ${Math.round(e.currentTarget.duration)} s` })}
              onError={() => setErr(t.mediaError)}
            />
          )}
          {cur.kind === "audio" && (
            <audio
              src={cur.url}
              controls
              className="w-full"
              onLoadedMetadata={(e) => setExtra({ label: t.duration, value: `${Math.round(e.currentTarget.duration)} s` })}
              onError={() => setErr(t.mediaError)}
            />
          )}
          {cur.kind === "docx" && doc && <HtmlLike html={doc.html} source={doc.source} title={cur.file.name} t={t} c={c} />}
          {cur.kind === "html" && <HtmlLike html={text} source={text} title={cur.file.name} t={t} c={c} />}
          {cur.kind === "markdown" && md && (
            <div className="space-y-3">
              <Segmented
                value={mdView}
                onChange={setMdView}
                label={t.view}
                options={[
                  { value: "page", label: t.rendered },
                  { value: "source", label: t.source },
                ]}
              />
              {mdView === "page" ? (
                <div className="panel">
                  <div className={PROSE} dir="auto" dangerouslySetInnerHTML={{ __html: md.html }} />
                </div>
              ) : (
                <TextView text={md.source} t={t} c={c} />
              )}
            </div>
          )}
          {cur.kind === "sheet" && <SheetView key={cur.url} file={cur.file} t={t} onInfo={onSheets} />}
          {cur.kind === "zip" && <ZipView key={cur.url} file={cur.file} t={t} onInfo={onZip} />}
          {cur.kind === "json" && <TextView key={cur.url} text={text} t={t} c={c} lang="json" />}
          {cur.kind === "text" && <TextView text={text} t={t} c={c} />}
          {cur.kind === "binary" && (
            <div className="space-y-2">
              <p className="text-sm text-text-secondary">{fmt(t.binaryNote, { n: formatBytes(Math.min(4096, cur.bytes.length)) })}</p>
              <pre className="max-h-[60vh] overflow-auto rounded-xl border border-border bg-surface-section p-3 font-mono text-[12px] leading-5 text-text-primary" dir="ltr" tabIndex={0} aria-label={t.hex}>
                {hexDump(cur.bytes)}
              </pre>
            </div>
          )}
          <p className="text-[13px] text-text-secondary">{t.privacy}</p>
        </>
      )}
    </div>
  );
}
