"use client";
// Status and controls for the free open model: pick a model (size, languages, fit for this device), download it
// with speed and time left, pause / resume, remove. Strings: common `om*` keys (passed to every tool as `c`).
import { useEffect } from "react";
import { AlertTriangle, Cpu, Download, Pause, Play, Trash } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { formatBytes, fmt, ProgressBar } from "../kit";
import { chooseModel, fit, initOpenModel, listedModels, pause, prepare, removeModel, runnable, target, useOpenModel, type OpenErrKind } from "./client";
import { modelById, type OpenModelId } from "./models";

type S = Record<string, string>;

/** The common strings last given to a panel, so error messages can be built where only tool strings are at hand. */
let shown: S = {};
export const panelStrings = () => shown;

export function errText(kind: OpenErrKind | string | null | undefined, c: S, mb?: number, msg = "") {
  switch (kind) {
    case "space":
      return fmt(c.omErrSpace, { mb: mb ?? "" });
    case "memory":
      return c.omErrMemory;
    case "network":
      return c.omErrNetwork;
    case "tooLong":
      return c.omErrTooLong;
    case "nogpu":
      return c.omNoGpu;
    case "desktop":
      return c.omDesktop;
    case "paused":
      return null;
    default:
      return fmt(c.omErrOther, { msg });
  }
}

function eta(sec: number, c: S) {
  return sec >= 90 ? fmt(c.omEtaMin, { n: Math.round(sec / 60) }) : fmt(c.omEtaSec, { n: Math.max(1, Math.round(sec)) });
}

export function OpenModelPanel({ c, className }: { c: S; className?: string }) {
  const s = useOpenModel();
  useEffect(initOpenModel, []);
  shown = c;
  if (!s.hw || s.phase === "checking")
    return (
      <p className={cn("flex items-center gap-2 text-sm text-text-tertiary", className)}>
        <Spinner size="sm" label={c.omChecking} />
        {c.omChecking}
      </p>
    );
  const hw = s.hw;
  const m = modelById(s.model)!;
  const t = target(m, hw);
  const f = fit(m, hw);
  const lang = (id: OpenModelId) => ({ many: c.omLangMany, "12": c.omLang12, en: c.omLangEn })[modelById(id)!.langs];
  const busy = s.phase === "downloading" || s.phase === "loading" || s.phase === "warmup";
  const pct = s.total ? s.loaded / s.total : 0;
  const start = () => prepare().catch(() => {});

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-end gap-3">
        <Select
          size="sm"
          label={c.omModel}
          value={s.model}
          onChange={(v) => chooseModel(v as OpenModelId)}
          disabled={busy}
          containerClassName="w-full sm:w-80"
          options={listedModels(hw).map((x) => {
            const mb = target(x, hw).mb;
            return {
              value: x.id,
              label: `${x.name} · ${formatBytes(mb * 1048576)} · ${lang(x.id)}${s.saved.includes(x.id) ? ` · ${c.omOnDevice}` : ""}`,
              disabled: !runnable(x, hw),
            };
          })}
        />
        {s.saved.includes(m.id) && !busy && (
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => removeModel(m.id)}>
            <Trash size={14} aria-hidden="true" />
            {c.omRemove}
          </Button>
        )}
      </div>

      {m.desktopOnly && s.phase === "absent" && f !== "desktop" && (
        <p className="flex items-start gap-2 text-xs text-semantic-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {fmt(c.omBig, { size: formatBytes(t.mb * 1048576) })}
        </p>
      )}
      {f === "desktop" && (
        <p className="flex items-start gap-2 text-xs text-semantic-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {c.omDesktop}
        </p>
      )}
      {f === "tight" && !m.desktopOnly && s.phase === "absent" && (
        <p className="flex items-start gap-2 text-xs text-semantic-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
          {c.omTight}
        </p>
      )}

      {s.phase === "absent" && (
        <div className="space-y-2">
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={start} disabled={!runnable(m, hw)}>
            <Download size={14} aria-hidden="true" />
            {fmt(c.omDownload, { size: formatBytes(t.mb * 1048576) })}
          </Button>
          <p className="text-xs text-text-tertiary">
            {c.omDownloadNote} {hw.webgpu ? c.omOnGpu : c.omOnCpu}
          </p>
        </div>
      )}

      {(s.phase === "downloading" || s.phase === "paused") && (
        <div className="space-y-2" aria-live="polite">
          <ProgressBar value={pct} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
            <span className="tabular-nums">
              {fmt(c.omProgress, { done: formatBytes(s.loaded), total: formatBytes(s.total || t.mb * 1048576) })}
              {s.phase === "downloading" && s.bps > 0 && s.total > s.loaded && ` · ${fmt(c.omSpeed, { speed: formatBytes(s.bps), eta: eta((s.total - s.loaded) / s.bps, c) })}`}
            </span>
            {s.phase === "downloading" ? (
              <Button variant="secondary" size="sm" className="gap-1.5" onClick={pause}>
                <Pause size={14} aria-hidden="true" />
                {c.omPause}
              </Button>
            ) : (
              <Button variant="primary" size="sm" className="gap-1.5" onClick={start}>
                <Play size={14} aria-hidden="true" />
                {c.omResume}
              </Button>
            )}
          </div>
          <p className="text-xs text-text-tertiary">{s.phase === "paused" ? c.omPaused : c.omKeepOpen}</p>
        </div>
      )}

      {(s.phase === "loading" || s.phase === "warmup") && (
        <p className="flex items-center gap-2 text-sm text-text-secondary" aria-live="polite">
          <Spinner size="sm" label={s.phase === "warmup" ? c.omWarmup : c.omLoading} />
          {s.phase === "warmup" ? c.omWarmup : c.omLoading}
        </p>
      )}

      {(s.phase === "ready" || s.phase === "saved") && (
        <p className="flex items-center gap-2 text-sm text-text-secondary">
          <Cpu size={16} className="shrink-0 text-semantic-success" aria-hidden="true" />
          {s.phase === "ready" ? c.omReady : c.omSaved}
        </p>
      )}

      {s.phase === "error" && (
        <div className="space-y-2">
          <p className="flex items-start gap-2 text-sm text-semantic-error" role="alert">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            {errText(s.err, c, t.mb, s.errMsg)}
          </p>
          {s.err !== "nogpu" && s.err !== "desktop" && (
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={start}>
              <Play size={14} aria-hidden="true" />
              {s.err === "network" ? c.omResume : c.omRetry}
            </Button>
          )}
        </div>
      )}

      <p className="text-xs text-text-tertiary">{fmt(c.omAbout, { name: m.name, licence: m.licence })}</p>
    </div>
  );
}
