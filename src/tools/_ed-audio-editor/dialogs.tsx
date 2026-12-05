"use client";
// Dialogs and the empty state: export (mixdown + encode), record from the microphone, open/replace choice,
// converter fallback, keyboard shortcuts and the limits note.

import { useEffect, useRef, useState } from "react";
import { FilePlus, Mic } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Kbd } from "@/components/ui/Kbd";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ErrorText, FileDrop, FileResult, fmt, type Common } from "../kit";
import { audioCtx, fmtTime, peak } from "../_media/audio";
import { OUT_FORMATS, encodeAudio, extOf, needsConverter, type OutFormat } from "../_media/encode";
import { CORE_SIZE_MB, type Status } from "../_media/ffmpeg";
import { supportedTypes, useDevices } from "../_media/rec";
import { statusText } from "../_media/ui";
import { mixdown } from "./engine";
import { projectEnd, type Project, type Sel } from "./model";
import type { Source } from "./sources";
import { Dialog } from "./ui";

type T = Record<string, string>;

export type DialogState =
  | null
  | { k: "export"; selection?: boolean }
  | { k: "record" }
  | { k: "drop"; files: File[] }
  | { k: "convert"; files: File[]; mode: "replace" | "add" }
  | { k: "confirmNew" }
  | { k: "shortcuts" }
  | { k: "about" };

const ACCEPT = "audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba,.webm,.mp4,.mov,.mkv,.aif,.aiff,.caf,.amr,.wma";

export function EmptyState({ t, c, onFiles, onBlank, onRecord, onSample }: { t: T; c: Common; onFiles: (f: File[]) => void; onBlank: () => void; onRecord: () => void; onSample: () => void }) {
  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 py-4">
      <FileDrop
        accept={ACCEPT}
        multiple
        onFiles={onFiles}
        c={c}
        hint={t.dropHint}
        sample={async () => {
          onSample();
          return [];
        }}
      />
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={onBlank}>
          <FilePlus size={14} aria-hidden="true" />
          {t.newBlank}
        </Button>
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={onRecord}>
          <Mic size={14} aria-hidden="true" className="text-semantic-error" />
          {t.record}
        </Button>
      </div>
      <p className="text-center text-xs text-text-tertiary">{t.privacyNote}</p>
    </div>
  );
}

const RATES = ["project", "22050", "32000", "44100", "48000", "88200", "96000"];

export function ExportDialog({ t, c, p, sources, sel, preferSel, name, onClose, onDone }: { t: T; c: Common; p: Project; sources: Map<string, Source>; sel: Sel | null; preferSel: boolean; name: string; onClose: () => void; onDone: (whole: boolean) => void }) {
  const [part, setPart] = useState<"all" | "sel">(preferSel && sel ? "sel" : "all");
  const [format, setFormat] = useState<OutFormat>("wav16");
  const [rate, setRate] = useState("project");
  const [chans, setChans] = useState("2");
  const [file, setFile] = useState(name);
  const [busy, setBusy] = useState<string | null>(null);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ blob: Blob; name: string } | null>(null);
  const [clip, setClip] = useState<number | null>(null);
  const run = async () => {
    setErr(null);
    setOut(null);
    setClip(null);
    setBusy(t.mixing);
    setProg(0);
    try {
      const a = part === "sel" && sel ? sel.a : 0;
      const b = part === "sel" && sel ? sel.b : projectEnd(p);
      const r = rate === "project" ? p.rate : Number(rate);
      const pcm = await mixdown(p, sources, a, b, r, chans === "1" ? 1 : 2);
      const pk = peak(pcm);
      if (pk > 1 && format !== "wav32") setClip(20 * Math.log10(pk));
      setBusy(needsConverter(format) ? t.encoding : t.writing);
      const blob = await encodeAudio(
        pcm,
        format,
        (s: Status) => setBusy(statusText(t, s)),
        (x) => {
          setBusy(t.encoding);
          setProg(x);
        },
      );
      const fname = `${(file.trim() || name).replace(/[\\/:*?"<>|]+/g, "-")}${part === "sel" ? "-selection" : ""}.${extOf(format)}`;
      setOut({ blob, name: fname });
      onDone(part === "all");
    } catch (e) {
      setErr(fmt(t.exportFailed, { msg: String((e as Error)?.message ?? e).slice(0, 160) }));
    }
    setBusy(null);
  };
  const len = part === "sel" && sel ? sel.b - sel.a : projectEnd(p);
  return (
    <Dialog title={t.exportTitle} onClose={onClose} closeLabel={t.close}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label={t.exportRange}
            size="sm"
            value={part}
            onChange={(v) => setPart(v as "all" | "sel")}
            options={[
              { value: "all", label: t.wholeProject },
              { value: "sel", label: t.selectionOnly, disabled: !sel },
            ]}
          />
          <Select label={t.format} size="sm" value={format} onChange={(v) => setFormat(v as OutFormat)} options={OUT_FORMATS.map((f) => ({ value: f.value, label: f.label }))} />
          <Select label={t.sampleRate} size="sm" value={rate} onChange={setRate} options={RATES.map((r) => ({ value: r, label: r === "project" ? fmt(t.rateProject, { n: p.rate }) : `${r} Hz` }))} />
          <Select
            label={t.channels}
            size="sm"
            value={chans}
            onChange={setChans}
            options={[
              { value: "2", label: t.stereo },
              { value: "1", label: t.mono },
            ]}
          />
        </div>
        <Input label={t.fileName} value={file} onChange={(e) => setFile(e.target.value)} onKeyDown={(e) => e.stopPropagation()} dir="auto" />
        <p className="text-xs text-text-tertiary tabular-nums">{fmt(t.exportLength, { d: fmtTime(len / p.rate, 2) })}</p>
        {needsConverter(format) && <p className="text-xs text-text-tertiary">{fmt(t.converterNote, { mb: CORE_SIZE_MB })}</p>}
        {busy && (
          <div className="space-y-1.5" aria-live="polite">
            <p className="text-sm text-text-secondary">{busy}</p>
            <div className="h-2 overflow-hidden rounded-full bg-surface-section">
              <div className="h-full rounded-full bg-brand-primary transition-[width]" style={{ width: `${Math.round(prog * 100)}%` }} />
            </div>
          </div>
        )}
        {clip != null && <p className="text-xs text-semantic-warning">{fmt(t.clipWarn, { db: clip.toFixed(1) })}</p>}
        <ErrorText msg={err} />
        {out && <FileResult c={c} blob={out.blob} filename={out.name} />}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {out ? t.close : t.cancel}
          </Button>
          <Button variant={out ? "secondary" : "primary"} size="sm" onClick={run} isLoading={!!busy} disabled={!len}>
            {out ? t.exportAgain : t.exportGo}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function RecordDialog({ t, at, rate, canOverdub, onClose, onDone, onOverdub }: { t: T; at: number; rate: number; canOverdub: boolean; onClose: () => void; onDone: (b: Blob, at: number) => void; onOverdub: (on: boolean) => void }) {
  const [state, setState] = useState<"idle" | "rec">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [overdub, setOverdub] = useState(false);
  const [voice, setVoice] = useState(false);
  const [device, setDevice] = useState("");
  const devices = useDevices("audioinput");
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const keep = useRef(true);
  const meter = useRef<HTMLSpanElement>(null);
  const supported = typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  const cleanup = () => {
    stream.current?.getTracks().forEach((x) => x.stop());
    stream.current = null;
  };
  useEffect(
    () => () => {
      keep.current = false;
      if (rec.current && rec.current.state !== "inactive") rec.current.stop();
      cleanup();
    },
    [],
  );
  const start = async () => {
    setErr(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: voice, noiseSuppression: voice, autoGainControl: voice, channelCount: 2 },
      });
      stream.current = s;
      void devices.refresh();
      const mime = supportedTypes("audio")[0];
      const r = new MediaRecorder(s, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        cleanup();
        if (keep.current && chunks.length) onDone(new Blob(chunks, { type: (r.mimeType || mime || "audio/webm").split(";")[0] }), at);
      };
      // level meter
      const ctx = audioCtx();
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Float32Array(an.fftSize);
      const t0 = performance.now();
      const tick = () => {
        if (!stream.current) return;
        an.getFloatTimeDomainData(buf);
        let m = 0;
        for (const v of buf) m = Math.max(m, Math.abs(v));
        const db = m > 0 ? 20 * Math.log10(m) : -90;
        if (meter.current) {
          meter.current.style.transform = `scaleX(${Math.max(0, Math.min(1, (db + 60) / 60))})`;
          meter.current.dataset.clip = m > 0.99 ? "1" : "";
        }
        setElapsed((performance.now() - t0) / 1000);
        requestAnimationFrame(tick);
      };
      r.start(500);
      rec.current = r;
      setState("rec");
      requestAnimationFrame(tick);
      if (overdub) onOverdub(true);
    } catch (e) {
      cleanup();
      setErr((e as Error)?.name === "NotAllowedError" ? t.micDenied : t.micFailed);
    }
  };
  const stop = () => {
    rec.current?.stop();
    rec.current = null;
    setState("idle");
  };
  return (
    <Dialog
      title={t.recordTitle}
      closeLabel={t.close}
      onClose={() => {
        keep.current = false;
        if (state === "rec") {
          rec.current?.stop();
          onOverdub(false);
        }
        onClose();
      }}
    >
      {!supported ? (
        <ErrorText msg={t.recordUnsupported} />
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">{fmt(t.recordAt, { t: fmtTime(at / rate, 2) })}</p>
          {state === "idle" && (
            <>
              {devices.list.length > 1 && <Select label={t.microphone} size="sm" value={device} onChange={setDevice} options={[{ value: "", label: t.defaultMic }, ...devices.list.map((d, i) => ({ value: d.deviceId, label: d.label || fmt(t.micN, { n: i + 1 }) }))]} />}
              <Switch checked={voice} onChange={setVoice} label={t.voiceProcessing} />
              {canOverdub && <Switch checked={overdub} onChange={setOverdub} label={t.overdub} />}
              {overdub && <p className="text-xs text-text-tertiary">{t.overdubNote}</p>}
            </>
          )}
          {state === "rec" && (
            <div className="space-y-2" aria-live="polite">
              <p className="flex items-center gap-2 font-mono text-2xl text-text-primary tabular-nums" dir="ltr">
                <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-semantic-error" aria-hidden="true" />
                {fmtTime(elapsed, 1)}
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-surface-elevated" role="img" aria-label={t.inputLevel}>
                <span ref={meter} className="block h-full origin-left rounded-full bg-semantic-success data-[clip='1']:bg-semantic-error" style={{ transform: "scaleX(0)" }} />
              </div>
            </div>
          )}
          <ErrorText msg={err} />
          <div className="flex justify-end gap-2">
            {state === "idle" ? (
              <Button variant="primary" size="sm" className="gap-1.5" onClick={start}>
                <Mic size={14} aria-hidden="true" />
                {t.startRecording}
              </Button>
            ) : (
              <Button variant="danger" size="sm" onClick={stop}>
                {t.stopRecording}
              </Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

export function DropDialog({ t, count = 0, confirmNew, onClose, onPick }: { t: T; count?: number; confirmNew?: boolean; onClose: () => void; onPick: (m: "replace" | "add") => void }) {
  return (
    <Dialog title={confirmNew ? t.newProject : t.openTitle} onClose={onClose} closeLabel={t.close}>
      <p className="mb-4 text-sm text-text-secondary">{confirmNew ? t.confirmNew : fmt(t.openAsk, { n: count })}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t.cancel}
        </Button>
        {confirmNew ? (
          <Button variant="danger" size="sm" onClick={() => onPick("replace")}>
            {t.discardAndNew}
          </Button>
        ) : (
          <>
            <Button variant="secondary" size="sm" onClick={() => onPick("replace")}>
              {t.replaceProject}
            </Button>
            <Button variant="primary" size="sm" onClick={() => onPick("add")}>
              {t.addAsTracks}
            </Button>
          </>
        )}
      </div>
    </Dialog>
  );
}

export function ConvertDialog({ t, files, onClose, onConvert }: { t: T; files: File[]; onClose: () => void; onConvert: () => void }) {
  return (
    <Dialog title={t.convertTitle} onClose={onClose} closeLabel={t.close}>
      <p className="mb-2 text-sm text-text-secondary">{t.convertAsk}</p>
      <ul className="mb-3 list-disc space-y-0.5 ps-5 text-sm text-text-primary">
        {files.map((f) => (
          <li key={f.name} className="break-all" dir="auto">
            {f.name}
          </li>
        ))}
      </ul>
      <p className="mb-4 text-xs text-text-tertiary">{fmt(t.converterNote, { mb: CORE_SIZE_MB })}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button variant="primary" size="sm" onClick={onConvert}>
          {t.convert}
        </Button>
      </div>
    </Dialog>
  );
}

export function ShortcutsDialog({ t, mod, onClose }: { t: T; mod: string; onClose: () => void }) {
  const rows: [string[], string][] = [
    [["Space"], t.play],
    [["Home"], t.toStart],
    [["End"], t.toEnd],
    [["←", "→"], t.kNudge],
    [["L"], t.loop],
    [["R"], t.record],
    [[mod, "Z"], t.undo],
    [[mod, "Shift", "Z"], t.redo],
    [[mod, "X"], t.cut],
    [[mod, "C"], t.copy],
    [[mod, "V"], t.paste],
    [["Del"], t.delete],
    [[mod, "L"], t.silence],
    [[mod, "T"], t.crop],
    [[mod, "D"], t.duplicate],
    [["S"], t.split],
    [["M"], t.addMarker],
    [[mod, "A"], t.selectAll],
    [["Esc"], t.kEsc],
    [["+"], t.zoomIn],
    [["-"], t.zoomOut],
    [["F"], t.zoomFit],
    [["E"], t.zoomSel],
    [[mod, "Wheel"], t.kWheelZoom],
    [["Shift", "Wheel"], t.kWheelScroll],
    [[mod, "O"], t.open],
    [[mod, "E"], t.export],
  ];
  return (
    <Dialog title={t.shortcuts} onClose={onClose} closeLabel={t.close} wide>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([k, label], i) => (
            <tr key={i} className="border-b border-border last:border-b-0">
              <td className="py-1.5 pe-3 whitespace-nowrap" dir="ltr">
                <span className="inline-flex gap-1">
                  {k.map((x) => (
                    <Kbd key={x}>{x}</Kbd>
                  ))}
                </span>
              </td>
              <td className="py-1.5 text-text-secondary">{label}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-text-tertiary">{t.mouseHelp}</p>
    </Dialog>
  );
}

export function AboutDialog({ t, onClose }: { t: T; onClose: () => void }) {
  return (
    <Dialog title={t.about} onClose={onClose} closeLabel={t.close} wide>
      <div className="space-y-2 text-sm text-text-secondary">
        <p>{t.about1}</p>
        <p>{t.about2}</p>
        <p>{t.about3}</p>
        <p>{t.about4}</p>
      </div>
    </Dialog>
  );
}
