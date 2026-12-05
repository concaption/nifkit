"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download, Mic, StopCircle } from "@/components/icons";
import { ErrorText, MoreOptions, Segmented, Stat, Stats, baseName, download, fmt, type ToolProps } from "./kit";
import { AudioSource, ProgressBar, useAudioFile } from "./_media/ui";
import { audioCtx, fmtTime, toMono, yieldNow, type Pcm } from "./_media/audio";
import { COLORMAPS, hann, lut, spectrumDb, topPeaks } from "./_media/fft";
import { noteName } from "./_media/gen";

type Spec = { frames: Float32Array[]; n: number; rate: number; hop: number; dur: number; avg: Float32Array };
type Scale = "log" | "linear";
const H = 480;
const ML = 56;
const MB = 26;

async function analyse(p: Pcm, n: number, onProgress: (f: number) => void): Promise<Spec> {
  const x = toMono(p);
  const maxCols = 3000;
  const hop = Math.max(Math.floor(n / 4), Math.ceil((x.length - n) / maxCols));
  const win = hann(n);
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  const frames: Float32Array[] = [];
  const pow = new Float64Array(n / 2);
  const count = Math.max(1, Math.floor((x.length - n) / hop) + 1);
  for (let i = 0; i < count; i++) {
    const out = new Float32Array(n / 2);
    spectrumDb(x, i * hop, win, re, im, out);
    frames.push(out);
    for (let k = 0; k < out.length; k++) pow[k] += Math.pow(10, out[k] / 10);
    if (i % 200 === 199) {
      onProgress(i / count);
      await yieldNow();
    }
  }
  const avg = new Float32Array(n / 2);
  for (let k = 0; k < avg.length; k++) avg[k] = 10 * Math.log10(pow[k] / count + 1e-24);
  return { frames, n, rate: p.rate, hop, dur: x.length / p.rate, avg };
}

const hzLabel = (f: number) => (f >= 1000 ? `${+(f / 1000).toFixed(1)}k` : `${Math.round(f)}`);

function render(cv: HTMLCanvasElement, s: Spec, o: { scale: Scale; maxF: number; range: number; map: string }) {
  const cols = s.frames.length;
  const W = Math.max(300, Math.min(3000, cols));
  cv.width = W + ML;
  cv.height = H + MB;
  const x = cv.getContext("2d")!;
  x.fillStyle = "#0b0b10";
  x.fillRect(0, 0, cv.width, cv.height);
  const img = x.createImageData(W, H);
  const L = lut(o.map);
  const binHz = s.rate / s.n;
  const lo = 20;
  const fAt = (row: number) => {
    const y = 1 - row / (H - 1);
    return o.scale === "log" ? lo * Math.pow(o.maxF / lo, y) : y * o.maxF;
  };
  const bins = Array.from({ length: H }, (_, r) => fAt(r) / binHz);
  const top = 0;
  for (let c = 0; c < W; c++) {
    const fr = s.frames[Math.min(cols - 1, Math.floor((c * cols) / W))];
    for (let r = 0; r < H; r++) {
      const b = bins[r];
      const i = Math.floor(b);
      const f = b - i;
      const v = (fr[i] ?? -200) * (1 - f) + (fr[i + 1] ?? -200) * f;
      const lvl = Math.max(0, Math.min(255, Math.round(((v - top + o.range) / o.range) * 255)));
      const p = (r * W + c) * 4;
      img.data[p] = L[lvl * 3];
      img.data[p + 1] = L[lvl * 3 + 1];
      img.data[p + 2] = L[lvl * 3 + 2];
      img.data[p + 3] = 255;
    }
  }
  x.putImageData(img, ML, 0);
  x.fillStyle = "#d4d4d8";
  x.font = "11px system-ui, sans-serif";
  x.textBaseline = "middle";
  const ticks = o.scale === "log" ? [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000] : Array.from({ length: 6 }, (_, i) => (o.maxF * i) / 5);
  for (const f of ticks) {
    if (f > o.maxF || (o.scale === "log" && f < lo)) continue;
    const y = o.scale === "log" ? (1 - Math.log(f / lo) / Math.log(o.maxF / lo)) * (H - 1) : (1 - f / o.maxF) * (H - 1);
    x.fillRect(ML - 5, y, 5, 1);
    x.fillText(hzLabel(f), 6, Math.max(6, Math.min(H - 6, y)));
  }
  x.textBaseline = "alphabetic";
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = (s.dur * i) / steps;
    const px = ML + (W * i) / steps;
    x.fillRect(Math.min(px, cv.width - 1), H, 1, 4);
    const label = fmtTime(t, 1);
    const w = x.measureText(label).width;
    x.fillText(label, Math.max(ML, Math.min(cv.width - w - 2, px - w / 2)), H + 18);
  }
}

function Peaks({ list, t }: { list: { f: number; db: number }[]; t: Record<string, string> }) {
  if (!list.length) return null;
  return (
    <Stats>
      <Stat label={t.dominant} value={<span dir="ltr">{list[0].f.toFixed(1)} Hz</span>} hint={<span dir="ltr">{noteName(list[0].f)}</span>} />
      {list.slice(1, 4).map((p, i) => (
        <Stat key={i} label={fmt(t.peakN, { n: i + 2 })} value={<span dir="ltr">{p.f.toFixed(1)} Hz</span>} hint={<span dir="ltr">{noteName(p.f)}</span>} />
      ))}
    </Stats>
  );
}

function FileMode({ t, c }: { t: Record<string, string>; c: Record<string, string> }) {
  const a = useAudioFile();
  const [n, setN] = useState("2048");
  const [scale, setScale] = useState<Scale>("log");
  const [maxF, setMaxF] = useState("nyq");
  const [range, setRange] = useState(90);
  const [map, setMap] = useState("magma");
  const [spec, setSpec] = useState<Spec | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [pick, setPick] = useState<{ t: number; f: number; peaks: { f: number; db: number }[] } | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!a.pcm) return setSpec(null);
    let live = true;
    setProg(0);
    setPick(null);
    analyse(a.pcm, +n, (x) => live && setProg(x)).then((s) => {
      if (!live) return;
      setSpec(s);
      setProg(null);
    });
    return () => {
      live = false;
    };
  }, [a.pcm, n]);
  const nyq = spec ? spec.rate / 2 : 22050;
  const mf = maxF === "nyq" ? nyq : Math.min(nyq, +maxF);
  useEffect(() => {
    if (spec && cv.current) render(cv.current, spec, { scale, maxF: mf, range, map });
  }, [spec, scale, mf, range, map]);
  const overall = spec ? topPeaks(spec.avg, spec.rate, spec.n) : [];

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const el = cv.current;
    if (!el || !spec) return;
    const r = el.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * el.width - ML;
    const py = ((e.clientY - r.top) / r.height) * el.height;
    const W = el.width - ML;
    if (px < 0 || py > H) return;
    const y = 1 - py / (H - 1);
    const f = scale === "log" ? 20 * Math.pow(mf / 20, y) : y * mf;
    const col = Math.min(spec.frames.length - 1, Math.floor((px / W) * spec.frames.length));
    setPick({ t: (col * spec.hop + spec.n / 2) / spec.rate, f, peaks: topPeaks(spec.frames[col], spec.rate, spec.n, 3) });
  };

  return (
    <div className="space-y-4">
      <AudioSource a={a} t={t} c={c} />
      {a.pcm && (
        <div className="panel flex flex-wrap items-end gap-4">
          <div>
            <span className="label">{t.scale}</span>
            <Segmented
              label={t.scale}
              value={scale}
              onChange={setScale}
              options={[
                { value: "log", label: t.logScale },
                { value: "linear", label: t.linearScale },
              ]}
            />
          </div>
          <Select label={t.colors} value={map} onChange={setMap} containerClassName="w-36" options={COLORMAPS.map((x) => ({ value: x, label: t["map_" + x] ?? x }))} />
          <MoreOptions c={c} className="w-full">
          <Select label={t.resolution} value={n} onChange={setN} containerClassName="w-44" options={["512", "1024", "2048", "4096", "8192"].map((x) => ({ value: x, label: `FFT ${x}` }))} />
            <Select label={t.maxFreq} value={maxF} onChange={setMaxF} containerClassName="w-40" options={[{ value: "nyq", label: t.full }, ...["16000", "8000", "4000", "2000", "1000"].map((x) => ({ value: x, label: `${+x / 1000} kHz` }))]} />
            <div className="min-w-48 flex-1">
              <Slider label={t.range} value={range} onChange={setRange} min={40} max={140} step={5} showValue formatValue={(x) => `${x} dB`} thumbLabel={t.range} />
            </div>
          </MoreOptions>
        </div>
      )}
      {prog != null && <ProgressBar value={prog} label={t.analysing} />}
      {spec && (
        <div className="panel space-y-3">
          <div className="overflow-x-auto rounded-xl border border-border" dir="ltr">
            <canvas ref={cv} onClick={onClick} className="block h-auto w-full min-w-[640px] cursor-crosshair" role="img" aria-label={t.result} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-text-tertiary">
              {pick ? (
                <span dir="ltr" className="tabular-nums">
                  {fmt(t.pointer, { t: fmtTime(pick.t), f: Math.round(pick.f), note: noteName(pick.f) })}
                  {pick.peaks[0] && ` · ${fmt(t.strongestHere, { f: pick.peaks[0].f.toFixed(1), note: noteName(pick.peaks[0].f) })}`}
                </span>
              ) : (
                t.clickHint
              )}
            </p>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => cv.current?.toBlob((b) => b && download(b, `${baseName(a.file?.name ?? "audio")}-spectrogram.png`))}>
              <Download size={14} aria-hidden="true" />
              PNG
            </Button>
          </div>
          <Peaks list={overall} t={t} />
        </div>
      )}
    </div>
  );
}

function MicMode({ t }: { t: Record<string, string> }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<{ f: number; db: number }[]>([]);
  const [map, setMap] = useState("magma");
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => () => stopRef.current(), []);

  async function start() {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = audioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 4096;
      an.smoothingTimeConstant = 0;
      an.minDecibels = -110;
      an.maxDecibels = -20;
      src.connect(an);
      const bins = new Uint8Array(an.frequencyBinCount);
      const dbs = new Float32Array(an.frequencyBinCount);
      const L = lut(map);
      const el = cv.current!;
      el.width = 900;
      el.height = 360;
      const x = el.getContext("2d")!;
      x.fillStyle = "#0b0b10";
      x.fillRect(0, 0, el.width, el.height);
      const maxF = Math.min(ctx.sampleRate / 2, 12000);
      let raf = 0;
      let frame = 0;
      const draw = () => {
        an.getByteFrequencyData(bins);
        x.drawImage(el, -2, 0);
        const col = x.createImageData(2, el.height);
        for (let r = 0; r < el.height; r++) {
          const f = 40 * Math.pow(maxF / 40, 1 - r / (el.height - 1));
          const v = bins[Math.min(bins.length - 1, Math.round((f / (ctx.sampleRate / 2)) * bins.length))];
          for (let k = 0; k < 2; k++) {
            const p = (r * 2 + k) * 4;
            col.data[p] = L[v * 3];
            col.data[p + 1] = L[v * 3 + 1];
            col.data[p + 2] = L[v * 3 + 2];
            col.data[p + 3] = 255;
          }
        }
        x.putImageData(col, el.width - 2, 0);
        if (++frame % 6 === 0) {
          an.getFloatFrequencyData(dbs);
          const pk = topPeaks(dbs, ctx.sampleRate, an.fftSize, 3, 50);
          setPeaks(pk.length && pk[0].db > -85 ? pk : []);
        }
        raf = requestAnimationFrame(draw);
      };
      draw();
      setOn(true);
      stopRef.current = () => {
        cancelAnimationFrame(raf);
        src.disconnect();
        stream.getTracks().forEach((tr) => tr.stop());
        setOn(false);
      };
    } catch {
      setErr(t.micDenied);
    }
  }
  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <Button variant="primary" className="gap-1.5" onClick={on ? () => stopRef.current() : start}>
          {on ? <StopCircle size={15} aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
          {on ? t.stop : t.startMic}
        </Button>
        <Select label={t.colors} value={map} onChange={setMap} containerClassName="w-36" options={COLORMAPS.map((x) => ({ value: x, label: t["map_" + x] ?? x }))} />
        <p className="w-full text-xs text-text-tertiary">{t.micNote}</p>
      </div>
      <ErrorText msg={err} />
      <div className="overflow-hidden rounded-xl border border-border" dir="ltr">
        <canvas ref={cv} className="block h-auto w-full bg-[#0b0b10]" width={900} height={360} role="img" aria-label={t.result} />
      </div>
      {on && <Peaks list={peaks} t={t} />}
    </div>
  );
}

export default function AudioSpectrogram({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"file" | "mic">("file");
  return (
    <div className="space-y-4">
      <Segmented
        label={t.source}
        value={mode}
        onChange={setMode}
        options={[
          { value: "file", label: t.fromFile },
          { value: "mic", label: t.fromMic },
        ]}
      />
      {mode === "file" ? <FileMode t={t} c={c} /> : <MicMode t={t} />}
    </div>
  );
}
