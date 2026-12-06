"use client";
// Job shell for the tk-video tools: a primary start button, converter download/progress, cancel, the result
// player and the standard FileResult card. Unlike _media's VideoJob, `run` may chain several ffmpeg commands
// (reverse-video works in short chunks) or take more than one input file (add-audio-to-video).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Play } from "@/components/icons";
import { ErrorText, FileResult, fmt, type Common } from "../kit";
import { cancelFfmpeg, type Status } from "../_media/ffmpeg";
import { ConverterNote, ProgressBar, statusText } from "../_media/ui";

type T = Record<string, string>;

export type RunCtx = {
  onStatus: (s: Status) => void;
  /** Fraction 0..1 of the whole job. */
  onProgress: (f: number) => void;
  cancelled: () => boolean;
};
export type RunResult = { blob: Blob; name: string };

export function Job({
  t,
  c,
  run,
  before,
  resetKey,
  startLabel,
  note,
  disabled,
}: {
  t: T;
  c: Common;
  /** Returns the result, or a string error message to show (bad settings). */
  run: (ctx: RunCtx) => Promise<RunResult | string>;
  before?: number;
  /** When this changes the old result is dropped (new file or new settings). */
  resetKey: unknown;
  startLabel?: string;
  note?: ReactNode;
  disabled?: boolean;
}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<(RunResult & { url: string }) | null>(null);
  const cancelled = useRef(false);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  useEffect(() => {
    setOut(null);
    setErr(null);
  }, [resetKey]);

  async function start() {
    setErr(null);
    setOut(null);
    setProg(0);
    cancelled.current = false;
    try {
      const r = await run({
        onStatus: (s) => setStatus(s),
        onProgress: (x) => {
          setStatus(null);
          setProg(Math.max(0, Math.min(1, x)));
        },
        cancelled: () => cancelled.current,
      });
      if (typeof r === "string") setErr(r);
      else if (!cancelled.current) setOut({ ...r, url: URL.createObjectURL(r.blob) });
    } catch (e) {
      if (!cancelled.current) setErr(`${t.failed} ${e instanceof Error ? e.message : ""}`.trim());
    }
    setStatus(null);
    setProg(null);
  }
  const busy = prog != null;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={disabled} onClick={start}>
            <Play size={15} aria-hidden="true" />
            {startLabel ?? t.start}
          </Button>
          {busy && (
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
        {busy && <ProgressBar value={status ? status.progress : prog} label={status ? statusText(t, status) : fmt(t.working, { p: Math.round((prog ?? 0) * 100) })} />}
        {!out && !busy && <ConverterNote t={t} />}
        {note}
        <ErrorText msg={err} />
      </div>
      {out && (
        <div className="space-y-3">
          {out.blob.type.startsWith("video") ? (
            <video src={out.url} controls playsInline loop aria-label={t.result} className="mx-auto block max-h-[60vh] max-w-full rounded-xl border border-border bg-black" />
          ) : out.blob.type.startsWith("audio") ? (
            <audio src={out.url} controls aria-label={t.result} className="w-full" />
          ) : null}
          <FileResult c={c} blob={out.blob} filename={out.name} before={before} />
        </div>
      )}
    </div>
  );
}

/** Output container for a stream-copy job: keep the input's when ffmpeg can write it, else MP4. */
export function copyExt(ext: string) {
  return ["mp4", "mov", "m4v", "mkv", "webm"].includes(ext) ? ext : "mp4";
}
