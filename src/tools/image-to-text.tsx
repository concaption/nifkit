"use client";
// Image to text (OCR): photos, screenshots, scans and PDF pages read on this device with Tesseract
// (WASM). 39 languages, several at once; each downloads once (1-3 MB) and then works offline. Batch
// many files into one text. Per image: word boxes over the picture, a "Check" view that highlights
// words the engine was unsure of (point at one to find it in the image), editable text, rotate and
// re-read. Settings: page layout, photo clean-up, straighten, line breaks, highlight threshold, and a
// list of downloaded languages with delete.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check as CheckIcon, Download as DownloadIcon, RefreshCw, RotateCcw, RotateCw, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { cn } from "@/lib/utils";
import { CopyButton, FileDrop, Segmented, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { LANGS, defaultLangs, forgetLangs, langOf, readyLangs, recognize, stop, toText, type OcrResult, type Progress } from "./_ocr/engine";
import { loadSources, prepare, rotate, sampleFile } from "./_ocr/prep";
import { intlLocale } from "@/lib/i18n";

type Item = {
  id: number;
  name: string;
  page?: number;
  src: HTMLCanvasElement;
  rot: number;
  view: string; // object URL of the (rotated) image for display
  clean?: string; // object URL of what the engine saw
  status: "queued" | "running" | "done" | "error";
  progress?: Progress | null;
  result?: OcrResult;
  edited?: string;
};

let uid = 0;
const blobUrl = (cv: HTMLCanvasElement, max = 1800) =>
  new Promise<string>((ok) => {
    const k = Math.min(1, max / Math.max(cv.width, cv.height));
    let c = cv;
    if (k < 1) {
      c = document.createElement("canvas");
      c.width = Math.round(cv.width * k);
      c.height = Math.round(cv.height * k);
      c.getContext("2d")!.drawImage(cv, 0, 0, c.width, c.height);
    }
    c.toBlob((b) => ok(b ? URL.createObjectURL(b) : ""), "image/jpeg", 0.86);
  });

export default function ImageToText({ t, c }: ToolProps) {
  const [s, set, reset, changed] = useStoredSettings("image-to-text", {
    langs: "",
    layout: "auto",
    clean: true,
    straighten: true,
    keepLines: true,
    separators: true,
    threshold: 60,
  });
  const [locale, setLocale] = useState("en");
  useEffect(() => setLocale(intlLocale(document.documentElement.lang) || navigator.language || "en"), []);
  const langs = useMemo(() => (s.langs ? s.langs.split(",").filter((x) => langOf(x)) : defaultLangs(locale)), [s.langs, locale]);
  const names = useMemo(() => {
    let dn: Intl.DisplayNames | null = null;
    try {
      dn = new Intl.DisplayNames([locale], { type: "language" });
    } catch {}
    return Object.fromEntries(LANGS.map((l) => [l.code, dn?.of(l.tag) ?? l.code]));
  }, [locale]);
  const [ready, setReady] = useState<string[]>([]);
  useEffect(() => setReady(readyLangs()), []);

  const [items, setItems] = useState<Item[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [running, setRunning] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const [loading, setLoading] = useState("");
  const [tab, setTab] = useState<"text" | "check">("text");
  const [boxes, setBoxes] = useState(true);
  const [showClean, setShowClean] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const run = useRef(0);
  const urls = useRef(new Set<string>());
  const track = (u: string) => (u && urls.current.add(u), u);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const patch = useCallback((id: number, p: Partial<Item>) => setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x))), []);

  const addFiles = async (files: File[]) => {
    setLoading(t.loading);
    try {
      const srcs = await loadSources(files, (d, n) => setLoading(fmt(t.loadingPages, { done: d, total: n })));
      const add: Item[] = [];
      for (const x of srcs) add.push({ id: ++uid, name: x.name, page: x.page, src: x.canvas, rot: 0, view: track(await blobUrl(x.canvas)), status: "queued" });
      setItems((xs) => [...xs, ...add]);
      setSel((v) => v ?? add[0]?.id ?? null);
    } catch {
      setLoading(t.badFile);
      return;
    }
    setLoading("");
  };

  // Settings that change what the engine reads: stop the current job and read everything again
  // (except text the user has edited, which keeps its edits until "Read again").
  const engineKey = `${langs.join("+")}|${s.layout}|${s.clean}|${s.straighten}`;
  const firstKey = useRef(engineKey);
  useEffect(() => {
    if (firstKey.current === engineKey) return;
    firstKey.current = engineKey;
    run.current++;
    if (running !== null) stop();
    setRunning(null);
    setItems((xs) => xs.map((x) => (x.edited !== undefined ? x : { ...x, status: "queued", progress: null })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engineKey]);

  // The queue: one image at a time on one worker.
  useEffect(() => {
    if (paused || running !== null || !langs.length) return;
    const next = items.find((x) => x.status === "queued");
    if (!next) return;
    const me = ++run.current;
    setRunning(next.id);
    patch(next.id, { status: "running", progress: { phase: "init", p: 0 } });
    (async () => {
      try {
        const img = prepare(next.src, { rotate: next.rot, clean: s.clean });
        const clean = track(await blobUrl(img));
        const r = await recognize(img, { langs, layout: s.layout, straighten: s.straighten }, (p) => me === run.current && patch(next.id, { progress: p }));
        if (me !== run.current) return;
        patch(next.id, { status: "done", result: r, progress: null, clean, edited: undefined });
        setReady(readyLangs());
      } catch {
        if (me === run.current) patch(next.id, { status: "error", progress: null });
      } finally {
        if (me === run.current) setRunning(null);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, paused, running, langs]);

  const stopAll = async () => {
    run.current++;
    setPaused(true);
    await stop();
    setRunning(null);
    setItems((xs) => xs.map((x) => (x.status === "running" ? { ...x, status: "queued", progress: null } : x)));
  };
  const redo = (id: number, p: Partial<Item> = {}) => {
    if (running === id) {
      run.current++;
      stop();
      setRunning(null);
    }
    patch(id, { ...p, status: "queued", progress: null, edited: undefined });
    setPaused(false);
  };
  const turn = async (it: Item, d: number) => {
    const rot = (it.rot + d + 360) % 360;
    redo(it.id, { rot, view: track(await blobUrl(rotate(it.src, rot))), clean: undefined });
  };
  const remove = (id: number) => {
    if (running === id) {
      run.current++;
      stop();
      setRunning(null);
    }
    setItems((xs) => {
      const rest = xs.filter((x) => x.id !== id);
      setSel((v) => (v === id ? (rest[0]?.id ?? null) : v));
      return rest;
    });
  };
  const clearAll = () => {
    run.current++;
    stop();
    setRunning(null);
    setItems([]);
    setSel(null);
    setPaused(false);
  };

  const label = (it: Item) => (it.page ? fmt(t.page, { name: it.name, n: it.page }) : it.name);
  const textOf = (it: Item) => it.edited ?? (it.result ? toText(it.result, s.keepLines) : "");
  const done = items.filter((x) => x.status === "done");
  const allText = done.map((it) => (s.separators && items.length > 1 ? `--- ${label(it)} ---\n` : "") + textOf(it)).join("\n\n");
  const cur = items.find((x) => x.id === sel) ?? null;
  const rtl = langs.some((l) => langOf(l)?.rtl) && !langs.includes("eng") ? "rtl" : "auto";

  const status = (it: Item) => {
    if (it.status === "queued") return paused ? t.statusPaused : t.statusQueued;
    if (it.status === "error") return t.statusError;
    if (it.status === "done") return fmt(t.confidence, { n: Math.round(it.result?.conf ?? 0) });
    const p = it.progress;
    const pct = Math.round((p?.p ?? 0) * 100);
    if (!p || p.phase === "init") return t.statusInit;
    if (p.phase === "core") return t.statusCore;
    if (p.phase === "lang") return fmt(t.statusLang, { pct });
    return fmt(t.statusRead, { pct });
  };

  const pending = langs.filter((l) => !ready.includes(l));
  const pendingSize = pending.reduce((a, l) => a + (langOf(l)?.size ?? 0), 0);
  const setLangs = (xs: string[]) => set({ langs: xs.join(",") });

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        {/* Languages */}
        <section aria-label={t.languages} className="panel space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="me-1 text-sm font-semibold text-text-primary">{t.languages}</h2>
            {langs.map((l) => (
              <span key={l} className="inline-flex h-8 items-center gap-1 rounded-full border border-brand-primary/40 bg-brand-primary-light ps-3 pe-1 text-sm font-medium text-brand-primary-ink">
                {names[l]}
                {ready.includes(l) && <CheckIcon size={13} aria-label={t.saved} className="opacity-70" />}
                <button type="button" aria-label={fmt(t.removeLang, { lang: names[l] })} onClick={() => setLangs(langs.filter((x) => x !== l))} className="grid h-6 w-6 place-items-center rounded-full hover:bg-brand-primary/15">
                  <X size={13} aria-hidden="true" />
                </button>
              </span>
            ))}
            <Select
              size="sm"
              aria-label={t.addLanguage}
              placeholder={t.addLanguage}
              value=""
              searchable
              searchPlaceholder={t.searchLanguage}
              panelMinWidth={260}
              onChange={(v) => v && setLangs([...langs, v])}
              options={LANGS.filter((l) => !langs.includes(l.code))
                .map((l) => ({ value: l.code, label: names[l.code], description: ready.includes(l.code) ? t.saved : formatBytes(l.size) }))
                .sort((a, b) => a.label.localeCompare(b.label, locale))}
            />
          </div>
          <p className="text-xs text-text-tertiary">{!langs.length ? t.needLang : pending.length ? fmt(t.downloadOnce, { size: formatBytes(pendingSize) }) : t.allSaved}</p>
        </section>

        {!items.length ? (
          <>
            <FileDrop
              multiple
              accept="image/*,.pdf,application/pdf"
              c={c}
              hint={t.hint}
              onFiles={addFiles}
              sample={async () => [await sampleFile(t.sampleLine && langs.some((l) => l !== "eng") ? { text: t.sampleLine, rtl: langs.some((l) => langOf(l)?.rtl) } : undefined)]}
            />
            {loading && <p className="text-sm text-text-secondary">{loading}</p>}
          </>
        ) : (
          <>
            {/* Queue */}
            <section aria-label={t.files} className="panel space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-semibold text-text-primary">{fmt(t.filesN, { n: items.length })}</h2>
                <div className="ms-auto flex flex-wrap gap-2">
                  {running !== null && (
                    <Button type="button" size="sm" variant="secondary" onClick={stopAll}>
                      {t.stop}
                    </Button>
                  )}
                  {paused && items.some((x) => x.status === "queued") && (
                    <Button type="button" size="sm" variant="secondary" onClick={() => setPaused(false)}>
                      {t.resume}
                    </Button>
                  )}
                  <Button type="button" size="sm" variant="ghost" onClick={clearAll}>
                    {t.clearAll}
                  </Button>
                </div>
              </div>
              <ol className="flex gap-2 overflow-x-auto pb-1">
                {items.map((it) => (
                  <li key={it.id} className="shrink-0">
                    <button
                      type="button"
                      aria-pressed={it.id === sel}
                      onClick={() => setSel(it.id)}
                      title={label(it)}
                      className={cn("relative block w-28 overflow-hidden rounded-xl border bg-surface-section text-start transition-colors", it.id === sel ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover")}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={it.view} alt="" className="h-20 w-full bg-white object-cover object-top" />
                      <span className="block truncate px-2 pt-1 text-[11px] font-medium text-text-primary" dir="auto">
                        {label(it)}
                      </span>
                      <span className={cn("block truncate px-2 pb-1.5 text-[11px]", it.status === "error" ? "text-semantic-error" : it.status === "done" ? "text-text-tertiary" : "text-brand-primary")}>{status(it)}</span>
                      {it.status === "running" && (
                        <span className="absolute inset-x-0 top-0 h-1 bg-brand-primary/20">
                          <span className="block h-full bg-brand-primary transition-[width]" style={{ width: `${Math.round((it.progress?.p ?? 0) * 100)}%` }} />
                        </span>
                      )}
                    </button>
                  </li>
                ))}
                <li className="w-40 shrink-0">
                  <FileDrop compact multiple accept="image/*,.pdf,application/pdf" c={c} hint={t.addMore} onFiles={addFiles} />
                </li>
              </ol>
              {loading && <p className="text-sm text-text-secondary">{loading}</p>}
            </section>

            {cur && viewer(cur)}

            {items.length > 1 && done.length > 0 && (
              <section aria-label={t.allText} className="panel space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-text-primary">{fmt(t.allTextN, { n: done.length, total: items.length })}</h2>
                  <div className="ms-auto flex gap-2">
                    <CopyButton text={allText} c={c} />
                    <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(allText, "ocr-text.txt")}>
                      <DownloadIcon size={14} aria-hidden="true" />
                      {t.downloadTxt}
                    </Button>
                  </div>
                </div>
                <textarea readOnly value={allText} dir={rtl} rows={8} aria-label={t.allText} className="w-full resize-y rounded-xl border border-border bg-surface-section p-3 [unicode-bidi:plaintext] text-sm leading-relaxed text-text-primary outline-none" />
              </section>
            )}
          </>
        )}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.layoutGroup}>
          <Select
            label={t.layout}
            value={s.layout}
            onChange={(v) => set({ layout: v })}
            options={["auto", "column", "block", "sparse", "line"].map((v) => ({ value: v, label: t[`layout_${v}`], description: t[`layoutHint_${v}`] }))}
          />
        </Group>
        <Group title={t.imageGroup}>
          <Toggle label={t.clean} hint={t.cleanHint} v={s.clean} set={(v) => set({ clean: v })} />
          <Toggle label={t.straighten} hint={t.straightenHint} v={s.straighten} set={(v) => set({ straighten: v })} />
        </Group>
        <Group title={t.outputGroup}>
          <Toggle label={t.keepLines} hint={t.keepLinesHint} v={s.keepLines} set={(v) => set({ keepLines: v })} />
          <Toggle label={t.separators} hint={t.separatorsHint} v={s.separators} set={(v) => set({ separators: v })} />
          <Slider label={t.threshold} value={s.threshold} onChange={(v) => set({ threshold: v })} min={0} max={95} step={5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.threshold} />
        </Group>
        <Group title={t.storageGroup}>
          {ready.length ? (
            <ul className="space-y-1.5">
              {ready.map((l) => (
                <li key={l} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-text-primary">
                    {names[l] ?? l} <span className="text-xs text-text-tertiary">{formatBytes(langOf(l)?.size ?? 0)}</span>
                  </span>
                  <IconButton label={fmt(t.forget, { lang: names[l] ?? l })} size="sm" onClick={() => forgetLangs([l]).then(() => setReady(readyLangs()))}>
                    <Trash2 size={14} />
                  </IconButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-text-tertiary">{t.storageNone}</p>
          )}
        </Group>
      </SettingsPanel>
    </div>
  );

  // A plain render function (not a component) so typing in the textarea keeps focus.
  function viewer(it: Item) {
    const r = it.result;
    const text = textOf(it);
    const low = r ? r.paras.flatMap((p) => p.lines.flatMap((l) => l.words)).filter((w) => w.conf < s.threshold).length : 0;
    const img = showClean && it.clean ? it.clean : it.view;
    const dir = rtl;
    return (
      <section key={it.id} aria-label={label(it)} className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary" dir="auto">
            {label(it)}
          </h2>
          <IconButton label={t.rotateLeft} size="sm" onClick={() => turn(it, -90)}>
            <RotateCcw size={16} />
          </IconButton>
          <IconButton label={t.rotateRight} size="sm" onClick={() => turn(it, 90)}>
            <RotateCw size={16} />
          </IconButton>
          <IconButton label={t.readAgain} size="sm" onClick={() => redo(it.id)} disabled={it.status === "queued" || it.status === "running"}>
            <RefreshCw size={16} />
          </IconButton>
          <IconButton label={t.remove} size="sm" onClick={() => remove(it.id)}>
            <Trash2 size={16} />
          </IconButton>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {/* Image with word boxes */}
          <div className="space-y-2">
            <div className="relative max-h-[34rem] overflow-auto rounded-xl bg-surface-section">
              <div className="relative overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img} alt={label(it)} className="block w-full bg-white" style={r?.rad ? { transform: `rotate(${r.rad}rad)` } : undefined} />
                {r && boxes && (
                  <div className="absolute inset-0" aria-hidden="true">
                    {r.paras.map((p, pi) =>
                      p.lines.map((l, li) =>
                        l.words.map((w, wi) => {
                          const k = `${pi}-${li}-${wi}`;
                          const lowW = w.conf < s.threshold;
                          return (
                            <span
                              key={k}
                              onMouseEnter={() => setHover(k)}
                              onMouseLeave={() => setHover(null)}
                              className={cn(
                                "absolute rounded-[2px] border",
                                hover === k ? "border-brand-primary bg-brand-primary/25" : lowW ? "border-semantic-warning bg-semantic-warning/25" : "border-brand-primary/35",
                              )}
                              style={{ left: `${(w.x0 / r.w) * 100}%`, top: `${(w.y0 / r.h) * 100}%`, width: `${((w.x1 - w.x0) / r.w) * 100}%`, height: `${((w.y1 - w.y0) / r.h) * 100}%` }}
                            />
                          );
                        }),
                      ),
                    )}
                  </div>
                )}
                {(it.status === "running" || it.status === "queued") && (
                  <div className="absolute inset-0 grid place-items-center bg-surface-card/55">
                    <span className="flex items-center gap-2 rounded-full bg-surface-card px-3 py-1.5 text-sm text-text-secondary shadow" aria-live="polite">
                      {it.status === "running" && <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" aria-hidden="true" />}
                      {status(it)}
                    </span>
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Switch size="sm" checked={boxes} onChange={setBoxes} label={<span className="text-xs text-text-secondary">{t.showBoxes}</span>} />
              {it.clean && <Switch size="sm" checked={showClean} onChange={setShowClean} label={<span className="text-xs text-text-secondary">{t.showClean}</span>} />}
            </div>
          </div>

          {/* Text */}
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Segmented
                label={t.view}
                value={tab}
                onChange={setTab}
                options={[
                  { value: "text", label: t.tabText },
                  { value: "check", label: low ? fmt(t.tabCheckN, { n: low }) : t.tabCheck },
                ]}
              />
              {it.status === "done" && (
                <div className="ms-auto flex gap-2">
                  <CopyButton text={text} c={c} />
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(text, `${baseName(it.name)}${it.page ? `-p${it.page}` : ""}.txt`)}>
                    <DownloadIcon size={14} aria-hidden="true" />
                    .txt
                  </Button>
                </div>
              )}
            </div>
            {it.status === "error" ? (
              <p className="rounded-xl bg-semantic-error-muted p-3 text-sm text-semantic-error-muted-foreground">{t.failed}</p>
            ) : it.status === "done" && !text.trim() && it.edited === undefined ? (
              <p className="rounded-xl bg-surface-section p-3 text-sm text-text-secondary">{t.noText}</p>
            ) : tab === "text" ? (
              <>
                <textarea
                  value={text}
                  onChange={(e) => patch(it.id, { edited: e.target.value })}
                  disabled={it.status !== "done"}
                  dir={dir}
                  rows={14}
                  aria-label={t.tabText}
                  className="min-h-[18rem] w-full resize-y rounded-xl border border-border bg-surface-card p-3 [unicode-bidi:plaintext] text-[15px] leading-relaxed text-text-primary outline-none focus:border-brand-primary disabled:opacity-60"
                />
                {it.edited !== undefined && (
                  <button type="button" onClick={() => patch(it.id, { edited: undefined })} className="text-xs font-medium text-brand-primary hover:underline">
                    {t.undoEdits}
                  </button>
                )}
              </>
            ) : (
              <>
                <p className="text-xs text-text-tertiary">{t.checkHint}</p>
                <div dir={dir} className="max-h-[30rem] min-h-[18rem] space-y-3 overflow-auto rounded-xl border border-border bg-surface-card p-3 text-[15px] leading-loose text-text-primary">
                  {r?.paras.map((p, pi) => (
                    <p key={pi} className="[unicode-bidi:plaintext]">
                      {p.lines.map((l, li) => (
                        <span key={li} className={cn(s.keepLines && "block [unicode-bidi:plaintext]")}>
                          {l.words.map((w, wi) => {
                            const k = `${pi}-${li}-${wi}`;
                            return (
                              <span key={k}>
                                <span
                                  onMouseEnter={() => setHover(k)}
                                  onMouseLeave={() => setHover(null)}
                                  onFocus={() => setHover(k)}
                                  onBlur={() => setHover(null)}
                                  tabIndex={w.conf < s.threshold ? 0 : -1}
                                  title={fmt(t.confidence, { n: Math.round(w.conf) })}
                                  className={cn("rounded px-0.5", hover === k ? "bg-brand-primary/25" : w.conf < s.threshold && "bg-semantic-warning/30 underline decoration-semantic-warning decoration-wavy underline-offset-4")}
                                >
                                  {w.text}
                                </span>{" "}
                              </span>
                            );
                          })}
                        </span>
                      ))}
                    </p>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }
}
