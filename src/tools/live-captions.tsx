"use client";
// Live captions: microphone or shared tab / screen audio to rolling captions, fully on this device. Silero VAD
// finds speech, Moonshine (English) or Whisper (about 100 languages) writes it, through transformers.js in a
// worker. Big-text caption stage with a fullscreen overlay, font size, dark or light, pause / resume, and a
// transcript with times to copy or download as TXT, SRT or VTT. The model downloads once after a click, with its
// size and licence shown first. Research and spec: memory/discovery/tool-research/live-captions.md (private repo).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Captions, Copy, Download, Maximize, Mic, Minimize, Monitor, Pause, Play, Square, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { ValueSlider } from "@/components/ui/ValueSlider";
import { intlLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Check, copyText, download, ErrorText, fmt, formatBytes, MoreOptions, Panel, ProgressBar, Segmented, useUrlState, type ToolProps } from "./kit";
import { hasMic, micErrorKey, openMic, type MicSession } from "./_kit-audio/audio";
import { CAPTION_LANGS, CAPTION_MODELS, captionModel, Resampler, toSrt, toTxt, toVtt, VAD, type Caption, type CaptionModel, type CaptionModelId } from "./_kit-audio/captions";
import type { CapIn, CapOut } from "./_kit-audio/captions.worker";

type Source = "mic" | "tab";
type Phase = "idle" | "loading" | "live" | "paused" | "error";
type Theme = "dark" | "light";
type Hw = { webgpu: boolean };

const langName = (code: string, ui: string) => {
  try {
    return new Intl.DisplayNames([ui], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
};
const hasTabAudio = () => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia;
const mbOf = (m: CaptionModel, hw: Hw | null) => (hw?.webgpu ? m.mb.webgpu : (m.mb.wasm ?? m.mb.webgpu)) + VAD.mb;
const runsHere = (m: CaptionModel, hw: Hw | null) => !hw || hw.webgpu || m.mb.wasm != null;

async function detectHw(): Promise<Hw> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    return { webgpu: !!(await gpu?.requestAdapter()) };
  } catch {
    return { webgpu: false };
  }
}

/** Models already in the browser's transformers.js cache (at the pinned revision). */
async function cachedModels(): Promise<CaptionModelId[]> {
  try {
    if (typeof caches === "undefined") return [];
    const keys = (await (await caches.open("transformers-cache")).keys()).map((r) => r.url);
    return CAPTION_MODELS.filter((m) => keys.some((u) => u.includes(`${m.repo}/resolve/${m.rev}/onnx/`))).map((m) => m.id);
  } catch {
    return [];
  }
}

export default function LiveCaptions({ t, c }: ToolProps) {
  const ui = (typeof document !== "undefined" && intlLocale(document.documentElement.lang)) || "en";
  const [hw, setHw] = useState<Hw | null>(null);
  const [cached, setCached] = useState<CaptionModelId[]>([]);
  const [model, setModel] = useState<CaptionModelId>("moonshine-base");
  const [lang, setLang] = useState("auto");
  const [source, setSource] = useState<Source>("mic");
  const [size, setSize] = useState(36);
  const [theme, setTheme] = useState<Theme>("dark");
  const [times, setTimes] = useState(true);

  const [phase, setPhase] = useState<Phase>("idle");
  const [dl, setDl] = useState({ loaded: 0, total: 0 });
  const [err, setErr] = useState("");
  const [speech, setSpeech] = useState(false);
  const [level, setLevel] = useState(0);
  const [caps, setCaps] = useState<Caption[]>([]);
  const [interim, setInterim] = useState("");
  const [full, setFull] = useState(false);
  const [tabOk, setTabOk] = useState(false);
  const [pseudoFull, setPseudoFull] = useState(false);

  useUrlState({
    model: { value: model, set: (v: string) => captionModel(v) && setModel(v as CaptionModelId), default: "moonshine-base" },
    lang: { value: lang, set: (v: string) => (v === "auto" || (CAPTION_LANGS as readonly string[]).includes(v) ? setLang(v) : undefined), default: "auto" },
    size: { value: size, set: (v: number) => setSize(Math.max(18, Math.min(96, v))), default: 36 },
    theme: { value: theme, set: (v: string) => (v === "dark" || v === "light" ? setTheme(v) : undefined), default: "dark" },
  });

  useEffect(() => {
    void detectHw().then(setHw);
    setTabOk(hasTabAudio());
    void cachedModels().then(setCached);
  }, []);
  // On the processor, Whisper Small is not offered; fall back to the fast English model.
  useEffect(() => {
    const m = captionModel(model);
    if (hw && m && !runsHere(m, hw)) setModel("moonshine-base");
  }, [hw, model]);

  const meta = captionModel(model)!;
  const sizeMb = mbOf(meta, hw);

  /* ------------------------------------------------------------ engine */

  const worker = useRef<Worker | null>(null);
  const mic = useRef<MicSession | null>(null);
  const rs = useRef<Resampler | null>(null);
  const loadedKey = useRef("");
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;
  const meter = useRef(0);

  const send = (m: CapIn, transfer?: Transferable[]) => worker.current?.postMessage(m, transfer ?? []);

  const getWorker = useCallback(() => {
    if (worker.current) return worker.current;
    const w = new Worker(new URL("./_kit-audio/captions.worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<CapOut>) => {
      const m = e.data;
      if (m.type === "download") setDl({ loaded: m.loaded, total: m.total });
      else if (m.type === "speech") setSpeech(m.on);
      else if (m.type === "interim") setInterim(m.text);
      else if (m.type === "final") {
        setInterim("");
        if (m.text) setCaps((cs) => [...cs, { start: m.start, end: m.end, text: m.text, at: Date.now() - Math.round((m.end - m.start) * 1000) }]);
      } else if (m.type === "error") {
        setErr(m.kind === "network" ? t.errNetwork : m.kind === "memory" ? t.errMemory : fmt(t.errOther, { msg: m.message }));
        if (phaseRef.current === "loading") {
          loadedKey.current = "";
          stopCapture();
          setPhase("error");
        }
      }
    };
    w.onerror = () => setErr(fmt(t.errOther, { msg: "worker" }));
    worker.current = w;
    return w;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  const stopCapture = () => {
    mic.current?.stop();
    mic.current = null;
    rs.current = null;
    setLevel(0);
  };

  const onBlock = useCallback((block: Float32Array) => {
    let s = 0;
    for (let i = 0; i < block.length; i++) s += block[i] * block[i];
    meter.current = Math.sqrt(s / block.length);
    if (phaseRef.current !== "live" || !rs.current) return;
    const out = rs.current.push(block);
    if (out.length) send({ type: "audio", data: out }, [out.buffer]);
  }, []);

  // Level meter at 10 fps (not per audio block).
  useEffect(() => {
    if (phase !== "live" && phase !== "paused" && phase !== "loading") return;
    const id = setInterval(() => setLevel(phaseRef.current === "live" ? meter.current : 0), 100);
    return () => clearInterval(id);
  }, [phase]);

  async function capture(): Promise<MicSession> {
    if (source === "tab") {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as MediaTrackConstraints });
      const track = stream.getAudioTracks()[0];
      if (!track) {
        stream.getTracks().forEach((x) => x.stop());
        throw Object.assign(new Error("noaudio"), { name: "NoAudio" });
      }
      // "Stop sharing" in the browser bar ends the session.
      track.addEventListener("ended", () => void stop());
      return openMic({ stream, onBlock });
    }
    return openMic({ voice: true, onBlock });
  }

  async function start() {
    setErr("");
    if (source === "mic" && !hasMic()) return setErr(t.errNoMic);
    if (source === "tab" && !hasTabAudio()) return setErr(t.errNoTab);
    if (!runsHere(meta, hw)) return setErr(t.needsGpu);
    try {
      mic.current = await capture();
    } catch (e) {
      const name = (e as { name?: string })?.name;
      if (name === "NoAudio") return setErr(t.errNoTabAudio);
      if (source === "tab" && name === "NotAllowedError") return; // the share picker was cancelled
      return setErr(t[micErrorKey(e)] ?? t.errOther);
    }
    rs.current = new Resampler(mic.current.sampleRate);
    const w = getWorker();
    const device = hw?.webgpu ? "webgpu" : "wasm";
    w.postMessage({ type: "language", language: meta.multilingual && lang !== "auto" ? lang : null } satisfies CapIn);
    const key = `${model}|${device}`;
    if (loadedKey.current === key) {
      setPhase("live");
      return;
    }
    setPhase("loading");
    setDl({ loaded: 0, total: 0 });
    const ready = new Promise<boolean>((res) => {
      const on = (e: MessageEvent<CapOut>) => {
        if (e.data.type === "ready" || e.data.type === "error") {
          w.removeEventListener("message", on);
          res(e.data.type === "ready");
        }
      };
      w.addEventListener("message", on);
    });
    w.postMessage({ type: "load", model, device } satisfies CapIn);
    if (await ready) {
      loadedKey.current = key;
      setCached((cs) => (cs.includes(model) ? cs : [...cs, model]));
      // Audio captured while the model loaded is dropped: captions start from now.
      if (mic.current) {
        rs.current = new Resampler(mic.current.sampleRate);
        setPhase("live");
      }
    }
  }

  const pause = () => {
    send({ type: "flush" });
    setPhase("paused");
  };
  const resume = () => setPhase("live");
  const stop = useCallback(async () => {
    send({ type: "flush" });
    stopCapture();
    setSpeech(false);
    setPhase((p) => (p === "error" ? p : "idle"));
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
    setPseudoFull(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => () => {
      mic.current?.stop();
      worker.current?.terminate();
    },
    [],
  );
  useEffect(() => {
    if (phase === "live" || phase === "paused") send({ type: "language", language: meta.multilingual && lang !== "auto" ? lang : null });
  }, [lang, meta.multilingual, phase]);

  const clear = () => {
    setCaps([]);
    setInterim("");
    send({ type: "reset" });
  };

  /* ------------------------------------------------------- fullscreen */

  const stage = useRef<HTMLDivElement>(null);
  const toggleFull = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (pseudoFull) return setPseudoFull(false);
    if (stage.current?.requestFullscreen) {
      try {
        await stage.current.requestFullscreen();
        return;
      } catch {
        /* fall through to the in-page overlay (iPhone Safari) */
      }
    }
    setPseudoFull(true);
  };
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);
  useEffect(() => {
    if (!pseudoFull) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setPseudoFull(false);
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [pseudoFull]);
  const isFull = full || pseudoFull;

  // Keep the newest line in view.
  const lines = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = lines.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [caps, interim, size, isFull]);

  /* ------------------------------------------------------------ output */

  const txt = useMemo(() => toTxt(caps, times), [caps, times]);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const save = (kind: "txt" | "srt" | "vtt") => {
    const body = kind === "txt" ? txt : kind === "srt" ? toSrt(caps) : toVtt(caps);
    download(body, `captions-${stamp}.${kind}`, kind === "vtt" ? "text/vtt;charset=utf-8" : kind === "srt" ? "application/x-subrip;charset=utf-8" : "text/plain;charset=utf-8");
  };

  const modelOptions = CAPTION_MODELS.map((m) => {
    const ok = runsHere(m, hw);
    return {
      value: m.id,
      label: `${m.name} · ${formatBytes(mbOf(m, hw) * 1e6)} · ${m.multilingual ? t.manyLangs : t.english}${cached.includes(m.id) ? ` · ${t.downloaded}` : ""}`,
      description: ok ? m.licence : t.needsGpu,
      disabled: !ok,
    };
  });
  const langOptions = useMemo(
    () => [{ value: "auto", label: t.autoDetect }, ...CAPTION_LANGS.map((l) => ({ value: l, label: langName(l, ui), description: l })).sort((a, b) => a.label.localeCompare(b.label, ui))],
    [t.autoDetect, ui],
  );
  const running = phase === "live" || phase === "paused" || phase === "loading";
  const recent = caps.slice(-40);
  const dark = theme === "dark";

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Select label={t.model} value={model} onChange={(v) => setModel(v as CaptionModelId)} options={modelOptions} disabled={running} containerClassName="w-full" panelMinWidth={320} />
          {meta.multilingual ? (
            <Select label={t.language} value={lang} onChange={setLang} options={langOptions} searchable containerClassName="w-full" />
          ) : (
            <div className="flex items-end text-sm text-text-tertiary sm:pb-2">{t.englishOnly}</div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {tabOk && (
            <Segmented
              label={t.source}
              value={source}
              onChange={(v) => !running && setSource(v)}
              options={[
                { value: "mic", label: t.srcMic },
                { value: "tab", label: t.srcTab },
              ]}
            />
          )}
          <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
            {!running ? (
              <Button variant="primary" className="gap-1.5" onClick={start} disabled={!hw}>
                {source === "tab" ? <Monitor size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
                {cached.includes(model) ? t.start : fmt(t.startDownload, { size: formatBytes(sizeMb * 1e6) })}
              </Button>
            ) : (
              <>
                {phase === "live" && (
                  <Button variant="secondary" className="gap-1.5" onClick={pause}>
                    <Pause size={16} aria-hidden="true" />
                    {t.pause}
                  </Button>
                )}
                {phase === "paused" && (
                  <Button variant="primary" className="gap-1.5" onClick={resume}>
                    <Play size={16} aria-hidden="true" />
                    {t.resume}
                  </Button>
                )}
                <Button variant="secondary" className="gap-1.5" onClick={stop}>
                  <Square size={14} aria-hidden="true" className="fill-current" />
                  {t.stop}
                </Button>
              </>
            )}
          </div>
        </div>
        {!running && (
          <p className="text-xs text-text-tertiary">
            {fmt(t.about, { name: meta.name, licence: meta.licence, size: formatBytes(sizeMb * 1e6) })} {hw ? (hw.webgpu ? t.onGpu : t.onCpu) : ""} {source === "tab" ? t.tabHint : ""}
          </p>
        )}
        {phase === "loading" && (
          <div className="space-y-1.5" aria-live="polite">
            {dl.total > 0 && dl.loaded < dl.total ? (
              <>
                <ProgressBar value={dl.total ? dl.loaded / dl.total : 0} />
                <p className="text-xs tabular-nums text-text-secondary">{fmt(t.downloading, { done: formatBytes(dl.loaded), total: formatBytes(dl.total) })}</p>
              </>
            ) : (
              <p className="flex items-center gap-2 text-sm text-text-secondary">
                <Spinner size="sm" label={t.loading} />
                {t.loading}
              </p>
            )}
          </div>
        )}
        {err && <ErrorText msg={err} />}
        <MoreOptions c={c}>
          <div className="grid gap-4 sm:grid-cols-2">
            <ValueSlider label={t.textSize} value={size} onChange={setSize} min={18} max={96} step={2} unit="px" />
            <Segmented
              label={t.theme}
              showLabel
              value={theme}
              onChange={setTheme}
              options={[
                { value: "dark", label: t.dark },
                { value: "light", label: t.light },
              ]}
            />
            <Check label={t.showTimes} v={times} set={setTimes} />
          </div>
        </MoreOptions>
      </Panel>

      <div
        ref={stage}
        className={cn(
          "relative overflow-hidden rounded-xl border border-border",
          dark ? "bg-neutral-950 text-white" : "bg-white text-neutral-900",
          isFull && "rounded-none border-0",
          pseudoFull && "fixed inset-0 z-[100]",
        )}
      >
        <div className="absolute start-3 top-3 z-10 flex items-center gap-2 text-xs" aria-live="polite">
          <span
            className={cn("size-2.5 rounded-full", phase === "live" ? (speech ? "bg-semantic-success" : "bg-semantic-warning") : "bg-neutral-500")}
            aria-hidden="true"
          />
          <span className={dark ? "text-neutral-300" : "text-neutral-600"}>
            {phase === "live" ? (speech ? t.hearing : t.listening) : phase === "paused" ? t.paused : phase === "loading" ? t.loading : t.idle}
          </span>
          {phase === "live" && (
            <span className={cn("h-1.5 w-16 overflow-hidden rounded-full", dark ? "bg-neutral-800" : "bg-neutral-200")} aria-hidden="true">
              <span className="block h-full rounded-full bg-semantic-success transition-[width] duration-100" style={{ width: `${Math.min(100, Math.round(level * 400))}%` }} />
            </span>
          )}
        </div>
        <div className="absolute end-3 top-3 z-10">
          <IconButton label={isFull ? t.exitFullscreen : t.fullscreen} variant="secondary" onClick={toggleFull}>
            {isFull ? <Minimize /> : <Maximize />}
          </IconButton>
        </div>
        <div
          ref={lines}
          className={cn("flex flex-col justify-end overflow-y-auto px-5 pb-6 pt-12 sm:px-8", isFull ? "h-[100dvh]" : "h-[45vh] min-h-64")}
          style={{ fontSize: `${size}px`, lineHeight: 1.3 }}
          role="log"
          aria-label={t.captions}
          dir="auto"
        >
          {!recent.length && !interim ? (
            <p className={cn("flex items-center gap-3 self-center text-center text-base", dark ? "text-neutral-400" : "text-neutral-500")}>
              <Captions size={20} aria-hidden="true" className="shrink-0" />
              {running ? t.speakNow : t.empty}
            </p>
          ) : (
            <>
              {recent.map((cp, i) => (
                <p key={`${cp.start}-${i}`} className={cn("break-words font-semibold", i < recent.length - 2 && (dark ? "text-neutral-400" : "text-neutral-500"))} dir="auto">
                  {cp.text}
                </p>
              ))}
              {interim && (
                <p className={cn("break-words font-semibold", dark ? "text-neutral-300" : "text-neutral-600")} dir="auto">
                  {interim}
                  <span className="ms-1 inline-block animate-pulse motion-reduce:animate-none">…</span>
                </p>
              )}
            </>
          )}
        </div>
      </div>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="me-auto text-sm font-semibold text-text-primary">{fmt(t.transcript, { n: caps.length })}</h2>
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => copyText(txt)} disabled={!caps.length}>
            <Copy size={14} aria-hidden="true" />
            {c.copy}
          </Button>
          {(["txt", "srt", "vtt"] as const).map((k) => (
            <Button key={k} variant="secondary" size="sm" className="gap-1.5" onClick={() => save(k)} disabled={!caps.length}>
              <Download size={14} aria-hidden="true" />
              {k.toUpperCase()}
            </Button>
          ))}
          <IconButton size="sm" label={t.clear} onClick={clear} disabled={!caps.length && !interim}>
            <Trash2 size={14} aria-hidden="true" />
          </IconButton>
        </div>
        {caps.length ? (
          <ol className="max-h-72 space-y-1 overflow-y-auto text-sm text-text-secondary">
            {caps.map((cp, i) => (
              <li key={`${cp.start}-${i}`} className="flex gap-3">
                {times && (
                  <span className="shrink-0 tabular-nums text-text-tertiary" dir="ltr">
                    {new Date(cp.at).toLocaleTimeString(ui, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                )}
                <span className="min-w-0 break-words text-text-primary" dir="auto">
                  {cp.text}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-text-tertiary">{t.noTranscript}</p>
        )}
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </Panel>
    </div>
  );
}
