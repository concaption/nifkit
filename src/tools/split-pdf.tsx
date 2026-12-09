"use client";
// Split PDF: click between page thumbnails to cut, or split by ranges, every N pages, a maximum file size,
// chapters (the PDF's top-level bookmarks) or every page. Each part downloads on its own, or all as a ZIP.
import { useEffect, useMemo, useState } from "react";
import { Cut, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Controls, DownloadButton, ErrorText, FileResult, Segmented, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { parseRanges, pdfBlob, type PdfjsDoc } from "./_pdf/core";
import { pickPages, zipFiles } from "./_pdf/ops";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { usePdfjs, useThumbs } from "./_pdf/pages";

type Mode = "pick" | "ranges" | "every" | "size" | "chapters" | "each";
const MAX_VISUAL = 300;

export function splitGroups(mode: "ranges" | "each" | "every", total: number, ranges: string, n: number): number[][] {
  const all = Array.from({ length: total }, (_, i) => i);
  if (mode === "each") return all.map((i) => [i]);
  if (mode === "every") {
    const out: number[][] = [];
    for (let i = 0; i < total; i += n) out.push(all.slice(i, i + n));
    return out;
  }
  return ranges
    .split(/[,;]+/)
    .map((r) => r.trim())
    .filter(Boolean)
    .map((r) => parseRanges(r, total))
    .filter((g) => g.length);
}

/** Groups from cut points: a cut after page index i starts a new file at i + 1. */
export function cutGroups(total: number, cuts: Set<number>): number[][] {
  const out: number[][] = [[]];
  for (let i = 0; i < total; i++) {
    out[out.length - 1].push(i);
    if (cuts.has(i) && i < total - 1) out.push([]);
  }
  return out;
}

/** Start page indexes of the top-level bookmarks, sorted and unique. Empty when the PDF has no outline. */
async function chapterStarts(doc: PdfjsDoc): Promise<{ at: number; title: string }[]> {
  const outline = (await doc.getOutline().catch(() => null)) ?? [];
  const out: { at: number; title: string }[] = [];
  for (const item of outline) {
    try {
      const dest = typeof item.dest === "string" ? await doc.getDestination(item.dest) : item.dest;
      const ref = Array.isArray(dest) ? dest[0] : null;
      if (ref == null) continue;
      const at = typeof ref === "number" ? ref : await doc.getPageIndex(ref);
      if (Number.isFinite(at) && !out.some((o) => o.at === at)) out.push({ at, title: item.title || "" });
    } catch {
      /* a broken destination: skip it */
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Largest runs of pages whose saved PDF stays under `limit` bytes (exponential, then binary search per file). */
async function sizeGroups(bytes: Uint8Array, total: number, limit: number, live: () => boolean): Promise<number[][] | null> {
  const size = async (a: number, b: number) => (await pickPages(bytes, Array.from({ length: b - a + 1 }, (_, i) => a + i))).byteLength;
  const out: number[][] = [];
  let a = 0;
  while (a < total) {
    let lo = a; // known to fit (or a single page that does not fit on its own)
    let step = 1;
    let hi = -1; // first end known not to fit
    while (lo + step < total) {
      if (!live()) return null;
      if ((await size(a, lo + step)) <= limit) {
        lo += step;
        step *= 2;
      } else {
        hi = lo + step;
        break;
      }
    }
    if (hi < 0 && lo + 1 < total) hi = total; // everything left fits
    while (hi > 0 && hi - lo > 1) {
      if (!live()) return null;
      const mid = (lo + hi) >> 1;
      if ((await size(a, mid)) <= limit) lo = mid;
      else hi = mid;
    }
    out.push(Array.from({ length: lo - a + 1 }, (_, i) => a + i));
    a = lo + 1;
  }
  return out;
}

const label = (g: number[]) => {
  const run = g.every((p, i) => i === 0 || p === g[i - 1] + 1);
  return g.length === 1 ? `${g[0] + 1}` : run ? `${g[0] + 1}-${g[g.length - 1] + 1}` : g.map((p) => p + 1).join(",");
};

export default function SplitPdf({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [mode, setMode] = useState<Mode>("pick");
  const [ranges, setRanges] = useState("1-2, 3-");
  const [every, setEvery] = useState<number | null>(2);
  const [maxMb, setMaxMb] = useState<number | null>(5);
  const [cuts, setCuts] = useState<Set<number>>(new Set());
  const [chapters, setChapters] = useState<{ at: number; title: string }[]>([]);
  const [bySize, setBySize] = useState<{ key: string; groups: number[][] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<{ name: string; blob: Blob; pages: string }[] | null>(null);
  const { doc } = usePdfjs(pdf.bytes);
  const total = pdf.pages;
  const visual = total > 0 && total <= MAX_VISUAL;
  const thumbs = useThumbs(visual ? doc : null, visual && total > 60 ? 64 : 96);

  // A new file: cut in the middle by default, read its chapters, drop old results.
  useEffect(() => {
    setOut(null);
    setBySize(null);
    setCuts(total > 1 ? new Set([Math.ceil(total / 2) - 1]) : new Set());
    if (total > MAX_VISUAL) setMode((m) => (m === "pick" ? "ranges" : m));
  }, [pdf.bytes, total]);
  useEffect(() => {
    setChapters([]);
    if (!doc) return;
    let live = true;
    chapterStarts(doc).then((c0) => live && setChapters(c0));
    return () => {
      live = false;
    };
  }, [doc]);
  useEffect(() => setOut(null), [mode, ranges, every, maxMb, cuts]);

  // Split by size: measured on real saved parts, after a short pause while the limit is typed.
  const sizeKey = `${total}:${maxMb}`;
  useEffect(() => {
    if (mode !== "size" || !pdf.bytes || !total || !maxMb || maxMb <= 0 || bySize?.key === sizeKey) return;
    let live = true;
    const bytes = pdf.bytes;
    const id = setTimeout(() => {
      sizeGroups(bytes, total, maxMb * 1e6, () => live).then((g) => live && g && setBySize({ key: sizeKey, groups: g }));
    }, 400);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [mode, pdf.bytes, total, maxMb, sizeKey, bySize?.key]);

  const groups: number[][] | null = useMemo(() => {
    if (!total) return [];
    try {
      if (mode === "pick") return cutGroups(total, cuts);
      if (mode === "size") return bySize?.key === sizeKey ? bySize.groups : [];
      if (mode === "chapters") {
        if (!chapters.length) return [];
        const starts = chapters.map((x) => x.at).filter((x) => x > 0);
        const cutSet = new Set(starts.map((s) => s - 1));
        return cutGroups(total, cutSet);
      }
      return splitGroups(mode, total, ranges, Math.max(1, every ?? 1));
    } catch {
      return null;
    }
  }, [mode, total, cuts, bySize, sizeKey, chapters, ranges, every]);
  const measuring = mode === "size" && !!maxMb && bySize?.key !== sizeKey;

  const toggleCut = (i: number) =>
    setCuts((s0) => {
      const s1 = new Set(s0);
      if (s1.has(i)) s1.delete(i);
      else s1.add(i);
      return s1;
    });
  const groupOf = useMemo(() => {
    const m = new Map<number, number>();
    (mode === "pick" && groups ? groups : []).forEach((g, gi) => g.forEach((p) => m.set(p, gi)));
    return m;
  }, [groups, mode]);

  const run = async () => {
    if (!pdf.bytes || !pdf.file || !groups?.length) return;
    setBusy(true);
    setErr("");
    try {
      const name = baseName(pdf.file.name);
      const files = [];
      for (const [i, g] of groups.entries()) {
        const chapter = mode === "chapters" ? chapters.find((x) => x.at === g[0])?.title : "";
        const slug = chapter ? `-${chapter.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 40)}` : "";
        files.push({ name: `${name}-${String(i + 1).padStart(String(groups.length).length, "0")}${slug}-p${label(g)}.pdf`, blob: pdfBlob(await pickPages(pdf.bytes, g)), pages: label(g) });
      }
      setOut(files);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const zipAll = async () => {
    if (!out || !pdf.file) return;
    download(await zipFiles(out.map((f) => ({ name: f.name, data: f.blob }))), `${baseName(pdf.file.name)}-split.zip`);
  };

  const modes: { value: Mode; label: string }[] = [
    ...(visual ? [{ value: "pick" as Mode, label: t.byClick }] : []),
    { value: "ranges", label: t.byRanges },
    { value: "every", label: t.everyN },
    { value: "size", label: t.bySize },
    ...(chapters.length > 1 ? [{ value: "chapters" as Mode, label: t.byChapters }] : []),
    { value: "each", label: t.everyPage },
  ];

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <Controls>
            <div className="w-full">
              <Segmented label={t.mode} value={modes.some((m) => m.value === mode) ? mode : "ranges"} onChange={setMode} options={modes} />
            </div>
            {mode === "ranges" && (
              <div className="min-w-56 flex-1">
                <Input label={t.rangesLabel} dir="ltr" className="font-mono" value={ranges} onChange={(e) => setRanges(e.target.value)} error={groups ? undefined : t.badRange} />
                <p className="mt-1 text-xs text-text-tertiary">{t.rangesHint}</p>
              </div>
            )}
            {mode === "every" && <NumberField label={t.pagesPerFile} value={every} onChange={setEvery} min={1} max={total} step={1} className="w-40" />}
            {mode === "size" && (
              <div>
                <NumberField label={t.maxSize} value={maxMb} onChange={setMaxMb} min={0.1} max={2000} step={0.5} suffix="MB" className="w-40" />
                <p className="mt-1 text-xs text-text-tertiary">{fmt(t.sizeHint, { size: formatBytes(pdf.bytes?.byteLength ?? 0) })}</p>
              </div>
            )}
            {mode === "chapters" && <p className="text-sm text-text-secondary">{fmt(t.chaptersFound, { n: chapters.length })}</p>}
            {mode === "pick" && (
              <div className="flex w-full flex-wrap items-center gap-2 text-sm text-text-secondary">
                <span className="me-auto">{t.clickHint}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => setCuts(new Set(Array.from({ length: total - 1 }, (_, i) => i)))}>
                  {t.cutAll}
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={!cuts.size} onClick={() => setCuts(new Set())}>
                  {t.cutNone}
                </Button>
              </div>
            )}
          </Controls>

          {mode === "pick" && visual && (
            <ol className="panel flex flex-wrap items-stretch gap-y-3" aria-label={t.byClick}>
              {Array.from({ length: total }, (_, i) => {
                const gi = groupOf.get(i) ?? 0;
                const cut = cuts.has(i);
                return (
                  <li key={i} className="flex items-stretch">
                    <figure className={cn("flex w-[76px] flex-col items-center gap-1 rounded-lg p-1.5 sm:w-[104px]", gi % 2 ? "bg-surface-muted" : "bg-brand-primary-light/60")}>
                      <span className="flex h-[98px] w-full items-center justify-center overflow-hidden rounded border border-border bg-surface-card sm:h-[134px]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {thumbs[i] ? <img src={thumbs[i]} alt="" className="max-h-full max-w-full object-contain" /> : <span className="skeleton h-full w-full" />}
                      </span>
                      <figcaption className="text-[11px] tabular-nums text-text-secondary">{i + 1}</figcaption>
                    </figure>
                    {i < total - 1 && (
                      <button
                        type="button"
                        onClick={() => toggleCut(i)}
                        aria-pressed={cut}
                        aria-label={fmt(cut ? t.removeCut : t.addCut, { a: i + 1, b: i + 2 })}
                        title={fmt(cut ? t.removeCut : t.addCut, { a: i + 1, b: i + 2 })}
                        className={cn(
                          "group relative mx-0.5 flex w-6 shrink-0 items-center justify-center rounded-md outline-none transition-colors focus-visible:shadow-focus",
                          cut ? "text-brand-primary" : "text-text-muted hover:bg-surface-muted hover:text-text-primary",
                        )}
                      >
                        <span aria-hidden="true" className={cn("absolute inset-y-1 start-1/2 w-0 border-s-2", cut ? "border-dashed border-brand-primary" : "border-transparent group-hover:border-dotted group-hover:border-border-strong")} />
                        <span className={cn("relative rounded-full p-0.5", cut ? "bg-brand-primary text-brand-on-primary" : "bg-surface-card")}>
                          <Cut size={14} aria-hidden="true" />
                        </span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
          )}

          {(measuring || (groups && groups.length > 0)) && (
            <div className="panel space-y-3">
              <p className="text-sm text-text-secondary" aria-live="polite">
                {measuring ? t.measuring : fmt(t.willCreate, { n: groups!.length })}
              </p>
              {!measuring && mode !== "pick" && (
                <ul className="grid max-h-[26rem] grid-cols-2 gap-3 overflow-auto sm:grid-cols-3 lg:grid-cols-4">
                  {groups!.slice(0, 120).map((g, i) => (
                    <li key={i} className="subpanel p-2.5">
                      <div className="flex h-24 items-center justify-center">
                        {g.slice(0, 4).map((p, k) => (
                          <span
                            key={p}
                            className="-ms-5 h-[88px] w-[64px] overflow-hidden rounded-md border border-border bg-surface-card shadow-xs first:ms-0"
                            style={{ zIndex: 4 - k, transform: `rotate(${(k - (Math.min(g.length, 4) - 1) / 2) * 4}deg)` }}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {thumbs[p] && <img src={thumbs[p]} alt="" className="h-full w-full object-contain" />}
                          </span>
                        ))}
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-text-primary">{(mode === "chapters" && chapters.find((x) => x.at === g[0])?.title) || fmt(t.fileN, { n: i + 1 })}</span>
                        <span className="shrink-0 font-mono text-text-secondary" dir="ltr">
                          {label(g)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {!measuring && mode === "pick" && (
                <p className="flex flex-wrap gap-1.5 text-xs" dir="ltr">
                  {groups!.map((g, i) => (
                    <span key={i} className={cn("rounded-md px-2 py-1 font-mono", i % 2 ? "bg-surface-muted" : "bg-brand-primary-light/60")}>
                      {label(g)}
                    </span>
                  ))}
                </p>
              )}
              <div className="flex justify-end">
                <Button size="lg" className="w-full gap-1.5 sm:w-auto" isLoading={busy} disabled={measuring || !groups?.length} onClick={run}>
                  <Cut size={16} aria-hidden="true" />
                  {groups && groups.length > 1 ? fmt(t.splitN, { n: groups.length }) : t.split}
                </Button>
              </div>
            </div>
          )}
          <ErrorText msg={err} />

          {out && out.length === 1 && <FileResult c={c} blob={out[0].blob} filename={out[0].name} />}
          {out && out.length > 1 && (
            <div className="panel space-y-3" aria-live="polite">
              <div className="flex flex-wrap items-center gap-2">
                <p className="me-auto text-sm font-medium text-text-primary">{fmt(t.done, { n: out.length })}</p>
                <Button type="button" className="gap-1.5" onClick={zipAll}>
                  <Download size={16} aria-hidden="true" />
                  {t.downloadZip}
                </Button>
              </div>
              <ul className="max-h-80 divide-y divide-border overflow-auto rounded-lg border border-border">
                {out.map((f) => (
                  <li key={f.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-text-primary" dir="auto">
                      {f.name}
                    </span>
                    <span className="hidden shrink-0 tabular-nums text-xs text-text-tertiary sm:inline">{formatBytes(f.blob.size)}</span>
                    <DownloadButton data={f.blob} filename={f.name} c={c} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
