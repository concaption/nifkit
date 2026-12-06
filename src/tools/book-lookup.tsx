"use client";
// Book lookup and ISBN scanner on Open Library. Research and spec: memory/discovery/tool-research/book-lookup.md.
// Search words or the ISBN go to openlibrary.org; camera frames are decoded on the device by BarcodeDetector.
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Spinner } from "@/components/ui/Spinner";
import { BookOpen, Camera, Close, Download, ExternalLink, Plus, Search, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, EmptyState, ErrorText, copyText, download, fmt, useUrlState, type ToolProps } from "./kit";
import { getJson, loadLocal, netKind, saveLocal, type NetErrorKind } from "./_tk-rc-life/net";
import { asIsbn, bookFrom, bothIsbns, cite, coverId, docIsbn, isbnDigits, isbnUrl, isValidIsbn13, ratingsUrl, searchUrl, workUrl, type Book, type Doc, type Edition, type Style } from "./_tk-rc-life/books";
import { toCsv } from "./_tk-rc-life/wayback";

type By = "all" | "title" | "author";
type Detector = { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> };
type Saved = { key: string; title: string; authors: string; year: string; isbn: string };
const LIST_KEY = "nifkit:books:list";

function useDetector() {
  const [d, setD] = useState<Detector | null | undefined>(undefined);
  useEffect(() => {
    const BD = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
    if (!BD) return setD(null);
    BD.getSupportedFormats()
      .then((f) => setD(f.includes("ean_13") ? new BD({ formats: ["ean_13", "upc_a"].filter((x) => f.includes(x)) }) : null))
      .catch(() => setD(null));
  }, []);
  return d;
}

export default function BookLookup({ t, c }: ToolProps) {
  const [q, setQ] = useState("");
  const [by, setBy] = useState<By>("all");
  const [submitted, setSubmitted] = useState<{ q: string; by: By } | null>(null);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<NetErrorKind | null>(null);
  const [isbn, setIsbn] = useState("");
  const [workKey, setWorkKey] = useState("");
  const [edition, setEdition] = useState<Edition | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [desc, setDesc] = useState("");
  const [rating, setRating] = useState<{ average: number; count: number } | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailErr, setDetailErr] = useState<string>("");
  const [style, setStyle] = useState<Style>("apa");
  const [list, setList] = useState<Saved[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanErr, setScanErr] = useState("");
  const detector = useDetector();
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const photo = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useUrlState({
    q: { value: submitted?.q ?? "", default: "", maxLen: 120, set: (v: string) => { setQ(v); if (v) setSubmitted((s) => ({ q: v, by: s?.by ?? "all" })); } },
    by: { value: submitted?.by ?? "all", default: "all", set: (v: string) => { if (v === "title" || v === "author" || v === "all") { setBy(v); setSubmitted((s) => (s ? { ...s, by: v } : s)); } } },
    isbn: { value: isbn, default: "", maxLen: 13, set: (v: string) => { const d = asIsbn(v); if (d) setIsbn(d); } },
    work: { value: isbn ? "" : workKey, default: "", maxLen: 40, set: (v: string) => { if (/^\/works\/OL\d+W$/.test(v)) setWorkKey(v); } },
  });

  useEffect(() => setList(loadLocal<Saved[]>(LIST_KEY, [])), []);

  const submit = (text = q) => {
    const v = text.trim();
    if (!v) return;
    const d = asIsbn(v);
    if (d) {
      openIsbn(d);
      return;
    }
    setSubmitted({ q: v, by });
  };

  // ---------- search ----------
  useEffect(() => {
    if (!submitted) return;
    const ctl = new AbortController();
    setBusy(true);
    setErr(null);
    getJson<{ numFound: number; docs: Doc[] }>(searchUrl(submitted.q, page, submitted.by), { signal: ctl.signal, timeout: 20_000 })
      .then((r) => {
        setDocs((d) => (page === 1 ? r.docs : [...d, ...r.docs]));
        setTotal(r.numFound);
      })
      .catch((e) => netKind(e) !== "abort" && setErr(netKind(e)))
      .finally(() => !ctl.signal.aborted && setBusy(false));
    return () => ctl.abort();
  }, [submitted, page]);
  useEffect(() => setPage(1), [submitted]);

  // ---------- detail by ISBN or work ----------
  const openIsbn = (d: string) => {
    setIsbn(d);
    setWorkKey("");
    setDoc(null);
    focusPanel();
  };
  const openDoc = (d: Doc) => {
    const i = docIsbn(d);
    setDoc(d);
    setIsbn(i ?? "");
    setWorkKey(d.key);
    focusPanel();
  };
  const focusPanel = () =>
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 1023px)").matches) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

  useEffect(() => {
    if (!isbn && !workKey) return;
    const ctl = new AbortController();
    setDetailBusy(true);
    setDetailErr("");
    setEdition(null);
    setDesc("");
    setRating(null);
    (async () => {
      let ed: Edition | null = null;
      let wk = workKey;
      if (isbn) {
        const r = await getJson<Record<string, Edition>>(isbnUrl(isbn), { signal: ctl.signal, timeout: 20_000 });
        ed = r[`ISBN:${isbn}`] ?? null;
        if (!ed && !wk) {
          setDetailErr(fmt(t.isbnNotFound, { isbn }));
          return;
        }
        setEdition(ed);
        if (!wk && ed) {
          const full = await getJson<{ works?: { key: string }[] }>(`https://openlibrary.org${ed.key}.json`, { signal: ctl.signal }).catch(() => null);
          wk = full?.works?.[0]?.key ?? "";
        }
      }
      if (wk) {
        const [w, rt] = await Promise.all([
          getJson<{ description?: string | { value: string }; title?: string; first_publish_date?: string; covers?: number[]; subjects?: string[] }>(workUrl(wk), { signal: ctl.signal }).catch(() => null),
          getJson<{ summary?: { average?: number; count?: number } }>(ratingsUrl(wk), { signal: ctl.signal }).catch(() => null),
        ]);
        const dsc = typeof w?.description === "string" ? w.description : w?.description?.value ?? "";
        setDesc(dsc.replace(/\r/g, "").replace(/\(\[source\]\[\d+\]\)|\[\d+\]: https?:\S+/g, "").trim());
        if (rt?.summary?.average && rt.summary.count) setRating({ average: rt.summary.average, count: rt.summary.count });
        if (!ed && !doc && w?.title) setDoc({ key: wk, title: w.title, cover_i: w.covers?.[0] });
      }
    })()
      .catch((e) => netKind(e) !== "abort" && setDetailErr(netKind(e) === "offline" ? t.offline : t.detailFailed))
      .finally(() => !ctl.signal.aborted && setDetailBusy(false));
    return () => ctl.abort();
  }, [isbn, workKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = !!(isbn || workKey);
  const book: Book | null = open && (edition || doc) ? bookFrom(edition, doc, isbn || undefined) : null;
  const isbns = isbn ? bothIsbns(isbn) : null;
  const cover = edition?.cover?.medium ?? (doc?.cover_i ? coverId(doc.cover_i, "M") : null);
  const ids = edition?.identifiers ?? {};
  const key = workKey || edition?.key || isbn;
  const saved = list.some((x) => x.key === key);

  const toggleSave = () => {
    if (!book) return;
    const next = saved ? list.filter((x) => x.key !== key) : [{ key, title: book.title, authors: book.authors.join(", "), year: book.year ?? "", isbn: isbns?.isbn13 ?? "" }, ...list];
    setList(next);
    saveLocal(LIST_KEY, next);
  };

  // ---------- scanner ----------
  const stopScan = () => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    setScanning(false);
  };
  useEffect(() => stopScan, []);
  const handleCode = (raw: string) => {
    const d = isbnDigits(raw);
    if (isValidIsbn13(d) && /^97[89]/.test(d)) {
      stopScan();
      setQ(d);
      openIsbn(d);
      return true;
    }
    return false;
  };
  const startScan = async () => {
    setScanErr("");
    if (!detector) return setScanErr(t.noDetector);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
      stream.current = s;
      setScanning(true);
      requestAnimationFrame(async () => {
        const v = video.current;
        if (!v) return;
        v.srcObject = s;
        await v.play().catch(() => {});
        const loop = async () => {
          if (!stream.current || !video.current) return;
          try {
            const hits = await detector.detect(video.current);
            const isNonBook = hits.find((h) => !/^97[89]/.test(isbnDigits(h.rawValue)));
            if (hits.some((h) => handleCode(h.rawValue))) return;
            if (isNonBook) setScanErr(t.notBookBarcode);
          } catch {}
          window.setTimeout(loop, 180);
        };
        void loop();
      });
    } catch (e) {
      const name = (e as { name?: string })?.name;
      setScanErr(name === "NotAllowedError" ? t.cameraDenied : t.cameraFailed);
    }
  };
  const scanPhoto = async (f: File) => {
    setScanErr("");
    if (!detector) return setScanErr(t.noDetector);
    try {
      const bmp = await createImageBitmap(f);
      const hits = await detector.detect(bmp);
      if (!hits.some((h) => handleCode(h.rawValue))) setScanErr(t.noBarcodeInPhoto);
    } catch {
      setScanErr(t.noBarcodeInPhoto);
    }
  };

  const citeText = book ? cite(book, style) : "";
  const listCsv = () => toCsv([["title", "authors", "year", "isbn13", "openlibrary"], ...list.map((x) => [x.title, x.authors, x.year, x.isbn, x.key.startsWith("/") ? `https://openlibrary.org${x.key}` : ""])]);

  return (
    <div className="space-y-4">
      <form
        className="panel space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="bk-q" className="sr-only">
              {t.searchLabel}
            </label>
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-text-tertiary" />
            <input id="bk-q" type="search" className="field ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.searchPlaceholder} autoComplete="off" enterKeyHint="search" dir="auto" />
          </div>
          <Button type="submit" variant="primary" disabled={!q.trim()}>
            {t.search}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <ChipGroup label={t.searchBy} showLabel="inline" size="sm" value={by} onChange={(v) => { setBy(v); if (submitted) setSubmitted({ ...submitted, by: v }); }} options={[{ value: "all", label: t.byAll }, { value: "title", label: t.byTitle }, { value: "author", label: t.byAuthor }]} />
          <div className="ms-auto flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => (scanning ? stopScan() : void startScan())} disabled={detector === undefined}>
              <Camera size={15} aria-hidden="true" />
              {scanning ? t.stopScan : t.scan}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => photo.current?.click()} disabled={!detector}>
              {t.fromPhoto}
            </Button>
            <input ref={photo} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void scanPhoto(f); e.target.value = ""; }} />
          </div>
        </div>
        {!submitted && !open && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-text-secondary">{c.trySample}:</span>
            {["9780140328721", "The Hobbit", "Ursula K. Le Guin"].map((s) => (
              <button key={s} type="button" className="text-brand-primary hover:underline" onClick={() => { setQ(s); submit(s); }}>
                {s}
              </button>
            ))}
          </div>
        )}
        {detector === null && <p className="text-xs text-text-tertiary">{t.noDetector}</p>}
        {scanErr && <ErrorText msg={scanErr} />}
        {scanning && (
          <div className="relative mx-auto aspect-[4/3] w-full max-w-md overflow-hidden rounded-xl bg-black">
            <video ref={video} className="h-full w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-[12%] top-1/2 h-1/3 -translate-y-1/2 rounded-lg border-2 border-white/80" aria-hidden="true" />
            <p className="absolute inset-x-0 bottom-2 text-center text-xs text-white/90">{t.scanHint}</p>
          </div>
        )}
      </form>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-3">
          {!submitted ? (
            list.length ? null : <EmptyState title={t.startTitle}>{t.startHint}</EmptyState>
          ) : err ? (
            <ErrorText variant="panel" msg={err === "offline" ? t.offline : err === "timeout" ? t.timeout : t.searchFailed} />
          ) : busy && page === 1 ? (
            <div className="grid min-h-40 place-items-center">
              <Spinner label={t.searching} />
            </div>
          ) : !docs.length ? (
            <EmptyState title={fmt(t.noResults, { q: submitted.q })}>{t.noResultsHint}</EmptyState>
          ) : (
            <>
              <p className="text-sm text-text-secondary" aria-live="polite">
                {fmt(t.found, { n: total.toLocaleString() })}
              </p>
              <ul className="space-y-2">
                {docs.map((d) => (
                  <li key={d.key}>
                    <button
                      type="button"
                      onClick={() => openDoc(d)}
                      className={cn("flex w-full gap-3 rounded-xl border bg-surface-card p-2.5 text-start transition-colors hover:border-border-hover focus-visible:outline-2 focus-visible:outline-brand-primary", workKey === d.key ? "border-brand-primary" : "border-border")}
                    >
                      {d.cover_i ? (
                        <img src={coverId(d.cover_i, "S")} alt="" width={40} height={60} loading="lazy" className="h-[60px] w-10 shrink-0 rounded object-cover" />
                      ) : (
                        <span className="grid h-[60px] w-10 shrink-0 place-items-center rounded bg-surface-section text-text-tertiary" aria-hidden="true">
                          <BookOpen size={18} />
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className="line-clamp-2 font-medium text-text-primary" dir="auto">
                          {d.title}
                        </span>
                        <span className="block truncate text-sm text-text-secondary" dir="auto">
                          {d.author_name?.slice(0, 3).join(", ") ?? t.unknownAuthor}
                        </span>
                        <span className="block text-xs text-text-tertiary">
                          {[d.first_publish_year, d.edition_count ? fmt(t.editions, { n: d.edition_count }) : "", d.ratings_average ? `★ ${d.ratings_average.toFixed(1)}` : ""].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {docs.length < total && (
                <Button variant="secondary" className="w-full" disabled={busy} onClick={() => setPage((p) => p + 1)}>
                  {busy ? <Spinner size="sm" label={t.searching} /> : t.loadMore}
                </Button>
              )}
            </>
          )}

          {list.length > 0 && (
            <section className="panel space-y-2" aria-labelledby="bk-list">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="bk-list" className="me-auto font-semibold text-text-primary">
                  {fmt(t.myList, { n: list.length })}
                </h2>
                <CopyButton text={list.map((x) => `${x.title}${x.authors ? ` - ${x.authors}` : ""}${x.year ? ` (${x.year})` : ""}${x.isbn ? ` ISBN ${x.isbn}` : ""}`).join("\n")} c={c} />
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(listCsv(), "my-books.csv", "text/csv")}>
                  <Download size={14} aria-hidden="true" />
                  CSV
                </Button>
              </div>
              <ul className="divide-y divide-border">
                {list.map((x) => (
                  <li key={x.key} className="flex items-center gap-2 py-1.5 text-sm">
                    <button type="button" className="min-w-0 flex-1 truncate text-start hover:underline" onClick={() => (x.isbn ? openIsbn(x.isbn) : x.key.startsWith("/works/") && (setIsbn(""), setDoc(null), setWorkKey(x.key)))} dir="auto">
                      <span className="font-medium text-text-primary">{x.title}</span> <span className="text-text-secondary">{x.authors}</span>
                    </button>
                    <IconButton size="sm" label={fmt(t.remove, { title: x.title })} onClick={() => { const n = list.filter((y) => y.key !== x.key); setList(n); saveLocal(LIST_KEY, n); }}>
                      <Trash2 />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div ref={panel} className="scroll-mt-24 lg:sticky lg:top-20 lg:self-start">
          {!open ? (
            <EmptyState title={t.pickTitle}>{t.pickHint}</EmptyState>
          ) : detailErr ? (
            <div className="panel space-y-2">
              <ErrorText msg={detailErr} />
              {isbn && (
                <Button size="sm" variant="secondary" onClick={() => { setIsbn(""); setWorkKey(""); setSubmitted({ q: isbn, by: "all" }); }}>
                  {t.searchInstead}
                </Button>
              )}
            </div>
          ) : !book ? (
            <div className="panel grid min-h-40 place-items-center">
              <Spinner label={t.loadingBook} />
            </div>
          ) : (
            <div className="panel space-y-4">
              <div className="flex items-start gap-3">
                {cover ? (
                  <img src={cover} alt={fmt(t.coverOf, { title: book.title })} className="h-36 w-24 shrink-0 rounded-md object-cover shadow" />
                ) : (
                  <span className="grid h-36 w-24 shrink-0 place-items-center rounded-md bg-surface-section text-text-tertiary" aria-hidden="true">
                    <BookOpen size={28} />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-1">
                    <h2 className="text-lg font-semibold leading-snug text-text-primary" dir="auto">
                      {book.title}
                    </h2>
                    <IconButton size="sm" label={t.close} onClick={() => { setIsbn(""); setWorkKey(""); setDoc(null); setEdition(null); }}>
                      <Close />
                    </IconButton>
                  </div>
                  {book.subtitle && <p className="text-sm text-text-secondary" dir="auto">{book.subtitle}</p>}
                  <p className="mt-1 text-sm text-text-primary" dir="auto">
                    {book.authors.join(", ") || t.unknownAuthor}
                  </p>
                  {rating && (
                    <p className="mt-1 text-sm text-text-secondary">
                      ★ {rating.average.toFixed(1)} <span className="text-xs text-text-tertiary">({fmt(t.ratings, { n: rating.count })})</span>
                    </p>
                  )}
                  <Button size="sm" variant={saved ? "secondary" : "primary"} className="mt-2 gap-1.5" onClick={toggleSave}>
                    {saved ? <Trash2 size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
                    {saved ? t.removeFromList : t.addToList}
                  </Button>
                </div>
              </div>
              {detailBusy && <Spinner size="sm" label={t.loadingBook} />}
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {book.publisher && (<><dt className="text-text-tertiary">{t.publisher}</dt><dd dir="auto">{book.publisher}{book.place ? `, ${book.place}` : ""}</dd></>)}
                {(edition?.publish_date || book.year) && (<><dt className="text-text-tertiary">{t.published}</dt><dd>{edition?.publish_date ?? book.year}</dd></>)}
                {book.pages && (<><dt className="text-text-tertiary">{t.pages}</dt><dd>{book.pages}</dd></>)}
                {isbns && (
                  <>
                    <dt className="text-text-tertiary">ISBN-13</dt>
                    <dd className="flex items-center gap-1 font-mono" dir="ltr">
                      {isbns.isbn13}
                      <button type="button" className="text-xs text-brand-primary hover:underline" onClick={() => void copyText(isbns.isbn13)}>{c.copy}</button>
                    </dd>
                    {isbns.isbn10 && (
                      <>
                        <dt className="text-text-tertiary">ISBN-10</dt>
                        <dd className="flex items-center gap-1 font-mono" dir="ltr">
                          {isbns.isbn10}
                          <button type="button" className="text-xs text-brand-primary hover:underline" onClick={() => void copyText(isbns.isbn10!)}>{c.copy}</button>
                        </dd>
                      </>
                    )}
                  </>
                )}
              </dl>
              {desc && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-text-secondary">{t.description}</summary>
                  <p className="mt-2 whitespace-pre-line text-text-primary" dir="auto">
                    {desc.length > 1500 ? `${desc.slice(0, 1500)}...` : desc}
                  </p>
                </details>
              )}
              {edition?.subjects && edition.subjects.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {edition.subjects.slice(0, 12).map((s) => (
                    <Badge key={s.name} size="xs">{s.name}</Badge>
                  ))}
                </div>
              )}
              <div className="space-y-2 border-t border-border pt-3">
                <ChipGroup label={t.cite} showLabel="inline" size="sm" value={style} onChange={setStyle} options={[{ value: "apa", label: "APA" }, { value: "mla", label: "MLA" }, { value: "chicago", label: "Chicago" }, { value: "harvard", label: "Harvard" }, { value: "bibtex", label: "BibTeX" }, { value: "ris", label: "RIS" }]} />
                <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-section p-3 text-xs leading-5" dir="ltr">{citeText}</pre>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={citeText} c={c} />
                  {(style === "bibtex" || style === "ris") && (
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(citeText, `book.${style === "bibtex" ? "bib" : "ris"}`, style === "bibtex" ? "application/x-bibtex" : "application/x-research-info-systems")}>
                      <Download size={14} aria-hidden="true" />
                      .{style === "bibtex" ? "bib" : "ris"}
                    </Button>
                  )}
                </div>
                <p className="text-xs text-text-tertiary">{t.citeNote}</p>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-sm">
                {book.url && (
                  <a href={book.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                    Open Library <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
                {ids.goodreads?.[0] && (
                  <a href={`https://www.goodreads.com/book/show/${ids.goodreads[0]}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                    Goodreads <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
                {ids.librarything?.[0] && (
                  <a href={`https://www.librarything.com/work/${ids.librarything[0]}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-primary hover:underline">
                    LibraryThing <ExternalLink size={13} aria-hidden="true" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <p className="text-xs text-text-tertiary">{t.credit}</p>
    </div>
  );
}
