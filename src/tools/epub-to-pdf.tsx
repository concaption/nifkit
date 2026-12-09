"use client";
// EPUB to PDF: ebooks laid out onto real pages in the browser. Own EPUB reader (container, OPF, nav/NCX, DRM
// detection) on JSZip, own XHTML + CSS subset to blocks, own line breaker and paginator onto pdf-lib, the book's
// table of contents as PDF bookmarks, a printed contents page with page numbers, batch with a ZIP download and a
// pdf.js page preview. Latin books use the built-in PDF fonts; other scripts use the shared Noto/HarfBuzz engine.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { BookOpen, ChevronLeft, ChevronRight, Download, Trash } from "@/components/icons";
import { ChipGroup, Check, ErrorText, FileDrop, FileResult, MoreOptions, Panel, download, fmt, formatBytes, useUrlState, type ToolProps } from "./kit";
import { pdfBlob, pdfjs } from "./pdf";
import type { Prepared, Options } from "./_kit-docs/epub/layout";

type Status = "queued" | "reading" | "converting" | "done" | "error" | "needsFont";
type Out = { blob: Blob; pages: number; lossy: boolean; degraded: boolean; skipped: number; outline: number; key: string };
type Job = { id: string; file: File; status: Status; progress: number; err?: string; out?: Out; info?: { title: string; author: string; words: number }; fontBytes?: number };

const LH = { tight: 1.3, normal: 1.45, loose: 1.65 } as const;
type LhKey = keyof typeof LH;
const PAGES = ["a4", "letter", "a5", "6x9", "5x8", "a6"];
const PAGE_KEY: Record<string, string> = { a4: "pageA4", letter: "pageLetter", a5: "pageA5", "6x9": "page6x9", "5x8": "page5x8", a6: "pageA6" };
const ERR_KEY: Record<string, string> = {
  notZip: "errNotZip",
  kindle: "errKindle",
  pdf: "errPdf",
  notEpub: "errNotEpub",
  noOpf: "errNoOpf",
  empty: "errEmpty",
  drmAdobe: "errDrmAdobe",
  drmApple: "errDrmApple",
  drmLcp: "errDrmLcp",
  drm: "errDrm",
};

let seq = 0;
const outName = (name: string) => name.replace(/\.(epub|kepub|zip)$/i, "") + ".pdf";

/** GIF / WebP / SVG / BMP / AVIF -> PNG through the browser's own decoder. */
async function decodeImage(bytes: Uint8Array, mime: string): Promise<Uint8Array | null> {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime || "application/octet-stream" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let w = img.naturalWidth || 1000,
      h = img.naturalHeight || 750;
    const s = Math.min(1, 2400 / Math.max(w, h));
    w = Math.max(1, Math.round(w * s));
    h = Math.max(1, Math.round(h * s));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d")!.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The sample's cover, drawn on a canvas so the sample needs no asset file. */
async function sampleCover(): Promise<Uint8Array | undefined> {
  const cv = document.createElement("canvas");
  cv.width = 600;
  cv.height = 900;
  const g = cv.getContext("2d");
  if (!g) return undefined;
  const grad = g.createLinearGradient(0, 0, 0, 900);
  grad.addColorStop(0, "#0f2a44");
  grad.addColorStop(1, "#1d5a7a");
  g.fillStyle = grad;
  g.fillRect(0, 0, 600, 900);
  // Beam and tower.
  g.fillStyle = "rgba(255,226,140,0.28)";
  g.beginPath();
  g.moveTo(300, 330);
  g.lineTo(600, 230);
  g.lineTo(600, 430);
  g.closePath();
  g.fill();
  g.fillStyle = "#f3efe6";
  g.beginPath();
  g.moveTo(270, 700);
  g.lineTo(285, 360);
  g.lineTo(315, 360);
  g.lineTo(330, 700);
  g.closePath();
  g.fill();
  g.fillStyle = "#ffd76a";
  g.fillRect(282, 315, 36, 45);
  g.fillStyle = "#0b1d2e";
  g.fillRect(0, 700, 600, 200);
  g.fillStyle = "#ffffff";
  g.textAlign = "center";
  g.font = "bold 52px Georgia, serif";
  g.fillText("Keepers of", 300, 130);
  g.fillText("the Light", 300, 195);
  g.font = "24px Georgia, serif";
  g.fillText("Nifkit Sample Press", 300, 800);
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined;
}

export default function EpubToPdf({ t, c }: ToolProps) {
  const [page, setPage] = useState("a5");
  const [margin, setMargin] = useState(15);
  const [size, setSize] = useState(11);
  const [lh, setLh] = useState<LhKey>("normal");
  const [font, setFont] = useState<"serif" | "sans">("serif");
  const [justify, setJustify] = useState(true);
  const [images, setImages] = useState(true);
  const [cover, setCover] = useState(true);
  const [contents, setContents] = useState(true);
  const [pageNumbers, setPageNumbers] = useState(true);
  const [chapterBreak, setChapterBreak] = useState(true);

  useUrlState({
    page: { value: page, set: (v) => PAGES.includes(v) && setPage(v), default: "a5" },
    m: { value: margin, set: (v) => setMargin(Math.max(5, Math.min(35, v))), default: 15 },
    fs: { value: size, set: (v) => setSize(Math.max(7, Math.min(20, v))), default: 11 },
    lh: { value: lh, set: (v) => v in LH && setLh(v as LhKey), default: "normal" },
    font: { value: font, set: (v) => (v === "serif" || v === "sans") && setFont(v), default: "serif" },
    j: { value: justify, set: setJustify, default: true },
    img: { value: images, set: setImages, default: true },
    cov: { value: cover, set: setCover, default: true },
    toc: { value: contents, set: setContents, default: true },
    pn: { value: pageNumbers, set: setPageNumbers, default: true },
    ch: { value: chapterBreak, set: setChapterBreak, default: true },
  });

  const opts: Options = useMemo(
    () => ({ page, margin, size, lineHeight: LH[lh], font, justify, images, cover, contents, pageNumbers, chapterBreak }),
    [page, margin, size, lh, font, justify, images, cover, contents, pageNumbers, chapterBreak],
  );
  const optsKey = JSON.stringify(opts);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [fontOk, setFontOk] = useState(false);
  const [zipping, setZipping] = useState(false);
  const prepRef = useRef(new Map<string, Prepared>());
  const running = useRef<{ id: string; key: string; ctrl: AbortController } | null>(null);
  const [tick, setTick] = useState(0);

  const patch = useCallback((id: string, p: Partial<Job>) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...p } : j))), []);

  const addFiles = useCallback((files: File[]) => {
    const add = files.map((file) => ({ id: `b${++seq}`, file, status: "queued" as Status, progress: 0 }));
    setJobs((js) => [...js, ...add]);
    setSel((s) => s ?? add[0]?.id ?? null);
  }, []);

  const run = useCallback(
    async (job: Job, key: string, o: Options) => {
      const ctrl = new AbortController();
      running.current = { id: job.id, key, ctrl };
      try {
        const [{ default: JSZip }, E, L, F] = await Promise.all([import("jszip"), import("./_kit-docs/epub/epub"), import("./_kit-docs/epub/layout"), import("./_business/doc/fonts")]);
        let prep = prepRef.current.get(job.id);
        if (!prep) {
          patch(job.id, { status: "reading", progress: 0, err: undefined });
          const book = await E.openEpub(new Uint8Array(await job.file.arrayBuffer()), JSZip);
          prep = await L.prepare(book, { signal: ctrl.signal, onProgress: (f) => patch(job.id, { progress: f * 0.3 }) });
          prepRef.current.set(job.id, prep);
          patch(job.id, { info: { title: book.title, author: book.author, words: prep.words } });
        }
        if (prep.plan && !fontOk && !(await F.planCached(prep.plan))) {
          patch(job.id, { status: "needsFont", fontBytes: prep.plan.bytes });
          return;
        }
        patch(job.id, { status: "converting", progress: 0.3 });
        const out = await L.render(prep, o, {
          decodeImage,
          fontSource: F.browserSource,
          signal: ctrl.signal,
          onProgress: (f) => patch(job.id, { progress: 0.3 + f * 0.7 }),
          strings: { contents: t.contentsTitle, untitled: t.untitled },
        });
        patch(job.id, { status: "done", progress: 1, out: { blob: pdfBlob(out.bytes), pages: out.pages, lossy: out.lossy, degraded: out.degraded, skipped: out.skippedImages, outline: out.outline, key } });
      } catch (e) {
        if ((e as Error)?.name === "AbortError") {
          patch(job.id, { status: "queued" });
          return;
        }
        const code = (e as { code?: string })?.code;
        const fontFail = !code && prepRef.current.get(job.id)?.plan && /fetch|font|network|load/i.test(String((e as Error)?.message ?? ""));
        patch(job.id, { status: "error", err: code && ERR_KEY[code] ? ERR_KEY[code] : fontFail ? "fontFailed" : "errGeneric" });
      } finally {
        if (running.current?.ctrl === ctrl) running.current = null;
        setTick((x) => x + 1);
      }
    },
    [fontOk, patch, t.contentsTitle, t.untitled],
  );

  // One book at a time; an option change cancels the running layout and starts over with the new options.
  useEffect(() => {
    const cur = running.current;
    if (cur) {
      if (cur.key !== optsKey || !jobs.some((j) => j.id === cur.id)) cur.ctrl.abort();
      return;
    }
    const next = jobs.find((j) => (j.status === "queued" || j.status === "done") && j.out?.key !== optsKey) ?? (fontOk ? jobs.find((j) => j.status === "needsFont") : undefined);
    if (!next) return;
    const timer = setTimeout(() => run(next, optsKey, opts), next.out ? 300 : 0);
    return () => clearTimeout(timer);
  }, [jobs, optsKey, opts, run, tick, fontOk]);

  const remove = (id: string) => {
    prepRef.current.delete(id);
    if (running.current?.id === id) running.current.ctrl.abort();
    setJobs((js) => js.filter((j) => j.id !== id));
    setSel((s) => (s === id ? (jobs.find((j) => j.id !== id)?.id ?? null) : s));
  };
  const clear = () => {
    running.current?.ctrl.abort();
    prepRef.current.clear();
    setJobs([]);
    setSel(null);
  };
  const sample = async () => {
    const [{ default: JSZip }, { makeSampleEpub }] = await Promise.all([import("jszip"), import("./_kit-docs/epub/sample")]);
    const bytes = await makeSampleEpub(JSZip, await sampleCover());
    return [new File([bytes as BlobPart], "keepers-of-the-light.epub", { type: "application/epub+zip" })];
  };

  const done = jobs.filter((j) => j.out);
  const zipAll = async () => {
    setZipping(true);
    try {
      const { default: JSZip } = await import("jszip");
      const z = new JSZip();
      const used = new Set<string>();
      for (const j of done) {
        let n = outName(j.file.name);
        for (let k = 2; used.has(n); k++) n = outName(j.file.name).replace(/\.pdf$/, ` (${k}).pdf`);
        used.add(n);
        z.file(n, j.out!.blob);
      }
      download(await z.generateAsync({ type: "blob", compression: "STORE" }), "epub-to-pdf.zip", "application/zip");
    } finally {
      setZipping(false);
    }
  };

  const selected = jobs.find((j) => j.id === sel) ?? jobs[0];
  const needFont = jobs.find((j) => j.status === "needsFont");

  const options = (
    <Panel className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label={t.page} value={page} onChange={setPage} options={PAGES.map((p) => ({ value: p, label: t[PAGE_KEY[p]] }))} />
        <ChipGroup label={t.font} value={font} onChange={(v) => setFont(v as "serif" | "sans")} options={[{ value: "serif", label: t.fontSerif }, { value: "sans", label: t.fontSans }]} />
        <Slider label={t.fontSize} value={size} onChange={setSize} min={7} max={20} step={0.5} formatValue={(v) => `${v} pt`} thumbLabel={t.fontSize} />
        <Slider label={t.margin} value={margin} onChange={setMargin} min={5} max={35} step={1} formatValue={(v) => `${v} mm`} thumbLabel={t.margin} />
      </div>
      <ChipGroup label={t.lineHeight} value={lh} onChange={(v) => setLh(v as LhKey)} options={(["tight", "normal", "loose"] as LhKey[]).map((k) => ({ value: k, label: t[`lh${k[0].toUpperCase()}${k.slice(1)}`] }))} />
      <MoreOptions c={c}>
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Check label={t.cover} v={cover} set={setCover} />
          <Check label={t.contents} v={contents} set={setContents} />
          <Check label={t.pageNumbers} v={pageNumbers} set={setPageNumbers} />
          <Check label={t.images} v={images} set={setImages} />
          <Check label={t.justify} v={justify} set={setJustify} />
          <Check label={t.chapterBreak} v={chapterBreak} set={setChapterBreak} />
        </div>
        <p className="mt-2 text-xs text-text-tertiary">{t.fontNote}</p>
      </MoreOptions>
    </Panel>
  );

  if (!jobs.length)
    return (
      <div className="space-y-4">
        <FileDrop accept=".epub,.kepub,application/epub+zip" multiple onFiles={addFiles} c={c} hint={t.hint} sample={sample} />
        {options}
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </div>
    );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-4">
          <Panel className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.books}</h2>
              <div className="flex gap-2">
                {done.length > 1 && (
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" isLoading={zipping} onClick={zipAll}>
                    <Download size={15} aria-hidden="true" />
                    {t.downloadZip}
                  </Button>
                )}
                <Button type="button" size="sm" variant="secondary" onClick={clear}>
                  {t.clearAll}
                </Button>
              </div>
            </div>
            <ul className="space-y-1.5">
              {jobs.map((j) => {
                const active = selected?.id === j.id;
                const busy = j.status === "reading" || j.status === "converting";
                return (
                  <li key={j.id} className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 ${active ? "border-border-strong bg-surface-secondary" : "border-border-subtle"}`}>
                    <button type="button" className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus" aria-pressed={active} onClick={() => setSel(j.id)}>
                      <BookOpen size={18} aria-hidden="true" className="shrink-0 text-text-tertiary" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-text-primary" dir="auto">
                          {j.info?.title || j.file.name}
                        </span>
                        <span className="block truncate text-xs text-text-secondary" dir="auto">
                          {j.status === "error"
                            ? t.failed
                            : j.status === "needsFont"
                              ? formatBytes(j.fontBytes ?? 0)
                              : busy
                                ? `${j.status === "reading" ? t.reading : t.converting} ${Math.round(j.progress * 100)}%`
                                : j.out
                                  ? [fmt(t.done, { pages: j.out.pages }), j.info?.author && fmt(t.byAuthor, { author: j.info.author })].filter(Boolean).join(" · ")
                                  : t.queued}
                        </span>
                        {busy && (
                          <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-tertiary" aria-hidden="true">
                            <span className="block h-full rounded-full bg-accent-primary transition-[width] motion-reduce:transition-none" style={{ width: `${Math.round(j.progress * 100)}%` }} />
                          </span>
                        )}
                      </span>
                    </button>
                    <IconButton label={fmt(t.remove, { name: j.file.name })} variant="ghost" size="sm" onClick={() => remove(j.id)}>
                      <Trash size={15} />
                    </IconButton>
                  </li>
                );
              })}
            </ul>
            <FileDrop accept=".epub,.kepub,application/epub+zip" multiple onFiles={addFiles} c={c} compact hint={t.addMore} />
          </Panel>

          {needFont && (
            <Panel className="space-y-2">
              <p className="text-sm text-text-primary">{fmt(t.fontDownload, { size: formatBytes(needFont.fontBytes ?? 0) })}</p>
              <Button type="button" onClick={() => setFontOk(true)}>
                {t.fontButton}
              </Button>
            </Panel>
          )}

          {options}
        </div>

        <div className="min-w-0 space-y-3">
          {selected?.status === "error" && <ErrorText variant="panel" msg={t[selected.err ?? "errGeneric"]} />}
          {selected?.out && (
            <>
              <FileResult c={c} blob={selected.out.blob} filename={outName(selected.file.name)} before={selected.file.size} />
              <Preview key={selected.id} blob={selected.out.blob} t={t} busy={selected.status === "converting"} />
              <ul className="space-y-1 text-xs text-text-secondary">
                {selected.info && selected.info.words > 0 && <li>{fmt(t.words, { n: selected.info.words.toLocaleString() })}</li>}
                {selected.out.outline > 0 && <li>{fmt(t.chapters, { n: selected.out.outline })}</li>}
                {selected.out.skipped > 0 && <li className="text-semantic-warning">{fmt(t.imagesSkipped, { n: selected.out.skipped })}</li>}
                {selected.out.lossy && <li className="text-semantic-warning">{t.lossy}</li>}
                {selected.out.degraded && <li className="text-semantic-warning">{t.degraded}</li>}
              </ul>
            </>
          )}
          {selected && !selected.out && selected.status !== "error" && selected.status !== "needsFont" && (
            <Panel className="grid min-h-[320px] place-items-center text-sm text-text-secondary" aria-live="polite">
              {selected.status === "reading" ? t.reading : selected.status === "converting" ? t.converting : t.queued}
            </Panel>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}

/** One page of the PDF drawn with pdf.js, sized to the panel. Keeps the page number across re-renders. */
function Preview({ blob, t, busy }: { blob: Blob; t: Record<string, string>; busy: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(1);
  const [total, setTotal] = useState(0);
  const [width, setWidth] = useState(0);
  const docRef = useRef<{ doc: import("pdfjs-dist").PDFDocumentProxy; blob: Blob } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let off = false;
    let task: { cancel(): void } | null = null;
    (async () => {
      if (!width) return;
      if (docRef.current?.blob !== blob) {
        const lib = await pdfjs();
        const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
        if (off) return void doc.destroy();
        docRef.current?.doc.destroy();
        docRef.current = { doc, blob };
        setTotal(doc.numPages);
      }
      const doc = docRef.current!.doc;
      const pn = Math.min(n, doc.numPages);
      const pg = await doc.getPage(pn);
      if (off || !canvas.current) return;
      const v0 = pg.getViewport({ scale: 1 });
      const cssW = Math.min(width, 640);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const v = pg.getViewport({ scale: (cssW / v0.width) * dpr });
      const cv = canvas.current;
      cv.width = Math.round(v.width);
      cv.height = Math.round(v.height);
      cv.style.width = `${cssW}px`;
      cv.style.height = `${Math.round(v.height / dpr)}px`;
      const r = pg.render({ canvasContext: cv.getContext("2d")!, viewport: v });
      task = r;
      await r.promise.catch(() => {});
    })().catch(() => {});
    return () => {
      off = true;
      task?.cancel();
    };
  }, [blob, n, width]);

  useEffect(() => () => void docRef.current?.doc.destroy(), []);
  const go = (d: number) => setN((x) => Math.max(1, Math.min(total || 1, x + d)));

  return (
    <Panel className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.preview}</h2>
        <div className="flex items-center gap-1.5">
          <IconButton label={t.prevPage} variant="secondary" size="sm" disabled={n <= 1} onClick={() => go(-1)}>
            <ChevronLeft size={15} className="rtl:-scale-x-100" />
          </IconButton>
          <span className="min-w-[7.5rem] text-center text-xs tabular-nums text-text-secondary" aria-live="polite">
            {fmt(t.pageOf, { n: Math.min(n, total || 1), total: total || 1 })}
          </span>
          <IconButton label={t.nextPage} variant="secondary" size="sm" disabled={n >= total} onClick={() => go(1)}>
            <ChevronRight size={15} className="rtl:-scale-x-100" />
          </IconButton>
        </div>
      </div>
      <div
        ref={box}
        className={`flex justify-center rounded-lg bg-surface-tertiary p-2 outline-none focus-visible:ring-2 focus-visible:ring-focus ${busy ? "opacity-60" : ""}`}
        tabIndex={0}
        role="group"
        aria-label={t.preview}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "PageDown") (e.preventDefault(), go(document.dir === "rtl" && e.key === "ArrowRight" ? -1 : 1));
          if (e.key === "ArrowLeft" || e.key === "PageUp") (e.preventDefault(), go(document.dir === "rtl" && e.key === "ArrowLeft" ? 1 : -1));
          if (e.key === "Home") (e.preventDefault(), setN(1));
          if (e.key === "End") (e.preventDefault(), setN(total || 1));
        }}
      >
        <canvas ref={canvas} className="max-w-full bg-white shadow-sm" />
      </div>
    </Panel>
  );
}
