"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Play, StopCircle, Volume2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Panel, Segmented, type ToolProps } from "./kit";

type Signal = "tone" | "pink" | "voice";
type Job = { id: string; stop: () => void };

/** Pink noise (Paul Kellet's filter) as a looping buffer. */
function pinkBuffer(ctx: AudioContext, seconds = 2) {
  const n = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  const rnd = new Uint32Array(n);
  crypto.getRandomValues(rnd);
  let b0 = 0,
    b1 = 0,
    b2 = 0,
    b3 = 0,
    b4 = 0,
    b5 = 0,
    b6 = 0;
  for (let i = 0; i < n; i++) {
    const w = (rnd[i] / 0xffffffff) * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856;
    b4 = 0.55 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.016898;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  return buf;
}

/** A short spoken-like chirp pattern: three pitched pulses, so each channel is easy to recognise. */
function pulses(ctx: AudioContext, out: AudioNode, base: number, at: number) {
  for (let i = 0; i < 3; i++) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = base * [1, 1.25, 1.5][i];
    const t0 = at + i * 0.22;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.9, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    o.connect(g).connect(out);
    o.start(t0);
    o.stop(t0 + 0.2);
  }
}

export default function SpeakerTest({ t }: ToolProps) {
  const [signal, setSignal] = useState<Signal>("voice");
  const [freq, setFreq] = useState("440");
  const [vol, setVol] = useState(50);
  const [job, setJob] = useState<Job | null>(null);
  const [sweepHz, setSweepHz] = useState<number | null>(null);
  const [phase, setPhase] = useState<"in" | "out" | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const master = useRef<GainNode | null>(null);

  const ctx = () => {
    if (!ctxRef.current || ctxRef.current.state === "closed") {
      ctxRef.current = new AudioContext();
      master.current = ctxRef.current.createGain();
      master.current.connect(ctxRef.current.destination);
    }
    void ctxRef.current.resume();
    master.current!.gain.value = (vol / 100) ** 2;
    return ctxRef.current;
  };
  useEffect(() => {
    if (master.current) master.current.gain.value = (vol / 100) ** 2;
  }, [vol]);
  useEffect(() => () => void ctxRef.current?.close(), []);

  const stop = () => {
    job?.stop();
    setJob(null);
    setSweepHz(null);
    setPhase(null);
  };

  /** Play on one side: pan -1 left, 0 both, 1 right. */
  const channel = (id: string, pan: number) => {
    job?.stop();
    const c = ctx();
    const p = c.createStereoPanner();
    p.pan.value = pan;
    p.connect(master.current!);
    const nodes: AudioScheduledSourceNode[] = [];
    let timer = 0;
    if (signal === "tone") {
      const o = c.createOscillator();
      o.frequency.value = +freq;
      const g = c.createGain();
      g.gain.value = 0.5;
      o.connect(g).connect(p);
      o.start();
      nodes.push(o);
    } else if (signal === "pink") {
      const s = c.createBufferSource();
      s.buffer = pinkBuffer(c);
      s.loop = true;
      s.connect(p);
      s.start();
      nodes.push(s);
    } else {
      const base = pan < 0 ? 330 : pan > 0 ? 495 : 410;
      const go = () => pulses(c, p, base, c.currentTime + 0.05);
      go();
      timer = window.setInterval(go, 1200);
    }
    const auto = window.setTimeout(() => stopJob(), signal === "voice" ? 6000 : 8000);
    const stopJob = () => {
      clearInterval(timer);
      clearTimeout(auto);
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      p.disconnect();
      setJob((j) => (j?.id === id ? null : j));
    };
    setJob({ id, stop: stopJob });
    setSweepHz(null);
    setPhase(null);
  };

  /** Log sweep from 20 Hz to 20 kHz over 20 s, both channels. */
  const sweep = () => {
    job?.stop();
    const c = ctx();
    const o = c.createOscillator();
    const g = c.createGain();
    g.gain.value = 0.4;
    o.connect(g).connect(master.current!);
    const dur = 20;
    const t0 = c.currentTime + 0.05;
    o.frequency.setValueAtTime(20, t0);
    o.frequency.exponentialRampToValueAtTime(20000, t0 + dur);
    o.start(t0);
    o.stop(t0 + dur);
    let raf = 0;
    const tick = () => {
      const x = Math.max(0, Math.min(1, (c.currentTime - t0) / dur));
      setSweepHz(Math.round(20 * Math.pow(1000, x)));
      if (x < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const stopJob = () => {
      cancelAnimationFrame(raf);
      try {
        o.stop();
      } catch {}
      setSweepHz(null);
      setJob((j) => (j?.id === "sweep" ? null : j));
    };
    o.onended = stopJob;
    setJob({ id: "sweep", stop: stopJob });
    setPhase(null);
  };

  /** Phase check: same pink noise in phase, then with the right channel inverted, alternating every 2 s. */
  const phaseTest = () => {
    job?.stop();
    const c = ctx();
    const s = c.createBufferSource();
    s.buffer = pinkBuffer(c);
    s.loop = true;
    const split = c.createChannelSplitter(1);
    const merge = c.createChannelMerger(2);
    const inv = c.createGain();
    s.connect(split);
    split.connect(merge, 0, 0);
    split.connect(inv);
    inv.connect(merge, 0, 1);
    merge.connect(master.current!);
    let out = false;
    inv.gain.value = 1;
    setPhase("in");
    const id = window.setInterval(() => {
      out = !out;
      inv.gain.setValueAtTime(out ? -1 : 1, c.currentTime);
      setPhase(out ? "out" : "in");
    }, 2500);
    s.start();
    const stopJob = () => {
      clearInterval(id);
      try {
        s.stop();
      } catch {}
      merge.disconnect();
      setPhase(null);
      setJob((j) => (j?.id === "phase" ? null : j));
    };
    setJob({ id: "phase", stop: stopJob });
    setSweepHz(null);
  };

  const spk = (id: string, pan: number, label: string) => {
    const on = job?.id === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => (on ? stop() : channel(id, pan))}
        aria-pressed={on}
        className={cn(
          "flex min-h-28 flex-1 flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 text-sm font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
          on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-primary hover:border-border-hover",
        )}
      >
        <Volume2 size={28} aria-hidden="true" className={cn(on && "animate-pulse")} />
        {label}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <Segmented
            showLabel
            label={t.signal}
            value={signal}
            onChange={(v) => {
              stop();
              setSignal(v);
            }}
            options={[
              { value: "voice", label: t.s_voice },
              { value: "tone", label: t.s_tone },
              { value: "pink", label: t.s_pink },
            ]}
          />
          {signal === "tone" && (
            <Select label={t.freq} value={freq} onChange={setFreq} containerClassName="w-36" options={["60", "100", "250", "440", "1000", "4000", "10000"].map((f) => ({ value: f, label: +f >= 1000 ? `${+f / 1000} kHz` : `${f} Hz` }))} />
          )}
          <div className="min-w-48 flex-1">
            <Slider label={t.volume} value={vol} onChange={setVol} min={0} max={100} step={1} formatValue={(v) => `${v}%`} thumbLabel={t.volume} />
          </div>
        </div>
        {/* Speakers are physical left and right, so this row never mirrors in RTL. */}
        <div className="flex gap-3" dir="ltr">
          {spk("left", -1, t.left)}
          {spk("both", 0, t.both)}
          {spk("right", 1, t.right)}
        </div>
        <p className="text-xs text-text-tertiary">{t.channelHint}</p>
      </Panel>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel className="space-y-3">
          <p className="text-sm font-medium text-text-primary">{t.sweepTitle}</p>
          <p className="text-xs text-text-tertiary">{t.sweepHint}</p>
          <div className="flex items-center gap-3">
            <Button variant={job?.id === "sweep" ? "secondary" : "primary"} className="gap-1.5" onClick={() => (job?.id === "sweep" ? stop() : sweep())}>
              {job?.id === "sweep" ? <StopCircle size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {job?.id === "sweep" ? t.stop : t.playSweep}
            </Button>
            {sweepHz != null && (
              <span className="font-mono text-lg font-semibold text-text-primary tabular-nums" dir="ltr" aria-live="off">
                {sweepHz >= 1000 ? `${(sweepHz / 1000).toFixed(1)} kHz` : `${sweepHz} Hz`}
              </span>
            )}
          </div>
        </Panel>
        <Panel className="space-y-3">
          <p className="text-sm font-medium text-text-primary">{t.phaseTitle}</p>
          <p className="text-xs text-text-tertiary">{t.phaseHint}</p>
          <div className="flex items-center gap-3">
            <Button variant={job?.id === "phase" ? "secondary" : "primary"} className="gap-1.5" onClick={() => (job?.id === "phase" ? stop() : phaseTest())}>
              {job?.id === "phase" ? <StopCircle size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
              {job?.id === "phase" ? t.stop : t.playPhase}
            </Button>
            {phase && <span className="text-sm font-medium text-text-primary">{phase === "in" ? t.inPhase : t.outPhase}</span>}
          </div>
        </Panel>
      </div>
      {job && job.id !== "sweep" && job.id !== "phase" && (
        <Button variant="secondary" className="gap-1.5" onClick={stop}>
          <StopCircle size={15} aria-hidden="true" />
          {t.stop}
        </Button>
      )}
      <p className="text-xs text-text-tertiary">{t.safety}</p>
    </div>
  );
}
