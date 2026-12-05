"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download, Play } from "@/components/icons";
import { Check, ErrorText, Panel, Segmented, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { ConverterNote, FileRow, MediaDrop, ProgressBar, VIDEO_ACCEPT, statusText } from "./_media/ui";
import { cancelFfmpeg, runFfmpeg, type Status } from "./_media/ffmpeg";
import { sampleVideo } from "./_media/sample";
import { parseStreams, subCodec, subName, type SubFormat, type SubStream } from "./_media-device/subs";
import { extract, probe } from "./_media-device/subsrun";

type Out = { name: string; blob: Blob; text: string };

const SAMPLE_EN = "1\n00:00:00,300 --> 00:00:01,800\nThis is a sample video.\n\n2\n00:00:02,000 --> 00:00:03,800\nIt has two subtitle tracks.\n";
const SAMPLE_ES = "1\n00:00:00,300 --> 00:00:01,800\nEste es un video de ejemplo.\n\n2\n00:00:02,000 --> 00:00:03,800\nTiene dos pistas de subtítulos.\n";

/** A short MKV with English and Spanish subtitle tracks, built with the converter. */
async function makeSample(onStatus: (s: Status) => void) {
  const clip = await sampleVideo(4);
  const ext = clip.name.split(".").pop() ?? "webm";
  const blob = await runFfmpeg({
    inputs: [
      { name: `v.${ext}`, data: clip },
      { name: "en.srt", data: new Blob([SAMPLE_EN]) },
      { name: "es.srt", data: new Blob([SAMPLE_ES]) },
    ],
    args: ["-i", `@in/v.${ext}`, "-i", "@in/en.srt", "-i", "@in/es.srt", "-map", "0:v", "-map", "1:0", "-map", "2:0", "-c:v", "copy", "-c:s", "srt", "-metadata:s:s:0", "language=eng", "-metadata:s:s:0", "title=English", "-metadata:s:s:1", "language=spa", "-metadata:s:s:1", "title=Español"],
    output: "sample.mkv",
    mime: "video/x-matroska",
    onStatus,
  });
  return new File([blob], "sample-with-subtitles.mkv", { type: "video/x-matroska" });
}

export default function SubtitleExtractor({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [subs, setSubs] = useState<SubStream[] | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [pick, setPick] = useState<Set<number>>(new Set());
  const [format, setFormat] = useState<SubFormat>("srt");
  const [status, setStatus] = useState<Status | null>(null);
  const [phase, setPhase] = useState<"idle" | "probe" | "run">("idle");
  const [prog, setProg] = useState(0);
  const [outs, setOuts] = useState<Out[]>([]);
  const [err, setErr] = useState("");
  const cancelled = useRef(false);

  const load = async (f: File) => {
    setFile(f);
    setSubs(null);
    setOuts([]);
    setErr("");
    setPhase("probe");
    cancelled.current = false;
    try {
      const info = parseStreams(await probe(f, setStatus));
      setSubs(info.subs);
      setDuration(info.duration);
      setPick(new Set(info.subs.filter((s) => !s.image).map((s) => s.n)));
    } catch (e) {
      if (!cancelled.current) setErr(`${t.probeFailed} ${e instanceof Error ? e.message : ""}`.trim());
    }
    setStatus(null);
    setPhase("idle");
  };

  const run = async () => {
    if (!file || !subs) return;
    const chosen = subs.filter((s) => pick.has(s.n) && !s.image);
    if (!chosen.length) return setErr(t.pickOne);
    setErr("");
    setOuts([]);
    setPhase("run");
    setProg(0);
    cancelled.current = false;
    const base = baseName(file.name);
    try {
      const res = await extract(
        file,
        chosen.map((s) => ({ args: ["-map", `0:s:${s.n}`, ...subCodec(s, format)], name: subName(base, s, format, subs) })),
        setProg,
        duration ?? undefined,
        setStatus,
      );
      const mime = format === "vtt" ? "text/vtt" : format === "ass" ? "text/x-ssa" : "application/x-subrip";
      setOuts(res.map((r) => ({ name: r.name, blob: new Blob([r.data as BlobPart], { type: `${mime};charset=utf-8` }), text: new TextDecoder().decode(r.data) })));
      if (res.length < chosen.length) setErr(t.someFailed);
    } catch (e) {
      if (!cancelled.current) setErr(`${t.failed} ${e instanceof Error ? e.message : ""}`.trim());
    }
    setStatus(null);
    setPhase("idle");
  };

  const zipAll = async () => {
    const JSZip = (await import("jszip")).default;
    const z = new JSZip();
    outs.forEach((o) => z.file(o.name, o.blob));
    download(await z.generateAsync({ type: "blob" }), `${baseName(file!.name)}-subtitles.zip`);
  };

  const cancel = () => {
    cancelled.current = true;
    cancelFfmpeg();
    setPhase("idle");
    setStatus(null);
  };

  const reset = () => {
    if (phase !== "idle") cancel();
    setFile(null);
    setSubs(null);
    setOuts([]);
    setErr("");
  };
  useEffect(() => () => void (phase !== "idle" && cancelFfmpeg()), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!file)
    return (
      <div className="space-y-2">
        <MediaDrop accept={`${VIDEO_ACCEPT},.mks`} onFiles={(f) => load(f[0])} c={c} hint={t.hint} make={() => makeSample(setStatus)} label={c.trySample} busyLabel={t.makingSample} failLabel={t.sampleFailed} />
        <ConverterNote t={t} />
      </div>
    );

  const busy = phase !== "idle";
  const lines = (s: SubStream) => [s.title, s.lang && s.lang.toUpperCase(), s.codec, s.isDefault && t.default, s.forced && t.forced].filter(Boolean).join(" · ");
  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <FileRow file={file} onChange={reset} c={c} />
        {busy && <ProgressBar value={status ? status.progress : phase === "probe" ? 0.5 : prog} label={status ? statusText(t, status) : phase === "probe" ? t.reading : fmt(t.working, { p: Math.round(prog * 100) })} />}
        {busy && (
          <Button variant="ghost" size="sm" onClick={cancel}>
            {t.cancel}
          </Button>
        )}
        {subs && subs.length === 0 && <p className="text-sm text-text-secondary">{t.none}</p>}
        {subs && subs.length > 0 && (
          <fieldset className="space-y-1">
            <legend className="label">{fmt(t.found, { n: subs.length })}</legend>
            {subs.map((s) => (
              <div key={s.n} className="flex flex-wrap items-center gap-x-3">
                <Check
                  label={
                    <span dir="auto">
                      {fmt(t.track, { n: s.n + 1 })} <span className="text-text-tertiary">{lines(s)}</span>
                    </span>
                  }
                  v={pick.has(s.n) && !s.image}
                  disabled={s.image}
                  set={(on) =>
                    setPick((p) => {
                      const n = new Set(p);
                      if (on) n.add(s.n);
                      else n.delete(s.n);
                      return n;
                    })
                  }
                />
                {s.image && <span className="text-xs text-semantic-warning">{t.imageSub}</span>}
              </div>
            ))}
          </fieldset>
        )}
        <ErrorText msg={err} />
      </Panel>
      {subs && subs.some((s) => !s.image) && (
        <Panel className="flex flex-wrap items-end gap-4">
          <Segmented
            showLabel
            label={t.format}
            value={format}
            onChange={setFormat}
            options={[
              { value: "srt", label: "SRT" },
              { value: "vtt", label: "WebVTT" },
              { value: "ass", label: "ASS" },
            ]}
          />
          <Button variant="primary" className="gap-1.5" onClick={run} isLoading={phase === "run"} disabled={busy}>
            <Play size={15} aria-hidden="true" />
            {t.extract}
          </Button>
          <p className="w-full text-xs text-text-tertiary">{format === "ass" ? t.assNote : t.textNote}</p>
        </Panel>
      )}
      {outs.length > 0 && (
        <div className="space-y-3">
          {outs.length > 1 && (
            <Button variant="secondary" className="gap-1.5" onClick={zipAll}>
              <Download size={15} aria-hidden="true" />
              {fmt(t.zipAll, { n: outs.length })}
            </Button>
          )}
          {outs.map((o) => (
            <Panel key={o.name} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 truncate text-sm font-medium text-text-primary" dir="ltr">
                  {o.name} <span className="font-normal text-text-tertiary">{formatBytes(o.blob.size)}</span>
                </p>
                <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => download(o.blob, o.name)}>
                  <Download size={14} aria-hidden="true" />
                  {c.download}
                </Button>
              </div>
              <pre className="max-h-48 overflow-auto rounded-lg bg-surface-section p-3 font-mono text-xs text-text-secondary" dir="auto">
                {o.text.slice(0, 1500)}
                {o.text.length > 1500 ? "\n..." : ""}
              </pre>
            </Panel>
          ))}
        </div>
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
