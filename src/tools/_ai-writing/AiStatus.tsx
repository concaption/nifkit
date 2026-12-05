"use client";
// Status line for Chrome's built-in AI: ready, needs a one-time model download (with progress), or a friendly
// explanation of why it is missing and how to turn it on. Strings come from the tool's `t` (keys ai*).
import { AlertTriangle, Cpu, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import type { AiName, AiState } from "./ai";

const LABEL: Record<AiName, string> = {
  Summarizer: "Summarizer API",
  Rewriter: "Rewriter API",
  Writer: "Writer API",
  Proofreader: "Proofreader API",
  Translator: "Translator API",
  LanguageDetector: "Language Detector API",
  LanguageModel: "Prompt API",
};
const FLAG: Partial<Record<AiName, string>> = { Writer: "Writer API", Rewriter: "Rewriter API", Proofreader: "Proofreader API" };

export function apiLabel(a: AiName) {
  return LABEL[a];
}

/** One help sentence per API: how to get it. */
function helpFor(a: AiName, t: Record<string, string>) {
  if (a === "LanguageModel") return t.aiHelpPrompt;
  if (FLAG[a]) return fmt(t.aiHelpFlag, { api: LABEL[a], flag: FLAG[a]! });
  return t.aiHelpStable;
}

export function AiStatus({
  t,
  apis,
  state,
  progress,
  onDownload,
  fallback,
  langPair,
  className,
}: {
  t: Record<string, string>;
  /** The API in use first, then any it can fall back to. */
  apis: AiName[];
  state: AiState;
  progress?: number | null;
  /** Shown as "Download model now" while the model is downloadable. */
  onDownload?: () => void;
  /** True when the tool switches to an offline method without AI. */
  fallback?: boolean;
  /** Translation: "unavailable" means this language pair, not the device. */
  langPair?: boolean;
  className?: string;
}) {
  const api = apis[0];
  if (state === "checking")
    return (
      <p className={cn("flex items-center gap-2 text-sm text-text-tertiary", className)}>
        <Spinner size="sm" label={t.aiChecking} />
        {t.aiChecking}
      </p>
    );
  if (state === "available")
    return (
      <p className={cn("flex items-center gap-2 text-[13px] text-text-secondary", className)}>
        <Cpu size={15} aria-hidden="true" className="shrink-0 text-semantic-success" />
        <span>{fmt(t.aiReady, { api: LABEL[api] })}</span>
      </p>
    );
  if (state === "downloadable" || state === "downloading") {
    const pctNum = Math.round((progress ?? 0) * 100);
    return (
      <div className={cn("panel space-y-2", className)} aria-live="polite">
        <p className="flex items-start gap-2 text-sm text-text-primary">
          <Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-brand-primary" />
          <span>{state === "downloading" ? fmt(t.aiDownloading, { pct: `${pctNum}%` }) : t.aiDownloadable}</span>
        </p>
        {state === "downloading" ? (
          <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pctNum} aria-label={t.aiProgress}>
            <div className="h-full rounded-full bg-brand-primary transition-[width] duration-300" style={{ width: `${Math.max(2, pctNum)}%` }} />
          </div>
        ) : (
          onDownload && (
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={onDownload}>
              <Download size={15} aria-hidden="true" />
              {t.aiDownloadNow}
            </Button>
          )
        )}
      </div>
    );
  }
  // unsupported / insecure / unavailable
  const title =
    state === "insecure" ? t.aiInsecure : state === "unavailable" ? (langPair ? t.aiHelpLangPair : fmt(t.aiUnavailableTitle, { api: LABEL[api] })) : fmt(t.aiUnsupportedTitle, { api: LABEL[api] });
  return (
    <div role="status" className={cn("rounded-2xl border border-semantic-warning/40 bg-semantic-warning-muted/40 p-4 text-sm", className)}>
      <p className="flex items-start gap-2 font-medium text-text-primary">
        <AlertTriangle size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-warning" />
        <span>{title}</span>
      </p>
      <ul className="mt-2 list-disc space-y-1 ps-9 text-text-secondary">
        {state === "unsupported" && [...new Set(apis.map((a) => helpFor(a, t)))].map((h) => <li key={h}>{h}</li>)}
        {state === "unavailable" && !langPair && <li>{t.aiHelpHardware}</li>}
        <li>{fallback ? t.aiFallbackOn : t.aiNoFallback}</li>
      </ul>
    </div>
  );
}

/** Thin progress line + text while a long job runs in chunks. */
export function JobProgress({ label, value }: { label: string; value: number }) {
  const pct = Math.round(value * 100);
  return (
    <div className="space-y-1" aria-live="polite">
      <p className="text-xs text-text-tertiary">{label}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-300" style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
    </div>
  );
}
