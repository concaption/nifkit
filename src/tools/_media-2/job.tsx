"use client";
// An ffmpeg job with several inputs (video + overlay image, images + audio): start, progress, cancel, result.
// Same look as the media pack's single-input VideoJob, built on its read-only ffmpeg loader.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Play } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileResult, fmt, type Common } from "../kit";
import { cancelFfmpeg, runFfmpeg, type FfInput, type Status } from "../_media/ffmpeg";
import { ConverterNote, ProgressBar, statusText } from "../_media/ui";

type T = Record<string, string>;

export type MultiSpec = {
  inputs: FfInput[];
  /** Input paths are written as @in/<name>. */
  args: string[];
  ext: string;
  mime: string;
  duration?: number;
  name: string;
};

export function MultiJob({ t, c, spec, startLabel, note, before, disabled }: { t: T; c: Common; spec: () => Promise<MultiSpec | string> | MultiSpec | string; startLabel: string; note?: ReactNode; before?: number; disabled?: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [prep, setPrep] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const cancelled = useRef(false);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);

  async function start() {
    setErr(null);
    setOut(null);
    setPrep(true);
    cancelled.current = false;
    let s: MultiSpec | string;
    try {
      s = await spec();
    } catch (e) {
      setPrep(false);
      return setErr(e instanceof Error ? e.message : c.error);
    }
    setPrep(false);
    if (typeof s === "string") return setErr(s);
    setProg(0);
    try {
      const blob = await runFfmpeg({
        inputs: s.inputs,
        args: s.args,
        output: `output.${s.ext}`,
        mime: s.mime,
        duration: s.duration,
        onStatus: setStatus,
        onProgress: (x) => {
          setStatus(null);
          setProg(x);
        },
      });
      setOut({ blob, url: URL.createObjectURL(blob), name: s.name });
    } catch (e) {
      if (!cancelled.current) setErr(`${t.failed} ${e instanceof Error ? e.message : ""}`.trim());
    }
    setStatus(null);
    setProg(null);
  }
  const busy = prog != null || prep;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={disabled} onClick={start}>
            <Play size={15} aria-hidden="true" />
            {startLabel}
          </Button>
          {prog != null && (
            <Button
              variant="ghost"
              onClick={() => {
                cancelled.current = true;
                cancelFfmpeg();
              }}
            >
              {t.cancel}
            </Button>
          )}
        </div>
        {prep && <ProgressBar value={0.05} label={t.preparing} />}
        {prog != null && <ProgressBar value={status ? status.progress : prog} label={status ? statusText(t, status) : fmt(t.working, { p: Math.round(prog * 100) })} />}
        {!out && !busy && <ConverterNote t={t} />}
        {note}
        <ErrorText msg={err} />
      </div>
      {out && (
        <div className="space-y-3">
          {out.blob.type.startsWith("video") ? (
            <video src={out.url} controls playsInline aria-label={t.result} className="mx-auto block max-h-[60vh] max-w-full rounded-xl border border-border bg-black" />
          ) : out.blob.type.startsWith("audio") ? (
            <audio src={out.url} controls aria-label={t.result} className="w-full" />
          ) : null}
          <FileResult c={c} blob={out.blob} filename={out.name} before={before} />
        </div>
      )}
    </div>
  );
}
