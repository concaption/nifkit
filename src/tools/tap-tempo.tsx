"use client";
// Tap tempo and BPM finder (tap, microphone, audio file). Research and spec: memory/discovery/tool-research/tap-tempo.md.
// Everything runs locally: the microphone stream and files are analysed in the browser and never sent anywhere.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Spinner } from "@/components/ui/Spinner";
import { Switch } from "@/components/ui/Switch";
import { Mic, Pause, Play, RotateCcw } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Chip, ChipGroup, CopyButton, ErrorText, FileDrop, MiniStats, ProgressBar, ResultHero, Segmented, fmt, useUrlState, type ToolProps } from "./kit";
import { estimateTempo, hopEnergies, mono, onsetEnvelope, tapStats, tempoMarking, type TempoGuess } from "./_tk-rc-life/beat";
import { mediaErrorKey, stopStream } from "./_media-device/devices";

type Tab = "tap" | "listen";
type Range = "auto" | "60" | "80" | "100";
const RANGES: Record<Range, [number, number]> = { auto: [60, 200], "60": [60, 120], "80": [80, 160], "100": [100, 200] };
const HOP = 128;
const MAX_SECONDS = 90;

// Energy per 128-frame render quantum, posted in batches of 32. Same high-pass as hopEnergies.
const WORKLET = `class E extends AudioWorkletProcessor{constructor(){super();this.p=0;this.b=[]}process(i){const c=i[0]&&i[0][0];if(c){let e=0;for(let k=0;k<c.length;k++){const v=c[k]-this.p;this.p=c[k];e+=v*v}this.b.push(e/c.length);if(this.b.length>=32){this.port.postMessage(this.b);this.b=[]}}return true}}registerProcessor("nifkit-energy",E)`;

/** A short drum loop at 124 BPM as a WAV file, for "Try a sample". */
function sampleLoop(): File {
  const sr = 22050, bpm = 124, secs = 12, n = sr * secs;
  const pcm = new Float32Array(n);
  const beat = (60 / bpm) * sr;
  for (let b = 0; b * beat < n; b++) {
    const s = Math.round(b * beat);
    const kick = b % 2 === 0;
    for (let k = 0; k < 2400 && s + k < n; k++) pcm[s + k] += kick ? Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-k / 300)) * (k / sr)) * Math.exp(-k / 1600) * 0.8 : (Math.random() - 0.5) * Math.exp(-k / 500) * 0.5;
    const h = Math.round((b + 0.5) * beat);
    for (let k = 0; k < 600 && h + k < n; k++) pcm[h + k] += (Math.random() - 0.5) * Math.exp(-k / 120) * 0.25;
  }
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 32767, true);
  return new File([buf], "drum-loop-124-bpm.wav", { type: "audio/wav" });
}

export default function TapTempo({ t, c }: ToolProps) {
  const [tab, setTab] = useState<Tab>("tap");
  const [dec, setDec] = useState(false);
  const [range, setRange] = useState<Range>("auto");
  const [resetAfter, setResetAfter] = useState(2);
  const [autoReset, setAutoReset] = useState(true);
  const [times, setTimes] = useState<number[]>([]);
  const [pulse, setPulse] = useState(0);
  // Listen
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState("");
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(0);
  const [guess, setGuess] = useState<TempoGuess | null>(null);
  const [fileName, setFileName] = useState("");
  const [fileBusy, setFileBusy] = useState(false);
  const [fileErr, setFileErr] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  // Click
  const [playing, setPlaying] = useState(false);

  useUrlState({
    tab: { value: tab, default: "tap", set: (v: string) => { if (v === "tap" || v === "listen") setTab(v); } },
    dec: { value: dec ? "1" : "", default: "", set: (v: string) => setDec(v === "1") },
    range: { value: range, default: "auto", set: (v: string) => { if (v in RANGES) setRange(v as Range); } },
  });

  const stats = tapStats(times);
  const listenBpm = picked ?? guess?.bpm ?? null;
  const bpm = tab === "tap" ? stats.bpm : listenBpm;
  const show = (v: number | null | undefined) => (v == null ? "-" : dec ? v.toFixed(1) : String(Math.round(v)));

  // ---------- tapping ----------
  const lastTap = useRef(0);
  const tap = useCallback(() => {
    const now = performance.now();
    setTimes((prev) => {
      const fresh = autoReset && prev.length && now - prev[prev.length - 1] > resetAfter * 1000;
      return [...(fresh ? [] : prev), now].slice(-64);
    });
    lastTap.current = now;
    setPulse((p) => p + 1);
  }, [autoReset, resetAfter]);
  const reset = () => setTimes([]);

  useEffect(() => {
    if (tab !== "tap") return;
    const on = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable='true'], [role='slider'], [role='combobox'], [role='listbox']")) return;
      if (e.key === "Escape") return reset();
      const isButton = !!el.closest("button, a, [role='radio'], [role='switch']");
      if ((e.key === " " || e.key === "Enter") && isButton && !el.closest("[data-tap-pad]")) return;
      if (e.key === " " || e.key === "Enter" || /^[a-z0-9]$/i.test(e.key)) {
        e.preventDefault();
        tap();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [tab, tap]);

  // ---------- microphone ----------
  const mic = useRef<{ ctx: AudioContext; stream: MediaStream; node: AudioWorkletNode; env: number[]; timer: number } | null>(null);
  const stopMic = useCallback(() => {
    const m = mic.current;
    if (!m) return;
    window.clearInterval(m.timer);
    m.node.port.onmessage = null;
    m.node.disconnect();
    stopStream(m.stream);
    void m.ctx.close();
    mic.current = null;
    setMicOn(false);
    setLevel(0);
  }, []);
  useEffect(() => stopMic, [stopMic]);

  const startMic = async () => {
    setMicErr("");
    setGuess(null);
    setPicked(null);
    setFileName("");
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === "undefined") return setMicErr(t.errUnsupported);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new AudioContext();
      const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const node = new AudioWorkletNode(ctx, "nifkit-energy");
      ctx.createMediaStreamSource(stream).connect(node);
      const rate = ctx.sampleRate / HOP;
      const env: number[] = [];
      node.port.onmessage = (ev: MessageEvent<number[]>) => {
        env.push(...ev.data);
        const keep = Math.round(rate * 10);
        if (env.length > keep) env.splice(0, env.length - keep);
        const recent = ev.data.reduce((a, b) => a + b, 0) / ev.data.length;
        setLevel(Math.min(1, Math.sqrt(recent) * 6));
      };
      const timer = window.setInterval(() => {
        setHeard(env.length / rate);
        const [lo, hi] = RANGES[rangeRef.current];
        const g = estimateTempo(onsetEnvelope(env), rate, lo, hi);
        if (g) setGuess(g);
      }, 1000);
      mic.current = { ctx, stream, node, env, timer };
      setMicOn(true);
      setHeard(0);
    } catch (e) {
      stopStream(stream);
      setMicErr(t[mediaErrorKey(e)] ?? t.errOther);
    }
  };
  const rangeRef = useRef(range);
  rangeRef.current = range;

  // ---------- file ----------
  const fileData = useRef<{ env: Float32Array; rate: number } | null>(null);
  const analyse = useCallback((d: { env: Float32Array; rate: number }) => {
    const [lo, hi] = RANGES[rangeRef.current];
    setGuess(estimateTempo(d.env, d.rate, lo, hi));
  }, []);
  const onFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    stopMic();
    setFileErr("");
    setGuess(null);
    setPicked(null);
    setFileName(f.name);
    setFileBusy(true);
    try {
      const ctx = new AudioContext();
      const buf = await ctx.decodeAudioData(await f.arrayBuffer());
      void ctx.close();
      const pcm = mono(buf).subarray(0, Math.min(buf.length, buf.sampleRate * MAX_SECONDS));
      const d = { env: onsetEnvelope(hopEnergies(pcm, HOP)), rate: buf.sampleRate / HOP };
      fileData.current = d;
      if (pcm.length < buf.sampleRate * 3) setFileErr(t.errShort);
      else analyse(d);
    } catch {
      setFileErr(t.errDecode);
      fileData.current = null;
    } finally {
      setFileBusy(false);
    }
  };
  // Re-run on range change.
  useEffect(() => {
    setPicked(null);
    if (fileData.current && !micOn) analyse(fileData.current);
  }, [range, analyse, micOn]);

  // ---------- click playback ----------
  const click = useRef<{ ctx: AudioContext; timer: number; next: number; n: number } | null>(null);
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const stopClick = useCallback(() => {
    const k = click.current;
    if (k) {
      window.clearInterval(k.timer);
      void k.ctx.close();
    }
    click.current = null;
    setPlaying(false);
  }, []);
  useEffect(() => stopClick, [stopClick]);
  const startClick = () => {
    if (!bpmRef.current) return;
    const ctx = new AudioContext();
    const k = { ctx, timer: 0, next: ctx.currentTime + 0.05, n: 0 };
    k.timer = window.setInterval(() => {
      const b = bpmRef.current;
      if (!b) return;
      while (k.next < ctx.currentTime + 0.12) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = k.n % 4 === 0 ? 1600 : 1000;
        g.gain.setValueAtTime(0.0001, k.next);
        g.gain.exponentialRampToValueAtTime(0.5, k.next + 0.002);
        g.gain.exponentialRampToValueAtTime(0.0001, k.next + 0.05);
        o.connect(g).connect(ctx.destination);
        o.start(k.next);
        o.stop(k.next + 0.06);
        k.next += 60 / b;
        k.n++;
      }
    }, 25);
    click.current = k;
    setPlaying(true);
  };

  const loc = typeof document !== "undefined" ? document.documentElement.lang || "en" : "en";
  const summary = bpm ? fmt(t.copyText, { bpm: show(bpm), mark: tempoMarking(bpm), ms: Math.round(60000 / bpm) }) : "";

  const result = (
    <ResultHero
      label={t.bpm}
      value={show(bpm)}
      live
      sub={bpm ? `${tempoMarking(bpm)} · ${fmt(t.msPerBeat, { ms: (60000 / bpm).toFixed(1) })}` : tab === "tap" ? t.tapToStart : t.listenToStart}
      action={bpm ? <CopyButton text={summary} c={c} /> : undefined}
    >
      {bpm != null && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-secondary">{tab === "tap" ? t.halfDouble : t.alsoTry}</span>
          {[bpm / 2, bpm * 2]
            .filter((x) => x >= 30 && x <= 320)
            .map((x) =>
              tab === "tap" ? (
                <span key={x} className="font-mono text-sm text-text-primary" dir="ltr">
                  {show(x)}
                </span>
              ) : (
                <Chip key={x} size="sm" onClick={() => setPicked(x)}>
                  <span dir="ltr">{show(x)}</span>
                </Chip>
              ),
            )}
          {tab === "listen" && picked != null && guess && (
            <Chip size="sm" onClick={() => setPicked(null)}>
              {fmt(t.backTo, { bpm: show(guess.bpm) })}
            </Chip>
          )}
        </div>
      )}
    </ResultHero>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={tab}
          onChange={(v) => {
            setTab(v);
            if (v === "tap") stopMic();
          }}
          label={t.mode}
          options={[{ value: "tap", label: t.tabTap }, { value: "listen", label: t.tabListen }]}
        />
        <Switch checked={dec} onChange={setDec} label={t.decimals} size="sm" />
      </div>

      {tab === "tap" ? (
        <>
          <button
            type="button"
            data-tap-pad
            onPointerDown={(e) => {
              if (e.button === 0) tap();
            }}
            onKeyDown={(e) => {
              if (e.key === " " || e.key === "Enter") e.preventDefault();
            }}
            className="relative grid h-44 w-full touch-manipulation select-none place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-brand-primary/40 bg-brand-primary/5 text-text-primary transition-colors active:bg-brand-primary/15 focus-visible:outline-2 focus-visible:outline-brand-primary sm:h-56"
            aria-label={t.tapPad}
          >
            <span key={pulse} className={cn("pointer-events-none absolute inset-0 rounded-2xl bg-brand-primary/20 opacity-0", pulse && "motion-safe:animate-[ping_0.35s_ease-out_1]")} aria-hidden="true" />
            <span className="text-center">
              <span className="block text-2xl font-semibold">{t.tapHere}</span>
              <span className="mt-1 block text-sm text-text-secondary">{t.tapKeys}</span>
            </span>
          </button>
          {result}
          <MiniStats
            items={[
              [t.taps, stats.taps],
              [t.recent, <span dir="ltr">{show(stats.recent)}</span>],
              [t.msBeat, <span dir="ltr">{stats.msPerBeat ? stats.msPerBeat.toFixed(1) : "-"}</span>],
              [t.stability, <span dir="ltr">{stats.stability == null ? "-" : `${Math.round(stats.stability)}%`}</span>, stats.stability == null ? undefined : stats.stability > 95 ? t.steady : stats.stability > 85 ? t.ok : t.uneven],
            ]}
          />
          <div className="panel flex flex-wrap items-end gap-x-6 gap-y-3">
            <Button variant="secondary" onClick={reset} disabled={!times.length} className="gap-1.5">
              <RotateCcw size={15} aria-hidden="true" />
              {t.reset}
            </Button>
            <Switch checked={autoReset} onChange={setAutoReset} label={t.autoReset} size="sm" />
            {autoReset && (
              <div className="min-w-44 flex-1">
                <Slider label={t.resetAfter} value={resetAfter} onChange={setResetAfter} min={1} max={5} step={0.5} showValue formatValue={(v) => fmt(t.seconds, { n: v })} />
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="panel space-y-3">
              <h2 className="font-semibold text-text-primary">{t.micTitle}</h2>
              <p className="text-sm text-text-secondary">{t.micHint}</p>
              <Button variant={micOn ? "secondary" : "primary"} className="gap-1.5" onClick={() => (micOn ? stopMic() : void startMic())}>
                <Mic size={16} aria-hidden="true" />
                {micOn ? t.stopMic : t.startMic}
              </Button>
              {micOn && (
                <>
                  <ProgressBar value={level} label={t.level} size="sm" />
                  <p className="text-xs text-text-tertiary" aria-live="polite">
                    {heard < 4 ? t.listening : fmt(t.heard, { n: Math.round(heard) })}
                  </p>
                </>
              )}
              {micErr && <ErrorText msg={micErr} />}
            </div>
            <div className="space-y-2">
              <FileDrop accept="audio/*,video/*" onFiles={onFile} c={c} hint={t.fileHint} compact sample={() => [sampleLoop()]} />
              {fileBusy && <Spinner label={t.analysing} />}
              {fileName && !fileBusy && (
                <p className="truncate text-sm text-text-secondary" dir="auto">
                  {fileName}
                </p>
              )}
              {fileErr && <ErrorText msg={fileErr} />}
            </div>
          </div>
          <ChipGroup
            label={t.range}
            showLabel="inline"
            value={range}
            onChange={setRange}
            options={[
              { value: "auto", label: t.rangeAuto },
              { value: "60", label: "60-120", dir: "ltr" },
              { value: "80", label: "80-160", dir: "ltr" },
              { value: "100", label: "100-200", dir: "ltr" },
            ]}
          />
          {result}
          {guess && (
            <p className="text-sm text-text-secondary">
              {guess.confidence > 0.6 ? t.confHigh : guess.confidence > 0.3 ? t.confMid : t.confLow}
            </p>
          )}
        </>
      )}

      <div className="panel flex flex-wrap items-center gap-3">
        <Button variant="secondary" className="gap-1.5" disabled={!bpm} onClick={() => (playing ? stopClick() : startClick())}>
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {playing ? t.stopClick : t.playClick}
        </Button>
        <span className="text-sm text-text-secondary">
          {t.moreTools}{" "}
          <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/metronome/`}>
            {t.metronome}
          </a>
          {" · "}
          <a className="font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${loc}/bpm-delay-calculator/`}>
            {t.delayCalc}
          </a>
        </span>
      </div>
    </div>
  );
}
