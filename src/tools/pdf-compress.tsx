"use client";
// Compress PDF: pick a level (each card shows the size it gives once measured), or ask for a target size and
// the tool walks from gentle to strong settings until the file fits. A before/after slider shows the cost.
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Minimize2, Target } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Check, ErrorText, FileResult, MoreOptions, PresetCards, Presets, baseName, fmt, formatBytes, usePresets, type ToolProps } from "./kit";
import { openPdfjs, pdfBlob, renderPageWidth } from "./_pdf/core";
import { compressPdf, rasterizePdf } from "./_pdf/compress";
import { OptionCards } from "./_pdf/OptionCards";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { pdfSample } from "./_pdf/sample";
import { BeforeAfter } from "./_image/ui";

type Level = "lossless" | "balanced" | "strong" | "flatten";
type Setting = { level: Level; q: number; dim: number; dpi: number; gray: boolean };
type Res = { bytes: Uint8Array; images?: number; replaced?: number };
const PRESET: Record<Exclude<Level, "lossless">, { q: number; dim: number; dpi: number }> = {
  balanced: { q: 75, dim: 2000, dpi: 150 },
  strong: { q: 55, dim: 1300, dpi: 110 },
  flatten: { q: 60, dim: 0, dpi: 110 },
};
const LEVELS: Level[] = ["lossless", "balanced", "strong", "flatten"];
/** Gentle to harsh: the target-size search stops at the first setting that fits. */
const LADDER: Setting[] = [
  { level: "lossless", q: 75, dim: 2000, dpi: 110, gray: false },
  { level: "balanced", q: 75, dim: 2000, dpi: 110, gray: false },
  { level: "balanced", q: 65, dim: 1600, dpi: 110, gray: false },
  { level: "strong", q: 55, dim: 1300, dpi: 110, gray: false },
  { level: "strong", q: 45, dim: 1000, dpi: 110, gray: false },
  { level: "strong", q: 35, dim: 800, dpi: 110, gray: false },
  { level: "flatten", q: 60, dim: 0, dpi: 110, gray: false },
  { level: "flatten", q: 50, dim: 0, dpi: 96, gray: false },
  { level: "flatten", q: 40, dim: 0, dpi: 72, gray: false },
  { level: "flatten", q: 35, dim: 0, dpi: 72, gray: true },
];
// Decimal megabytes, the stricter reading of an upload form's "2 MB" limit.
const TARGETS = [10_000_000, 5_000_000, 2_000_000, 1_000_000, 500_000, 200_000];
const sizeLabel = (n: number) => (n >= 1_000_000 ? `${n / 1_000_000} MB` : `${n / 1000} KB`);
/** Measure the other levels in the background only for files this small, so slow devices are not tied up. */
const ESTIMATE_MAX = 12_000_000;
const keyOf = (s: Setting) => (s.level === "lossless" ? "lossless" : s.level === "flatten" ? `flatten|${s.q}|${s.dpi}|${s.gray}` : `${s.level}|${s.q}|${s.dim}|${s.gray}`);
const defaultOf = (level: Level, gray: boolean): Setting => (level === "lossless" ? { level, q: 75, dim: 2000, dpi: 110, gray } : { level, ...PRESET[level], dim: PRESET[level].dim || 2000, gray });

export default function PdfCompress({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [level, setLevel] = useState<Level>("balanced");
  const [q, setQ] = useState(75);
  const [dim, setDim] = useState("2000");
  const [dpi, setDpi] = useState("110");
  const [gray, setGray] = useState(false);
  const [target, setTarget] = useState("");
  const [progress, setProgress] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [fit, setFit] = useState<{ ok: boolean; target: number } | null>(null);
  const [sizes, setSizes] = useState<Partial<Record<Level, number>>>({});
  const [err, setErr] = useState("");
  const cache = useRef(new Map<string, Res>());
  const busy = useRef(false);
  const presets = usePresets<{ level: Level; q: number; dim: string; dpi: string; gray: boolean }>(
    [
      { id: "email", label: t.pEmail, hint: t.pEmailHint, values: { level: "strong" as Level, q: 55, dim: "1300", gray: false } },
      { id: "screen", label: t.pScreen, hint: t.pScreenHint, values: { level: "balanced" as Level, q: 70, dim: "1600", gray: false } },
      { id: "print", label: t.pPrint, hint: t.pPrintHint, values: { level: "balanced" as Level, q: 85, dim: "3000", gray: false } },
      { id: "smallest", label: t.pSmallest, hint: t.pSmallestHint, values: { level: "flatten" as Level, q: 50, dpi: "96", gray: true } },
    ],
    { level: [level, setLevel], q: [q, setQ], dim: [dim, setDim], dpi: [dpi, setDpi], gray: [gray, setGray] },
    { onPick: () => (setRes(null), setTarget("")) },
  );

  const current: Setting = { level, q, dim: +dim, dpi: +dpi, gray };
  const compute = async (s: Setting, prog?: (d: number, n: number) => void): Promise<Res> => {
    const k = keyOf(s);
    const hit = cache.current.get(k);
    if (hit) return hit;
    const r: Res =
      s.level === "flatten"
        ? { bytes: await rasterizePdf(pdf.bytes!, s.dpi, s.q / 100, s.gray, prog) }
        : await compressPdf(pdf.bytes!, s.level === "lossless" ? null : { quality: s.q / 100, maxDim: s.dim, grayscale: s.gray }, prog);
    cache.current.set(k, r);
    return r;
  };
  const apply = (s: Setting) => {
    setLevel(s.level);
    setQ(s.q);
    if (s.level !== "flatten") setDim(String(s.dim));
    setDpi(String(s.dpi));
    setGray(s.gray);
  };

  const pickLevel = (l: Level) => {
    setTarget("");
    setFit(null);
    setRes(null);
    apply(defaultOf(l, gray));
  };
  const run = async () => {
    if (!pdf.bytes || busy.current) return;
    busy.current = true;
    setErr("");
    setRes(null);
    setFit(null);
    setProgress("0%");
    const pct = (d: number, n: number) => setProgress(`${Math.round((d / Math.max(1, n)) * 100)}%`);
    try {
      if (target) {
        const goal = +target;
        let best: { s: Setting; r: Res } | null = null;
        for (let i = 0; i < LADDER.length; i++) {
          const s = { ...LADDER[i], gray: LADDER[i].gray || gray };
          setProgress(fmt(t.trying, { n: i + 1, total: LADDER.length }));
          const r = await compute(s);
          if (!best || r.bytes.length < best.r.bytes.length) best = { s, r };
          if (r.bytes.length <= goal) break;
        }
        apply(best!.s);
        setRes(best!.r);
        setFit({ ok: best!.r.bytes.length <= goal, target: goal });
      } else setRes(await compute(current, pct));
    } catch {
      setErr(t.failed);
    }
    setProgress("");
    busy.current = false;
  };

  // A new file: clear the cache, compress with the recommended setting so the saving shows at once, then measure
  // the other levels quietly (small files only) so each card can show the size it would give.
  const runRef = useRef(run);
  runRef.current = run;
  const computeRef = useRef(compute);
  computeRef.current = compute;
  useEffect(() => {
    cache.current.clear();
    setRes(null);
    setFit(null);
    setSizes({});
    if (!pdf.ready || !pdf.bytes) return;
    let live = true;
    (async () => {
      await runRef.current();
      if (!live || (pdf.file?.size ?? 0) > ESTIMATE_MAX) return;
      for (const l of LEVELS) {
        await new Promise((r) => setTimeout(r, 60));
        while (busy.current && live) await new Promise((r) => setTimeout(r, 200));
        if (!live) return;
        try {
          const r = await computeRef.current(defaultOf(l, false));
          if (live) setSizes((s) => ({ ...s, [l]: r.bytes.length }));
        } catch {
          /* an estimate is a hint only */
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [pdf.version, pdf.ready]);

  const before = pdf.file?.size ?? 0;
  const after = res?.bytes.length ?? 0;
  const saved = before ? Math.round((1 - after / before) * 100) : 0;
  const blob = res ? pdfBlob(res.bytes) : null;
  const estimate = (l: Level) => {
    const n = sizes[l];
    if (n === undefined || !before) return null;
    const d = Math.round((1 - n / before) * 100);
    return (
      <span className={cn("mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums", d > 0 ? "bg-semantic-success-muted text-semantic-success-muted-foreground" : "bg-surface-section text-text-tertiary")}>
        {fmt(t.estimate, { size: formatBytes(n), pct: d > 0 ? `-${d}%` : "0%" })}
      </span>
    );
  };
  const hint = (l: Level, h: string) => (
    <>
      <span className="block">{h}</span>
      {estimate(l)}
    </>
  );
  const levelName: Record<Level, string> = { lossless: t.lossless, balanced: t.balanced, strong: t.strong, flatten: t.flatten };

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfInput pdf={pdf} t={t} c={c} sample={pdfSample({ photo: true, pages: 3 })} />
      {pdf.ready && (
        <>
          <div className="panel space-y-4">
            <OptionCards
              label={t.level}
              value={level}
              onChange={pickLevel}
              options={[
                { value: "lossless", label: t.lossless, hint: hint("lossless", t.losslessHint) },
                { value: "balanced", label: t.balanced, hint: hint("balanced", t.balancedHint) },
                { value: "strong", label: t.strong, hint: hint("strong", t.strongHint) },
                { value: "flatten", label: t.flatten, hint: hint("flatten", t.flattenHint) },
              ]}
            />
            <div className="flex flex-wrap items-end justify-end gap-3">
              <Select
                label={t.target}
                value={target}
                onChange={(v) => (setTarget(v), setRes(null), setFit(null))}
                containerClassName="w-48 me-auto"
                options={[{ value: "", label: t.targetOff }, ...TARGETS.map((n) => ({ value: String(n), label: fmt(t.under, { size: sizeLabel(n) }) }))]}
              />
              <Button size="lg" variant={res ? "secondary" : "primary"} className="w-full gap-1.5 sm:w-auto" isLoading={!!progress} onClick={run}>
                {!progress && (target ? <Target size={16} aria-hidden="true" /> : <Minimize2 size={16} aria-hidden="true" />)}
                {progress ? `${c.processing} ${progress}` : target ? fmt(t.fitTo, { size: sizeLabel(+target) }) : t.compress}
              </Button>
            </div>
            {level !== "lossless" && !target && (
              <MoreOptions c={c}>
                <div className="w-52">
                  <Slider label={t.imageQuality} value={q} onChange={(v) => (setQ(v), setRes(null))} min={20} max={95} showValue formatValue={(v) => `${v}%`} thumbLabel={t.imageQuality} />
                </div>
                {(level === "balanced" || level === "strong") && <Select label={t.maxSize} value={dim} onChange={(v) => (setDim(v), setRes(null))} containerClassName="w-40" options={["3000", "2000", "1600", "1300", "1000", "800"].map((v) => ({ value: v, label: `${v} px` }))} />}
                {level === "flatten" && <Select label={t.resolution} value={dpi} onChange={(v) => (setDpi(v), setRes(null))} containerClassName="w-36" options={["72", "96", "110", "150", "200"].map((v) => ({ value: v, label: `${v} DPI` }))} />}
                <Check label={t.grayscale} v={gray} set={(v) => (setGray(v), setRes(null))} />
              </MoreOptions>
            )}
          </div>
          {level === "flatten" && <p className="text-sm text-semantic-warning">{t.flattenWarn}</p>}
          <ErrorText msg={err} />
          {res && (
            <div className="space-y-3">
              {fit && (
                <p className={cn("text-sm", fit.ok ? "text-semantic-success" : "text-semantic-warning")} aria-live="polite">
                  {fit.ok
                    ? fmt(t.fitted, { size: sizeLabel(fit.target), setting: level === "lossless" ? levelName[level] : `${levelName[level]}, ${q}%` })
                    : fmt(t.notFitted, { size: sizeLabel(fit.target), smallest: formatBytes(after) })}
                </p>
              )}
              <FileResult
                c={c}
                blob={blob}
                filename={`${baseName(pdf.file!.name)}-compressed.pdf`}
                before={before}
                extra={res.images ? <span className="text-[13px] text-text-secondary">{fmt(t.imagesOptimizedN, { n: res.replaced ?? 0, total: res.images })}</span> : undefined}
              />
              {saved <= 0 && <p className="text-sm text-text-secondary">{t.noGain}</p>}
              {saved > 0 && <Preview original={pdf.bytes!} result={res.bytes} pages={pdf.pages} t={t} />}
            </div>
          )}
        </>
      )}
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}

/** Same page of the original and the compressed file under a drag slider, to judge the quality cost. */
function Preview({ original, result, pages, t }: { original: Uint8Array; result: Uint8Array; pages: number; t: Record<string, string> }) {
  const [page, setPage] = useState(1);
  const [imgs, setImgs] = useState<[string, string] | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const w = Math.min(1100, Math.round(720 * (globalThis.devicePixelRatio || 1)));
        const out: string[] = [];
        for (const b of [original, result]) {
          const doc = await openPdfjs(b);
          const cv = await renderPageWidth(doc, Math.min(page, doc.numPages), w);
          out.push(cv.toDataURL("image/png"));
          doc.destroy();
        }
        if (live) setImgs([out[0], out[1]]);
      } catch {
        if (live) setImgs(null);
      }
    })();
    return () => {
      live = false;
    };
  }, [original, result, page]);
  return (
    <section className="panel space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="me-auto text-sm font-semibold text-text-primary">{t.preview}</h3>
        {pages > 1 && (
          <span className="flex items-center gap-1 text-xs tabular-nums text-text-secondary">
            <IconButton label={t.prevPage} size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft aria-hidden="true" className="rtl:-scale-x-100" />
            </IconButton>
            {fmt(t.pageOf, { n: page, total: pages })}
            <IconButton label={t.nextPage} size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight aria-hidden="true" className="rtl:-scale-x-100" />
            </IconButton>
          </span>
        )}
      </div>
      <div className="grid place-items-center overflow-hidden rounded-lg bg-surface-section p-3">
        {imgs ? (
          <BeforeAfter
            className="max-h-[70vh] shadow-xs"
            labels={[t.original, t.compressed]}
            // eslint-disable-next-line @next/next/no-img-element
            before={<img src={imgs[0]} alt="" draggable={false} className="block max-h-[70vh] w-auto max-w-full bg-white" />}
            // eslint-disable-next-line @next/next/no-img-element
            after={<img src={imgs[1]} alt={t.preview} draggable={false} className="block max-h-[70vh] w-auto max-w-full bg-white" />}
          />
        ) : (
          <span className="block aspect-[3/4] w-64 animate-pulse rounded-sm bg-surface-elevated" />
        )}
      </div>
      <p className="text-xs text-text-tertiary">{t.previewHint}</p>
    </section>
  );
}
