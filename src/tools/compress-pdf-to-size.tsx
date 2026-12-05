"use client";
// Compress PDF to a size: pick the limit (100 KB, 200 KB, 1 MB or your own) and get the sharpest PDF
// that fits under it. Searches image quality first and only flattens pages when that is not enough.
// Shows the result size against the limit, what was changed, and a preview of page 1.
import { useEffect, useMemo, useRef, useState } from "react";
import { Check as CheckIcon, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { ErrorText, FileResult, Segmented, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { openPdfjs, pdfBlob, renderPageWidth } from "./_pdf/core";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { pdfSample } from "./_pdf/sample";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { compressToSize, targetBytes, type SizeResult, type Step } from "./_pdf-3/tosize";

const PRESETS: { v: number; u: "kb" | "mb" }[] = [
  { v: 100, u: "kb" },
  { v: 200, u: "kb" },
  { v: 300, u: "kb" },
  { v: 500, u: "kb" },
  { v: 1, u: "mb" },
  { v: 2, u: "mb" },
];

export default function CompressPdfToSize({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [s, set, reset, changed] = useStoredSettings("compress-pdf-to-size", { value: 200, unit: "kb" as "kb" | "mb", gray: false, flatten: true });
  const [draft, setDraft] = useState(String(s.value));
  useEffect(() => setDraft(String(s.value)), [s.value]);
  const [busy, setBusy] = useState("");
  const [res, setRes] = useState<SizeResult | null>(null);
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState<string | null>(null);
  const job = useRef<{ cancelled: boolean } | null>(null);

  const target = targetBytes(s.value, s.unit);
  const before = pdf.file?.size ?? 0;

  const stepText = (st: Step) =>
    st.kind === "lossless"
      ? t.stepLossless
      : st.kind === "images"
        ? fmt(t.stepImages, { q: Math.round(st.quality * 100), px: st.maxDim })
        : fmt(t.stepFlatten, { dpi: st.dpi, q: Math.round(st.quality * 100) });

  // Run whenever the file, the limit or an option changes (the limit after a short pause).
  useEffect(() => {
    if (!pdf.ready || !pdf.bytes || !target) return;
    const bytes = pdf.bytes;
    const me = { cancelled: false };
    if (job.current) job.current.cancelled = true;
    job.current = me;
    setRes(null);
    setErr("");
    const id = setTimeout(async () => {
      try {
        const r = await compressToSize(bytes, { target, gray: s.gray, flatten: s.flatten }, (st, n) => !me.cancelled && setBusy(fmt(t.trying, { n, step: stepText(st) })), me);
        if (!me.cancelled) setRes(r);
      } catch (e) {
        if (!me.cancelled && !(e instanceof Error && e.message === "cancelled")) setErr(t.failed);
      }
      if (!me.cancelled) setBusy("");
    }, 350);
    return () => {
      clearTimeout(id);
      me.cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf.version, pdf.ready, target, s.gray, s.flatten]);

  // Page 1 of the result, so quality can be judged before downloading.
  useEffect(() => {
    setPreview(null);
    if (!res) return;
    let url: string | null = null;
    let live = true;
    (async () => {
      try {
        const doc = await openPdfjs(res.bytes.slice());
        const cv = await renderPageWidth(doc, 1, 900);
        doc.destroy();
        const b = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
        cv.width = cv.height = 0;
        if (b && live) setPreview((url = URL.createObjectURL(b)));
      } catch {}
    })();
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [res]);

  const applyDraft = () => {
    const v = parseFloat(draft.replace(",", "."));
    if (Number.isFinite(v) && v > 0) set({ value: v });
    else setDraft(String(s.value));
  };

  const blob = useMemo(() => (res ? pdfBlob(res.bytes) : null), [res]);
  const size = res?.bytes.length ?? 0;
  const pct = target ? Math.min(100, (size / target) * 100) : 0;
  const label = (v: number, u: string) => `${v} ${u === "mb" ? "MB" : "KB"}`;

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} hint={t.hint} sample={pdfSample({ photo: true, pages: 3 })} />
      {pdf.ready && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
          <div className="min-w-0 space-y-4">
            {/* Limit */}
            <section aria-label={t.limit} className="panel space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary">{t.limit}</h2>
                <span className="text-xs text-text-tertiary">{fmt(t.original, { size: formatBytes(before) })}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {PRESETS.map((p) => {
                  const on = s.value === p.v && s.unit === p.u;
                  return (
                    <button
                      key={`${p.v}${p.u}`}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ value: p.v, unit: p.u })}
                      className={cn("h-10 rounded-xl border px-4 text-sm font-semibold tabular-nums transition-colors", on ? "border-brand-primary bg-brand-primary-light text-brand-primary-ink" : "border-border bg-surface-card text-text-primary hover:border-border-hover")}
                    >
                      {label(p.v, p.u)}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <label className="space-y-1.5">
                  <span className="label">{t.custom}</span>
                  <input
                    inputMode="decimal"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={applyDraft}
                    onKeyDown={(e) => e.key === "Enter" && applyDraft()}
                    className="h-10 w-28 rounded-xl border border-border bg-surface-card px-3 text-sm tabular-nums text-text-primary outline-none focus:border-brand-primary"
                  />
                </label>
                <Segmented
                  label={t.unit}
                  value={s.unit}
                  onChange={(u) => set({ unit: u })}
                  options={[
                    { value: "kb", label: "KB" },
                    { value: "mb", label: "MB" },
                  ]}
                />
              </div>
              {before > 0 && before <= target && !s.gray && <p className="text-sm text-semantic-success">{t.alreadyFits}</p>}
            </section>

            {busy && (
              <div className="panel flex items-center gap-3 text-sm text-text-secondary" aria-live="polite">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" aria-hidden="true" />
                {busy}
              </div>
            )}
            <ErrorText msg={err} />

            {res && (
              <section aria-label={t.result} className="panel space-y-4" aria-live="polite">
                <div className="flex flex-wrap items-center gap-3">
                  {res.fits ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-semantic-success-muted px-3 py-1 text-sm font-semibold text-semantic-success-muted-foreground">
                      <CheckIcon size={14} aria-hidden="true" />
                      {fmt(t.fits, { limit: label(s.value, s.unit) })}
                    </span>
                  ) : (
                    <span className="rounded-full bg-semantic-warning-muted px-3 py-1 text-sm font-semibold text-semantic-warning-muted-foreground">{fmt(t.tooBig, { limit: label(s.value, s.unit) })}</span>
                  )}
                  <span className="text-sm text-text-secondary">{stepText(res.step)}</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm tabular-nums">
                    <span className="font-semibold text-text-primary">{formatBytes(size)}</span>
                    <span className="text-text-tertiary">{fmt(t.ofLimit, { limit: label(s.value, s.unit) })}</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                    <div className={cn("h-full rounded-full", res.fits ? "bg-semantic-success" : "bg-semantic-warning")} style={{ width: `${pct}%` }} />
                  </div>
                </div>
                <FileResult c={c} blob={blob} filename={`${baseName(pdf.file!.name)}-${label(s.value, s.unit).replace(" ", "").toLowerCase()}.pdf`} before={before} />
                {res.step.kind === "flatten" && <Note icon={<Info size={16} aria-hidden="true" />}>{t.flattenNote}</Note>}
                {!res.fits && (
                  <div className="space-y-2 text-sm text-text-secondary">
                    <p>{fmt(t.smallest, { size: formatBytes(size) })}</p>
                    <div className="flex flex-wrap gap-2">
                      {!s.gray && (
                        <Button type="button" size="sm" variant="secondary" onClick={() => set({ gray: true })}>
                          {t.tryGray}
                        </Button>
                      )}
                      {!s.flatten && (
                        <Button type="button" size="sm" variant="secondary" onClick={() => set({ flatten: true })}>
                          {t.tryFlatten}
                        </Button>
                      )}
                    </div>
                  </div>
                )}
                {preview && (
                  <figure className="space-y-1.5">
                    <figcaption className="text-xs font-medium text-text-secondary">{t.preview}</figcaption>
                    <div className="max-h-[32rem] overflow-auto rounded-xl bg-surface-section p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={preview} alt={t.preview} className="mx-auto w-full max-w-xl bg-white shadow ring-1 ring-black/5" />
                    </div>
                  </figure>
                )}
                {res.attempts.length > 1 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-text-secondary">{fmt(t.howWeGot, { n: res.attempts.length })}</summary>
                    <ol className="mt-2 space-y-1">
                      {res.attempts.map((a, i) => (
                        <li key={i} className="flex justify-between gap-3 border-t border-border pt-1 tabular-nums">
                          <span className="text-text-secondary">{stepText(a.step)}</span>
                          <span className={a.size <= target ? "text-semantic-success" : "text-text-tertiary"}>{formatBytes(a.size)}</span>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </section>
            )}
          </div>

          <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
            <Group title={t.optionsGroup}>
              <Toggle label={t.gray} hint={t.grayHint} v={s.gray} set={(v) => set({ gray: v })} />
              <Toggle label={t.flatten} hint={t.flattenHint} v={s.flatten} set={(v) => set({ flatten: v })} />
            </Group>
            <Note icon={<Info size={16} aria-hidden="true" />}>{t.kbNote}</Note>
          </SettingsPanel>
        </div>
      )}
    </div>
  );
}
