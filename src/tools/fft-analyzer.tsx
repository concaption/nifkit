"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Mic, MicOff } from "@/components/icons";
import { Check, Controls, DownloadButton, ErrorText, FileDrop, Panel, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { Plot, type Pt } from "./eng-plot";
import { num } from "./_eng-control-signals/complex";
import { type WindowName, WINDOWS, findPeaks, spectrum } from "./_eng-control-signals/fft";
import { compileReal } from "./_eng-control-signals/parse";
import { DataTable, errMsg } from "./_eng-control-signals/ui";

type Source = "formula" | "csv" | "mic";

/** Rows of numbers from pasted text or a CSV file (header lines and text cells are skipped). */
function parseTable(text: string): number[][] {
  const rows: number[][] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(/[,;\t ]+/).filter(Boolean);
    if (!cells.length) continue;
    const v = cells.map(Number);
    if (v.every(Number.isFinite)) rows.push(v);
  }
  return rows;
}

const SAMPLE_CSV = (() => {
  const fs = 500;
  const lines = ["time,signal"];
  for (let i = 0; i < 512; i++) {
    const t = i / fs;
    lines.push(`${t.toFixed(5)},${(Math.sin(2 * Math.PI * 40 * t) + 0.4 * Math.sin(2 * Math.PI * 95 * t) + 0.2 * Math.cos(2 * Math.PI * 150 * t)).toFixed(6)}`);
  }
  return lines.join("\n");
})();

export default function FftAnalyzer({ t, c }: ToolProps) {
  const [src, setSrc] = useState<Source>("formula");
  const [expr, setExpr] = useState("sin(2pi 50t) + 0.5sin(2pi 120t)");
  const [fsF, setFsF] = useState<number | null>(1000);
  const [nF, setNF] = useState<number | null>(1000);
  const [noise, setNoise] = useState<number | null>(0);
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [fileInfo, setFileInfo] = useState<string | null>(null);
  const [col, setCol] = useState("1");
  const [timeCol, setTimeCol] = useState(true);
  const [fsC, setFsC] = useState<number | null>(500);
  const [win, setWin] = useState<WindowName>("hann");
  const [scale, setScale] = useState<"db" | "lin">("db");
  const [dc, setDc] = useState(true);
  const [pad, setPad] = useState("1");
  const [logF, setLogF] = useState(false);
  // Microphone
  const [micOn, setMicOn] = useState(false);
  const [micErr, setMicErr] = useState<string | null>(null);
  const [micData, setMicData] = useState<{ x: Float32Array; fs: number } | null>(null);
  const micRef = useRef<{ ctx: AudioContext; stream: MediaStream; raf: number } | null>(null);

  const stopMic = () => {
    const m = micRef.current;
    if (!m) return;
    cancelAnimationFrame(m.raf);
    m.stream.getTracks().forEach((tr) => tr.stop());
    m.ctx.close().catch(() => {});
    micRef.current = null;
    setMicOn(false);
  };
  useEffect(() => () => stopMic(), []);

  const startMic = async () => {
    setMicErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const ctx = new AudioContext();
      const node = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 8192;
      node.connect(an);
      const buf = new Float32Array(an.fftSize);
      let last = 0;
      const tick = (now: number) => {
        if (now - last > 120) {
          an.getFloatTimeDomainData(buf);
          setMicData({ x: buf.slice(), fs: ctx.sampleRate });
          last = now;
        }
        if (micRef.current) micRef.current.raf = requestAnimationFrame(tick);
      };
      micRef.current = { ctx, stream, raf: requestAnimationFrame(tick) };
      setMicOn(true);
    } catch {
      setMicErr(t.micDenied);
    }
  };

  const table = useMemo(() => (src === "csv" ? parseTable(csvText) : []), [src, csvText]);
  const nCols = table.length ? Math.max(...table.map((r) => r.length)) : 0;

  const input = useMemo((): { x: ArrayLike<number>; fs: number; err?: string } | null => {
    if (src === "formula") {
      const fs = fsF && fsF > 0 ? fsF : 1000, n = Math.min(262144, Math.max(8, Math.round(nF ?? 1024)));
      try {
        const f = compileReal(expr, ["t", "n"], { fs });
        const amp = noise ?? 0;
        const x = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          // Box-Muller white noise
          const g = amp ? Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()) : 0;
          x[i] = f([i / fs, i]) + amp * g;
        }
        if (!x.every(Number.isFinite)) return { x: [], fs, err: t.notFinite };
        return { x, fs };
      } catch (e) {
        return { x: [], fs, err: errMsg(e, t) };
      }
    }
    if (src === "csv") {
      if (table.length < 4) return { x: [], fs: 1, err: t.csvShort };
      const ci = Math.min(nCols - 1, Math.max(0, Number(col)));
      const useTime = timeCol && nCols > 1;
      const ys = table.map((r) => r[useTime ? ci : Math.min(ci, r.length - 1)] ?? NaN).filter(Number.isFinite);
      let fs = fsC && fsC > 0 ? fsC : 1;
      if (useTime) {
        const dt = (table[table.length - 1][0] - table[0][0]) / (table.length - 1);
        if (dt > 0) fs = 1 / dt;
      }
      return { x: ys, fs };
    }
    return micData ? { x: micData.x, fs: micData.fs } : null;
  }, [src, expr, fsF, nF, noise, table, nCols, col, timeCol, fsC, micData, t]);

  const result = useMemo(() => {
    if (!input || input.err || input.x.length < 4) return null;
    const sp = spectrum(input.x, input.fs, win, { removeDc: dc, zeroPad: Number(pad) });
    const peaks = findPeaks(sp, 8, 70);
    const n = input.x.length;
    let rms = 0;
    for (let i = 0; i < n; i++) rms += input.x[i] * input.x[i];
    rms = Math.sqrt(rms / n);
    const step = Math.max(1, Math.floor(n / 2000));
    const time: Pt[] = [];
    for (let i = 0; i < n; i += step) time.push([i / input.fs, input.x[i]]);
    return { sp, peaks, rms, time, n };
  }, [input, win, dc, pad]);

  const specPts: Pt[] = useMemo(() => {
    if (!result) return [];
    const { f, db, amp } = result.sp;
    const out: Pt[] = [];
    const step = Math.max(1, Math.floor(f.length / 4000));
    for (let k = logF ? 1 : 0; k < f.length; k += step) out.push([f[k], scale === "db" ? db[k] : amp[k]]);
    return out;
  }, [result, scale, logF]);

  const csv = result ? ["frequency_hz,amplitude,amplitude_db,phase_deg", ...result.sp.f.map((f, i) => `${f},${result.sp.amp[i]},${result.sp.db[i]},${result.sp.phase[i]}`)].join("\n") : "";
  const maxDb = result ? Math.max(...result.sp.db) : 0;

  return (
    <div className="space-y-4">
      <Segmented
        label={t.source}
        value={src}
        onChange={(v) => {
          if (v !== "mic") stopMic();
          setSrc(v);
        }}
        options={[
          { value: "formula", label: t.srcFormula },
          { value: "csv", label: t.srcCsv },
          { value: "mic", label: t.srcMic },
        ]}
      />
      {src === "formula" && (
        <Controls>
          <div className="min-w-64 flex-[2]">
            <Input label="x(t) =" value={expr} onChange={(e) => setExpr(e.target.value)} dir="ltr" spellCheck={false} className="font-mono" />
            <p className="mt-1 text-xs text-text-tertiary">{t.formulaHint}</p>
          </div>
          <div className="w-36">
            <NumberField label={t.fs} value={fsF} onChange={setFsF} min={1} step={100} suffix="Hz" />
          </div>
          <div className="w-36">
            <NumberField label={t.samples} value={nF} onChange={setNF} min={8} max={262144} step={256} />
          </div>
          <div className="w-36">
            <NumberField label={t.noise} value={noise} onChange={setNoise} min={0} step={0.1} />
          </div>
        </Controls>
      )}
      {src === "csv" && (
        <Panel className="space-y-3">
          <FileDrop
            c={c}
            compact
            accept=".csv,.txt,.tsv,text/csv,text/plain"
            hint={t.csvHint}
            onFiles={async (fs) => {
              const f = fs[0];
              setCsvText(await f.text());
              setFileInfo(`${f.name} · ${formatBytes(f.size)}`);
            }}
          />
          {fileInfo && <p className="text-xs text-text-secondary" dir="auto">{fileInfo}</p>}
          <textarea className="code-field h-40" value={csvText} onChange={(e) => { setCsvText(e.target.value); setFileInfo(null); }} spellCheck={false} dir="ltr" aria-label={t.samplesText} />
          <div className="flex flex-wrap items-end gap-4">
            {nCols > 1 && <Select label={t.column} size="md" containerClassName="w-40" value={col} onChange={setCol} options={Array.from({ length: nCols }, (_, i) => ({ value: String(i), label: fmt(t.colN, { n: i + 1 }) }))} />}
            {nCols > 1 && <Check label={t.timeCol} v={timeCol} set={setTimeCol} />}
            {!(timeCol && nCols > 1) && (
              <div className="w-36">
                <NumberField label={t.fs} value={fsC} onChange={setFsC} min={0.000001} step={100} suffix="Hz" />
              </div>
            )}
          </div>
        </Panel>
      )}
      {src === "mic" && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant={micOn ? "secondary" : "primary"} onClick={() => (micOn ? stopMic() : startMic())}>
              {micOn ? <MicOff size={16} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
              {micOn ? t.micStop : t.micStart}
            </Button>
            {micOn && <span className="text-sm text-semantic-success">{t.micLive}</span>}
          </div>
          <p className="text-xs text-text-tertiary">{t.micNote}</p>
          <ErrorText msg={micErr} />
        </Panel>
      )}
      <Controls>
        <Select label={t.window} size="md" containerClassName="w-40" value={win} onChange={(v) => setWin(v as WindowName)} options={WINDOWS.map((w) => ({ value: w, label: t["win_" + w] }))} />
        <Segmented label={t.scale} showLabel value={scale} onChange={setScale} options={[{ value: "db", label: "dB" }, { value: "lin", label: t.linear }]} />
        <Select label={t.zeroPad} size="md" containerClassName="w-36" value={pad} onChange={setPad} options={[{ value: "1", label: t.none }, { value: "2", label: "2×" }, { value: "4", label: "4×" }, { value: "8", label: "8×" }]} />
        <Check label={t.removeDc} v={dc} set={setDc} />
        <Check label={t.logFreq} v={logF} set={setLogF} />
      </Controls>
      {input?.err && <ErrorText msg={input.err} />}
      {src === "mic" && !micData && !micErr && <p className="text-sm text-text-secondary">{t.micIdle}</p>}

      {result && input && (
        <>
          <Stats>
            <Stat label={t.fs} value={<span dir="ltr">{num(input.fs)} Hz</span>} hint={<span dir="ltr">{fmt(t.nyq, { f: num(input.fs / 2) })}</span>} />
            <Stat label={t.samples} value={<span dir="ltr">{result.n}</span>} hint={<span dir="ltr">{fmt(t.duration, { d: num(result.n / input.fs) })}</span>} />
            <Stat label={t.resolution} value={<span dir="ltr">{num(input.fs / result.n)} Hz</span>} hint={<span dir="ltr">{fmt(t.binSpacing, { b: num(result.sp.df), n: result.sp.nfft })}</span>} />
            <Stat label={t.peak} value={<span dir="ltr">{result.peaks[0] ? `${num(result.peaks[0].f)} Hz` : "-"}</span>} hint={<span dir="ltr">RMS {num(result.rms)}</span>} live={src === "mic"} />
          </Stats>
          <Panel className="space-y-2">
            <h2 className="text-sm font-medium text-text-primary">{t.spectrum}</h2>
            <Plot
              height={320}
              xLog={logF}
              xLabel={t.freq}
              yLabel={scale === "db" ? t.ampDb : t.amp}
              yDomain={scale === "db" ? [Math.max(maxDb - 120, Math.min(...result.sp.db)) - 5, maxDb + 5] : undefined}
              series={[{ points: specPts, width: 1.5, area: scale === "lin" }]}
              markers={result.peaks.slice(0, 5).map((p) => ({ x: p.f, y: scale === "db" ? p.db : p.amp, label: `${num(p.f, 4)} Hz`, color: "#ef4444" }))}
              exportName="fft-spectrum"
            />
          </Panel>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel className="space-y-2">
              <h2 className="text-sm font-medium text-text-primary">{t.timeSignal}</h2>
              <Plot height={220} xLabel={t.time} series={[{ points: result.time, width: 1.2, color: "#0ea5e9" }]} exportName="fft-time" />
            </Panel>
            <Panel className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-medium text-text-primary">{t.peaks}</h2>
                <DownloadButton data={csv} filename="spectrum.csv" type="text/csv" c={c} label={t.downloadCsv} />
              </div>
              <DataTable head={[t.freq, t.amp, "dB"]} rows={result.peaks.map((p) => [num(p.f, 6), num(p.amp), num(p.db)])} />
              <p className="text-xs text-text-tertiary">{t.peakNote}</p>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
