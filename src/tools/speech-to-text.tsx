"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Mic, Square } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { ErrorText, Panel, Segmented, baseName, download, fmt, type ToolProps } from "./kit";
import { conform, fmtTime, seconds } from "./_media/audio";
import { AudioSource, FileRow, PlayButton, ProgressBar, Waveform, useAudioFile, usePcmPlayer } from "./_media/ui";
import type { Segment, WhisperIn, WhisperOut } from "./_media-2/whisper.worker";
import { intlLocale } from "@/lib/i18n";
import { aiErrorText, GeminiSwitch, useGeminiChoice } from "./_tk-ai/engine";
import { geminiTranscribe } from "./_tk-ai/audio";
import { getModel, hasStoredKey } from "./_tk-ai/keystore";
import { USE_VAULT } from "./_tk-ai/gemini";

const MODELS = {
  tiny: { id: "onnx-community/whisper-tiny", mb: { wasm: 41, webgpu: 120 } },
  base: { id: "onnx-community/whisper-base", mb: { wasm: 77, webgpu: 206 } },
} as const;
type ModelKey = keyof typeof MODELS;
const ENGINE_MB = 23;
const LANGS = "en es fr de it pt nl ru uk pl cs sk sl hr sr bg ro hu el tr sv da no fi et lv lt ar fa ur he hi bn pa gu mr ta te kn ml si ne zh ja ko vi th id ms tl sw af ca eu gl cy is".split(" ");

function langName(code: string, ui: string) {
  try {
    return new Intl.DisplayNames([ui], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}

function stamp(s: number, sep: "," | ".") {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3600000),
    m = Math.floor((ms % 3600000) / 60000),
    sec = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}${sep}${String(ms % 1000).padStart(3, "0")}`;
}
const toSrt = (s: Segment[]) => s.map((x, i) => `${i + 1}\n${stamp(x.start, ",")} --> ${stamp(x.end, ",")}\n${x.text}\n`).join("\n");
const toVtt = (s: Segment[]) => "WEBVTT\n\n" + s.map((x) => `${stamp(x.start, ".")} --> ${stamp(x.end, ".")}\n${x.text}\n`).join("\n");
const toTxt = (s: Segment[]) => s.map((x) => x.text).join(" ").replace(/\s+/g, " ").trim();

async function hasWebGpu() {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    return !!(gpu && (await gpu.requestAdapter()));
  } catch {
    return false;
  }
}

/** Microphone capture with MediaRecorder; hands back a File the normal loader can read. */
function useRecorder(onDone: (f: File) => void) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState(false);
  const timer = useRef(0);
  const start = async () => {
    setErr(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const r = new MediaRecorder(stream);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(timer.current);
        setRec(null);
        const type = r.mimeType || "audio/webm";
        const ext = type.includes("mp4") ? "m4a" : type.includes("ogg") ? "ogg" : "webm";
        onDone(new File(parts, `recording.${ext}`, { type }));
      };
      r.start(1000);
      const t0 = Date.now();
      setSecs(0);
      timer.current = window.setInterval(() => setSecs((Date.now() - t0) / 1000), 250);
      setRec(r);
    } catch {
      setErr(true);
    }
  };
  useEffect(() => () => clearInterval(timer.current), []);
  return { recording: !!rec, secs, err, start, stop: () => rec?.stop() };
}

export default function SpeechToText({ t, c }: ToolProps) {
  const ui = (typeof document !== "undefined" && intlLocale(document.documentElement.lang)) || "en";
  const a = useAudioFile();
  const [src, setSrc] = useState<"file" | "mic">("file");
  const mic = useRecorder((f) => a.load(f));
  const [model, setModel] = useState<ModelKey>("tiny");
  const [lang, setLang] = useState(() => (LANGS.includes(ui.split("-")[0]) ? ui.split("-")[0] : "en"));
  const [task, setTask] = useState<"transcribe" | "translate">("transcribe");
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<null | "prepare" | "download" | "run">(null);
  const [dl, setDl] = useState(0);
  const [prog, setProg] = useState(0);
  const [segs, setSegs] = useState<Segment[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const worker = useRef<Worker | null>(null);
  const runId = useRef(0);
  const pl = usePcmPlayer(a.pcm);
  // Optional second engine: Gemini with the user's own key (no model download, any device; the audio goes to Google).
  const g = useGeminiChoice(true);
  const gAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    hasWebGpu().then(setGpu);
  }, []);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  useEffect(() => {
    setSegs(null);
    setErr(null);
  }, [a.pcm]);

  const device = gpu ? "webgpu" : "wasm";
  const langs = useMemo(() => LANGS.map((l) => ({ value: l, label: langName(l, ui), description: l })).sort((x, y) => x.label.localeCompare(y.label, ui)), [ui]);

  const getWorker = useCallback(() => {
    if (worker.current) return worker.current;
    const w = new Worker(new URL("./_media-2/whisper.worker.ts", import.meta.url));
    w.onmessage = (e: MessageEvent<WhisperOut>) => {
      const m = e.data;
      if (m.id !== runId.current) return;
      if (m.type === "download") {
        setPhase("download");
        setDl(m.value);
      } else if (m.type === "progress") {
        setPhase("run");
        setProg(m.value);
        setSegs(m.segments);
      } else if (m.type === "done") {
        setSegs(m.segments);
        setPhase(null);
      } else {
        setErr(t.failed);
        setPhase(null);
      }
    };
    w.onerror = () => {
      setErr(t.failed);
      setPhase(null);
    };
    worker.current = w;
    return w;
  }, [t.failed]);

  async function transcribe() {
    if (!a.pcm) return;
    pl.stop();
    setErr(null);
    setSegs(null);
    setProg(0);
    setDl(0);
    setPhase("prepare");
    const id = ++runId.current;
    if (g.on) return transcribeGemini(id);
    try {
      const mono = await conform(a.pcm, 16000, 1);
      if (id !== runId.current) return;
      const audio = mono.ch[0];
      getWorker().postMessage({ type: "run", id, model: MODELS[model].id, device, audio, language: lang, task } satisfies WhisperIn, [audio.buffer]);
    } catch {
      setErr(c.error);
      setPhase(null);
    }
  }
  async function transcribeGemini(id: number) {
    const ac = new AbortController();
    gAbort.current = ac;
    try {
      if (!hasStoredKey()) throw new Error(t.gErrBadKey);
      const key = USE_VAULT;
      const mono = await conform(a.pcm!, 16000, 1);
      if (id !== runId.current) return;
      setPhase("run");
      const out = await geminiTranscribe({
        key,
        model: getModel(),
        pcm: mono.ch[0],
        language: langName(lang, "en"),
        translate: task === "translate",
        signal: ac.signal,
        onPiece: (s, done) => {
          if (id !== runId.current) return;
          setSegs(s);
          setProg(done);
        },
      });
      if (id === runId.current) setSegs(out);
    } catch (e) {
      if (!ac.signal.aborted && id === runId.current) setErr(aiErrorText(e, t) ?? t.failed);
    } finally {
      if (id === runId.current) setPhase(null);
      gAbort.current = null;
    }
  }
  function cancel() {
    gAbort.current?.abort();
    worker.current?.postMessage({ type: "cancel", id: runId.current } satisfies WhisperIn);
    runId.current++;
    setPhase(null);
  }

  const active = segs && pl.pos != null ? segs.findIndex((s) => pl.pos! >= s.start && pl.pos! < s.end) : -1;
  const name = a.file ? baseName(a.file.name) : "transcript";
  const busy = phase != null;
  const mb = MODELS[model].mb[device];

  return (
    <div className="space-y-4">
      {!a.file && (
        <Segmented
          label={t.source}
          value={src}
          onChange={setSrc}
          options={[
            { value: "file", label: t.fromFile },
            { value: "mic", label: t.fromMic },
          ]}
        />
      )}
      {!a.file && src === "mic" ? (
        <Panel className="flex flex-col items-center gap-3 py-8 text-center">
          <Button variant={mic.recording ? "secondary" : "primary"} className="gap-1.5" onClick={mic.recording ? mic.stop : mic.start}>
            {mic.recording ? <Square size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
            {mic.recording ? t.stopRecording : t.record}
          </Button>
          {mic.recording && (
            <span className="text-sm text-text-secondary tabular-nums" dir="ltr" aria-live="polite">
              {fmtTime(mic.secs, 0)}
            </span>
          )}
          <p className="text-xs text-text-tertiary">{t.micNote}</p>
          {mic.err && <ErrorText msg={t.micDenied} />}
        </Panel>
      ) : !a.pcm ? (
        <AudioSource a={a} t={t} c={c} />
      ) : (
        <Panel className="space-y-3">
          <FileRow file={a.file!} onChange={a.reset} c={c} />
          <Waveform pcm={a.pcm} playhead={pl.pos} onSeek={(x) => (pl.playing ? pl.play(x) : pl.setPos(x))} label={t.original} height={70} />
          <div className="flex flex-wrap items-center gap-3">
            <PlayButton t={t} playing={pl.playing} onPlay={() => pl.play(pl.pos ?? 0)} onStop={pl.stop} />
            <span className="text-sm text-text-secondary tabular-nums" dir="ltr">
              {fmtTime(pl.pos ?? 0)} / {fmtTime(seconds(a.pcm))}
            </span>
          </div>
        </Panel>
      )}

      {a.pcm && (
        <Panel className="space-y-4">
          <GeminiSwitch g={g} t={t} deviceLabel={t.engWhisper}>
            {null}
          </GeminiSwitch>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select label={t.language} value={lang} onChange={setLang} options={langs} searchable />
            {!g.on && <Select
              label={t.model}
              value={model}
              onChange={(v) => setModel(v as ModelKey)}
              options={(Object.keys(MODELS) as ModelKey[]).map((k) => ({ value: k, label: t["model_" + k], description: fmt(t.mb, { mb: MODELS[k].mb[device] }) }))}
            />}
            <Select
              label={t.task}
              value={task}
              onChange={(v) => setTask(v as "transcribe" | "translate")}
              options={[
                { value: "transcribe", label: t.taskTranscribe },
                { value: "translate", label: t.taskTranslate },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" isLoading={busy} disabled={busy || (g.on ? !g.has : gpu === null)} onClick={transcribe}>
              {t.transcribe}
            </Button>
            {busy && (
              <Button variant="ghost" onClick={cancel}>
                {t.cancel}
              </Button>
            )}
            <span className="text-xs text-text-tertiary">{g.on ? "" : gpu ? t.usingGpu : gpu === false ? t.usingCpu : ""}</span>
          </div>
          {phase === "prepare" && <ProgressBar value={0} label={t.preparing} />}
          {phase === "download" && <ProgressBar value={dl} label={fmt(t.downloadingModel, { p: Math.round(dl * 100), mb: mb + ENGINE_MB })} />}
          {phase === "run" && <ProgressBar value={prog} label={fmt(t.transcribing, { p: Math.round(prog * 100) })} />}
          <ErrorText msg={err} />
          <p className="text-xs text-text-tertiary">{g.on ? t.geminiNote : fmt(t.modelNote, { mb: mb + ENGINE_MB })}</p>
        </Panel>
      )}

      {segs && (segs.length > 0 || !busy) && (
        <Panel className="space-y-3" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-text-primary">{t.transcript}</span>
            {!busy && segs.length > 0 && (
              <div className="ms-auto flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(toTxt(segs));
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    } catch {
                      /* clipboard blocked */
                    }
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  {copied ? t.copied : t.copy}
                </Button>
                {(
                  [
                    ["txt", "text/plain", toTxt],
                    ["srt", "application/x-subrip", toSrt],
                    ["vtt", "text/vtt", toVtt],
                  ] as const
                ).map(([ext, mime, f]) => (
                  <Button key={ext} size="sm" variant="secondary" className="gap-1.5" onClick={() => download(new Blob([f(segs)], { type: `${mime};charset=utf-8` }), `${name}.${ext}`)}>
                    <Download size={14} aria-hidden="true" />
                    {ext.toUpperCase()}
                  </Button>
                ))}
              </div>
            )}
          </div>
          {segs.length === 0 ? (
            <p className="text-sm text-text-secondary">{t.nothingHeard}</p>
          ) : (
            <ol className="max-h-[28rem] divide-y divide-border overflow-auto rounded-xl border border-border">
              {segs.map((s, i) => (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => pl.play(s.start)}
                    className={cn("flex w-full gap-3 px-3 py-2 text-start hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none", i === active && "bg-brand-primary-light")}
                  >
                    <span className="shrink-0 pt-0.5 text-xs text-text-tertiary tabular-nums" dir="ltr">
                      {fmtTime(s.start, 0)}
                    </span>
                    <span className="min-w-0 text-sm text-text-primary" dir="auto">
                      {s.text}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {!busy && segs.length > 0 && <p className="text-xs text-text-tertiary">{t.clickHint}</p>}
        </Panel>
      )}
    </div>
  );
}
