"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, Panel, baseName, fmt, type ToolProps } from "./kit";
import { audioCtx, fmtTime, fromBuffer, peak, seconds, toBuffer, type Pcm } from "./_media/audio";
import { AudioResult, AudioSource, PlayButton, Waveform, useAudioFile } from "./_media/ui";
import { BANDS, PRESETS, buildChain, response, safePreamp, setChain, type Chain, type Gains } from "./_media-2/eq";
import { VSlider } from "./_media-2/ui";

const label = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));
const RANGE = 12;

/** Frequency response curve on a log axis, redrawn when gains change. */
function Curve({ gains, pre, t }: { gains: Gains; pre: number; t: Record<string, string> }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = cv.current;
    if (!c || !w) return;
    const H = 120;
    const dpr = window.devicePixelRatio || 1;
    c.width = w * dpr;
    c.height = H * dpr;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.max(64, Math.floor(w));
    const freqs = new Float32Array(n);
    for (let i = 0; i < n; i++) freqs[i] = 20 * Math.pow(1000, i / (n - 1));
    const db = response(audioCtx(), gains, pre, freqs);
    const st = getComputedStyle(c);
    g.clearRect(0, 0, w, H);
    const y = (d: number) => H / 2 - (d / (RANGE + 6)) * (H / 2 - 4);
    g.strokeStyle = st.borderColor;
    g.lineWidth = 1;
    for (const d of [-12, -6, 0, 6, 12]) {
      g.globalAlpha = d === 0 ? 0.9 : 0.4;
      g.beginPath();
      g.moveTo(0, y(d));
      g.lineTo(w, y(d));
      g.stroke();
    }
    g.globalAlpha = 1;
    g.strokeStyle = st.color;
    g.lineWidth = 2;
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * w;
      if (i) g.lineTo(x, y(db[i]));
      else g.moveTo(x, y(db[i]));
    }
    g.stroke();
    g.globalAlpha = 0.12;
    g.fillStyle = st.color;
    g.lineTo(w, y(0));
    g.lineTo(0, y(0));
    g.fill();
    g.globalAlpha = 1;
  }, [gains, pre, w]);
  return (
    <div ref={wrap} dir="ltr" className="overflow-hidden rounded-xl border border-border bg-surface-section text-brand-primary">
      <canvas ref={cv} role="img" aria-label={t.curve} className="block w-full border-border" style={{ height: 120 }} />
    </div>
  );
}

export default function AudioEqualizer({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [gains, setGains] = useState<Gains>(PRESETS.flat);
  const [preset, setPreset] = useState("flat");
  const [pre, setPre] = useState(0);
  const [bypass, setBypass] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState<number | null>(null);
  const [out, setOut] = useState<Pcm | null>(null);
  const [rendering, setRendering] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef<{ src: AudioBufferSourceNode; chain: Chain; t0: number; from: number } | null>(null);
  const raf = useRef(0);
  const buf = useMemo(() => (a.pcm ? toBuffer(a.pcm) : null), [a.pcm]);

  const eff = useMemo(() => (bypass ? PRESETS.flat : gains), [bypass, gains]);
  const effPre = bypass ? 0 : pre;

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    const l = live.current;
    if (l) {
      l.src.onended = null;
      try {
        l.src.stop();
      } catch {
        /* not started */
      }
      l.src.disconnect();
      l.chain.output.disconnect();
    }
    live.current = null;
    setPlaying(false);
  }, []);
  const play = useCallback(
    (from: number) => {
      stop();
      if (!buf) return;
      const ctx = audioCtx();
      const chain = buildChain(ctx, eff, effPre);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(chain.input);
      chain.output.connect(ctx.destination);
      const start = Math.max(0, Math.min(from, buf.duration - 0.01));
      src.start(0, start);
      live.current = { src, chain, t0: ctx.currentTime, from: start };
      setPlaying(true);
      const tick = () => {
        const l = live.current;
        if (!l) return;
        setPos(Math.min(buf.duration, l.from + (ctx.currentTime - l.t0)));
        raf.current = requestAnimationFrame(tick);
      };
      tick();
      src.onended = () => {
        cancelAnimationFrame(raf.current);
        live.current = null;
        setPlaying(false);
        setPos(0);
      };
    },
    [buf, eff, effPre, stop],
  );
  // Live changes while playing.
  useEffect(() => {
    if (live.current) setChain(live.current.chain, eff, effPre, audioCtx());
  }, [eff, effPre]);
  useEffect(() => {
    stop();
    setPos(null);
    setOut(null);
  }, [buf, stop]);
  useEffect(() => stop, [stop]);
  useEffect(() => setOut(null), [gains, pre]);

  async function render() {
    if (!a.pcm) return;
    setRendering(true);
    setErr(null);
    try {
      const p = a.pcm;
      const off = new OfflineAudioContext(p.ch.length, p.ch[0].length, p.rate);
      const chain = buildChain(off, gains, pre);
      const src = off.createBufferSource();
      src.buffer = toBuffer(p);
      src.connect(chain.input);
      chain.output.connect(off.destination);
      src.start();
      setOut(fromBuffer(await off.startRendering()));
    } catch {
      setErr(c.error);
    }
    setRendering(false);
  }

  const applyPreset = (k: string) => {
    setPreset(k);
    setGains(PRESETS[k]);
    setPre(safePreamp(PRESETS[k]));
  };
  const clip = out ? peak(out) : 0;

  if (!a.pcm) return <AudioSource a={a} t={t} c={c} />;

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="min-w-0 truncate font-medium text-text-primary" dir="auto">
            {a.file?.name}
          </span>
          <Button size="sm" variant="secondary" onClick={a.reset}>
            {c.change}
          </Button>
        </div>
        <Waveform pcm={a.pcm} playhead={pos} onSeek={(x) => (playing ? play(x) : setPos(x))} label={t.original} height={80} />
        <div className="flex flex-wrap items-center gap-3">
          <PlayButton t={t} playing={playing} onPlay={() => play(pos ?? 0)} onStop={stop} />
          <Check label={t.bypass} v={bypass} set={setBypass} />
          <span className="text-sm text-text-secondary tabular-nums" dir="ltr">
            {fmtTime(pos ?? 0)} / {fmtTime(seconds(a.pcm))}
          </span>
        </div>
      </Panel>

      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label={t.preset}
            value={preset}
            onChange={applyPreset}
            containerClassName="w-52"
            options={[...Object.keys(PRESETS).map((k) => ({ value: k, label: t["pr_" + k] })), ...(preset === "custom" ? [{ value: "custom", label: t.pr_custom }] : [])]}
          />
          <Button variant="ghost" className="gap-1.5" onClick={() => applyPreset("flat")}>
            <RotateCcw size={15} aria-hidden="true" />
            {t.reset}
          </Button>
        </div>
        <Curve gains={eff} pre={effPre} t={t} />
        <div className="overflow-x-auto" dir="ltr">
          <div className="grid min-w-[520px] grid-cols-10 gap-1">
            {BANDS.map((f, i) => (
              <div key={f} className="flex flex-col items-center gap-1.5">
                <span className="text-[11px] text-text-secondary tabular-nums">{gains[i] > 0 ? `+${gains[i]}` : gains[i]}</span>
                <VSlider
                  value={gains[i]}
                  min={-RANGE}
                  max={RANGE}
                  step={0.5}
                  label={fmt(t.bandLabel, { f: label(f) })}
                  valueText={`${gains[i]} dB`}
                  onChange={(v) => {
                    setGains((g) => g.map((x, j) => (j === i ? v : x)));
                    setPreset("custom");
                  }}
                />
                <span className="text-[11px] font-medium text-text-tertiary tabular-nums">{label(f)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1">
            <Slider label={t.preamp} value={pre} onChange={setPre} min={-12} max={12} step={0.5} showValue formatValue={(v) => `${v > 0 ? "+" : ""}${v} dB`} thumbLabel={t.preamp} />
          </div>
          <Button size="sm" variant="ghost" onClick={() => setPre(safePreamp(gains))}>
            {t.autoPreamp}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
      </Panel>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" isLoading={rendering} onClick={render}>
          {t.renderEq}
        </Button>
        <ErrorText msg={err} />
      </div>
      {out && (
        <>
          {clip > 1 && <p className="text-sm text-semantic-warning">{fmt(t.clipping, { db: (20 * Math.log10(clip)).toFixed(1) })}</p>}
          <AudioResult pcm={out} t={t} c={c} name={`${baseName(a.file!.name)}-eq`} defaultFormat="mp3-192" />
        </>
      )}
    </div>
  );
}
