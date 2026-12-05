"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, MoreOptions, baseName, download, type ToolProps } from "./kit";
import { AudioTool, ProgressBar, TimeInput, statusText, useAudioFile } from "./_media/ui";
import { fade, seconds, slice } from "./_media/audio";
import { runFfmpeg, type Status } from "./_media/ffmpeg";

export default function ExtractAudio({ t, c }: ToolProps) {
  const a = useAudioFile(({ pcm }) => setSel([0, seconds(pcm)]));
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const [trim, setTrim] = useState(false);
  const [fin, setFin] = useState(0);
  const [fout, setFout] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [copying, setCopying] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dur = a.pcm ? seconds(a.pcm) : 0;

  async function original() {
    if (!a.file) return;
    setCopying(true);
    setErr(null);
    const ext = (/\.[a-z0-9]+$/i.exec(a.file.name)?.[0] ?? ".mp4").toLowerCase();
    const range = trim ? ["-ss", String(sel[0]), "-to", String(sel[1])] : [];
    // Try the common containers in turn; the first one that accepts the codec wins.
    for (const [out, mime] of [
      ["m4a", "audio/mp4"],
      ["ogg", "audio/ogg"],
      ["mka", "audio/x-matroska"],
    ] as const) {
      try {
        const blob = await runFfmpeg({ inputs: [{ name: "v" + ext, data: a.file }], args: [...range, "-i", "@in/v" + ext, "-vn", "-map", "0:a:0", "-c:a", "copy"], output: "track." + out, mime, onStatus: setStatus });
        download(blob, `${baseName(a.file.name)}.${out}`);
        setCopying(false);
        setStatus(null);
        return;
      } catch {
        /* try next container */
      }
    }
    setErr(t.copyFailed);
    setStatus(null);
    setCopying(false);
  }

  return (
    <div className="space-y-4">
      <AudioTool
        t={t}
        c={c}
        a={a}
        live
        suffix="-audio"
        hint={t.videoHint}
        deps={[trim, sel, fin, fout]}
        selection={trim ? sel : null}
        onSelect={trim ? setSel : undefined}
        process={(p) => {
          const clip = trim ? slice(p, sel[0], sel[1]) : p;
          return fin || fout ? fade(clip, fin, fout, "scurve") : clip;
        }}
        defaultFormat="mp3-192"
        compactResult
        sourceExtra={() =>
          <MoreOptions c={c} className="w-full">
            <Check label={t.trim} v={trim} set={setTrim} />
            {trim && (
              <>
                <TimeInput label={t.start} value={sel[0]} max={dur} onChange={(v) => setSel([Math.min(v, sel[1]), sel[1]])} />
                <TimeInput label={t.end} value={sel[1]} max={dur} onChange={(v) => setSel([sel[0], Math.max(v, sel[0])])} />
              </>
            )}
            <div className="min-w-44 flex-1">
              <Slider label={t.fadeIn} value={fin} onChange={setFin} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} s`} thumbLabel={t.fadeIn} />
            </div>
            <div className="min-w-44 flex-1">
              <Slider label={t.fadeOut} value={fout} onChange={setFout} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)} s`} thumbLabel={t.fadeOut} />
            </div>
          </MoreOptions>
        }
      />
      {a.file && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-text-primary">{t.originalTitle}</div>
              <p className="text-[13px] text-text-secondary">{t.originalDesc}</p>
            </div>
            <Button variant="secondary" isLoading={copying} onClick={original}>
              {t.saveOriginal}
            </Button>
          </div>
          {status && <ProgressBar value={status.progress} label={statusText(t, status)} />}
          <ErrorText msg={err} />
        </div>
      )}
    </div>
  );
}
