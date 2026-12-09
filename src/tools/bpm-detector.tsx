"use client";
// BPM and key detector for audio files (one or many) and the microphone. Research and spec:
// memory/discovery/tool-research/bpm-detector.md (private repo). Analysis is own code in _kit-audio/tempo.ts and runs
// in a worker; files are decoded in this tab and never uploaded.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { Download, Mic, MicOff, Pause, Play, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { ChipGroup, CopyButton, DataTable, ErrorText, FileDrop, MoreOptions, ProgressBar, Segmented, download, fmt, useUrlState, type ToolProps } from "./kit";
import { analyzeFile, analyzeMono, decodeFile } from "./_kit-audio/analyze";
import { getCtx, hasMic, micErrorKey, openMic, type MicSession } from "./_kit-audio/audio";
import { camelot, keyName, openKey } from "./_kit-audio/notes";
import { demoLoopWav } from "./_kit-audio/samples";
import { toAnalysisRate, type TrackAnalysis } from "./_kit-audio/tempo";
import { playClick } from "./_kit-audio/voices";
import { Waveform } from "./_kit-audio/Waveform";

type Mode = "file" | "mic";
type Range = "auto" | "60" | "80" | "100" | "140";
const RANGES: Record<Range, [number, number]> = { auto: [70, 180], "60": [60, 120], "80": [80, 160], "100": [100, 200], "140": [140, 210] };
type Factor = 0.5 | 1 | 2;

type Track = { id: number; file: File; status: "queued" | "working" | "done" | "error"; analysis?: TrackAnalysis; factor: Factor; error?: string };

/** Move a BPM into the chosen range by halving or doubling (beat trackers are often an octave off). */
function fold(bpm: number, [lo, hi]: [number, number]) {
  let b = bpm;
  for (let i = 0; i < 4 && b < lo; i++) b *= 2;
  for (let i = 0; i < 4 && b > hi; i++) b /= 2;
  return b;
}

/** Beat grid at the shown tempo: half time keeps every other beat, double time adds midpoints. */
function gridFor(beats: number[], ratio: number): number[] {
  if (Math.abs(ratio - 1) < 0.01) return beats;
  if (ratio < 1) {
    const step = Math.round(1 / ratio);
    return beats.filter((_, i) => i % step === 0);
  }
  const mult = Math.round(ratio);
  const out: number[] = [];
  for (let i = 0; i < beats.length; i++) {
    const next = beats[i + 1] ?? beats[i] + (beats[i] - (beats[i - 1] ?? beats[i] - 0.5));
    for (let k = 0; k < mult; k++) out.push(beats[i] + ((next - beats[i]) * k) / mult);
  }
  return out;
}

const fmtBpm = (b: number) => (Math.abs(b - Math.round(b)) < 0.15 ? String(Math.round(b)) : b.toFixed(1));
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function BpmDetector({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("file");
  const [range, setRange] = useState<Range>("auto");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [keyStyle, setKeyStyle] = useState<"camelot" | "open">("camelot");
  const nextId = useRef(1);

  useUrlState({
    mode: { value: mode, set: (v: string) => (v === "mic" || v === "file" ? setMode(v) : undefined), default: "file" },
    range: { value: range, set: (v: string) => (v in RANGES ? setRange(v as Range) : undefined), default: "auto" },
  });

  /* ------------------------------------------------------------- files */

  const queue = useRef<Track[]>([]);
  const running = useRef(false);
  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    while (queue.current.length) {
      const tr = queue.current.shift()!;
      setTracks((all) => all.map((x) => (x.id === tr.id ? { ...x, status: "working" } : x)));
      try {
        // The full analysis range; the shown value is folded into the user's range afterwards (instant to change).
        const { analysis } = await analyzeFile(tr.file, { min: 50, max: 220 });
        setTracks((all) => all.map((x) => (x.id === tr.id ? { ...x, status: "done", analysis } : x)));
      } catch {
        setTracks((all) => all.map((x) => (x.id === tr.id ? { ...x, status: "error", error: t.errDecode } : x)));
      }
    }
    running.current = false;
  }, [t.errDecode]);

  const addFiles = (files: File[]) => {
    setErr("");
    const fresh = files.slice(0, 50).map((file) => ({ id: nextId.current++, file, status: "queued" as const, factor: 1 as Factor }));
    if (!fresh.length) return;
    setTracks((all) => [...all, ...fresh]);
    setSel((s) => s ?? fresh[0].id);
    queue.current.push(...fresh);
    void pump();
  };

  const sample = () => [new File([demoLoopWav()], "demo-loop-124bpm-a-minor.wav", { type: "audio/wav" })];

  const current = tracks.find((x) => x.id === sel) ?? null;
  const setFactor = (id: number, factor: Factor) => setTracks((all) => all.map((x) => (x.id === id ? { ...x, factor } : x)));

  const shown = (tr: Track) => {
    const b = tr.analysis?.tempo?.bpm;
    if (!b) return null;
    const folded = fold(b, RANGES[range]);
    return { bpm: folded * tr.factor, ratio: (folded * tr.factor) / b };
  };

  /* ---------------------------------------------------------- playback */

  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState<number | null>(null);
  const [clicks, setClicks] = useState(true);
  const play = useRef<{ src: AudioBufferSourceNode; t0: number; off: number; timer: number; raf: number; nodes: AudioScheduledSourceNode[] } | null>(null);
  const decoded = useRef<{ id: number; buf: AudioBuffer } | null>(null);

  const stopPlay = useCallback(() => {
    const p = play.current;
    if (p) {
      try {
        p.src.stop();
      } catch {
        /* */
      }
      clearInterval(p.timer);
      cancelAnimationFrame(p.raf);
      play.current = null;
    }
    setPlaying(false);
  }, []);

  const startPlay = async (from: number) => {
    if (!current?.analysis) return;
    stopPlay();
    const ctx = getCtx();
    let buf = decoded.current?.id === current.id ? decoded.current.buf : null;
    if (!buf) {
      try {
        buf = await decodeFile(current.file, ctx.sampleRate);
        decoded.current = { id: current.id, buf };
      } catch {
        setErr(t.errDecode);
        return;
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g).connect(ctx.destination);
    const t0 = ctx.currentTime + 0.05;
    src.start(t0, from);
    const s = shown(current);
    const grid = s ? gridFor(current.analysis.tempo?.beats ?? [], s.ratio) : [];
    // Click track on the detected grid, scheduled a little ahead so you can hear whether it locks to the music.
    let gi = grid.findIndex((b) => b >= from);
    const sched = () => {
      if (!clicksRef.current || gi < 0) return;
      while (gi < grid.length && t0 + grid[gi] - from < ctx.currentTime + 0.2) {
        playClick(ctx, ctx.destination, t0 + grid[gi] - from, gi % 4 === 0, 0.45);
        gi++;
      }
    };
    const timer = window.setInterval(sched, 50);
    sched();
    const tick = () => {
      const p = play.current;
      if (!p) return;
      const now = ctx.currentTime - p.t0 + p.off;
      setPos(Math.max(0, now));
      p.raf = requestAnimationFrame(tick);
    };
    play.current = { src, t0, off: from, timer, raf: requestAnimationFrame(tick), nodes: [] };
    src.onended = () => {
      if (play.current?.src === src) {
        stopPlay();
        setPos(null);
      }
    };
    setPlaying(true);
  };
  const clicksRef = useRef(clicks);
  clicksRef.current = clicks;
  useEffect(() => stopPlay, [stopPlay]);
  useEffect(() => {
    stopPlay();
    setPos(null);
  }, [sel, stopPlay]);

  /* ---------------------------------------------------------------- mic */

  const [listening, setListening] = useState(false);
  const [live, setLive] = useState<TrackAnalysis | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const mic = useRef<MicSession | null>(null);
  const liveTimer = useRef(0);
  const stopMic = useCallback(() => {
    clearInterval(liveTimer.current);
    mic.current?.stop();
    mic.current = null;
    setListening(false);
  }, []);
  const startMic = async () => {
    setErr("");
    setLive(null);
    if (!hasMic()) {
      setErr(t.errNoMic);
      return;
    }
    try {
      const m = await openMic({ ring: 48000 * 25, keep: false });
      mic.current = m;
      setListening(true);
      const started = performance.now();
      let busy = false;
      liveTimer.current = window.setInterval(async () => {
        const secs = (performance.now() - started) / 1000;
        setElapsed(secs);
        if (secs > 90) {
          stopMic();
          return;
        }
        if (busy || secs < 5 || !mic.current) return;
        busy = true;
        const take = Math.min(mic.current.frames(), Math.round(mic.current.sampleRate * 20));
        const raw = mic.current.latest(take);
        const { x, rate } = toAnalysisRate([raw], mic.current.sampleRate);
        try {
          setLive(await analyzeMono(x, rate, { min: 50, max: 220 }));
        } catch {
          /* try again next round */
        }
        busy = false;
      }, 1500);
    } catch (e) {
      setErr(t[micErrorKey(e)]);
      stopMic();
    }
  };
  useEffect(() => stopMic, [stopMic]);
  useEffect(() => {
    if (mode === "file") stopMic();
    else stopPlay();
  }, [mode, stopMic, stopPlay]);

  /* --------------------------------------------------------------- tap */

  const taps = useRef<number[]>([]);
  const [tapBpm, setTapBpm] = useState<number | null>(null);
  const tap = () => {
    const now = performance.now();
    const list = taps.current.filter((x) => now - x < 3000);
    list.push(now);
    taps.current = list.slice(-12);
    if (taps.current.length >= 3) {
      const d = taps.current.slice(1).map((x, i) => x - taps.current[i]);
      setTapBpm(60000 / (d.reduce((s, v) => s + v, 0) / d.length));
    }
  };

  /* ---------------------------------------------------------- display */

  const keyText = (a: TrackAnalysis | undefined | null) => {
    const k = a?.key;
    if (!k) return null;
    return { name: `${keyName(k.tonic, k.minor)} ${k.minor ? t.minor : t.major}`, code: keyStyle === "camelot" ? camelot(k.tonic, k.minor) : openKey(k.tonic, k.minor), conf: k.confidence, tuning: k.tuningCents };
  };
  const confLabel = (v: number) => (v >= 0.65 ? t.confHigh : v >= 0.4 ? t.confMed : t.confLow);
  const confTone = (v: number): "success" | "warning" | "error" => (v >= 0.65 ? "success" : v >= 0.4 ? "warning" : "error");

  const csv = useMemo(() => {
    const rows = [["file", "bpm", "key", keyStyle === "camelot" ? "camelot" : "open_key", "duration_s", "tempo_confidence", "key_confidence"]];
    for (const tr of tracks) {
      const s = shown(tr);
      const k = keyText(tr.analysis);
      rows.push([tr.file.name, s ? fmtBpm(s.bpm) : "", k?.name ?? "", k?.code ?? "", tr.analysis ? tr.analysis.duration.toFixed(1) : "", tr.analysis?.tempo ? tr.analysis.tempo.confidence.toFixed(2) : "", k ? k.conf.toFixed(2) : ""]);
    }
    return rows.map((r) => r.map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(",")).join("\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracks, range, keyStyle]);

  const done = tracks.filter((x) => x.status === "done" || x.status === "error").length;
  const cur = current && shown(current);
  const curKey = current ? keyText(current.analysis) : null;
  const liveBpm = live?.tempo ? fold(live.tempo.bpm, RANGES[range]) : null;
  const liveKey = keyText(live);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          value={mode}
          onChange={setMode}
          label={t.source}
          options={[
            { value: "file", label: t.modeFile },
            { value: "mic", label: t.modeMic },
          ]}
        />
        <Select
          size="sm"
          label={t.range}
          value={range}
          onChange={(v) => setRange(v as Range)}
          options={(Object.keys(RANGES) as Range[]).map((r) => ({ value: r, label: t[`range_${r}`] }))}
          containerClassName="w-52"
        />
      </div>

      {mode === "file" ? (
        <>
          <FileDrop c={c} accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.aif,.aiff,.webm,.mp4" multiple onFiles={addFiles} hint={t.dropHint} sample={sample} compact={tracks.length > 0} />

          {current && (
            <div className="panel space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-text-secondary" title={current.file.name}>
                    {current.file.name}
                  </p>
                  {current.status !== "done" ? (
                    <div className="mt-3 w-60 max-w-full">
                      {current.status === "error" ? <ErrorText msg={current.error} /> : <ProgressBar value={null} label={t.analysing} />}
                    </div>
                  ) : (
                    <div className="mt-1 flex flex-wrap items-end gap-x-8 gap-y-3" aria-live="polite">
                      <div>
                        <div className="text-5xl font-semibold leading-none tracking-tight tabular-nums text-text-primary" dir="ltr">
                          {cur ? fmtBpm(cur.bpm) : "--"}
                        </div>
                        <div className="mt-1 text-sm text-text-secondary">BPM</div>
                      </div>
                      <div>
                        <div className="text-3xl font-semibold leading-none text-text-primary" dir="ltr">
                          {curKey?.name ?? "--"}
                        </div>
                        <div className="mt-1 text-sm text-text-secondary" dir="ltr">
                          {curKey ? `${curKey.code} · ${keyStyle === "camelot" ? "Camelot" : "Open Key"}` : t.key}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                {current.status === "done" && cur && (
                  <CopyButton c={c} text={`${fmtBpm(cur.bpm)} BPM${curKey ? `, ${curKey.name} (${curKey.code})` : ""}`} />
                )}
              </div>

              {current.status === "done" && current.analysis && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <ChipGroup
                      label={t.timeFeel}
                      value={String(current.factor)}
                      onChange={(v) => setFactor(current.id, Number(v) as Factor)}
                      options={[
                        { value: "0.5", label: t.half },
                        { value: "1", label: t.asDetected },
                        { value: "2", label: t.double },
                      ]}
                      size="sm"
                    />
                    {current.analysis.tempo && (
                      <Badge variant={confTone(current.analysis.tempo.confidence)} size="sm">
                        {fmt(t.tempoConf, { level: confLabel(current.analysis.tempo.confidence) })}
                      </Badge>
                    )}
                    {curKey && (
                      <Badge variant={confTone(curKey.conf)} size="sm">
                        {fmt(t.keyConf, { level: confLabel(curKey.conf) })}
                      </Badge>
                    )}
                  </div>
                  <Waveform
                    peaks={current.analysis.peaks}
                    duration={current.analysis.duration}
                    markers={cur ? gridFor(current.analysis.tempo?.beats ?? [], cur.ratio) : []}
                    position={pos}
                    onSeek={(s) => {
                      setPos(s);
                      if (playing) void startPlay(s);
                    }}
                    label={t.waveform}
                  />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="primary" size="sm" onClick={() => (playing ? stopPlay() : startPlay(pos ?? 0))}>
                      {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                      {playing ? t.pause : t.playCheck}
                    </Button>
                    <Switch checked={clicks} onChange={setClicks} label={t.clickTrack} size="sm" />
                    <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                      {fmtTime(pos ?? 0)} / {fmtTime(current.analysis.duration)}
                    </span>
                  </div>
                  {curKey && Math.abs(curKey.tuning) >= 8 && <p className="text-[13px] text-text-secondary">{fmt(t.tuningNote, { cents: (curKey.tuning > 0 ? "+" : "") + curKey.tuning, hz: (440 * Math.pow(2, curKey.tuning / 1200)).toFixed(1) })}</p>}
                  {current.analysis.tempo && current.analysis.tempo.confidence < 0.4 && <p className="text-[13px] text-text-secondary">{t.lowConfHint}</p>}
                </>
              )}
            </div>
          )}

          {tracks.length > 1 && (
            <DataTable
              title={fmt(t.batchTitle, { done, total: tracks.length })}
              caption={t.batchCaption}
              rows={tracks}
              rowKey={(r) => r.id}
              onRowClick={(r) => setSel(r.id)}
              rowClassName={(r) => (r.id === sel ? "bg-brand-primary/10" : undefined)}
              dense
              actions={
                <>
                  <Button size="sm" variant="secondary" onClick={() => download(csv, "bpm-key-analysis.csv", "text/csv;charset=utf-8")} disabled={!done}>
                    <Download size={14} aria-hidden="true" />
                    CSV
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => { stopPlay(); setTracks([]); setSel(null); queue.current = []; }}>
                    <Trash2 size={14} aria-hidden="true" />
                    {c.clear}
                  </Button>
                </>
              }
              columns={[
                { key: "name", header: t.colFile, render: (r) => <span className="block max-w-56 truncate" title={r.file.name}>{r.file.name}</span> },
                { key: "bpm", header: "BPM", numeric: true, render: (r) => (r.status === "done" ? (shown(r) ? fmtBpm(shown(r)!.bpm) : "--") : r.status === "error" ? t.failed : t.waiting) },
                { key: "key", header: t.key, render: (r) => keyText(r.analysis)?.name ?? "" },
                { key: "code", header: keyStyle === "camelot" ? "Camelot" : "Open Key", render: (r) => keyText(r.analysis)?.code ?? "" },
                { key: "dur", header: t.colLength, numeric: true, render: (r) => (r.analysis ? fmtTime(r.analysis.duration) : "") },
              ]}
            />
          )}
        </>
      ) : (
        <div className="panel space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-text-secondary">{listening ? fmt(t.listeningFor, { s: Math.floor(elapsed) }) : t.micIntro}</p>
            {listening ? (
              <Button variant="secondary" onClick={stopMic}>
                <MicOff size={16} aria-hidden="true" />
                {t.stopListening}
              </Button>
            ) : (
              <Button variant="primary" onClick={startMic}>
                <Mic size={18} aria-hidden="true" />
                {t.startListening}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3" aria-live="polite">
            <div>
              <div className={cn("text-5xl font-semibold leading-none tabular-nums", liveBpm ? "text-text-primary" : "text-text-tertiary")} dir="ltr">
                {liveBpm ? fmtBpm(liveBpm) : "--"}
              </div>
              <div className="mt-1 text-sm text-text-secondary">BPM</div>
            </div>
            <div>
              <div className={cn("text-3xl font-semibold leading-none", liveKey ? "text-text-primary" : "text-text-tertiary")} dir="ltr">
                {liveKey?.name ?? "--"}
              </div>
              <div className="mt-1 text-sm text-text-secondary" dir="ltr">
                {liveKey ? liveKey.code : t.key}
              </div>
            </div>
            {live?.tempo && (
              <Badge variant={confTone(live.tempo.confidence)} size="sm">
                {fmt(t.tempoConf, { level: confLabel(live.tempo.confidence) })}
              </Badge>
            )}
          </div>
          {listening && elapsed < 5 && <ProgressBar value={elapsed / 5} label={t.warming} />}
          <p className="text-[13px] text-text-secondary">{t.micNote}</p>
        </div>
      )}

      <ErrorText msg={err} variant="panel" />

      <div className="panel flex flex-wrap items-center gap-3">
        <Button variant="secondary" onClick={tap} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}>
          {t.tap}
        </Button>
        <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">
          {tapBpm ? fmt(t.tapResult, { bpm: Math.round(tapBpm) }) : t.tapHint}
        </span>
        <a className="ms-auto text-sm font-medium text-brand-primary underline-offset-2 hover:underline" href={`/${typeof document !== "undefined" ? document.documentElement.lang || "en" : "en"}/tap-tempo/`}>
          {t.tapLink}
        </a>
      </div>

      <MoreOptions c={c}>
        <div className="max-w-sm">
          <Segmented
            value={keyStyle}
            onChange={setKeyStyle}
            label={t.keyNotation}
            showLabel
            options={[
              { value: "camelot", label: "Camelot (8A)" },
              { value: "open", label: "Open Key (1m)" },
            ]}
          />
        </div>
        <p className="text-[13px] text-text-secondary">{t.howNote}</p>
      </MoreOptions>
    </div>
  );
}
