"use client";
// Export dialog: exact render with ffmpeg.wasm (MP4, WebM, GIF, MP3), or a quick real-time recording of the
// preview canvas with MediaRecorder (WebM, no download).
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { ErrorText, FileResult, Segmented, baseName, fmt, type Common } from "../kit";
import { CORE_SIZE_MB, cancelFfmpeg, getFfmpeg, runFfmpeg, type Status } from "../_media/ffmpeg";
import { ProgressBar, statusText } from "../_media/ui";
import { Download } from "./icons-map";
import { buildFfmpeg, usedMedia, type OutFormat } from "./ffargs";
import { frameSize, projectDuration, type Project } from "./model";
import type { Runtime } from "./media";
import { textPng } from "./render";
import type { Engine } from "./engine";
import { Dialog } from "./shell";

type T = Record<string, string>;
type Method = "ffmpeg" | "record";
type Res = "source" | "1080" | "720" | "480";
type Quality = "high" | "standard" | "small";

const CRF: Record<Quality, number> = { high: 18, standard: 23, small: 28 };
const PRESET: Record<Quality, string> = { high: "veryfast", standard: "veryfast", small: "ultrafast" };

const extOfName = (n: string) => (/\.([a-z0-9]+)$/i.exec(n)?.[1] ?? "bin").toLowerCase();

/** Which files have an audio stream, read by ffmpeg from the headers (fast; nothing is decoded). */
export async function probeAudio(files: { name: string; data: Blob }[], onStatus: (s: Status) => void) {
  const ff = await getFfmpeg(onStatus);
  const dir = `/probe${Date.now()}`;
  const out: Record<string, boolean> = {};
  await ff.createDir(dir);
  await ff.mount("WORKERFS" as never, { blobs: files } as never, dir);
  try {
    for (const f of files) {
      let log = "";
      const on = ({ message }: { message: string }) => void (log += message + "\n");
      ff.on("log", on);
      await ff.exec(["-hide_banner", "-i", `${dir}/${f.name}`]).catch(() => 1);
      ff.off("log", on);
      out[f.name] = /Stream #\d+:\d+.*Audio:/.test(log);
    }
  } finally {
    await ff.unmount(dir).catch(() => undefined);
    await ff.deleteDir(dir).catch(() => undefined);
  }
  return out;
}

export function ExportDialog({ t, c, p, rt, engine, onClose, onExported }: { t: T; c: Common; p: Project; rt: Map<string, Runtime>; engine: Engine | null; onClose: () => void; onExported: () => void }) {
  const [method, setMethod] = useState<Method>("ffmpeg");
  const [format, setFormat] = useState<OutFormat>("mp4");
  const [res, setRes] = useState<Res>("720");
  const [quality, setQuality] = useState<Quality>("standard");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [prog, setProg] = useState(0);
  const [phase, setPhase] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const cancel = useRef<(() => void) | null>(null);
  const cancelled = useRef(false);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);

  const dur = projectDuration(p);
  const missing = usedMedia(p).filter((id) => !rt.has(id));
  const size = frameSize(p, res === "source" ? "source" : Number(res));
  const name = baseName(p.name || "video") || "video";

  async function runFf() {
    const W = size.w;
    const H = size.h;
    const ids = usedMedia(p);
    const fileName: Record<string, string> = {};
    const inputs: { name: string; data: Blob }[] = [];
    ids.forEach((id, i) => {
      const r = rt.get(id)!;
      const n = `m${i}.${extOfName(r.file.name)}`;
      fileName[id] = n;
      inputs.push({ name: n, data: r.file });
    });
    setPhase(t.exportPreparing);
    const textPngs: Record<string, string> = {};
    if (format !== "mp3") {
      let k = 0;
      for (const cl of p.clips) {
        if (cl.kind !== "text") continue;
        const n = `t${k++}.png`;
        textPngs[cl.id] = n;
        inputs.push({ name: n, data: await textPng(cl, W, H) });
      }
    }
    const avIds = ids.filter((id) => p.media.find((m) => m.id === id)?.kind !== "image");
    const probed = avIds.length ? await probeAudio(avIds.map((id) => ({ name: fileName[id], data: rt.get(id)!.file })), setStatus) : {};
    const hasAudio: Record<string, boolean> = {};
    for (const id of avIds) hasAudio[id] = !!probed[fileName[id]];
    setStatus(null);
    const built = buildFfmpeg(p, { format, w: W, h: H, crf: CRF[quality], preset: PRESET[quality], hasAudio, fileName, textPng: textPngs, gifWidth: Math.min(W, quality === "high" ? 720 : quality === "standard" ? 480 : 360), gifFps: quality === "small" ? 10 : 15 });
    setPhase(t.exportRendering);
    cancel.current = () => cancelFfmpeg();
    const blob = await runFfmpeg({
      inputs,
      args: built.args,
      output: built.output,
      mime: built.mime,
      duration: built.duration,
      onStatus: setStatus,
      onProgress: (x) => {
        setStatus(null);
        setProg(x);
      },
    });
    return { blob, name: `${name}.${format}` };
  }

  async function runRecord() {
    if (!engine) throw new Error("engine");
    if (typeof MediaRecorder === "undefined" || !engine.canvas.captureStream) throw new Error(t.recordUnsupported);
    const keep = { W: engine.W, H: engine.H };
    const s = frameSize(p, res === "source" ? "source" : Math.min(1080, Number(res)));
    engine.setSize(s.w, s.h);
    setPhase(t.exportRecording);
    const job = engine.record(setProg);
    cancel.current = job.cancel;
    try {
      const blob = await job.done;
      return { blob, name: `${name}.${blob.type.includes("mp4") ? "mp4" : "webm"}` };
    } finally {
      engine.setSize(keep.W, keep.H);
    }
  }

  async function start() {
    setErr(null);
    setOut(null);
    setProg(0);
    setBusy(true);
    cancelled.current = false;
    try {
      const r = method === "ffmpeg" ? await runFf() : await runRecord();
      setOut({ ...r, url: URL.createObjectURL(r.blob) });
      onExported();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (!cancelled.current && msg !== "cancelled") setErr(/^missing:/.test(msg) ? t.relinkFirst : `${t.exportFailed} ${msg}`.trim());
    } finally {
      cancel.current = null;
      setBusy(false);
      setStatus(null);
      setPhase("");
    }
  }

  const formats: { value: OutFormat; label: string }[] = [
    { value: "mp4", label: "MP4" },
    { value: "webm", label: "WebM" },
    { value: "gif", label: "GIF" },
    { value: "mp3", label: "MP3" },
  ];

  return (
    <Dialog title={t.exportTitle} onClose={() => (busy ? undefined : onClose())} closeLabel={t.close} wide>
      <div className="space-y-4">
        <Segmented
          label={t.exportMethod}
          value={method}
          onChange={setMethod}
          options={[
            { value: "ffmpeg", label: t.methodExact },
            { value: "record", label: t.methodQuick },
          ]}
        />
        <p className="text-xs text-text-tertiary">{method === "ffmpeg" ? fmt(t.methodExactNote, { mb: CORE_SIZE_MB }) : t.methodQuickNote}</p>
        <div className="flex flex-wrap items-end gap-4">
          {method === "ffmpeg" && <Segmented label={t.format} showLabel value={format} onChange={setFormat} options={formats} />}
          {format !== "mp3" || method === "record" ? (
            <Select
              label={t.resolution}
              value={res}
              onChange={(v) => setRes(v as Res)}
              containerClassName="w-44"
              options={[
                { value: "source", label: t.resSource },
                { value: "1080", label: "1080p" },
                { value: "720", label: "720p" },
                { value: "480", label: "480p" },
              ]}
            />
          ) : null}
          {method === "ffmpeg" && (
            <Segmented
              label={t.quality}
              showLabel
              value={quality}
              onChange={setQuality}
              options={[
                { value: "high", label: t.qualityHigh },
                { value: "standard", label: t.qualityStandard },
                { value: "small", label: t.qualitySmall },
              ]}
            />
          )}
        </div>
        <p className="text-xs text-text-secondary" dir="auto">
          {fmt(t.exportSummary, { d: dur.toFixed(1), w: method === "ffmpeg" && format === "mp3" ? "-" : size.w, h: method === "ffmpeg" && format === "mp3" ? "-" : size.h })}
          {method === "ffmpeg" && format === "gif" && <> {t.gifNote}</>}
          {method === "ffmpeg" && format === "mp3" && <> {t.mp3Note}</>}
        </p>
        {missing.length > 0 && <p className="text-sm text-semantic-warning">{t.relinkFirst}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={busy || dur <= 0 || missing.length > 0} onClick={start}>
            <Download size={15} aria-hidden="true" />
            {t.exportStart}
          </Button>
          {busy && (
            <Button
              variant="ghost"
              onClick={() => {
                cancelled.current = true;
                cancel.current?.();
                setErr(null);
              }}
            >
              {t.cancel}
            </Button>
          )}
        </div>
        {busy && (
          <div aria-live="polite">
            <ProgressBar value={status ? status.progress : prog} label={status ? statusText(t, status) : `${phase} ${Math.round(prog * 100)}%`} />
          </div>
        )}
        <ErrorText msg={err} />
        {out && (
          <div className="space-y-3">
            {out.blob.type.startsWith("video") ? (
              <video src={out.url} controls playsInline aria-label={t.result} className="mx-auto block max-h-[40vh] max-w-full rounded-xl border border-border bg-black" />
            ) : out.blob.type.startsWith("audio") ? (
              <audio src={out.url} controls aria-label={t.result} className="w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={out.url} alt={t.result} className="mx-auto block max-h-[40vh] max-w-full rounded-xl border border-border" />
            )}
            <FileResult c={c} blob={out.blob} filename={out.name} />
          </div>
        )}
      </div>
    </Dialog>
  );
}

